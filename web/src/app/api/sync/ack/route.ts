import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSupabaseEnabled, readDb, verifyAgentKey, writeDb } from '@/lib/db';

export async function POST(req: Request) {
  if (!verifyAgentKey(req)) {
    return NextResponse.json({ error: 'Unauthorized agent key' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { jobId, success, errorMessage, tallyResponse } = body;
    const now = new Date().toISOString();

    if (isSupabaseEnabled()) {
      const sb = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false } }
      );
      const { data: existing } = await sb.from('sync_queue').select('attempts').eq('id', jobId).single();
      const { data: updated, error } = await sb
        .from('sync_queue')
        .update({
          attempts: Number(existing?.attempts || 0) + 1,
          processed_at: now,
          tally_response: tallyResponse || null,
          status: success ? 'DONE' : 'FAILED',
          last_error: success ? null : errorMessage || 'Unknown Tally import error',
        })
        .eq('id', jobId)
        .select()
        .single();
      if (error) throw error;
      return NextResponse.json({ ok: true, job: updated });
    }

    const db = await readDb();
    const job = db.sync_queue.find((j) => j.id === jobId);
    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    job.attempts += 1;
    job.processed_at = now;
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
