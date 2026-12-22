import crypto from 'crypto';
import { DatabaseState } from './types';

function hashObj(obj: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

export function createSeedData(): DatabaseState {
  const now = new Date().toISOString();

  const godowns: DatabaseState['godowns'] = [
    { id: 'gd-raw', name: 'Raw Material', role: 'RAW_MATERIAL', tally_guid: 'tr-gd-raw-001', tally_alter_id: 1 },
    { id: 'gd-half', name: 'Half Finished', role: 'HALF_FINISHED', tally_guid: 'tr-gd-half-002', tally_alter_id: 2 },
    { id: 'gd-done', name: 'Completed Product', role: 'COMPLETED_PRODUCT', tally_guid: 'tr-gd-done-003', tally_alter_id: 3 },
  ];

  const stock_items: DatabaseState['stock_items'] = [
    // Raw Materials
    { id: 'rm-ss-sheet', name: 'SS 304 Steel Sheet (8x4 ft)', sku: 'RM-SS-304', item_type: 'RAW_MATERIAL', category: 'Steel & Metal', unit: 'Sheet', raw_material_stock: 85, half_finished_stock: 0, completed_stock: 0, reorder_level: 20, tally_guid: 'tr-rm-001', tally_master_id: 101, tally_alter_id: 1, payload_hash: hashObj({ n: 'SS 304 Steel Sheet (8x4 ft)', s: 85 }), updated_at: now },
    { id: 'rm-ss-pipe', name: 'SS Square Pipe (1x1 inch)', sku: 'RM-PIPE-1X1', item_type: 'RAW_MATERIAL', category: 'Steel & Metal', unit: 'Ft', raw_material_stock: 620, half_finished_stock: 0, completed_stock: 0, reorder_level: 150, tally_guid: 'tr-rm-002', tally_master_id: 102, tally_alter_id: 1, payload_hash: hashObj({ n: 'SS Square Pipe (1x1 inch)', s: 620 }), updated_at: now },
    { id: 'rm-screws', name: 'SS Self-Tapping Screws', sku: 'RM-SCR-SS', item_type: 'RAW_MATERIAL', category: 'Fasteners', unit: 'Nos', raw_material_stock: 2400, half_finished_stock: 0, completed_stock: 0, reorder_level: 500, tally_guid: 'tr-rm-003', tally_master_id: 103, tally_alter_id: 1, payload_hash: hashObj({ n: 'SS Self-Tapping Screws', s: 2400 }), updated_at: now },
    { id: 'rm-compressor', name: 'Embraco Compressor 1/3 HP', sku: 'RM-COMP-13', item_type: 'RAW_MATERIAL', category: 'Cooling & Electrical', unit: 'Nos', raw_material_stock: 24, half_finished_stock: 0, completed_stock: 0, reorder_level: 8, tally_guid: 'tr-rm-004', tally_master_id: 104, tally_alter_id: 1, payload_hash: hashObj({ n: 'Embraco Compressor 1/3 HP', s: 24 }), updated_at: now },
    { id: 'rm-copper', name: 'Copper Cooling Coil Tube', sku: 'RM-CU-COIL', item_type: 'RAW_MATERIAL', category: 'Cooling & Electrical', unit: 'Ft', raw_material_stock: 480, half_finished_stock: 0, completed_stock: 0, reorder_level: 100, tally_guid: 'tr-rm-005', tally_master_id: 105, tally_alter_id: 1, payload_hash: hashObj({ n: 'Copper Cooling Coil Tube', s: 480 }), updated_at: now },
    { id: 'rm-puf', name: 'PUF Insulation Foam Kit', sku: 'RM-PUF-KIT', item_type: 'RAW_MATERIAL', category: 'Insulation', unit: 'Kg', raw_material_stock: 190, half_finished_stock: 0, completed_stock: 0, reorder_level: 40, tally_guid: 'tr-rm-006', tally_master_id: 106, tally_alter_id: 1, payload_hash: hashObj({ n: 'PUF Insulation Foam Kit', s: 190 }), updated_at: now },
    { id: 'rm-thermostat', name: 'Digital Temperature Controller', sku: 'RM-THERM-01', item_type: 'RAW_MATERIAL', category: 'Cooling & Electrical', unit: 'Nos', raw_material_stock: 32, half_finished_stock: 0, completed_stock: 0, reorder_level: 10, tally_guid: 'tr-rm-007', tally_master_id: 107, tally_alter_id: 1, payload_hash: hashObj({ n: 'Digital Temperature Controller', s: 32 }), updated_at: now },
    { id: 'rm-gasket', name: 'Magnetic Door Gasket', sku: 'RM-GASK-01', item_type: 'RAW_MATERIAL', category: 'Hardware & Seals', unit: 'Nos', raw_material_stock: 45, half_finished_stock: 0, completed_stock: 0, reorder_level: 12, tally_guid: 'tr-rm-008', tally_master_id: 108, tally_alter_id: 1, payload_hash: hashObj({ n: 'Magnetic Door Gasket', s: 45 }), updated_at: now },
    { id: 'rm-hinges', name: 'Heavy Duty SS Door Hinges', sku: 'RM-HINGE-SS', item_type: 'RAW_MATERIAL', category: 'Hardware & Seals', unit: 'Nos', raw_material_stock: 110, half_finished_stock: 0, completed_stock: 0, reorder_level: 25, tally_guid: 'tr-rm-009', tally_master_id: 109, tally_alter_id: 1, payload_hash: hashObj({ n: 'Heavy Duty SS Door Hinges', s: 110 }), updated_at: now },
    { id: 'rm-wheels', name: 'Lockable Castor Wheels (4 inch)', sku: 'RM-WHEEL-4', item_type: 'RAW_MATERIAL', category: 'Hardware & Seals', unit: 'Nos', raw_material_stock: 96, half_finished_stock: 0, completed_stock: 0, reorder_level: 24, tally_guid: 'tr-rm-010', tally_master_id: 110, tally_alter_id: 1, payload_hash: hashObj({ n: 'Lockable Castor Wheels (4 inch)', s: 96 }), updated_at: now },

    // Finished Goods
    { id: 'fg-ref-1d', name: 'Single Door Refrigerator (400L)', sku: 'FG-REF-1D', item_type: 'FINISHED_GOOD', category: 'Refrigerator', unit: 'Nos', raw_material_stock: 0, half_finished_stock: 1, completed_stock: 3, reorder_level: 2, tally_guid: 'tr-fg-001', tally_master_id: 201, tally_alter_id: 1, payload_hash: hashObj({ n: 'Single Door Refrigerator (400L)', s: 3 }), updated_at: now },
    { id: 'fg-ref-2d', name: 'Double Door Refrigerator (800L)', sku: 'FG-REF-2D', item_type: 'FINISHED_GOOD', category: 'Refrigerator', unit: 'Nos', raw_material_stock: 0, half_finished_stock: 1, completed_stock: 2, reorder_level: 1, tally_guid: 'tr-fg-002', tally_master_id: 202, tally_alter_id: 1, payload_hash: hashObj({ n: 'Double Door Refrigerator (800L)', s: 2 }), updated_at: now },
    { id: 'fg-ref-4d', name: 'Four Door Refrigerator (1400L)', sku: 'FG-REF-4D', item_type: 'FINISHED_GOOD', category: 'Refrigerator', unit: 'Nos', raw_material_stock: 0, half_finished_stock: 0, completed_stock: 1, reorder_level: 1, tally_guid: 'tr-fg-003', tally_master_id: 203, tally_alter_id: 1, payload_hash: hashObj({ n: 'Four Door Refrigerator (1400L)', s: 1 }), updated_at: now },
    { id: 'fg-tbl-4ft', name: 'SS Cafe Work Table (4 ft)', sku: 'FG-TBL-4FT', item_type: 'FINISHED_GOOD', category: 'Table', unit: 'Nos', raw_material_stock: 0, half_finished_stock: 0, completed_stock: 5, reorder_level: 2, tally_guid: 'tr-fg-004', tally_master_id: 204, tally_alter_id: 1, payload_hash: hashObj({ n: 'SS Cafe Work Table (4 ft)', s: 5 }), updated_at: now },
    { id: 'fg-tbl-6ft', name: 'SS Cafe Work Table (6 ft)', sku: 'FG-TBL-6FT', item_type: 'FINISHED_GOOD', category: 'Table', unit: 'Nos', raw_material_stock: 0, half_finished_stock: 0, completed_stock: 2, reorder_level: 2, tally_guid: 'tr-fg-005', tally_master_id: 205, tally_alter_id: 1, payload_hash: hashObj({ n: 'SS Cafe Work Table (6 ft)', s: 2 }), updated_at: now },
    { id: 'fg-rack-4t', name: '4-Tier SS Storage Rack (4 ft)', sku: 'FG-RCK-4T', item_type: 'FINISHED_GOOD', category: 'Rack', unit: 'Nos', raw_material_stock: 0, half_finished_stock: 0, completed_stock: 4, reorder_level: 2, tally_guid: 'tr-fg-006', tally_master_id: 206, tally_alter_id: 1, payload_hash: hashObj({ n: '4-Tier SS Storage Rack (4 ft)', s: 4 }), updated_at: now },
  ];

  const products: DatabaseState['products'] = [
    { id: 'prod-ref-1d', name: 'Single Door Refrigerator (400L)', category: 'Refrigerator', model_code: 'REF-1D-400L', dimensions: '24 x 26 x 78 in', finished_stock_item_id: 'fg-ref-1d' },
    { id: 'prod-ref-2d', name: 'Double Door Refrigerator (800L)', category: 'Refrigerator', model_code: 'REF-2D-800L', dimensions: '48 x 28 x 78 in', finished_stock_item_id: 'fg-ref-2d' },
    { id: 'prod-ref-4d', name: 'Four Door Refrigerator (1400L)', category: 'Refrigerator', model_code: 'REF-4D-1400L', dimensions: '54 x 32 x 80 in', finished_stock_item_id: 'fg-ref-4d' },
    { id: 'prod-tbl-4ft', name: 'SS Cafe Work Table (4 ft)', category: 'Table', model_code: 'TBL-SS-4FT', dimensions: '48 x 24 x 34 in', finished_stock_item_id: 'fg-tbl-4ft' },
    { id: 'prod-tbl-6ft', name: 'SS Cafe Work Table (6 ft)', category: 'Table', model_code: 'TBL-SS-6FT', dimensions: '72 x 28 x 34 in', finished_stock_item_id: 'fg-tbl-6ft' },
    { id: 'prod-rack-4t', name: '4-Tier SS Storage Rack (4 ft)', category: 'Rack', model_code: 'RCK-4T-4FT', dimensions: '48 x 18 x 72 in', finished_stock_item_id: 'fg-rack-4t' },
  ];

  const bom_items: DatabaseState['bom_items'] = [
    // Single Door Refrigerator (400L)
    { id: 'bom-1', product_id: 'prod-ref-1d', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 3, notes: 'Outer & inner cabinet body cutting/bending' },
    { id: 'bom-2', product_id: 'prod-ref-1d', stage: 'STARTING', stock_item_id: 'rm-ss-pipe', standard_qty: 20, notes: 'Base frame welding' },
    { id: 'bom-3', product_id: 'prod-ref-1d', stage: 'STARTING', stock_item_id: 'rm-screws', standard_qty: 40, notes: 'Frame fastening' },
    { id: 'bom-4', product_id: 'prod-ref-1d', stage: 'HALF_FINISHED', stock_item_id: 'rm-puf', standard_qty: 12, notes: 'Cabinet insulation foaming' },
    { id: 'bom-5', product_id: 'prod-ref-1d', stage: 'HALF_FINISHED', stock_item_id: 'rm-compressor', standard_qty: 1, notes: 'Cooling unit mounting' },
    { id: 'bom-6', product_id: 'prod-ref-1d', stage: 'HALF_FINISHED', stock_item_id: 'rm-copper', standard_qty: 25, notes: 'Evaporator & condenser piping' },
    { id: 'bom-7', product_id: 'prod-ref-1d', stage: 'FINISHED', stock_item_id: 'rm-thermostat', standard_qty: 1, notes: 'Digital controller & wiring' },
    { id: 'bom-8', product_id: 'prod-ref-1d', stage: 'FINISHED', stock_item_id: 'rm-gasket', standard_qty: 1, notes: 'Door magnetic seal' },
    { id: 'bom-9', product_id: 'prod-ref-1d', stage: 'FINISHED', stock_item_id: 'rm-hinges', standard_qty: 2, notes: 'Door assembly' },
    { id: 'bom-10', product_id: 'prod-ref-1d', stage: 'FINISHED', stock_item_id: 'rm-wheels', standard_qty: 4, notes: 'Bottom castor fitting & QC' },

    // Double Door Refrigerator (800L)
    { id: 'bom-11', product_id: 'prod-ref-2d', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 5, notes: 'Double cabinet sheet cutting' },
    { id: 'bom-12', product_id: 'prod-ref-2d', stage: 'STARTING', stock_item_id: 'rm-ss-pipe', standard_qty: 34, notes: 'Heavy base frame' },
    { id: 'bom-13', product_id: 'prod-ref-2d', stage: 'STARTING', stock_item_id: 'rm-screws', standard_qty: 70, notes: 'Cabinet assembly screws' },
    { id: 'bom-14', product_id: 'prod-ref-2d', stage: 'HALF_FINISHED', stock_item_id: 'rm-puf', standard_qty: 22, notes: 'Double chamber PUF foaming' },
    { id: 'bom-15', product_id: 'prod-ref-2d', stage: 'HALF_FINISHED', stock_item_id: 'rm-compressor', standard_qty: 1, notes: 'Heavy duty compressor' },
    { id: 'bom-16', product_id: 'prod-ref-2d', stage: 'HALF_FINISHED', stock_item_id: 'rm-copper', standard_qty: 40, notes: 'Dual coil copper tubing' },
    { id: 'bom-17', product_id: 'prod-ref-2d', stage: 'FINISHED', stock_item_id: 'rm-thermostat', standard_qty: 1, notes: 'Digital controller' },
    { id: 'bom-18', product_id: 'prod-ref-2d', stage: 'FINISHED', stock_item_id: 'rm-gasket', standard_qty: 2, notes: 'Two door gaskets' },
    { id: 'bom-19', product_id: 'prod-ref-2d', stage: 'FINISHED', stock_item_id: 'rm-hinges', standard_qty: 4, notes: 'Door hinges' },
    { id: 'bom-20', product_id: 'prod-ref-2d', stage: 'FINISHED', stock_item_id: 'rm-wheels', standard_qty: 4, notes: 'Castor wheels' },

    // Four Door Refrigerator (1400L)
    { id: 'bom-21', product_id: 'prod-ref-4d', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 7, notes: '4-door full SS body' },
    { id: 'bom-22', product_id: 'prod-ref-4d', stage: 'STARTING', stock_item_id: 'rm-ss-pipe', standard_qty: 45, notes: 'Reinforced frame' },
    { id: 'bom-23', product_id: 'prod-ref-4d', stage: 'HALF_FINISHED', stock_item_id: 'rm-puf', standard_qty: 30, notes: 'PUF insulation' },
    { id: 'bom-24', product_id: 'prod-ref-4d', stage: 'HALF_FINISHED', stock_item_id: 'rm-compressor', standard_qty: 2, notes: 'Dual compressor setup' },
    { id: 'bom-25', product_id: 'prod-ref-4d', stage: 'HALF_FINISHED', stock_item_id: 'rm-copper', standard_qty: 55, notes: 'Copper piping' },
    { id: 'bom-26', product_id: 'prod-ref-4d', stage: 'FINISHED', stock_item_id: 'rm-thermostat', standard_qty: 2, notes: 'Dual zone controllers' },
    { id: 'bom-27', product_id: 'prod-ref-4d', stage: 'FINISHED', stock_item_id: 'rm-gasket', standard_qty: 4, notes: '4 door gaskets' },
    { id: 'bom-28', product_id: 'prod-ref-4d', stage: 'FINISHED', stock_item_id: 'rm-hinges', standard_qty: 8, notes: '8 heavy hinges' },
    { id: 'bom-29', product_id: 'prod-ref-4d', stage: 'FINISHED', stock_item_id: 'rm-wheels', standard_qty: 6, notes: '6 heavy castor wheels' },

    // SS Cafe Work Table (4 ft)
    { id: 'bom-30', product_id: 'prod-tbl-4ft', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 1.5, notes: 'Top & undershelf cutting' },
    { id: 'bom-31', product_id: 'prod-tbl-4ft', stage: 'HALF_FINISHED', stock_item_id: 'rm-ss-pipe', standard_qty: 16, notes: 'Legs & cross bracing' },
    { id: 'bom-32', product_id: 'prod-tbl-4ft', stage: 'FINISHED', stock_item_id: 'rm-screws', standard_qty: 24, notes: 'Polishing & bullet feet/screws' },

    // SS Cafe Work Table (6 ft)
    { id: 'bom-33', product_id: 'prod-tbl-6ft', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 2, notes: '6ft top & undershelf' },
    { id: 'bom-34', product_id: 'prod-tbl-6ft', stage: 'HALF_FINISHED', stock_item_id: 'rm-ss-pipe', standard_qty: 24, notes: '6-leg frame welding' },
    { id: 'bom-35', product_id: 'prod-tbl-6ft', stage: 'FINISHED', stock_item_id: 'rm-screws', standard_qty: 32, notes: 'Final buffing & assembly' },

    // 4-Tier SS Storage Rack (4 ft)
    { id: 'bom-36', product_id: 'prod-rack-4t', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 2.5, notes: '4 shelf trays' },
    { id: 'bom-37', product_id: 'prod-rack-4t', stage: 'HALF_FINISHED', stock_item_id: 'rm-ss-pipe', standard_qty: 28, notes: '4 vertical uprights' },
    { id: 'bom-38', product_id: 'prod-rack-4t', stage: 'FINISHED', stock_item_id: 'rm-screws', standard_qty: 48, notes: 'Nut-bolt assembly & finishing' },
  ];

  // Seed 2 realistic active production orders (one in HALF_FINISHED with an extra screw variance, one in STARTING)
  const production_orders: DatabaseState['production_orders'] = [
    {
      id: 'po-demo-1',
      order_number: 'PR-2026-001',
      product_id: 'prod-ref-1d',
      quantity: 1,
      current_stage: 'HALF_FINISHED',
      status: 'IN_PROGRESS',
      voucher_date: '2026-04-01',
      assigned_to: 'Ramesh (Workshop)',
      notes: 'Cafe Aroma order - Single Door',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'po-demo-2',
      order_number: 'PR-2026-002',
      product_id: 'prod-ref-2d',
      quantity: 1,
      current_stage: 'STARTING',
      status: 'IN_PROGRESS',
      voucher_date: '2026-04-01',
      assigned_to: 'Suresh (Welding)',
      notes: 'Showroom stock replenishment',
      created_at: now,
      updated_at: now,
    },
  ];

  const production_consumptions: DatabaseState['production_consumptions'] = [
    // Order 1: Stage 1 already completed with +5 extra screws variance!
    { id: 'pc-1', production_order_id: 'po-demo-1', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 3, actual_qty: 3, variance: 0, variance_reason: null, stage_completed: true, completed_at: now, tally_voucher_guid: 'sj-demo-001' },
    { id: 'pc-2', production_order_id: 'po-demo-1', stage: 'STARTING', stock_item_id: 'rm-ss-pipe', standard_qty: 20, actual_qty: 22, variance: 2, variance_reason: 'Extra bracing for uneven floor frame', stage_completed: true, completed_at: now, tally_voucher_guid: 'sj-demo-001' },
    { id: 'pc-3', production_order_id: 'po-demo-1', stage: 'STARTING', stock_item_id: 'rm-screws', standard_qty: 40, actual_qty: 45, variance: 5, variance_reason: '5 screws stripped during assembly', stage_completed: true, completed_at: now, tally_voucher_guid: 'sj-demo-001' },
    // Order 1: Stage 2 pending
    { id: 'pc-4', production_order_id: 'po-demo-1', stage: 'HALF_FINISHED', stock_item_id: 'rm-puf', standard_qty: 12, actual_qty: 12, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-5', production_order_id: 'po-demo-1', stage: 'HALF_FINISHED', stock_item_id: 'rm-compressor', standard_qty: 1, actual_qty: 1, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-6', production_order_id: 'po-demo-1', stage: 'HALF_FINISHED', stock_item_id: 'rm-copper', standard_qty: 25, actual_qty: 25, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    // Order 1: Stage 3 pending
    { id: 'pc-7', production_order_id: 'po-demo-1', stage: 'FINISHED', stock_item_id: 'rm-thermostat', standard_qty: 1, actual_qty: 1, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-8', production_order_id: 'po-demo-1', stage: 'FINISHED', stock_item_id: 'rm-gasket', standard_qty: 1, actual_qty: 1, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-9', production_order_id: 'po-demo-1', stage: 'FINISHED', stock_item_id: 'rm-hinges', standard_qty: 2, actual_qty: 2, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-10', production_order_id: 'po-demo-1', stage: 'FINISHED', stock_item_id: 'rm-wheels', standard_qty: 4, actual_qty: 4, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },

    // Order 2: All 3 stages pending
    { id: 'pc-11', production_order_id: 'po-demo-2', stage: 'STARTING', stock_item_id: 'rm-ss-sheet', standard_qty: 5, actual_qty: 5, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-12', production_order_id: 'po-demo-2', stage: 'STARTING', stock_item_id: 'rm-ss-pipe', standard_qty: 34, actual_qty: 34, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-13', production_order_id: 'po-demo-2', stage: 'STARTING', stock_item_id: 'rm-screws', standard_qty: 70, actual_qty: 70, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-14', production_order_id: 'po-demo-2', stage: 'HALF_FINISHED', stock_item_id: 'rm-puf', standard_qty: 22, actual_qty: 22, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-15', production_order_id: 'po-demo-2', stage: 'HALF_FINISHED', stock_item_id: 'rm-compressor', standard_qty: 1, actual_qty: 1, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-16', production_order_id: 'po-demo-2', stage: 'HALF_FINISHED', stock_item_id: 'rm-copper', standard_qty: 40, actual_qty: 40, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-17', production_order_id: 'po-demo-2', stage: 'FINISHED', stock_item_id: 'rm-thermostat', standard_qty: 1, actual_qty: 1, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-18', production_order_id: 'po-demo-2', stage: 'FINISHED', stock_item_id: 'rm-gasket', standard_qty: 2, actual_qty: 2, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-19', production_order_id: 'po-demo-2', stage: 'FINISHED', stock_item_id: 'rm-hinges', standard_qty: 4, actual_qty: 4, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
    { id: 'pc-20', production_order_id: 'po-demo-2', stage: 'FINISHED', stock_item_id: 'rm-wheels', standard_qty: 4, actual_qty: 4, variance: 0, variance_reason: null, stage_completed: false, completed_at: null, tally_voucher_guid: null },
  ];

  const tally_vouchers: DatabaseState['tally_vouchers'] = [
    {
      id: 'tv-demo-1',
      tally_guid: 'sj-demo-001',
      tally_master_id: 501,
      tally_alter_id: 10,
      voucher_type: 'Stock Journal',
      voucher_number: 'SJ-001',
      voucher_date: '2026-04-01',
      narration: 'PR-2026-001 | Stage 1 (STARTING) | Single Door Refrigerator (400L) | Variance: +2 Ft Pipe, +5 Nos Screws',
      origin: 'WEB_APP',
      payload_hash: 'demo-sj-001',
      raw_data: null,
      created_at: now,
    },
  ];

  const sync_queue: DatabaseState['sync_queue'] = [];

  const sync_state: DatabaseState['sync_state'] = {
    id: 'default',
    company_name: 'Tapan Refrigeration',
    last_master_alter_id: 0,
    last_voucher_alter_id: 0,
    tally_online: false,
    agent_last_seen_at: null,
    educational_mode: true,
    educational_date: '2026-04-01',
  };

  return {
    godowns,
    stock_items,
    products,
    bom_items,
    production_orders,
    production_consumptions,
    tally_vouchers,
    sync_queue,
    sync_state,
  };
}
