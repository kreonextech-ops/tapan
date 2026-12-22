import { NextResponse } from 'next/server';
import { isSupabaseEnabled, readDashboardDb } from '@/lib/db';

export async function GET() {
  try {
    const db = await readDashboardDb();
    return NextResponse.json({
      ...db,
      supabaseEnabled: isSupabaseEnabled(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load dashboard' },
      { status: 500 }
    );
  }
}
