import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';

const TALLY_URL = 'http://localhost:9000';
const COMPANY = 'TSM INDUSTRIES LLP - (2026-27)';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  processEntities: { maxTotalExpansions: 500000 },
});

function txt(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    return obj['#text'] !== undefined ? String(obj['#text']).trim() : '';
  }
  return String(v).trim();
}

function parseAmt(v: string): number {
  const n = Number(String(v || '0').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

async function queryCollection(type: string, fetchFields: string) {
  const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>Acct_${type}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${COMPANY}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="Acct_${type}" ISMODIFY="No">
            <TYPE>${type}</TYPE>
            <FETCH>${fetchFields}</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  const res = await axios.post(TALLY_URL, xml, {
    timeout: 25000,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    responseType: 'text',
  });
  const parsed = parser.parse(String(res.data));
  const coll = parsed?.ENVELOPE?.BODY?.DATA?.COLLECTION;
  if (!coll) return [];
  const raw = coll[type.toUpperCase()];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

async function main() {
  const ledgers = await queryCollection('Ledger', 'NAME, PARENT, OPENINGBALANCE, CLOSINGBALANCE');
  console.log(`=== TOTAL LEDGERS: ${ledgers.length} ===`);

  const byGroup: Record<string, number> = {};
  const cashBank: Array<{ name: string; group: string; bal: number }> = [];
  const suspense: Array<{ name: string; bal: number }> = [];
  let totalOpeningDiff = 0;
  let debtorsCount = 0;
  let debtorsTotal = 0;
  let creditorsCount = 0;
  let creditorsTotal = 0;
  let salesTotal = 0;
  let purchaseTotal = 0;

  for (const l of ledgers) {
    const name = txt(l.NAME) || txt(l['@_NAME']);
    const group = txt(l.PARENT) || 'Primary';
    const open = parseAmt(txt(l.OPENINGBALANCE));
    const close = parseAmt(txt(l.CLOSINGBALANCE));

    byGroup[group] = (byGroup[group] || 0) + 1;
    totalOpeningDiff += open;

    if (group.toLowerCase().includes('cash') || group.toLowerCase().includes('bank')) {
      cashBank.push({ name, group, bal: close });
    }
    if (group.toLowerCase().includes('suspense') || name.toLowerCase().includes('suspense')) {
      suspense.push({ name, bal: close });
    }
    if (group === 'Sundry Debtors') {
      debtorsCount++;
      debtorsTotal += close;
    }
    if (group === 'Sundry Creditors') {
      creditorsCount++;
      creditorsTotal += close;
    }
    if (group === 'Sales Accounts') salesTotal += close;
    if (group === 'Purchase Accounts') purchaseTotal += close;
  }

  console.log('\n=== LEDGERS BY GROUP (Top 15) ===');
  Object.entries(byGroup)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([g, c]) => console.log(`  - ${g}: ${c}`));

  console.log('\n=== CASH & BANK BALANCES ===');
  cashBank.forEach((cb) => console.log(`  - ${cb.name} (${cb.group}): ${cb.bal.toLocaleString('en-IN')}`));

  console.log('\n=== SUSPENSE & OPENING BALANCE CHECK ===');
  console.log(`  - Net Opening Balance Diff across ledgers: ${totalOpeningDiff.toFixed(2)}`);
  suspense.forEach((s) => console.log(`  - Suspense [${s.name}]: ${s.bal.toLocaleString('en-IN')}`));

  console.log('\n=== KEY TOTALS ===');
  console.log(`  - Sundry Debtors (${debtorsCount}): ${debtorsTotal.toLocaleString('en-IN')}`);
  console.log(`  - Sundry Creditors (${creditorsCount}): ${creditorsTotal.toLocaleString('en-IN')}`);
  console.log(`  - Sales Accounts Total: ${salesTotal.toLocaleString('en-IN')}`);
  console.log(`  - Purchase Accounts Total: ${purchaseTotal.toLocaleString('en-IN')}`);
}

main().catch((e) => {
  console.error('Inspect accounts error:', e instanceof Error ? e.message : e);
  process.exit(1);
});
