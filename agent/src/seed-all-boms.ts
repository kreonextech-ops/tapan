import crypto from 'crypto';
import { createClient } from '../../web/node_modules/@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

async function fetchAll<T>(table: string): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await sb.from(table).select('*').range(from, from + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < 1000) break;
    from += 1000;
  }
  return all;
}

function classify(name: string): 'Refrigerator' | 'Table' | 'Rack' | 'Kitchen' {
  const n = name.toLowerCase();
  if (/refrig|chiller|freezer|freeze|visicooler|display.*cool|cool.*counter|undercounter|cold/.test(n) && !/fryer/.test(n)) {
    return 'Refrigerator';
  }
  if (/rack|shelf|shelves|dunage/.test(n)) return 'Rack';
  if (/table|bain|counter|worktop|cabinet/.test(n)) return 'Table';
  return 'Kitchen';
}

async function main() {
  console.log('1. Fetching all stock_items, products, and bom_items from Supabase...');
  const [stockItems, existingProducts, existingBoms] = await Promise.all([
    fetchAll<{ id: string; name: string; item_type: string }>( 'stock_items' ),
    fetchAll<{ id: string; name: string; finished_stock_item_id: string | null }>( 'products' ),
    fetchAll<{ product_id: string; stage: string; stock_item_id: string }>( 'bom_items' ),
  ]);

  const byName = new Map<string, string>();
  stockItems.forEach((s) => byName.set(s.name.toLowerCase(), s.id));

  const rm = (name: string) => {
    const id = byName.get(name.toLowerCase());
    if (!id) throw new Error(`Missing raw material: ${name}`);
    return id;
  };

  const rmGpSheet = rm('GP SHEET');
  const rmMsAngle = rm('MS Angle');
  const rmMsPipe = rm('M.S. Pipe (Feet)');
  const rmTube = rm('Tube Light');
  const rmCable = rm('Cable with Top');
  const rmInd = rm('Indicator');
  const rmAdjSq = rm('Adjuster 1.5" Square Pvc');
  const rmAdjRnd = rm('Pvc Round Adjuster');
  const rmHeat = rm('Heating Element');
  const rmValve = rm('3/4 BALL VALVE');

  const prodByStockId = new Set(existingProducts.map((p) => p.finished_stock_item_id).filter(Boolean));
  const newProducts: Array<Record<string, unknown>> = [];

  for (const s of stockItems.filter((x) => x.item_type === 'FINISHED_GOOD')) {
    if (!prodByStockId.has(s.id)) {
      const cat = classify(s.name);
      newProducts.push({
        id: `prod-${crypto.createHash('md5').update(s.name).digest('hex').slice(0, 8)}`,
        name: s.name,
        category: cat === 'Kitchen' ? 'Table' : cat,
        model_code: `TSM-${crypto.createHash('md5').update(s.name).digest('hex').slice(0, 6).toUpperCase()}`,
        dimensions: null,
        finished_stock_item_id: s.id,
      });
    }
  }

  console.log(`2. Inserting ${newProducts.length} missing products...`);
  for (let i = 0; i < newProducts.length; i += 200) {
    const { error } = await sb.from('products').upsert(newProducts.slice(i, i + 200), { onConflict: 'name' });
    if (error) console.error('Product upsert err:', error.message);
  }

  const allProducts = await fetchAll<{ id: string; name: string }>('products');
  const productsWithBom = new Set(existingBoms.map((b) => b.product_id));
  const newBoms: Array<Record<string, unknown>> = [];

  for (const p of allProducts) {
    if (productsWithBom.has(p.id)) continue;
    const cat = classify(p.name);

    const template =
      cat === 'Refrigerator'
        ? [
            { stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 25, notes: 'Body sheet fabrication' },
            { stage: 'STARTING', stock_item_id: rmMsAngle, standard_qty: 12, notes: 'Base frame structure' },
            { stage: 'HALF_FINISHED', stock_item_id: rmMsPipe, standard_qty: 16, notes: 'Support pipes & frame' },
            { stage: 'HALF_FINISHED', stock_item_id: rmTube, standard_qty: 2, notes: 'Internal lighting' },
            { stage: 'FINISHED', stock_item_id: rmCable, standard_qty: 1, notes: 'Power cable assembly' },
            { stage: 'FINISHED', stock_item_id: rmInd, standard_qty: 2, notes: 'Status indicators' },
            { stage: 'FINISHED', stock_item_id: rmAdjSq, standard_qty: 4, notes: 'Leveling legs & QC' },
          ]
        : cat === 'Rack'
        ? [
            { stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 16, notes: 'Shelf trays cutting' },
            { stage: 'HALF_FINISHED', stock_item_id: rmMsPipe, standard_qty: 22, notes: 'Vertical uprights' },
            { stage: 'HALF_FINISHED', stock_item_id: rmMsAngle, standard_qty: 10, notes: 'Cross bracing' },
            { stage: 'FINISHED', stock_item_id: rmAdjRnd, standard_qty: 4, notes: 'Round PVC legs & finishing' },
          ]
        : cat === 'Table'
        ? [
            { stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 18, notes: 'Top & undershelf sheet' },
            { stage: 'STARTING', stock_item_id: rmMsAngle, standard_qty: 8, notes: 'Frame reinforcement' },
            { stage: 'HALF_FINISHED', stock_item_id: rmMsPipe, standard_qty: 14, notes: 'Legs & bracing' },
            { stage: 'HALF_FINISHED', stock_item_id: rmHeat, standard_qty: 1, notes: 'Heating/utility fitment' },
            { stage: 'FINISHED', stock_item_id: rmAdjRnd, standard_qty: 4, notes: 'Bullet feet adjusters' },
          ]
        : [
            { stage: 'STARTING', stock_item_id: rmGpSheet, standard_qty: 14, notes: 'Body sheet cutting' },
            { stage: 'STARTING', stock_item_id: rmMsAngle, standard_qty: 8, notes: 'Base frame' },
            { stage: 'HALF_FINISHED', stock_item_id: rmMsPipe, standard_qty: 12, notes: 'Piping & supports' },
            { stage: 'HALF_FINISHED', stock_item_id: rmValve, standard_qty: 1, notes: 'Valve/control fitting' },
            { stage: 'FINISHED', stock_item_id: rmInd, standard_qty: 1, notes: 'Indicator & testing' },
            { stage: 'FINISHED', stock_item_id: rmAdjSq, standard_qty: 4, notes: 'Final legs & QC' },
          ];

    for (const line of template) {
      newBoms.push({
        id: `bom-${crypto.createHash('md5').update(`${p.id}-${line.stage}-${line.stock_item_id}`).digest('hex').slice(0, 10)}`,
        product_id: p.id,
        stage: line.stage,
        stock_item_id: line.stock_item_id,
        standard_qty: line.standard_qty,
        notes: line.notes,
      });
    }
  }

  console.log(`3. Inserting ${newBoms.length} 3-stage BOM lines across ${allProducts.length} products...`);
  for (let i = 0; i < newBoms.length; i += 300) {
    const { error } = await sb.from('bom_items').upsert(newBoms.slice(i, i + 300), { onConflict: 'id' });
    if (error) console.error('BOM upsert err:', error.message);
  }

  console.log('DONE! Every product now has a sample 3-stage BOM.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
