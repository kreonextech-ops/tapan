import 'dotenv/config';
import axios from 'axios';
import {
  buildExportGuidsXml,
  buildExportLedgersXml,
  buildExportStockItemsXml,
  buildExportVouchersXml,
  buildImportGodownXml,
  buildImportStockItemXml,
  buildImportStockJournalXml,
  parseTallyCollection,
  parseTallyImportResponse,
  StockJournalPayload,
} from './tally-xml';

const CLOUD_API_URL = (process.env.CLOUD_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const AGENT_API_KEY = process.env.AGENT_API_KEY || 'tapan-dev-secret-key';
const TALLY_URL = (process.env.TALLY_URL || 'http://localhost:9000').replace(/\/$/, '');
const TALLY_COMPANY_NAME = process.env.TALLY_COMPANY_NAME || '';
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS || 5000);

const cloudClient = axios.create({
  baseURL: CLOUD_API_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    'x-agent-key': AGENT_API_KEY,
  },
});

async function postToTally(xml: string): Promise<string> {
  const res = await axios.post(TALLY_URL, xml, {
    timeout: 15000,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    responseType: 'text',
  });
  return String(res.data);
}

async function checkTallyHealth(): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await axios.get(TALLY_URL, { timeout: 8000 });
      if (res.status === 200) return true;
    } catch {
      if (attempt === 0) await sleep(1000);
    }
  }
  return false;
}

