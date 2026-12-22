import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { readDb, writeDb } from '@/lib/db';
import { ProductionConsumption, ProductionOrder } from '@/lib/types';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { product_id, quantity = 1, assigned_to = 'Workshop Team', notes = '', voucher_date } = body;

    if (!product_id || Number(quantity) <= 0) {
      return NextResponse.json({ error: 'Valid product_id and quantity > 0 are required' }, { status: 400 });
    }

    const db = await readDb();
    let product = db.products.find((p) => p.id === product_id || p.finished_stock_item_id === product_id);
    if (!product) {
      const stockItem = db.stock_items.find((s) => s.id === product_id);
      if (!stockItem) {
        return NextResponse.json({ error: 'Product not found' }, { status: 404 });
      }
      product = {
        id: `prod-${crypto.createHash('md5').update(stockItem.name).digest('hex').slice(0, 8)}`,
        name: stockItem.name,
        category: 'Refrigerator',
        model_code: `TSM-${stockItem.id.slice(0, 8).toUpperCase()}`,
        dimensions: null,
        finished_stock_item_id: stockItem.id,
      };
      db.products.push(product);
    }

    const qty = Number(quantity);
    const orderNum = `PR-2026-${String(db.production_orders.length + 1).padStart(3, '0')}`;
    const orderId = `po-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const effectiveDate =
      voucher_date ||
      (db.sync_state.educational_mode
        ? db.sync_state.educational_date
        : now.slice(0, 10));

    const newOrder: ProductionOrder = {
      id: orderId,
      order_number: orderNum,
      product_id: product.id,
      quantity: qty,
      current_stage: 'STARTING',
      status: 'IN_PROGRESS',
      voucher_date: effectiveDate,
      assigned_to: assigned_to || null,
      notes: notes || null,
      created_at: now,
      updated_at: now,
    };

    const productBom = db.bom_items.filter((b) => b.product_id === product.id);
    const newConsumptions: ProductionConsumption[] = productBom.map((b) => {
      const std = Number((b.standard_qty * qty).toFixed(3));
      return {
        id: `pc-${crypto.randomUUID().slice(0, 8)}`,
        production_order_id: orderId,
        stage: b.stage,
        stock_item_id: b.stock_item_id,
        standard_qty: std,
        actual_qty: std,
        variance: 0,
        variance_reason: null,
        stage_completed: false,
        completed_at: null,
        tally_voucher_guid: null,
      };
    });

    db.production_orders.unshift(newOrder);
    db.production_consumptions.push(...newConsumptions);
    await writeDb(db);

    return NextResponse.json({ ok: true, order: newOrder, consumptions: newConsumptions });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create production order' },
      { status: 500 }
    );
  }
}
