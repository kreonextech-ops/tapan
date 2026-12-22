import { NextResponse } from 'next/server';
import { readDb, verifyAgentKey, writeDb } from '@/lib/db';

export async function POST(req: Request) {
  if (!verifyAgentKey(req)) {
    return NextResponse.json({ error: 'Unauthorized agent key' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { jobId, success, errorMessage, tallyResponse } = body;

    const db = await readDb();
    const job = db.sync_queue.find((j) => j.id === jobId);
    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    job.attempts += 1;
    job.processed_at = new Date().toISOString();
    job.tally_response = tallyResponse || null;

    if (success) {
      job.status = 'DONE';
      job.last_error = null;
    } else {
      job.status = 'FAILED';
      job.last_error = errorMessage || 'Unknown Tally import error';
    }

    await writeDb(db);
    return NextResponse.json({ ok: true, job });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Ack failed' },
      { status: 500 }
    );
  }
}