function txt(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    return obj['#text'] !== undefined ? String(obj['#text']).trim() : '';
  }
  return String(v).trim();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function isCompanyLoaded(): Promise<boolean> {
  try {
    const xml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>PingCmp</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="PingCmp" ISMODIFY="No"><TYPE>Company</TYPE><FETCH>NAME</FETCH></COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`;
    const resp = await postToTally(xml);
    if (!TALLY_COMPANY_NAME) return resp.includes('<COMPANY');
    return resp.includes(TALLY_COMPANY_NAME);
  } catch {
    return false;
  }
}

async function syncFromTally(lastMasterAlterId: number, lastVoucherAlterId: number) {
  // 1. Export altered Stock Items
  const itemsXml = buildExportStockItemsXml(lastMasterAlterId, TALLY_COMPANY_NAME);
  const itemsResp = await postToTally(itemsXml);
  const rawItems = parseTallyCollection<Record<string, unknown>>(itemsResp, 'STOCKITEM');
  await sleep(300);

  const stockItems = rawItems.map((item) => ({
    name: txt(item.NAME) || txt(item['@_NAME']),
    tallyGuid: txt(item.GUID),
    tallyMasterId: Number(txt(item.MASTERID) || 0),
    tallyAlterId: Number(txt(item.ALTERID) || 0),
    parent: txt(item.PARENT) || 'Primary',
    unit: txt(item.BASEUNITS) || 'Nos',
    closingBalanceText: txt(item.CLOSINGBALANCE) || '0',
  })).filter((i) => i.name);

  // 2. Export altered Ledgers
  const ledgersXml = buildExportLedgersXml(lastMasterAlterId, TALLY_COMPANY_NAME);
  const ledgersResp = await postToTally(ledgersXml);
  const rawLedgers = parseTallyCollection<Record<string, unknown>>(ledgersResp, 'LEDGER');
  await sleep(300);

  const ledgers = rawLedgers.map((l) => ({
    name: txt(l.NAME) || txt(l['@_NAME']),
    tallyGuid: txt(l.GUID),
    tallyMasterId: Number(txt(l.MASTERID) || 0),
    tallyAlterId: Number(txt(l.ALTERID) || 0),
    parentGroup: txt(l.PARENT) || 'Primary',
    openingBalance: Number(txt(l.OPENINGBALANCE).replace(/,/g, '') || 0) || 0,
    closingBalance: Number(txt(l.CLOSINGBALANCE).replace(/,/g, '') || 0) || 0,
  })).filter((l) => l.name);

  // 3. Export altered Vouchers
  const vouchersXml = buildExportVouchersXml(lastVoucherAlterId, TALLY_COMPANY_NAME);
  const vouchersResp = await postToTally(vouchersXml);
  const rawVouchers = parseTallyCollection<Record<string, unknown>>(vouchersResp, 'VOUCHER');

  const vouchers = rawVouchers.map((v) => {
    const rawEntries = v['ALLINVENTORYENTRIES.LIST'];
    const entriesList = rawEntries ? (Array.isArray(rawEntries) ? rawEntries : [rawEntries]) : [];
    const party = txt(v.PARTYLEDGERNAME);
    const narr = txt(v.NARRATION);
    return {
      tallyGuid: txt(v.GUID),
      tallyMasterId: Number(txt(v.MASTERID) || 0),
      tallyAlterId: Number(txt(v.ALTERID) || 0),
      voucherType: txt(v.VOUCHERTYPENAME) || 'Journal',
      voucherNumber: txt(v.VOUCHERNUMBER),
      voucherDate: txt(v.DATE),
      narration: [party ? `Party: ${party}` : '', narr].filter(Boolean).join(' | ') || 'Synced from TallyPrime',
      entries: entriesList.map((e: Record<string, unknown>) => ({
        stockItemName: txt(e.STOCKITEMNAME),
        godownName: txt(e.GODOWNNAME) || 'Main Location',
        isDeemedPositive: txt(e.ISDEEMEDPOSITIVE) === 'Yes',
        actualQty: txt(e.ACTUALQTY) || '0',
      })).filter((e) => e.stockItemName),
    };
  }).filter((v) => v.tallyGuid);

  if (stockItems.length > 0 || ledgers.length > 0 || vouchers.length > 0) {
    console.log(`[Tally -> Cloud] Syncing ${stockItems.length} stock item(s), ${ledgers.length} ledger(s), ${vouchers.length} voucher(s) in batches...`);
    const BATCH = 100;
    for (let i = 0; i < stockItems.length; i += BATCH) {
      await cloudClient.post('/api/sync/from-tally', { stockItems: stockItems.slice(i, i + BATCH) });
    }
    for (let i = 0; i < ledgers.length; i += BATCH) {
      await cloudClient.post('/api/sync/from-tally', { ledgers: ledgers.slice(i, i + BATCH) });
    }
    for (let i = 0; i < vouchers.length; i += BATCH) {
      await cloudClient.post('/api/sync/from-tally', { vouchers: vouchers.slice(i, i + BATCH) });
    }
    console.log(`[Tally -> Cloud] Batch sync complete.`);
  }
}

let tickCount = 0;

async function reconcileDeletions() {
  const vRes = await postToTally(buildExportGuidsXml('Voucher', TALLY_COMPANY_NAME));
  const vRaw = parseTallyCollection<Record<string, unknown>>(vRes, 'VOUCHER');
  const activeVoucherGuids = vRaw.map((v) => txt(v.GUID)).filter(Boolean);
  if (activeVoucherGuids.length > 0) {
    await cloudClient.post('/api/sync/from-tally', { activeVoucherGuids });
  }
}

interface PendingJob {
  id: string;
  entity_type: 'GODOWN' | 'STOCK_ITEM' | 'STOCK_JOURNAL';
  action: 'CREATE' | 'ALTER';
  tally_guid: string;
  payload: Record<string, unknown>;
}

async function processPendingJobs() {
  const { data } = await cloudClient.get<{ jobs: PendingJob[] }>('/api/sync/pending');
  const jobs = data?.jobs || [];
  if (jobs.length === 0) return;

  console.log(`[Cloud -> Tally] Found ${jobs.length} pending job(s)`);

  for (const job of jobs) {
    try {
      let xml = '';
      if (job.entity_type === 'GODOWN') {
        xml = buildImportGodownXml(
          job.payload as { name: string; parent?: string; tallyGuid?: string },
          TALLY_COMPANY_NAME
        );
      } else if (job.entity_type === 'STOCK_ITEM') {
        xml = buildImportStockItemXml(
          job.payload as { name: string; unit?: string; parent?: string; tallyGuid?: string; openingBalance?: number },
          TALLY_COMPANY_NAME
        );
      } else if (job.entity_type === 'STOCK_JOURNAL') {
        xml = buildImportStockJournalXml(job.payload as unknown as StockJournalPayload, TALLY_COMPANY_NAME);
      } else {
        throw new Error(`Unsupported entity_type: ${job.entity_type}`);
      }

      const rawResponse = await postToTally(xml);
      const result = parseTallyImportResponse(rawResponse);

      await cloudClient.post('/api/sync/ack', {
        jobId: job.id,
        success: result.success,
        errorMessage: result.errorMessage,
        tallyResponse: rawResponse.slice(0, 2000),
      });

      if (result.success) {
        console.log(`[Cloud -> Tally] Job ${job.id} (${job.entity_type}) synced! Created=${result.created}, Altered=${result.altered}`);
      } else {
        console.error(`[Cloud -> Tally] Job ${job.id} (${job.entity_type}) failed: ${result.errorMessage}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      console.error(`[Cloud -> Tally] Job ${job.id} error: ${msg}`);
      await cloudClient.post('/api/sync/ack', {
        jobId: job.id,
        success: false,
        errorMessage: msg,
      }).catch(() => {});
    }
  }
}

