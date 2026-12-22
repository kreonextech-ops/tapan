import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSupabaseEnabled, readDb, writeDb } from '@/lib/db';
import { OrderStage, Stage, SyncQueueJob, TallyVoucher } from '@/lib/types';

interface CompleteStageItemInput {
  id: string;
  actual_qty: number;
  variance_reason?: string;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const itemsInput: CompleteStageItemInput[] = Array.isArray(body.items) ? body.items : [];
    const now = new Date().toISOString();

    if (isSupabaseEnabled()) {
      const sb = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false } }
      );

      const { data: order } = await sb.from('production_orders').select('*').eq('id', id).maybeSingle();
      if (!order) return NextResponse.json({ error: 'Production order not found' }, { status: 404 });
      if (order.status === 'COMPLETED' || order.current_stage === 'COMPLETED') {
        return NextResponse.json({ error: 'Order is already completed' }, { status: 400 });
      }
      const currentStage = order.current_stage as Stage;
      if (body.expected_stage && body.expected_stage !== currentStage) {
        return NextResponse.json({ error: 'Stage was already completed' }, { status: 409 });
      }

      const [{ data: product }, { data: stageConsumptions }, { data: syncState }, { count: vchCount }] = await Promise.all([
        sb.from('products').select('*').eq('id', order.product_id).single(),
        sb.from('production_consumptions').select('*').eq('production_order_id', order.id).eq('stage', currentStage),
        sb.from('sync_state').select('*').eq('id', 'default').maybeSingle(),
        sb.from('tally_vouchers').select('*', { count: 'exact', head: true }),
      ]);
      if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

      const itemIds = Array.from(
        new Set([
          ...(stageConsumptions || []).map((c) => c.stock_item_id),
          ...(product.finished_stock_item_id ? [product.finished_stock_item_id] : []),
        ])
      );
      const { data: involvedStock } = itemIds.length
        ? await sb.from('stock_items').select('*').in('id', itemIds)
        : { data: [] };
      const stockMap = new Map((involvedStock || []).map((s) => [s.id, s]));

      const tallyGuid = `sj-${order.order_number.toLowerCase()}-${currentStage.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}`;
      const outEntries: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }> = [];
      const varianceNotes: string[] = [];

      for (const c of stageConsumptions || []) {
        const override = itemsInput.find((i) => i.id === c.id);
        const actualQty = override !== undefined ? Number(override.actual_qty) : Number(c.actual_qty);
        const variance = Number((actualQty - Number(c.standard_qty)).toFixed(3));

        await sb
          .from('production_consumptions')
          .update({
            actual_qty: actualQty,
            variance_reason: override?.variance_reason || c.variance_reason || null,
            stage_completed: true,
            completed_at: now,
            tally_voucher_guid: tallyGuid,
          })
          .eq('id', c.id);

        const stockItem = stockMap.get(c.stock_item_id);
        if (stockItem) {
          const newRaw = Number((Number(stockItem.raw_material_stock) - actualQty).toFixed(3));
          stockItem.raw_material_stock = newRaw;
          await sb
            .from('stock_items')
            .update({ raw_material_stock: newRaw, updated_at: now })
            .eq('id', stockItem.id);

          if (actualQty > 0) {
            outEntries.push({
              stockItemName: stockItem.name,
              godownName: 'Raw Material',
              qty: actualQty,
              unit: stockItem.unit,
            });
          }
          if (variance !== 0) {
            varianceNotes.push(`${variance > 0 ? `+${variance}` : variance} ${stockItem.unit} ${stockItem.name}`);
          }
        }
      }

      const finishedItem = product.finished_stock_item_id ? stockMap.get(product.finished_stock_item_id) : null;
      const inEntries: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }> = [];
      let nextStage: OrderStage = 'HALF_FINISHED';
      let nextStatus = order.status;

      if (currentStage === 'STARTING') {
        nextStage = 'HALF_FINISHED';
        if (finishedItem) {
          const newHalf = Number((Number(finishedItem.half_finished_stock) + Number(order.quantity)).toFixed(3));
          await sb.from('stock_items').update({ half_finished_stock: newHalf, updated_at: now }).eq('id', finishedItem.id);
          inEntries.push({ stockItemName: finishedItem.name, godownName: 'Half Finished', qty: Number(order.quantity), unit: finishedItem.unit });
        }
      } else if (currentStage === 'HALF_FINISHED') {
        nextStage = 'FINISHED';
      } else if (currentStage === 'FINISHED') {
        nextStage = 'COMPLETED';
        nextStatus = 'COMPLETED';
        if (finishedItem) {
          const newHalf = Math.max(0, Number((Number(finishedItem.half_finished_stock) - Number(order.quantity)).toFixed(3)));
          const newDone = Number((Number(finishedItem.completed_stock) + Number(order.quantity)).toFixed(3));
          await sb.from('stock_items').update({ half_finished_stock: newHalf, completed_stock: newDone, updated_at: now }).eq('id', finishedItem.id);
          outEntries.push({ stockItemName: finishedItem.name, godownName: 'Half Finished', qty: Number(order.quantity), unit: finishedItem.unit });
          inEntries.push({ stockItemName: finishedItem.name, godownName: 'Completed Product', qty: Number(order.quantity), unit: finishedItem.unit });
        }
      }

      const { data: updatedOrder } = await sb
        .from('production_orders')
        .update({ current_stage: nextStage, status: nextStatus, updated_at: now })
        .eq('id', order.id)
        .select()
        .single();

      const voucherNumber = `SJ-${String((vchCount || 0) + 1).padStart(3, '0')}`;
      const narration = `${order.order_number} | Stage: ${currentStage} | ${product.name} (x${order.quantity})${
        varianceNotes.length ? ` | Variance: ${varianceNotes.join(', ')}` : ' | Exact BOM'
      }`;
      const voucherDate = syncState?.educational_mode ? syncState.educational_date : order.voucher_date;

      const newVoucher: TallyVoucher = {
        id: `tv-${crypto.randomUUID().slice(0, 8)}`,
        tally_guid: tallyGuid,
        tally_master_id: null,
        tally_alter_id: 0,
        voucher_type: 'Stock Journal',
        voucher_number: voucherNumber,
        voucher_date: voucherDate,
        narration,
        origin: 'WEB_APP',
        payload_hash: crypto.createHash('sha256').update(narration + tallyGuid).digest('hex').slice(0, 16),
        raw_data: { outEntries, inEntries },
        created_at: now,
      };

      const syncJob: SyncQueueJob = {
        id: `job-${crypto.randomUUID().slice(0, 8)}`,
        entity_type: 'STOCK_JOURNAL',
        action: 'CREATE',
        reference_id: order.id,
        tally_guid: tallyGuid,
        payload: { tallyGuid, voucherDate, voucherNumber, narration, outEntries, inEntries },
        status: 'PENDING',
        attempts: 0,
        last_error: null,
        tally_response: null,
        created_at: now,
        processed_at: null,
      };

      await Promise.all([
        sb.from('tally_vouchers').insert(newVoucher),
        sb.from('sync_queue').insert(syncJob),
      ]);

      return NextResponse.json({ ok: true, order: updatedOrder, voucher: newVoucher, syncJob });
    }

    // Local JSON DB fallback
    const db = await readDb();
    const order = db.production_orders.find((o) => o.id === id);
    if (!order) {
      return NextResponse.json({ error: 'Production order not found' }, { status: 404 });
    }
    if (order.status === 'COMPLETED' || order.current_stage === 'COMPLETED') {
      return NextResponse.json({ error: 'Order is already completed' }, { status: 400 });
    }

    const currentStage = order.current_stage as Stage;
    if (body.expected_stage && body.expected_stage !== currentStage) {
      return NextResponse.json({ error: 'Stage was already completed' }, { status: 409 });
    }
    const product = db.products.find((p) => p.id === order.product_id);
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const stageConsumptions = db.production_consumptions.filter(
      (c) => c.production_order_id === order.id && c.stage === currentStage
    );

    const tallyGuid = `sj-${order.order_number.toLowerCase()}-${currentStage.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}`;
    const outEntries: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }> = [];
    const varianceNotes: string[] = [];

    for (const consumption of stageConsumptions) {
      const override = itemsInput.find((i) => i.id === consumption.id);
      const actualQty = override !== undefined ? Number(override.actual_qty) : consumption.actual_qty;
      const variance = Number((actualQty - consumption.standard_qty).toFixed(3));

      consumption.actual_qty = actualQty;
      consumption.variance = variance;
      consumption.variance_reason = override?.variance_reason || consumption.variance_reason || null;
      consumption.stage_completed = true;
      consumption.completed_at = now;
      consumption.tally_voucher_guid = tallyGuid;

      const stockItem = db.stock_items.find((s) => s.id === consumption.stock_item_id);
      if (stockItem) {
        stockItem.raw_material_stock = Number((stockItem.raw_material_stock - actualQty).toFixed(3));
        stockItem.updated_at = now;

        if (actualQty > 0) {
          outEntries.push({
            stockItemName: stockItem.name,
            godownName: 'Raw Material',
            qty: actualQty,
            unit: stockItem.unit,
          });
        }
        if (variance !== 0) {
          const sign = variance > 0 ? `+${variance}` : `${variance}`;
          varianceNotes.push(`${sign} ${stockItem.unit} ${stockItem.name}`);
        }
      }
    }

    const finishedItem = db.stock_items.find((s) => s.id === product.finished_stock_item_id);
    const inEntries: Array<{ stockItemName: string; godownName: string; qty: number; unit: string }> = [];

    let nextStage: OrderStage = 'HALF_FINISHED';
    if (currentStage === 'STARTING') {
      nextStage = 'HALF_FINISHED';
      if (finishedItem) {
        finishedItem.half_finished_stock = Number((finishedItem.half_finished_stock + order.quantity).toFixed(3));
        finishedItem.updated_at = now;
        inEntries.push({
          stockItemName: finishedItem.name,
          godownName: 'Half Finished',
          qty: order.quantity,
          unit: finishedItem.unit,
        });
      }
    } else if (currentStage === 'HALF_FINISHED') {
      nextStage = 'FINISHED';
    } else if (currentStage === 'FINISHED') {
      nextStage = 'COMPLETED';
      order.status = 'COMPLETED';
      if (finishedItem) {
        finishedItem.half_finished_stock = Math.max(0, Number((finishedItem.half_finished_stock - order.quantity).toFixed(3)));
        finishedItem.completed_stock = Number((finishedItem.completed_stock + order.quantity).toFixed(3));
        finishedItem.updated_at = now;
        outEntries.push({
          stockItemName: finishedItem.name,
          godownName: 'Half Finished',
          qty: order.quantity,
          unit: finishedItem.unit,
        });
        inEntries.push({
          stockItemName: finishedItem.name,
          godownName: 'Completed Product',
          qty: order.quantity,
          unit: finishedItem.unit,
        });
      }
    }

    order.current_stage = nextStage;
    order.updated_at = now;

    const voucherNumber = `SJ-${String(db.tally_vouchers.length + 1).padStart(3, '0')}`;
    const narration = `${order.order_number} | Stage: ${currentStage} | ${product.name} (x${order.quantity})${
      varianceNotes.length ? ` | Variance: ${varianceNotes.join(', ')}` : ' | Exact BOM'
    }`;

    const voucherDate = db.sync_state.educational_mode
      ? db.sync_state.educational_date
      : order.voucher_date;

    const newVoucher: TallyVoucher = {
      id: `tv-${crypto.randomUUID().slice(0, 8)}`,
      tally_guid: tallyGuid,
      tally_master_id: null,
      tally_alter_id: 0,
      voucher_type: 'Stock Journal',
      voucher_number: voucherNumber,
      voucher_date: voucherDate,
      narration,
      origin: 'WEB_APP',
      payload_hash: crypto.createHash('sha256').update(narration + tallyGuid).digest('hex').slice(0, 16),
      raw_data: { outEntries, inEntries },
      created_at: now,
    };

    const syncJob: SyncQueueJob = {
      id: `job-${crypto.randomUUID().slice(0, 8)}`,
      entity_type: 'STOCK_JOURNAL',
      action: 'CREATE',
      reference_id: order.id,
      tally_guid: tallyGuid,
      payload: {
        tallyGuid,
        voucherDate,
        voucherNumber,
        narration,
        outEntries,
        inEntries,
      },
      status: 'PENDING',
      attempts: 0,
      last_error: null,
      tally_response: null,
      created_at: now,
      processed_at: null,
    };

    db.tally_vouchers.unshift(newVoucher);
    db.sync_queue.unshift(syncJob);
    await writeDb(db);

    return NextResponse.json({
      ok: true,
      order,
      voucher: newVoucher,
      syncJob,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to complete stage' },
      { status: 500 }
    );
  }
}
