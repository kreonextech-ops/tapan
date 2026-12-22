import { NextResponse } from 'next/server';
import { readDb, verifyAgentKey, writeDb } from '@/lib/db';

export async function POST(req: Request) {
  if (!verifyAgentKey(req)) {
    return NextResponse.json({ error: 'Unauthorized agent key' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const db = await readDb();
    db.sync_state.tally_online = Boolean(body.tallyOnline);
    db.sync_state.agent_last_seen_at = new Date().toISOString();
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