let isRunning = false;
let consecutiveTallyFailures = 0;

async function tick() {
  if (isRunning) return;
  isRunning = true;
  try {
    const tallyReachable = await checkTallyHealth();
    if (tallyReachable) {
      consecutiveTallyFailures = 0;
    } else {
      consecutiveTallyFailures += 1;
    }

    // Only mark Tally offline after 4 consecutive failed checks (~30s+) so normal Tally UI activity never flickers
    const effectiveOnline = tallyReachable || consecutiveTallyFailures < 4;

    // Send heartbeat & get last AlterIDs from cloud
    const hbRes = await cloudClient.post<{
      syncState: { last_master_alter_id: number; last_voucher_alter_id: number };
    }>('/api/sync/heartbeat', {
      tallyOnline: effectiveOnline,
      companyName: TALLY_COMPANY_NAME || undefined,
    });

    if (!tallyReachable) {
      console.log(`[Heartbeat] Tally busy/unreachable (${consecutiveTallyFailures}/4).`);
      return;
    }

    const companyReady = await isCompanyLoaded();
    if (!companyReady) {
      console.log(`[Heartbeat] Tally is open, waiting for company "${TALLY_COMPANY_NAME || 'any'}" to finish loading...`);
      return;
    }

    const lastMasterAlterId = hbRes.data?.syncState?.last_master_alter_id || 0;
    const lastVoucherAlterId = hbRes.data?.syncState?.last_voucher_alter_id || 0;

    // 1. Pull changes from Tally -> Cloud
    await syncFromTally(lastMasterAlterId, lastVoucherAlterId);

    // 2. Push pending jobs from Cloud -> Tally
    await processPendingJobs();

    // 3. Reconcile deletions every 60 ticks (~5 minutes)
    tickCount += 1;
    if (tickCount % 60 === 0) {
      await reconcileDeletions();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[Sync Tick Error] ${msg}`);
  } finally {
    isRunning = false;
  }
}

console.log('==============================================');
console.log('  Tapan Refrigeration - Tally Sync Agent');
console.log(`  Cloud API : ${CLOUD_API_URL}`);
console.log(`  Tally URL : ${TALLY_URL}`);
console.log(`  Company   : ${TALLY_COMPANY_NAME || '(Active Company)'}`);
console.log(`  Interval  : ${POLL_INTERVAL_MS}ms`);
console.log('==============================================');

tick();
setInterval(tick, POLL_INTERVAL_MS);
