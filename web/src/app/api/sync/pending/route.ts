import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSupabaseEnabled, readDb, verifyAgentKey } from '@/lib/db';

export async function GET(req: Request) {
  if (!verifyAgentKey(req)) {
    return NextResponse.json({ error: 'Unauthorized agent key' }, { status: 401 });
  }

  try {
    const priority: Record<string, number> = { GODOWN: 1, STOCK_ITEM: 2, STOCK_JOURNAL: 3 };

    if (isSupabaseEnabled()) {
      const sb = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false } }
      );
      const { data, error } = await sb
        .from('sync_queue')
        .select('*')
        .eq('status', 'PENDING')
        .order('created_at', { ascending: true })
        .limit(20);
      if (error) throw error;
      const jobs = (data || []).sort((a, b) => (priority[a.entity_type] || 9) - (priority[b.entity_type] || 9));
      return NextResponse.json({ jobs });
    }

    const db = await readDb();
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
