import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { readDb, writeDb } from '@/lib/db';
import { SyncQueueJob, TallyVoucher } from '@/lib/types';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { stock_item_id, delta_qty, godown = 'Raw Material', narration = 'Manual Stock Adjustment from Web App' } = body;

    if (!stock_item_id || delta_qty === undefined || Number(delta_qty) === 0) {
      return NextResponse.json({ error: 'stock_item_id and non-zero delta_qty required' }, { status: 400 });
    }

    const db = await readDb();
    const item = db.stock_items.find((s) => s.id === stock_item_id);
    if (!item) {
      return NextResponse.json({ error: 'Stock item not found' }, { status: 404 });
    }

    const delta = Number(delta_qty);
    const now = new Date().toISOString();

    if (godown === 'Raw Material') {
      item.raw_material_stock = Number((item.raw_material_stock + delta).toFixed(3));
    } else if (godown === 'Half Finished') {
      item.half_finished_stock = Number((item.half_finished_stock + delta).toFixed(3));
    } else {
      item.completed_stock = Number((item.completed_stock + delta).toFixed(3));
    }
    item.updated_at = now;

    const tallyGuid = `adj-${crypto.randomUUID().slice(0, 12)}`;
    const voucherDate = db.sync_state.educational_mode
      ? db.sync_state.educational_date
      : now.slice(0, 10);
    const voucherNumber = `SJ-${String(db.tally_vouchers.length + 1).padStart(3, '0')}`;

    const entry = {
      stockItemName: item.name,
      godownName: godown,
      qty: Math.abs(delta),
      unit: item.unit,
    };

    const newVoucher: TallyVoucher = {
      id: `tv-${crypto.randomUUID().slice(0, 8)}`,
      tally_guid: tallyGuid,
      tally_master_id: null,
      tally_alter_id: 0,
      voucher_type: 'Stock Journal',
      voucher_number: voucherNumber,
      voucher_date: voucherDate,
      narration: `${narration} (${delta > 0 ? `+${delta}` : delta} ${item.unit})`,
      origin: 'WEB_APP',
      payload_hash: crypto.createHash('sha256').update(tallyGuid).digest('hex').slice(0, 16),
      raw_data: delta > 0 ? { inEntries: [entry], outEntries: [] } : { outEntries: [entry], inEntries: [] },
      created_at: now,
    };

    const job: SyncQueueJob = {
      id: `job-${crypto.randomUUID().slice(0, 8)}`,
      entity_type: 'STOCK_JOURNAL',
      action: 'CREATE',
      reference_id: item.id,
      tally_guid: tallyGuid,
      payload: {
        tallyGuid,
        voucherDate,
        voucherNumber,
        narration: newVoucher.narration,
        inEntries: delta > 0 ? [entry] : [],
        outEntries: delta < 0 ? [entry] : [],
      },
      status: 'PENDING',
      attempts: 0,
      last_error: null,
      tally_response: null,
      created_at: now,
      processed_at: null,
    };

    db.tally_vouchers.unshift(newVoucher);
    db.sync_queue.unshift(job);
    await writeDb(db);

    return NextResponse.json({ ok: true, item, job });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to adjust stock' },
      { status: 500 }
    );
  }
}
