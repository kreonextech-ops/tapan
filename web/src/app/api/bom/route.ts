import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSupabaseEnabled, readDb, writeDb } from '@/lib/db';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('product_id');
    if (!productId) {
      return NextResponse.json({ bom_items: [] });
    }
    if (isSupabaseEnabled()) {
      const sb = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false } }
      );
      const { data, error } = await sb.from('bom_items').select('*').eq('product_id', productId);
      if (error) throw error;
      return NextResponse.json({ bom_items: data || [] });
    }
    const db = await readDb();
    return NextResponse.json({
      bom_items: db.bom_items.filter((b) => b.product_id === productId),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load BOM' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { product_id, stage, stock_item_id, standard_qty, notes = '' } = body;

    if (!product_id || !stage || !stock_item_id || Number(standard_qty) <= 0) {
      return NextResponse.json({ error: 'Invalid BOM item fields' }, { status: 400 });
    }

    const db = await readDb();
    let resolvedProductId = product_id;
    let prod = db.products.find((p) => p.id === product_id || p.finished_stock_item_id === product_id);
    if (!prod) {
      const stockItem = db.stock_items.find((s) => s.id === product_id);
      if (!stockItem) {
        return NextResponse.json({ error: 'Product not found' }, { status: 404 });
      }
      prod = {
        id: `prod-${crypto.createHash('md5').update(stockItem.name).digest('hex').slice(0, 8)}`,
        name: stockItem.name,
        category: 'Refrigerator',
        model_code: `TSM-${stockItem.id.slice(0, 8).toUpperCase()}`,
        dimensions: null,
        finished_stock_item_id: stockItem.id,
      };
      db.products.push(prod);
    }
    resolvedProductId = prod.id;

    const existing = db.bom_items.find(
      (b) => b.product_id === resolvedProductId && b.stage === stage && b.stock_item_id === stock_item_id
    );

    if (existing) {
      existing.standard_qty = Number(standard_qty);
      existing.notes = notes || existing.notes;
    } else {
      db.bom_items.push({
        id: `bom-${crypto.randomUUID().slice(0, 8)}`,
        product_id: resolvedProductId,
        stage,
        stock_item_id,
        standard_qty: Number(standard_qty),
        notes: notes || null,
      });
    }

    await writeDb(db);
    return NextResponse.json({ ok: true, bom_items: db.bom_items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save BOM item' },
      { status: 500 }
    );
  }
}
