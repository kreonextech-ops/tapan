import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSupabaseEnabled, readDb, writeDb } from '@/lib/db';
import { SyncQueueJob, TallyVoucher } from '@/lib/types';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { stock_item_id, delta_qty, godown = 'Raw Material', narration = 'Manual Stock Adjustment from Web App' } = body;

    if (!stock_item_id || delta_qty === undefined || Number(delta_qty) === 0) {
      return NextResponse.json({ error: 'stock_item_id and non-zero delta_qty required' }, { status: 400 });
    }

    const delta = Number(delta_qty);
    const now = new Date().toISOString();
    const tallyGuid = `adj-${crypto.randomUUID().slice(0, 12)}`;

    if (isSupabaseEnabled()) {
      const sb = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false } }
      );
      const [{ data: item }, { data: syncState }, { count: vchCount }] = await Promise.all([
        sb.from('stock_items').select('*').eq('id', stock_item_id).maybeSingle(),
        sb.from('sync_state').select('*').eq('id', 'default').maybeSingle(),
        sb.from('tally_vouchers').select('*', { count: 'exact', head: true }),
      ]);
      if (!item) return NextResponse.json({ error: 'Stock item not found' }, { status: 404 });

      const updateFields: Record<string, unknown> = { updated_at: now };
      if (godown === 'Raw Material') {
        updateFields.raw_material_stock = Number((Number(item.raw_material_stock) + delta).toFixed(3));
      } else if (godown === 'Half Finished') {
        updateFields.half_finished_stock = Number((Number(item.half_finished_stock) + delta).toFixed(3));
      } else {
        updateFields.completed_stock = Number((Number(item.completed_stock) + delta).toFixed(3));
      }

      const { data: updatedItem } = await sb
        .from('stock_items')
        .update(updateFields)
        .eq('id', item.id)
        .select()
        .single();

      const voucherDate = syncState?.educational_mode ? syncState.educational_date : now.slice(0, 10);
      const voucherNumber = `SJ-${String((vchCount || 0) + 1).padStart(3, '0')}`;
      const entry = { stockItemName: item.name, godownName: godown, qty: Math.abs(delta), unit: item.unit };
      const fullNarr = `${narration} (${delta > 0 ? `+${delta}` : delta} ${item.unit})`;

      const newVoucher: TallyVoucher = {
        id: `tv-${crypto.randomUUID().slice(0, 8)}`,
        tally_guid: tallyGuid,
        tally_master_id: null,
        tally_alter_id: 0,
        voucher_type: 'Stock Journal',
        voucher_number: voucherNumber,
        voucher_date: voucherDate,
        narration: fullNarr,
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
          narration: fullNarr,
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

      await Promise.all([
        sb.from('tally_vouchers').insert(newVoucher),
        sb.from('sync_queue').insert(job),
      ]);

      return NextResponse.json({ ok: true, item: updatedItem, job });
    }

    const db = await readDb();
    const item = db.stock_items.find((s) => s.id === stock_item_id);
    if (!item) {
      return NextResponse.json({ error: 'Stock item not found' }, { status: 404 });
    }

    if (godown === 'Raw Material') {
      item.raw_material_stock = Number((item.raw_material_stock + delta).toFixed(3));
    } else if (godown === 'Half Finished') {
      item.half_finished_stock = Number((item.half_finished_stock + delta).toFixed(3));
    } else {
      item.completed_stock = Number((item.completed_stock + delta).toFixed(3));
    }
    item.updated_at = now;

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
