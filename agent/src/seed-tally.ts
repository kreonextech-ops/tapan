import 'dotenv/config';
import axios from 'axios';
import {
  buildImportGodownXml,
  buildImportStockItemXml,
  buildImportStockJournalXml,
  parseTallyImportResponse,
} from './tally-xml';

const TALLY_URL = (process.env.TALLY_URL || 'http://localhost:9000').replace(/\/$/, '');
const COMPANY = process.env.TALLY_COMPANY_NAME || '';

async function postTally(xml: string) {
  const res = await axios.post(TALLY_URL, xml, {
    timeout: 15000,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    responseType: 'text',
  });
  return parseTallyImportResponse(String(res.data));
}

async function main() {
  console.log(`Seeding Tapan Refrigeration demo data into Tally at ${TALLY_URL}...`);

  const godowns = ['Raw Material', 'Half Finished', 'Completed Product'];
  for (const name of godowns) {
    const r = await postTally(buildImportGodownXml({ name, parent: 'Primary' }, COMPANY));
    console.log(`Godown [${name}]: success=${r.success}, created=${r.created}, altered=${r.altered}${r.errorMessage ? `, err=${r.errorMessage}` : ''}`);
    if (!r.success && r.rawXml.includes('No Company')) {
      console.error('No company is currently open in TallyPrime! Please open/create a company in TallyPrime first.');
      process.exit(1);
    }
  }

  const items = [
    { name: 'SS 304 Steel Sheet (8x4 ft)', unit: 'Sheet', parent: 'Steel & Metal', openingBalance: 85 },
    { name: 'SS Square Pipe (1x1 inch)', unit: 'Ft', parent: 'Steel & Metal', openingBalance: 620 },
    { name: 'SS Self-Tapping Screws', unit: 'Nos', parent: 'Fasteners', openingBalance: 2400 },
    { name: 'Embraco Compressor 1/3 HP', unit: 'Nos', parent: 'Cooling & Electrical', openingBalance: 24 },
    { name: 'Copper Cooling Coil Tube', unit: 'Ft', parent: 'Cooling & Electrical', openingBalance: 480 },
    { name: 'PUF Insulation Foam Kit', unit: 'Kg', parent: 'Insulation', openingBalance: 190 },
    { name: 'Digital Temperature Controller', unit: 'Nos', parent: 'Cooling & Electrical', openingBalance: 32 },
    { name: 'Magnetic Door Gasket', unit: 'Nos', parent: 'Hardware & Seals', openingBalance: 45 },
    { name: 'Heavy Duty SS Door Hinges', unit: 'Nos', parent: 'Hardware & Seals', openingBalance: 110 },
    { name: 'Lockable Castor Wheels (4 inch)', unit: 'Nos', parent: 'Hardware & Seals', openingBalance: 96 },
    { name: 'Single Door Refrigerator (400L)', unit: 'Nos', parent: 'Refrigerator', openingBalance: 3 },
    { name: 'Double Door Refrigerator (800L)', unit: 'Nos', parent: 'Refrigerator', openingBalance: 2 },
    { name: 'Four Door Refrigerator (1400L)', unit: 'Nos', parent: 'Refrigerator', openingBalance: 1 },
    { name: 'SS Cafe Work Table (4 ft)', unit: 'Nos', parent: 'Table', openingBalance: 5 },
    { name: 'SS Cafe Work Table (6 ft)', unit: 'Nos', parent: 'Table', openingBalance: 2 },
    { name: '4-Tier SS Storage Rack (4 ft)', unit: 'Nos', parent: 'Rack', openingBalance: 4 },
  ];

  for (const item of items) {
    const r = await postTally(buildImportStockItemXml(item, COMPANY));
    console.log(`StockItem [${item.name}]: success=${r.success}, created=${r.created}, altered=${r.altered}${r.errorMessage ? `, err=${r.errorMessage}` : ''}`);
  }

  const sj = await postTally(
    buildImportStockJournalXml(
      {
        tallyGuid: 'sj-demo-001',
        voucherDate: '2026-04-01',
        voucherNumber: 'SJ-001',
        narration: 'PR-2026-001 | Stage 1 (STARTING) | Single Door Refrigerator (400L) | Variance: +2 Ft Pipe, +5 Nos Screws',
        outEntries: [
          { stockItemName: 'SS 304 Steel Sheet (8x4 ft)', godownName: 'Raw Material', qty: 3, unit: 'Sheet' },
          { stockItemName: 'SS Square Pipe (1x1 inch)', godownName: 'Raw Material', qty: 22, unit: 'Ft' },
          { stockItemName: 'SS Self-Tapping Screws', godownName: 'Raw Material', qty: 45, unit: 'Nos' },
        ],
        inEntries: [
          { stockItemName: 'Single Door Refrigerator (400L)', godownName: 'Half Finished', qty: 1, unit: 'Nos' },
        ],
      },
      COMPANY
    )
  );
  console.log(`StockJournal [SJ-001]: success=${sj.success}, created=${sj.created}, altered=${sj.altered}${sj.errorMessage ? `, err=${sj.errorMessage}` : ''}`);
}

main().catch((e) => {
  console.error('Seed failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
