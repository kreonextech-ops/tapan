import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { readDb, writeDb } from '@/lib/db';
import { SyncQueueJob } from '@/lib/types';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action, jobId, educational_mode, educational_date } = body;
    const db = await readDb();
    const now = new Date().toISOString();

    if (action === 'RETRY_JOB' && jobId) {
      const job = db.sync_queue.find((j) => j.id === jobId);
      if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 });
      job.status = 'PENDING';
      job.last_error = null;
      await writeDb(db);
      return NextResponse.json({ ok: true, job });
    }

    if (action === 'TOGGLE_EDUCATIONAL_MODE') {
      db.sync_state.educational_mode = Boolean(educational_mode);
      if (educational_date) db.sync_state.educational_date = educational_date;
      await writeDb(db);
      return NextResponse.json({ ok: true, syncState: db.sync_state });
    }

    if (action === 'PUSH_MASTERS_TO_TALLY') {
      const queued: SyncQueueJob[] = [];

      for (const gd of db.godowns) {
        queued.push({
          id: `job-${crypto.randomUUID().slice(0, 8)}`,
          entity_type: 'GODOWN',
          action: 'ALTER',
          reference_id: gd.id,
          tally_guid: gd.tally_guid || `gd-${gd.id}`,
          payload: { name: gd.name, parent: 'Primary', tallyGuid: gd.tally_guid },
          status: 'PENDING',
          attempts: 0,
          last_error: null,
          tally_response: null,
          created_at: now,
          processed_at: null,
        });
      }

      for (const item of db.stock_items) {
        const opening =
          item.item_type === 'RAW_MATERIAL' ? item.raw_material_stock : item.completed_stock;
        queued.push({
          id: `job-${crypto.randomUUID().slice(0, 8)}`,
          entity_type: 'STOCK_ITEM',
          action: 'ALTER',
          reference_id: item.id,
          tally_guid: item.tally_guid || `si-${item.id}`,
          payload: {
            name: item.name,
            unit: item.unit,
            parent: item.category,
            tallyGuid: item.tally_guid,
            openingBalance: opening,
          },
          status: 'PENDING',
          attempts: 0,
          last_error: null,
          tally_response: null,
          created_at: now,
          processed_at: null,
        });
      }

      db.sync_queue.unshift(...queued);
      await writeDb(db);
      return NextResponse.json({ ok: true, queuedCount: queued.length });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Sync action failed' },
      { status: 500 }
    );
  }
}
