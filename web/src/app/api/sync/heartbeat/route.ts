import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSupabaseEnabled, readDb, verifyAgentKey, writeDb } from '@/lib/db';

export async function POST(req: Request) {
  if (!verifyAgentKey(req)) {
    return NextResponse.json({ error: 'Unauthorized agent key' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const now = new Date().toISOString();

    if (isSupabaseEnabled()) {
      const sb = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false } }
      );
      const { data: existing } = await sb.from('sync_state').select('*').eq('id', 'default').single();
      const updated = {
        ...(existing || { id: 'default', company_name: 'TSM INDUSTRIES LLP - (2026-27)', last_master_alter_id: 0, last_voucher_alter_id: 0, educational_mode: true, educational_date: '2026-04-01' }),
        tally_online: Boolean(body.tallyOnline),
        agent_last_seen_at: now,
        ...(body.companyName ? { company_name: String(body.companyName) } : {}),
      };
      await sb.from('sync_state').upsert(updated, { onConflict: 'id' });
      return NextResponse.json({ ok: true, syncState: updated });
    }

    const db = await readDb();
    db.sync_state.tally_online = Boolean(body.tallyOnline);
    db.sync_state.agent_last_seen_at = now;
    if (body.companyName) {
      db.sync_state.company_name = String(body.companyName);
    }
    await writeDb(db);
    return NextResponse.json({ ok: true, syncState: db.sync_state });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Heartbeat error' },
      { status: 500 }
    );
  }
}
