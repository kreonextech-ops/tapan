-- Tapan Refrigeration: Production & Tally Two-Way Sync Schema (Supabase / PostgreSQL)

create extension if not exists "pgcrypto";

-- 1. Godowns (Matches Tally's 3 Godowns)
create table if not exists godowns (
  id text primary key,
  name text not null unique, -- 'Raw Material', 'Half Finished', 'Completed Product'
  role text not null check (role in ('RAW_MATERIAL', 'HALF_FINISHED', 'COMPLETED_PRODUCT')),
  tally_guid text unique,
  tally_alter_id bigint default 0,
  created_at timestamptz default now()
);

-- 2. Stock Items (Both Raw Materials and Finished Products in Tally)
create table if not exists stock_items (
  id text primary key,
  name text not null unique,
  sku text,
  item_type text not null check (item_type in ('RAW_MATERIAL', 'FINISHED_GOOD')),
  category text not null, -- e.g. 'Steel & Metal', 'Cooling & Electrical', 'Fasteners', 'Refrigerator', 'Table', 'Rack'
  unit text not null default 'Nos', -- 'Nos', 'Kg', 'Sheet', 'Ft', 'Ltr'
  raw_material_stock numeric(14,3) not null default 0,
  half_finished_stock numeric(14,3) not null default 0,
  completed_stock numeric(14,3) not null default 0,
  reorder_level numeric(14,3) not null default 5,
  tally_guid text unique,
  tally_master_id bigint,
  tally_alter_id bigint default 0,
  payload_hash text,
  updated_at timestamptz default now()
);

-- 3. Products (Models manufactured by Tapan Refrigeration)
create table if not exists products (
  id text primary key,
  name text not null unique, -- e.g. 'Single Door Refrigerator'
  category text not null, -- 'Refrigerator', 'Table', 'Rack'
  model_code text not null unique, -- e.g. 'REF-1D-400L'
  dimensions text, -- e.g. '24 x 26 x 78 in'
  finished_stock_item_id text references stock_items(id) on delete set null,
  created_at timestamptz default now()
);

-- 4. 3-Stage Bill of Materials (BOM) per Product
create table if not exists bom_items (
  id text primary key,
  product_id text not null references products(id) on delete cascade,
  stage text not null check (stage in ('STARTING', 'HALF_FINISHED', 'FINISHED')),
  stock_item_id text not null references stock_items(id) on delete restrict,
  standard_qty numeric(14,3) not null check (standard_qty > 0),
  notes text,
  unique(product_id, stage, stock_item_id)
);

-- 5. Production Orders
create table if not exists production_orders (
  id text primary key,
  order_number text not null unique, -- e.g. 'PR-2026-001'
  product_id text not null references products(id) on delete restrict,
  quantity numeric(14,3) not null default 1 check (quantity > 0),
  current_stage text not null default 'STARTING' check (current_stage in ('STARTING', 'HALF_FINISHED', 'FINISHED', 'COMPLETED')),
  status text not null default 'IN_PROGRESS' check (status in ('IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  voucher_date date not null default current_date,
  assigned_to text,
  notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 6. Stage-wise Material Consumption & Variance Tracking
create table if not exists production_consumptions (
  id text primary key,
  production_order_id text not null references production_orders(id) on delete cascade,
  stage text not null check (stage in ('STARTING', 'HALF_FINISHED', 'FINISHED')),
  stock_item_id text not null references stock_items(id) on delete restrict,
  standard_qty numeric(14,3) not null,
  actual_qty numeric(14,3) not null,
  variance numeric(14,3) generated always as (actual_qty - standard_qty) stored,
  variance_reason text,
  stage_completed boolean not null default false,
  completed_at timestamptz,
  tally_voucher_guid text
);

-- 7. Tally Vouchers Mirror (Stock Journals, Purchases, Sales synced both ways)
create table if not exists tally_vouchers (
  id text primary key,
  tally_guid text not null unique,
  tally_master_id bigint,
  tally_alter_id bigint default 0,
  voucher_type text not null, -- 'Stock Journal', 'Purchase', 'Sales', etc.
  voucher_number text,
  voucher_date date not null,
  narration text,
  origin text not null check (origin in ('WEB_APP', 'TALLY')),
  payload_hash text,
  raw_data jsonb,
  created_at timestamptz default now()
);

-- 8. Outbound Sync Queue (Web App -> Tally)
create table if not exists sync_queue (
  id text primary key,
  entity_type text not null check (entity_type in ('STOCK_ITEM', 'GODOWN', 'STOCK_JOURNAL')),
  action text not null default 'CREATE' check (action in ('CREATE', 'ALTER')),
  reference_id text,
  tally_guid text not null,
  payload jsonb not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'PROCESSING', 'DONE', 'FAILED')),
  attempts int not null default 0,
  last_error text,
  tally_response text,
  created_at timestamptz default now(),
  processed_at timestamptz
);

-- 9. Sync State & Agent Heartbeat
create table if not exists sync_state (
  id text primary key default 'default',
  company_name text not null default 'Tapan Refrigeration',
  last_master_alter_id bigint not null default 0,
  last_voucher_alter_id bigint not null default 0,
  tally_online boolean not null default false,
  agent_last_seen_at timestamptz,
  educational_mode boolean not null default true,
  educational_date date not null default '2026-04-01'
);

insert into sync_state (id) values ('default') on conflict (id) do nothing;

insert into godowns (id, name, role, tally_guid, tally_alter_id) values
  ('gd-raw', 'Raw Material', 'RAW_MATERIAL', 'tsm-gd-raw', 1),
  ('gd-half', 'Half Finished', 'HALF_FINISHED', 'tsm-gd-half', 2),
  ('gd-done', 'Completed Product', 'COMPLETED_PRODUCT', 'tsm-gd-done', 3)
on conflict (id) do nothing;

-- 10. Tally Ledgers Mirror (Customers, Suppliers, Bank, Cash, Sales/Purchase)
create table if not exists ledgers (
  id text primary key,
  name text not null unique,
  parent_group text not null,
  opening_balance numeric(14,2) not null default 0,
  closing_balance numeric(14,2) not null default 0,
  tally_guid text unique,
  tally_master_id bigint,
  tally_alter_id bigint default 0,
  updated_at timestamptz default now()
);

-- Grant full access to service_role (required for sb_secret_ API keys)
grant usage on schema public to service_role, anon, authenticated;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
