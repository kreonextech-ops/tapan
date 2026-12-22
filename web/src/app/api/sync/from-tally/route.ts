import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { readDb, verifyAgentKey, writeDb } from '@/lib/db';

function parseTallyQty(text: string): number {
  const match = String(text || '').match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function formatIsoDate(tallyDate: string): string {
  const clean = String(tallyDate || '').replace(/\D/g, '');
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function inferProductCategory(name: string): 'Refrigerator' | 'Table' | 'Rack' {
  const lower = name.toLowerCase();
  if (lower.includes('table') || lower.includes('bain') || lower.includes('sink') || lower.includes('range')) return 'Table';
  if (lower.includes('rack') || lower.includes('shelf') || lower.includes('shelves')) return 'Rack';
  return 'Refrigerator';
}

export async function POST(req: Request) {
  if (!verifyAgentKey(req)) {
    return NextResponse.json({ error: 'Unauthorized agent key' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const stockItems = Array.isArray(body.stockItems) ? body.stockItems : [];
    const vouchers = Array.isArray(body.vouchers) ? body.vouchers : [];

    const db = await readDb();
    const now = new Date().toISOString();
    let maxMasterAlterId = db.sync_state.last_master_alter_id;
    let maxVoucherAlterId = db.sync_state.last_voucher_alter_id;

    // 1. Upsert Stock Items from Tally
    for (const incoming of stockItems) {
      const alterId = Number(incoming.tallyAlterId || 0);
      if (alterId > maxMasterAlterId) maxMasterAlterId = alterId;

      const tallyQty = parseTallyQty(incoming.closingBalanceText);
      const parentGroup = String(incoming.parent || 'Primary');
      const isFinished = parentGroup.toLowerCase().includes('finished');
      const hash = crypto
        .createHash('sha256')
        .update(JSON.stringify({ n: incoming.name, s: tallyQty }))
        .digest('hex')
        .slice(0, 16);

      const existing = db.stock_items.find(
        (s) =>
          (incoming.tallyGuid && s.tally_guid === incoming.tallyGuid) ||
          s.name.toLowerCase() === String(incoming.name).toLowerCase()
      );

      if (existing) {
        existing.tally_guid = incoming.tallyGuid || existing.tally_guid;
        existing.tally_master_id = incoming.tallyMasterId || existing.tally_master_id;
        existing.tally_alter_id = alterId;
        existing.category = parentGroup;
        if (existing.payload_hash !== hash) {
          if (existing.item_type === 'RAW_MATERIAL') {
            existing.raw_material_stock = tallyQty;
          } else {
            existing.completed_stock = tallyQty;
          }
          existing.payload_hash = hash;
        }
        existing.updated_at = now;
      } else {
        const newId = `${isFinished ? 'fg' : 'rm'}-${crypto.createHash('md5').update(String(incoming.name)).digest('hex').slice(0, 10)}`;
        db.stock_items.push({
          id: newId,
          name: incoming.name,
          sku: null,
          item_type: isFinished ? 'FINISHED_GOOD' : 'RAW_MATERIAL',
          category: parentGroup,
          unit: incoming.unit || 'Nos',
          raw_material_stock: isFinished ? 0 : tallyQty,
          half_finished_stock: 0,
          completed_stock: isFinished ? tallyQty : 0,
          reorder_level: isFinished ? 1 : 5,
          tally_guid: incoming.tallyGuid || null,
          tally_master_id: incoming.tallyMasterId || null,
          tally_alter_id: alterId,
          payload_hash: hash,
          updated_at: now,
        });

        // Auto-register Finished Goods as selectable Products for Production
        if (parentGroup === 'Finished Goods') {
          const prodExists = db.products.find(
            (p) => p.finished_stock_item_id === newId || p.name.toLowerCase() === String(incoming.name).toLowerCase()
          );
          if (!prodExists) {
            db.products.push({
              id: `prod-${crypto.createHash('md5').update(String(incoming.name)).digest('hex').slice(0, 8)}`,
              name: incoming.name,
              category: inferProductCategory(String(incoming.name)),
              model_code: `TSM-${crypto.createHash('md5').update(String(incoming.name)).digest('hex').slice(0, 6).toUpperCase()}`,
              dimensions: null,
              finished_stock_item_id: newId,
            });
          }
        }
      }
    }

    // 2. Upsert Vouchers from Tally (with loop prevention via GUID check)
    for (const v of vouchers) {
      const alterId = Number(v.tallyAlterId || 0);
      if (alterId > maxVoucherAlterId) maxVoucherAlterId = alterId;

      const existing = db.tally_vouchers.find((tv) => tv.tally_guid === v.tallyGuid);
      if (existing) {
        existing.tally_alter_id = alterId;
        existing.tally_master_id = v.tallyMasterId || existing.tally_master_id;
        continue;
      }

      db.tally_vouchers.unshift({
        id: `tv-${crypto.createHash('md5').update(String(v.tallyGuid)).digest('hex').slice(0, 10)}`,
        tally_guid: v.tallyGuid,
        tally_master_id: v.tallyMasterId || null,
        tally_alter_id: alterId,
        voucher_type: v.voucherType || 'Journal',
        voucher_number: v.voucherNumber || null,
        voucher_date: formatIsoDate(v.voucherDate),
        narration: v.narration || 'Synced from TallyPrime',
        origin: 'TALLY',
        payload_hash: crypto.createHash('sha256').update(String(v.tallyGuid)).digest('hex').slice(0, 16),
        raw_data: v,
        created_at: now,
      });
    }

    db.sync_state.last_master_alter_id = maxMasterAlterId;
    db.sync_state.last_voucher_alter_id = maxVoucherAlterId;
    await writeDb(db);

    return NextResponse.json({
      ok: true,
      syncedItems: stockItems.length,
      syncedVouchers: vouchers.length,
      syncState: db.sync_state,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to ingest Tally data' },
      { status: 500 }
    );
  }
}
