import fs from 'fs';
import path from 'path';
import { createClient } from '../../web/node_modules/@supabase/supabase-js';

import 'dotenv/config';
const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

function esc(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
}

async function main() {
  const schema = fs.readFileSync(path.join('..', 'supabase', 'schema.sql'), 'utf8');
  const [{ data: gd }, { data: si }, { data: pr }, { data: bom }, { data: ss }] = await Promise.all([
    sb.from('godowns').select('*'),
    sb.from('stock_items').select('*'),
    sb.from('products').select('*'),
    sb.from('bom_items').select('*'),
    sb.from('sync_state').select('*').eq('id', 'default'),
  ]);

  const lines: string[] = [
    schema,
    '',
    '-- ============================================================================',
    '-- TSM INDUSTRIES LLP - (2026-27) REAL PRODUCTION DATA (FROM TALLY 100007)',
    '-- ============================================================================',
  ];

  for (const r of gd || []) {
    lines.push(
      `insert into godowns (id, name, role, tally_guid, tally_alter_id) values (${esc(r.id)}, ${esc(r.name)}, ${esc(r.role)}, ${esc(r.tally_guid)}, ${r.tally_alter_id || 0}) on conflict (id) do update set name=excluded.name;`
    );
  }

  for (const r of si || []) {
    lines.push(
      `insert into stock_items (id, name, sku, item_type, category, unit, raw_material_stock, half_finished_stock, completed_stock, reorder_level, tally_guid, tally_master_id, tally_alter_id, payload_hash) values (${esc(r.id)}, ${esc(r.name)}, ${esc(r.sku)}, ${esc(r.item_type)}, ${esc(r.category)}, ${esc(r.unit)}, ${r.raw_material_stock}, ${r.half_finished_stock}, ${r.completed_stock}, ${r.reorder_level}, ${esc(r.tally_guid)}, ${r.tally_master_id ?? 'null'}, ${r.tally_alter_id || 0}, ${esc(r.payload_hash)}) on conflict (id) do update set name=excluded.name, raw_material_stock=excluded.raw_material_stock, completed_stock=excluded.completed_stock;`
    );
  }

  for (const r of pr || []) {
    lines.push(
      `insert into products (id, name, category, model_code, dimensions, finished_stock_item_id) values (${esc(r.id)}, ${esc(r.name)}, ${esc(r.category)}, ${esc(r.model_code)}, ${esc(r.dimensions)}, ${esc(r.finished_stock_item_id)}) on conflict (id) do update set name=excluded.name;`
    );
  }

  for (const r of bom || []) {
    lines.push(
      `insert into bom_items (id, product_id, stage, stock_item_id, standard_qty, notes) values (${esc(r.id)}, ${esc(r.product_id)}, ${esc(r.stage)}, ${esc(r.stock_item_id)}, ${r.standard_qty}, ${esc(r.notes)}) on conflict (id) do update set standard_qty=excluded.standard_qty;`
    );
  }

  if (ss?.[0]) {
    const s = ss[0];
    lines.push(
      `update sync_state set company_name=${esc(s.company_name)}, last_master_alter_id=${s.last_master_alter_id}, last_voucher_alter_id=${s.last_voucher_alter_id} where id='default';`
    );
  }

  const outPath = path.join('..', 'supabase', 'tsm_production_full.sql');
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(`Wrote ${outPath} (${lines.length} lines)`);
}

main();
