import { NextResponse } from 'next/server';
import { resetDemoDb } from '@/lib/db';

export async function POST() {
  try {
    const db = await resetDemoDb();
    return NextResponse.json({ ok: true, state: db });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to reset demo data' },
      { status: 500 }
    );
  }
}
