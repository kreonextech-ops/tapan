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

async function queryCollection(type: string, fetchFields: string) {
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
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  const res = await axios.post(TALLY_URL, xml, {
    timeout: 15000,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    responseType: 'text',
  });
  const parsed = parser.parse(String(res.data));
  const coll = parsed?.ENVELOPE?.BODY?.DATA?.COLLECTION;
  if (!coll) return [];
  const key = type.toUpperCase();
  const raw = coll[key];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

async function main() {
  console.log(`Inspecting "${COMPANY}" at ${TALLY_URL}...\n`);

  const godowns = await queryCollection('Godown', 'NAME, PARENT, GUID');
  console.log(`=== GODOWNS (${godowns.length}) ===`);
  godowns.forEach((g: Record<string, unknown>) =>
    console.log(` - ${g.NAME || g['@_NAME']} (Parent: ${g.PARENT || 'Primary'})`)
  );

  const groups = await queryCollection('StockGroup', 'NAME, PARENT');
  console.log(`\n=== STOCK GROUPS (${groups.length}) ===`);
  groups.forEach((g: Record<string, unknown>) =>
    console.log(` - ${g.NAME || g['@_NAME']} (Parent: ${g.PARENT || 'Primary'})`)
  );

  const items = await queryCollection('StockItem', 'NAME, PARENT, BASEUNITS, CLOSINGBALANCE, GUID');
  console.log(`\n=== STOCK ITEMS (${items.length}) ===`);
  items.slice(0, 60).forEach((i: Record<string, unknown>, idx: number) =>
    console.log(` ${idx + 1}. ${i.NAME || i['@_NAME']} | Group: ${i.PARENT || 'Primary'} | Unit: ${i.BASEUNITS || 'Nos'} | Bal: ${i.CLOSINGBALANCE || '0'}`)
  );
  if (items.length > 60) console.log(` ... and ${items.length - 60} more stock items.`);

  const vtypes = await queryCollection('VoucherType', 'NAME, PARENT');
  console.log(`\n=== VOUCHER TYPES (${vtypes.length}) ===`);
  vtypes.forEach((vt: Record<string, unknown>) =>
    console.log(` - ${vt.NAME || vt['@_NAME']} (Parent: ${vt.PARENT || ''})`)
  );

  const vouchers = await queryCollection('Voucher', 'VOUCHERTYPENAME, VOUCHERNUMBER, DATE, NARRATION');
  console.log(`\n=== VOUCHERS (${vouchers.length}) ===`);
  const counts: Record<string, number> = {};
  vouchers.forEach((v: Record<string, unknown>) => {
    const t = String(v.VOUCHERTYPENAME || 'Unknown');
    counts[t] = (counts[t] || 0) + 1;
  });
  console.log('Counts by type:', counts);
  vouchers
    .filter((v: Record<string, unknown>) => String(v.VOUCHERTYPENAME || '').toLowerCase().includes('stock') || String(v.VOUCHERTYPENAME || '').toLowerCase().includes('mfg') || String(v.VOUCHERTYPENAME || '').toLowerCase().includes('prod'))
    .slice(0, 15)
    .forEach((v: Record<string, unknown>) =>
      console.log(` - [${v.VOUCHERTYPENAME}] #${v.VOUCHERNUMBER} (${v.DATE}): ${v.NARRATION || ''}`)
    );
}

main().catch((e) => {
  console.error('Inspect error:', e instanceof Error ? e.message : e);
  process.exit(1);
});
