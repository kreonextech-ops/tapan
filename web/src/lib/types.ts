export type Stage = 'STARTING' | 'HALF_FINISHED' | 'FINISHED';
export type OrderStage = Stage | 'COMPLETED';
export type OrderStatus = 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface Godown {
  id: string;
  name: string;
  role: 'RAW_MATERIAL' | 'HALF_FINISHED' | 'COMPLETED_PRODUCT';
  tally_guid: string | null;
  tally_alter_id: number;
}

export interface StockItem {
  id: string;
  name: string;
  sku: string | null;
  item_type: 'RAW_MATERIAL' | 'FINISHED_GOOD';
  category: string;
  unit: string;
  raw_material_stock: number;
  half_finished_stock: number;
  completed_stock: number;
  reorder_level: number;
  tally_guid: string | null;
  tally_master_id: number | null;
  tally_alter_id: number;
  payload_hash: string | null;
  updated_at: string;
}

export interface Product {
  id: string;
  name: string;
  category: 'Refrigerator' | 'Table' | 'Rack';
  model_code: string;
  dimensions: string | null;
  finished_stock_item_id: string | null;
}

export interface BomItem {
  id: string;
  product_id: string;
  stage: Stage;
  stock_item_id: string;
  standard_qty: number;
  notes: string | null;
}

export interface ProductionOrder {
  id: string;
  order_number: string;
  product_id: string;
  quantity: number;
  current_stage: OrderStage;
  status: OrderStatus;
  voucher_date: string;
  assigned_to: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductionConsumption {
  id: string;
  production_order_id: string;
  stage: Stage;
  stock_item_id: string;
  standard_qty: number;
  actual_qty: number;
  variance: number;
  variance_reason: string | null;
  stage_completed: boolean;
  completed_at: string | null;
  tally_voucher_guid: string | null;
}

export interface TallyVoucher {
  id: string;
  tally_guid: string;
  tally_master_id: number | null;
  tally_alter_id: number;
  voucher_type: string;
  voucher_number: string | null;
  voucher_date: string;
  narration: string | null;
  origin: 'WEB_APP' | 'TALLY';
  payload_hash: string | null;
  raw_data: Record<string, unknown> | null;
  created_at: string;
}

export interface SyncQueueJob {
  id: string;
  entity_type: 'STOCK_ITEM' | 'GODOWN' | 'STOCK_JOURNAL';
  action: 'CREATE' | 'ALTER';
  reference_id: string | null;
  tally_guid: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
  attempts: number;
  last_error: string | null;
  tally_response: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface SyncState {
  id: string;
  company_name: string;
  last_master_alter_id: number;
  last_voucher_alter_id: number;
  tally_online: boolean;
  agent_last_seen_at: string | null;
  educational_mode: boolean;
  educational_date: string;
}

export interface Ledger {
  id: string;
  name: string;
  parent_group: string;
  opening_balance: number;
  closing_balance: number;
  tally_guid: string | null;
  tally_master_id: number | null;
  tally_alter_id: number;
  updated_at: string;
}

export interface DatabaseState {
  godowns: Godown[];
  stock_items: StockItem[];
  products: Product[];
  bom_items: BomItem[];
  production_orders: ProductionOrder[];
  production_consumptions: ProductionConsumption[];
  tally_vouchers: TallyVoucher[];
  sync_queue: SyncQueueJob[];
  sync_state: SyncState;
  ledgers?: Ledger[];
}
