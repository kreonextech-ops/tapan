import fs from 'fs';
import path from 'path';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createSeedData } from './seed-data';
import { DatabaseState } from './types';

const DATA_DIR = path.join(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'db.json');

export function isSupabaseEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function getSupabase(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}

function ensureLocalDb(): DatabaseState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const seed = createSeedData();
    fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  const raw = fs.readFileSync(DATA_FILE, 'utf-8');
  return JSON.parse(raw) as DatabaseState;
}

async function fetchAllRows<T>(
  sb: SupabaseClient,
  table: string,
  orderCol?: string,
  ascending = true
): Promise<T[]> {
  const all: T[] = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    let q = sb.from(table).select('*').range(from, from + pageSize - 1);
    if (orderCol) q = q.order(orderCol, { ascending });
    const { data, error } = await q;
    if (error || !data || data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export async function readDashboardDb(): Promise<DatabaseState> {
  if (!isSupabaseEnabled()) {
    return ensureLocalDb();
  }

  const sb = getSupabase();
  const [
    { data: godowns },
    stock_items,
    { data: products },
    { data: production_orders },
    { data: production_consumptions },
    { data: tally_vouchers },
    { data: sync_queue },
    { data: ledgers },
    { data: sync_state_rows },
  ] = await Promise.all([
    sb.from('godowns').select('*'),
    fetchAllRows<DatabaseState['stock_items'][number]>(sb, 'stock_items', 'name', true),
    sb.from('products').select('*').order('name').range(0, 999),
    sb.from('production_orders').select('*').order('created_at', { ascending: false }).range(0, 199),
    sb.from('production_consumptions').select('*').range(0, 999),
    sb.from('tally_vouchers').select('*').order('created_at', { ascending: false }).range(0, 249),
    sb.from('sync_queue').select('*').order('created_at', { ascending: false }).range(0, 49),
    sb.from('ledgers').select('*').order('name').range(0, 499),
    sb.from('sync_state').select('*').eq('id', 'default'),
  ]);

  const seed = createSeedData();
  return {
    godowns: (godowns as DatabaseState['godowns']) || seed.godowns,
    stock_items,
    products: (products as DatabaseState['products']) || [],
    bom_items: [],
    production_orders: (production_orders as DatabaseState['production_orders']) || [],
    production_consumptions: (production_consumptions as DatabaseState['production_consumptions']) || [],
    tally_vouchers: (tally_vouchers as DatabaseState['tally_vouchers']) || [],
    sync_queue: (sync_queue as DatabaseState['sync_queue']) || [],
    ledgers: (ledgers as DatabaseState['ledgers']) || [],
    sync_state: (sync_state_rows?.[0] as DatabaseState['sync_state']) || seed.sync_state,
  };
}

export async function readDb(): Promise<DatabaseState> {
  if (!isSupabaseEnabled()) {
    return ensureLocalDb();
  }

  const sb = getSupabase();
  const [
    godowns,
    stock_items,
    products,
    bom_items,
    production_orders,
    production_consumptions,
    tally_vouchers,
    sync_queue,
    ledgers,
    { data: sync_state_rows },
  ] = await Promise.all([
    fetchAllRows<DatabaseState['godowns'][number]>(sb, 'godowns'),
    fetchAllRows<DatabaseState['stock_items'][number]>(sb, 'stock_items', 'name', true),
    fetchAllRows<DatabaseState['products'][number]>(sb, 'products', 'name', true),
    fetchAllRows<DatabaseState['bom_items'][number]>(sb, 'bom_items'),
    fetchAllRows<DatabaseState['production_orders'][number]>(sb, 'production_orders', 'created_at', false),
    fetchAllRows<DatabaseState['production_consumptions'][number]>(sb, 'production_consumptions'),
    fetchAllRows<DatabaseState['tally_vouchers'][number]>(sb, 'tally_vouchers', 'voucher_date', false),
    fetchAllRows<DatabaseState['sync_queue'][number]>(sb, 'sync_queue', 'created_at', false),
    fetchAllRows<NonNullable<DatabaseState['ledgers']>[number]>(sb, 'ledgers', 'name', true),
    sb.from('sync_state').select('*').eq('id', 'default'),
  ]);

  const seed = createSeedData();
  return {
    godowns: godowns.length ? godowns : seed.godowns,
    stock_items,
    products,
    bom_items,
    production_orders,
    production_consumptions,
    tally_vouchers,
    sync_queue,
    ledgers,
    sync_state: (sync_state_rows?.[0] as DatabaseState['sync_state']) || seed.sync_state,
  };
}

export async function writeDb(state: DatabaseState): Promise<void> {
  if (!isSupabaseEnabled()) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
    return;
  }

  const sb = getSupabase();
  // Upsert all tables in dependency order
  if (state.godowns.length) await sb.from('godowns').upsert(state.godowns, { onConflict: 'id' });
  if (state.stock_items.length) await sb.from('stock_items').upsert(state.stock_items, { onConflict: 'id' });
  if (state.products.length) await sb.from('products').upsert(state.products, { onConflict: 'id' });
  if (state.bom_items.length) await sb.from('bom_items').upsert(state.bom_items, { onConflict: 'id' });
  if (state.production_orders.length) await sb.from('production_orders').upsert(state.production_orders, { onConflict: 'id' });
  if (state.production_consumptions.length) {
    // Strip generated column 'variance' before upserting to Postgres
    const cleanConsumptions = state.production_consumptions.map(({ variance: _v, ...rest }) => rest);
    await sb.from('production_consumptions').upsert(cleanConsumptions, { onConflict: 'id' });
  }
  if (state.tally_vouchers.length) await sb.from('tally_vouchers').upsert(state.tally_vouchers, { onConflict: 'id' });
  if (state.sync_queue.length) await sb.from('sync_queue').upsert(state.sync_queue, { onConflict: 'id' });
  if (state.ledgers?.length) await sb.from('ledgers').upsert(state.ledgers, { onConflict: 'id' });
  await sb.from('sync_state').upsert(state.sync_state, { onConflict: 'id' });
}

export async function resetDemoDb(): Promise<DatabaseState> {
  const seed = createSeedData();
  if (!isSupabaseEnabled()) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }

  const sb = getSupabase();
  await sb.from('sync_queue').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await sb.from('tally_vouchers').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await sb.from('production_consumptions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await sb.from('production_orders').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await sb.from('bom_items').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await sb.from('products').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await sb.from('stock_items').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await sb.from('godowns').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await writeDb(seed);
  return seed;
}

export function verifyAgentKey(req: Request): boolean {
  const expected = process.env.AGENT_API_KEY || 'tapan-dev-secret-key';
  const provided = req.headers.get('x-agent-key');
  return provided === expected;
}
