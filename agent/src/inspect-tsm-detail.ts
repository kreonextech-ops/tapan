import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';

const TALLY_URL = 'http://localhost:9000';
const COMPANY = 'TSM INDUSTRIES LLP - (2026-27)';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  processEntities: { maxTotalExpansions: 200000 },
});

function txt(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    return obj['#text'] !== undefined ? String(obj['#text']) : '';
  }
  return String(v);
}

async function queryCollection(type: string, fetchFields: string, filterFormula?: string) {
  const filterXml = filterFormula
    ? `<FILTER>CustomFilter</FILTER>`
    : '';
  const formulaXml = filterFormula
    ? `<SYSTEM TYPE="Formulae" NAME="CustomFilter">${filterFormula}</SYSTEM>`
    : '';

  const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>Inspect_${type}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${COMPANY}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="Inspect_${type}" ISMODIFY="No">
            <TYPE>${type}</TYPE>
            <FETCH>${fetchFields}</FETCH>
            ${filterXml}
          </COLLECTION>
          ${formulaXml}
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  const res = await axios.post(TALLY_URL, xml, {
    timeout: 20000,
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
  const items = await queryCollection('StockItem', 'NAME, PARENT, BASEUNITS, CLOSINGBALANCE, GUID, ALTERID');
  const byGroup: Record<string, number> = {};
  const rawMats: Array<{ name: string; unit: string; bal: string }> = [];
  const finishedGoods: Array<{ name: string; group: string; unit: string; bal: string }> = [];

  for (const it of items) {
    const name = txt(it.NAME) || txt(it['@_NAME']);
    const group = txt(it.PARENT) || 'Primary';
    const unit = txt(it.BASEUNITS) || 'Nos';
    const bal = txt(it.CLOSINGBALANCE) || '0';
    byGroup[group] = (byGroup[group] || 0) + 1;
    if (group.toLowerCase().includes('raw')) {
      rawMats.push({ name, unit, bal });
    } else if (group.toLowerCase().includes('finished')) {
      finishedGoods.push({ name, group, unit, bal });
    }
  }

  console.log('=== STOCK ITEMS BY GROUP ===', byGroup);
  console.log(`\n=== RAW MATERIALS (${rawMats.length}) - Top 30 ===`);
  rawMats.slice(0, 30).forEach((r, idx) => console.log(` ${idx + 1}. ${r.name} [${r.unit}] Bal: ${r.bal}`));

  console.log(`\n=== FINISHED GOODS (Group: Finished Goods) ===`);
  finishedGoods
    .filter((f) => f.group === 'Finished Goods')
    .slice(0, 40)
    .forEach((f, idx) => console.log(` ${idx + 1}. ${f.name} [${f.unit}] Bal: ${f.bal}`));

  const sjs = await queryCollection(
    'Voucher',
    'VOUCHERTYPENAME, VOUCHERNUMBER, DATE, NARRATION, ALLINVENTORYENTRIES.STOCKITEMNAME, ALLINVENTORYENTRIES.ISDEEMEDPOSITIVE, ALLINVENTORYENTRIES.ACTUALQTY, ALLINVENTORYENTRIES.GODOWNNAME',
    '$VoucherTypeName = "Stock Journal"'
  );
  console.log(`\n=== STOCK JOURNALS (${sjs.length}) ===`);
  sjs.slice(0, 5).forEach((sj: Record<string, unknown>) => {
    console.log(`\nSJ #${txt(sj.VOUCHERNUMBER)} | Date: ${txt(sj.DATE)} | Narration: ${txt(sj.NARRATION)}`);
    const entries = sj['ALLINVENTORYENTRIES.LIST'];
    const list = entries ? (Array.isArray(entries) ? entries : [entries]) : [];
    list.forEach((e: Record<string, unknown>) => {
      console.log(`   - ${txt(e.ISDEEMEDPOSITIVE) === 'Yes' ? 'IN ' : 'OUT'} | ${txt(e.STOCKITEMNAME)} | Qty: ${txt(e.ACTUALQTY)} | Godown: ${txt(e.GODOWNNAME)}`);
    });
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
