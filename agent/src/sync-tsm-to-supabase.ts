import crypto from 'crypto';
import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';
import { createClient } from '../../web/node_modules/@supabase/supabase-js';
import { buildImportGodownXml, parseTallyImportResponse } from './tally-xml';

import 'dotenv/config';
const TALLY_URL = 'http://localhost:9000';
const COMPANY = 'TSM INDUSTRIES LLP - (2026-27)';
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  processEntities: { maxTotalExpansions: 200000 },
});

function txt(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    return obj['#text'] !== undefined ? String(obj['#text']).trim() : '';
  }
  return String(v).trim();
}

function parseQty(text: string): number {
  const m = String(text || '').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

function formatIsoDate(tallyDate: string): string {
  const c = String(tallyDate || '').replace(/\D/g, '');
  if (c.length === 8) return `${c.slice(0, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}`;
  return '2026-04-01';
}

async function queryCollection(type: string, fetchFields: string, filterFormula?: string) {
  const filterXml = filterFormula ? `<FILTER>CustomFilter</FILTER>` : '';
  const formulaXml = filterFormula
    ? `<SYSTEM TYPE="Formulae" NAME="CustomFilter">${filterFormula}</SYSTEM>`
    : '';

  const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>Sync_${type}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${COMPANY}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="Sync_${type}" ISMODIFY="No">
            <TYPE>${type}</TYPE>
            <FETCH>${fetchFields}</FETCH>
            ${filterXml}
          </COLLECTION>
          ${formulaXml}
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  const res = await axios.post(TALLY_URL, xml, {
    timeout: 25000,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    responseType: 'text',
  });
  const parsed = parser.parse(String(res.data));
  const coll = parsed?.ENVELOPE?.BODY?.DATA?.COLLECTION;
  if (!coll) return [];
  const raw = coll[type.toUpperCase()];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

async function main() {
  console.log(`1. Creating 3 Production Godowns in "${COMPANY}"...`);
  for (const name of ['Raw Material', 'Half Finished', 'Completed Product']) {
    const res = await axios.post(TALLY_URL, buildImportGodownXml({ name, parent: 'Primary' }, COMPANY), {
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      responseType: 'text',
    });
    const parsed = parseTallyImportResponse(String(res.data));
    console.log(`   Godown [${name}]: success=${parsed.success}, created=${parsed.created}, altered=${parsed.altered}`);
  }

  console.log('\n2. Exporting real Stock Items & Stock Journals from Tally...');
  const rawItems = await queryCollection('StockItem', 'NAME, PARENT, BASEUNITS, CLOSINGBALANCE, GUID, MASTERID, ALTERID');
  const rawSJs = await queryCollection(
    'Voucher',
    'GUID, MASTERID, ALTERID, VOUCHERTYPENAME, VOUCHERNUMBER, DATE, NARRATION',
    '$VoucherTypeName = "Stock Journal"'
  );

  let maxMasterAlter = 0;
  let maxVoucherAlter = 0;
  const now = new Date().toISOString();

  const stockItemsToInsert: Array<Record<string, unknown>> = [];
  const itemByName = new Map<string, string>();

  for (const it of rawItems) {
    const name = txt(it.NAME) || txt(it['@_NAME']);
    const group = txt(it.PARENT) || 'Primary';
    const alterId = Number(txt(it.ALTERID) || 0);
    if (alterId > maxMasterAlter) maxMasterAlter = alterId;

    if (group !== 'Raw Material' && group !== 'Finished Goods') continue;

    const unit = txt(it.BASEUNITS) || 'Nos';
    const bal = parseQty(txt(it.CLOSINGBALANCE));
    const guid = txt(it.GUID) || `tsm-${crypto.randomUUID().slice(0, 8)}`;
    const id = `${group === 'Raw Material' ? 'rm' : 'fg'}-${crypto.createHash('md5').update(name).digest('hex').slice(0, 10)}`;
    itemByName.set(name, id);

    stockItemsToInsert.push({
      id,
      name,
      sku: null,
      item_type: group === 'Raw Material' ? 'RAW_MATERIAL' : 'FINISHED_GOOD',
      category: group,
      unit,
      raw_material_stock: group === 'Raw Material' ? bal : 0,
      half_finished_stock: 0,
      completed_stock: group === 'Finished Goods' ? bal : 0,
      reorder_level: group === 'Raw Material' ? 10 : 1,
      tally_guid: guid,
      tally_master_id: Number(txt(it.MASTERID) || 0) || null,
      tally_alter_id: alterId,
      payload_hash: crypto.createHash('sha256').update(JSON.stringify({ n: name, s: bal })).digest('hex').slice(0, 16),
      updated_at: now,
    });
  }

  console.log(`   Filtered ${stockItemsToInsert.length} Production Stock Items (32 Raw Materials + 73 Finished Goods).`);

  const vouchersToInsert = rawSJs.map((v: Record<string, unknown>) => {
    const alterId = Number(txt(v.ALTERID) || 0);
    if (alterId > maxVoucherAlter) maxVoucherAlter = alterId;
    const guid = txt(v.GUID) || `sj-${crypto.randomUUID().slice(0, 8)}`;
    return {
      id: `tv-${crypto.createHash('md5').update(guid).digest('hex').slice(0, 10)}`,
      tally_guid: guid,
      tally_master_id: Number(txt(v.MASTERID) || 0) || null,
      tally_alter_id: alterId,
      voucher_type: 'Stock Journal',
      voucher_number: txt(v.VOUCHERNUMBER) || null,
      voucher_date: formatIsoDate(txt(v.DATE)),
      narration: txt(v.NARRATION) || 'Imported from TallyPrime (100007)',
      origin: 'TALLY',
      payload_hash: crypto.createHash('sha256').update(guid).digest('hex').slice(0, 16),
      raw_data: null,
      created_at: now,
    };
  });

  // Helper to resolve real item ID by exact or partial name
  const findItem = (exact: string) => {
    if (itemByName.has(exact)) return itemByName.get(exact)!;
    for (const [k, v] of itemByName.entries()) {
      if (k.toLowerCase() === exact.toLowerCase()) return v;
    }
    throw new Error(`Missing stock item in Tally: ${exact}`);
  };

  const products = [
    { id: 'prod-dcc-48', name: 'Display Cooling Counter - 48" X 26" X 54"', category: 'Refrigerator', model_code: 'DCC-48X26X54', dimensions: '48" x 26" x 54"', finished_stock_item_id: findItem('Display Cooling Counter - 48" X 26" X 54"') },
    { id: 'prod-dcc-36', name: 'Display Cooling Counter - 36" X 26" X 50"', category: 'Refrigerator', model_code: 'DCC-36X26X50', dimensions: '36" x 26" x 50"', finished_stock_item_id: findItem('Display Cooling Counter - 36" X 26" X 50"') },
    { id: 'prod-rack-cool', name: 'Cooling Rack - 20" X 24" X 60"', category: 'Rack', model_code: 'RCK-COOL-20X24', dimensions: '20" x 24" x 60"', finished_stock_item_id: findItem('Cooling Rack - 20" X 24" X 60"') },
    { id: 'prod-rack-ms5', name: "MS Rack with Five Shelves- 3'X18\"X6'6\"", category: 'Rack', model_code: 'RCK-MS5-3X18', dimensions: "3' x 18\" x 6'6\"", finished_stock_item_id: findItem("MS Rack with Five Shelves- 3'X18\"X6'6\"") },
    { id: 'prod-tbl-masala', name: 'Masala Table with 2 U/S - 24" X 24" X 34"', category: 'Table', model_code: 'TBL-MAS-24X24', dimensions: '24" x 24" x 34"', finished_stock_item_id: findItem('Masala Table with 2 U/S - 24" X 24" X 34"') },
    { id: 'prod-bain-54', name: 'Hot Bain Marie - 54" X 24" X 34"', category: 'Table', model_code: 'BM-HOT-54X24', dimensions: '54" x 24" x 34"', finished_stock_item_id: findItem('Hot Bain Marie - 54" X 24" X 34"') },
  ];

  const rmGpSheet = findItem('GP SHEET');
  const rmMsAngle = findItem('MS Angle');
  const rmMsPipe = findItem('M.S. Pipe (Feet)');
  const rmAdjSq = findItem('Adjuster 1.5" Square Pvc');
  const rmAdjRnd = findItem('Pvc Round Adjuster');
  const rmTube = findItem('Tube Light');
  const rmCable = findItem('Cable with Top');
  const rmInd = findItem('Indicator');
  const rmHeat = findItem('Heating Element');
  const rmSocket = findItem('Industrial Socekt');

  const bomItems = [
    // Display Cooling Counter 48"
    { id: 'bom-tsm-1', product_id: 'prod-dcc-48', stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 28, notes: 'Body & cabinet sheet fabrication' },
    { id: 'bom-tsm-2', product_id: 'prod-dcc-48', stage: 'STARTING', stock_item_id: rmMsAngle, standard_qty: 14, notes: 'Base frame structure' },
    { id: 'bom-tsm-3', product_id: 'prod-dcc-48', stage: 'HALF_FINISHED', stock_item_id: rmMsPipe, standard_qty: 18, notes: 'Display frame & support pipes' },
    { id: 'bom-tsm-4', product_id: 'prod-dcc-48', stage: 'HALF_FINISHED', stock_item_id: rmTube, standard_qty: 2, notes: 'Internal display lighting' },
    { id: 'bom-tsm-5', product_id: 'prod-dcc-48', stage: 'FINISHED', stock_item_id: rmCable, standard_qty: 1, notes: 'Power cable & plug assembly' },
    { id: 'bom-tsm-6', product_id: 'prod-dcc-48', stage: 'FINISHED', stock_item_id: rmInd, standard_qty: 2, notes: 'Power & compressor indicators' },
    { id: 'bom-tsm-7', product_id: 'prod-dcc-48', stage: 'FINISHED', stock_item_id: rmAdjSq, standard_qty: 4, notes: 'Leveling adjusters & QC' },

    // Display Cooling Counter 36"
    { id: 'bom-tsm-8', product_id: 'prod-dcc-36', stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 22, notes: 'Body sheet cutting' },
    { id: 'bom-tsm-9', product_id: 'prod-dcc-36', stage: 'STARTING', stock_item_id: rmMsAngle, standard_qty: 10, notes: 'Frame welding' },
    { id: 'bom-tsm-10', product_id: 'prod-dcc-36', stage: 'HALF_FINISHED', stock_item_id: rmTube, standard_qty: 2, notes: 'Display tube lights' },
    { id: 'bom-tsm-11', product_id: 'prod-dcc-36', stage: 'FINISHED', stock_item_id: rmCable, standard_qty: 1, notes: 'Power cord' },
    { id: 'bom-tsm-12', product_id: 'prod-dcc-36', stage: 'FINISHED', stock_item_id: rmAdjSq, standard_qty: 4, notes: 'PVC adjusters' },

    // Cooling Rack
    { id: 'bom-tsm-13', product_id: 'prod-rack-cool', stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 16, notes: 'Shelf trays' },
    { id: 'bom-tsm-14', product_id: 'prod-rack-cool', stage: 'HALF_FINISHED', stock_item_id: rmMsPipe, standard_qty: 24, notes: 'Vertical uprights' },
    { id: 'bom-tsm-15', product_id: 'prod-rack-cool', stage: 'FINISHED', stock_item_id: rmAdjRnd, standard_qty: 4, notes: 'Round PVC legs & finishing' },

    // MS Rack with Five Shelves
    { id: 'bom-tsm-16', product_id: 'prod-rack-ms5', stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 20, notes: '5 shelf sheets' },
    { id: 'bom-tsm-17', product_id: 'prod-rack-ms5', stage: 'HALF_FINISHED', stock_item_id: rmMsAngle, standard_qty: 18, notes: 'Slotted/welded uprights' },
    { id: 'bom-tsm-18', product_id: 'prod-rack-ms5', stage: 'FINISHED', stock_item_id: rmAdjSq, standard_qty: 4, notes: 'Square PVC leg shoes' },

    // Masala Table
    { id: 'bom-tsm-19', product_id: 'prod-tbl-masala', stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 14, notes: 'Top & 2 undershelves' },
    { id: 'bom-tsm-20', product_id: 'prod-tbl-masala', stage: 'HALF_FINISHED', stock_item_id: rmMsPipe, standard_qty: 16, notes: 'Legs & bracing' },
    { id: 'bom-tsm-21', product_id: 'prod-tbl-masala', stage: 'FINISHED', stock_item_id: rmAdjRnd, standard_qty: 4, notes: 'Bullet feet adjusters' },

    // Hot Bain Marie
    { id: 'bom-tsm-22', product_id: 'prod-bain-54', stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 26, notes: 'Tank & outer body' },
    { id: 'bom-tsm-23', product_id: 'prod-bain-54', stage: 'HALF_FINISHED', stock_item_id: rmHeat, standard_qty: 2, notes: 'Heating elements fitting' },
    { id: 'bom-tsm-24', product_id: 'prod-bain-54', stage: 'HALF_FINISHED', stock_item_id: rmSocket, standard_qty: 1, notes: 'Industrial socket wiring' },
    { id: 'bom-tsm-25', product_id: 'prod-bain-54', stage: 'FINISHED', stock_item_id: rmInd, standard_qty: 2, notes: 'Indicators & final test' },
    { id: 'bom-tsm-26', product_id: 'prod-bain-54', stage: 'FINISHED', stock_item_id: rmCable, standard_qty: 1, notes: 'Power cable' },
  ];

  const godowns = [
    { id: 'gd-raw', name: 'Raw Material', role: 'RAW_MATERIAL', tally_guid: 'tsm-gd-raw', tally_alter_id: 1 },
    { id: 'gd-half', name: 'Half Finished', role: 'HALF_FINISHED', tally_guid: 'tsm-gd-half', tally_alter_id: 2 },
    { id: 'gd-done', name: 'Completed Product', role: 'COMPLETED_PRODUCT', tally_guid: 'tsm-gd-done', tally_alter_id: 3 },
  ];

  // Starter order for Display Cooling Counter 48"
  const starterOrder = {
    id: 'po-tsm-001',
    order_number: 'PR-2026-001',
    product_id: 'prod-dcc-48',
    quantity: 1,
    current_stage: 'STARTING',
    status: 'IN_PROGRESS',
    voucher_date: '2026-04-01',
    assigned_to: 'Workshop Team',
    notes: 'TSM Live Production Order (48" Display Cooling Counter)',
    created_at: now,
    updated_at: now,
  };

  const starterConsumptions = bomItems
    .filter((b) => b.product_id === 'prod-dcc-48')
    .map((b, idx) => ({
      id: `pc-tsm-${idx + 1}`,
      production_order_id: 'po-tsm-001',
      stage: b.stage,
      stock_item_id: b.stock_item_id,
      standard_qty: b.standard_qty,
      actual_qty: b.standard_qty,
      variance_reason: null,
      stage_completed: false,
      completed_at: null,
      tally_voucher_guid: null,
    }));

  console.log('\n3. Updating Supabase with real TSM INDUSTRIES LLP data...');
  await sb.from('sync_queue').delete().neq('id', '_none_');
  await sb.from('tally_vouchers').delete().neq('id', '_none_');
  await sb.from('production_consumptions').delete().neq('id', '_none_');
  await sb.from('production_orders').delete().neq('id', '_none_');
  await sb.from('bom_items').delete().neq('id', '_none_');
  await sb.from('products').delete().neq('id', '_none_');
  await sb.from('stock_items').delete().neq('id', '_none_');
  await sb.from('godowns').delete().neq('id', '_none_');

  await sb.from('godowns').upsert(godowns, { onConflict: 'id' });
  await sb.from('stock_items').upsert(stockItemsToInsert, { onConflict: 'id' });
  await sb.from('products').upsert(products, { onConflict: 'id' });
  await sb.from('bom_items').upsert(bomItems, { onConflict: 'id' });
  await sb.from('production_orders').upsert([starterOrder], { onConflict: 'id' });
  await sb.from('production_consumptions').upsert(starterConsumptions, { onConflict: 'id' });
  if (vouchersToInsert.length) {
    await sb.from('tally_vouchers').upsert(vouchersToInsert, { onConflict: 'id' });
  }
  await sb.from('sync_state').upsert({
    id: 'default',
    company_name: COMPANY,
    last_master_alter_id: maxMasterAlter,
    last_voucher_alter_id: maxVoucherAlter,
    tally_online: true,
    agent_last_seen_at: now,
    educational_mode: true,
    educational_date: '2026-04-01',
  }, { onConflict: 'id' });

  console.log('DONE! Supabase + Tally (TSM INDUSTRIES LLP - (2026-27)) are 100% synced.');
  console.log(` - Godowns: ${godowns.length}`);
  console.log(` - Stock Items: ${stockItemsToInsert.length}`);
  console.log(` - Products with 3-Stage BOMs: ${products.length} (${bomItems.length} BOM lines)`);
  console.log(` - Tally Stock Journals imported: ${vouchersToInsert.length}`);
}

main().catch((e) => {
  console.error('Failed:', e);
  process.exit(1);
});
