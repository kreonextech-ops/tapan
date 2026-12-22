import crypto from 'crypto';
import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';
import { createClient } from '../../web/node_modules/@supabase/supabase-js';

import 'dotenv/config';
const TALLY_URL = 'http://localhost:9000';
const COMPANY = 'TSM INDUSTRIES LLP - (2026-27)';
const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  { auth: { persistSession: false } }
);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  processEntities: { maxTotalExpansions: 500000 },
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

async function queryCollection(type: string, fetchFields: string) {
  const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>Full_${type}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${COMPANY}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="Full_${type}" ISMODIFY="No">
            <TYPE>${type}</TYPE>
            <FETCH>${fetchFields}</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  const res = await axios.post(TALLY_URL, xml, {
    timeout: 45000,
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
  console.log('1. Fetching ALL Stock Items from Tally...');
  const rawItems = await queryCollection('StockItem', 'NAME, PARENT, BASEUNITS, CLOSINGBALANCE, GUID, MASTERID, ALTERID');
  console.log(`   Found ${rawItems.length} Stock Items.`);

  let maxMasterAlter = 0;
  const now = new Date().toISOString();
  const seenNames = new Set<string>();
  const itemsBatch: Array<Record<string, unknown>> = [];

  for (const it of rawItems) {
    const name = txt(it.NAME) || txt(it['@_NAME']);
    if (!name || seenNames.has(name.toLowerCase())) continue;
    seenNames.add(name.toLowerCase());

    const group = txt(it.PARENT) || 'Primary';
    const alterId = Number(txt(it.ALTERID) || 0);
    if (alterId > maxMasterAlter) maxMasterAlter = alterId;

    const isFinished = group.toLowerCase().includes('finished');
    const unit = txt(it.BASEUNITS) || 'Nos';
    const bal = parseQty(txt(it.CLOSINGBALANCE));
    const guid = txt(it.GUID) || `tsm-${crypto.randomUUID().slice(0, 8)}`;
    const id = `${isFinished ? 'fg' : 'rm'}-${crypto.createHash('md5').update(name).digest('hex').slice(0, 10)}`;

    itemsBatch.push({
      id,
      name,
      sku: null,
      item_type: isFinished ? 'FINISHED_GOOD' : 'RAW_MATERIAL',
      category: group,
      unit,
      raw_material_stock: isFinished ? 0 : bal,
      half_finished_stock: 0,
      completed_stock: isFinished ? bal : 0,
      reorder_level: isFinished ? 1 : 5,
      tally_guid: guid,
      tally_master_id: Number(txt(it.MASTERID) || 0) || null,
      tally_alter_id: alterId,
      payload_hash: crypto.createHash('sha256').update(JSON.stringify({ n: name, s: bal })).digest('hex').slice(0, 16),
      updated_at: now,
    });
  }

  for (let i = 0; i < itemsBatch.length; i += 200) {
    const slice = itemsBatch.slice(i, i + 200);
    const { error } = await sb.from('stock_items').upsert(slice, { onConflict: 'name' });
    if (error) console.error('StockItem upsert error:', error.message);
  }
  console.log(`   Synced ${itemsBatch.length} Stock Items to Supabase!`);

  console.log('2. Fetching ALL Vouchers (with inventory entries) from Tally...');
  const rawVouchers = await queryCollection(
    'Voucher',
    'GUID, MASTERID, ALTERID, VOUCHERTYPENAME, VOUCHERNUMBER, DATE, NARRATION, PARTYLEDGERNAME, ALLINVENTORYENTRIES.STOCKITEMNAME, ALLINVENTORYENTRIES.ISDEEMEDPOSITIVE, ALLINVENTORYENTRIES.ACTUALQTY, ALLINVENTORYENTRIES.GODOWNNAME'
  );
  console.log(`   Found ${rawVouchers.length} Vouchers.`);

  let maxVoucherAlter = 0;
  const vBatch: Array<Record<string, unknown>> = [];
  for (const v of rawVouchers) {
    const guid = txt(v.GUID);
    if (!guid) continue;
    const alterId = Number(txt(v.ALTERID) || 0);
    if (alterId > maxVoucherAlter) maxVoucherAlter = alterId;

    const party = txt(v.PARTYLEDGERNAME);
    const narr = txt(v.NARRATION);
    const fullNarr = [party ? `Party: ${party}` : '', narr].filter(Boolean).join(' | ') || 'Synced from TallyPrime';

    const rawEntries = v['ALLINVENTORYENTRIES.LIST'];
    const entriesList = rawEntries ? (Array.isArray(rawEntries) ? rawEntries : [rawEntries]) : [];
    const entries = entriesList
      .map((e: Record<string, unknown>) => ({
        stockItemName: txt(e.STOCKITEMNAME),
        godownName: txt(e.GODOWNNAME) || 'Main Location',
        isDeemedPositive: txt(e.ISDEEMEDPOSITIVE) === 'Yes',
        actualQty: txt(e.ACTUALQTY) || '0',
      }))
      .filter((e) => e.stockItemName);

    vBatch.push({
      id: `tv-${crypto.createHash('md5').update(guid).digest('hex').slice(0, 10)}`,
      tally_guid: guid,
      tally_master_id: Number(txt(v.MASTERID) || 0) || null,
      tally_alter_id: alterId,
      voucher_type: txt(v.VOUCHERTYPENAME) || 'Journal',
      voucher_number: txt(v.VOUCHERNUMBER) || null,
      voucher_date: formatIsoDate(txt(v.DATE)),
      narration: fullNarr,
      origin: 'TALLY',
      payload_hash: crypto.createHash('sha256').update(guid).digest('hex').slice(0, 16),
      raw_data: entries.length ? { entries } : null,
      created_at: now,
    });
  }

  for (let i = 0; i < vBatch.length; i += 200) {
    const slice = vBatch.slice(i, i + 200);
    const { error } = await sb.from('tally_vouchers').upsert(slice, { onConflict: 'tally_guid' });
    if (error) console.error('Voucher upsert error:', error.message);
  }
  console.log(`   Synced ${vBatch.length} Vouchers to Supabase!`);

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

  console.log('FULL SYNC COMPLETE!');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
