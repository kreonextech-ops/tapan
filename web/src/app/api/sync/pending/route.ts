import { NextResponse } from 'next/server';
import { readDb, verifyAgentKey } from '@/lib/db';

export async function GET(req: Request) {
  if (!verifyAgentKey(req)) {
    return NextResponse.json({ error: 'Unauthorized agent key' }, { status: 401 });
  }

  try {
    const db = await readDb();
    // Order masters (GODOWN, STOCK_ITEM) before STOCK_JOURNAL so Tally never fails on missing masters
    const priority: Record<string, number> = { GODOWN: 1, STOCK_ITEM: 2, STOCK_JOURNAL: 3 };
    const jobs = db.sync_queue
      .filter((j) => j.status === 'PENDING')
      .sort((a, b) => (priority[a.entity_type] || 9) - (priority[b.entity_type] || 9))
      .slice(0, 20);

    return NextResponse.json({ jobs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch pending jobs' },
      { status: 500 }
    );
  }
}
