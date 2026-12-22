import 'dotenv/config';
import axios from 'axios';
import { buildExportStockItemsXml, parseTallyCollection } from './tally-xml';

const TALLY_URL = (process.env.TALLY_URL || 'http://localhost:9000').replace(/\/$/, '');
const COMPANY = process.env.TALLY_COMPANY_NAME || '';

async function main() {
  console.log(`Testing TallyPrime XML Server at ${TALLY_URL}...`);
  try {
    const ping = await axios.get(TALLY_URL, { timeout: 3000 });
    console.log('HTTP GET Status:', ping.status);

    const xml = buildExportStockItemsXml(0, COMPANY);
    const res = await axios.post(TALLY_URL, xml, {
      timeout: 10000,
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      responseType: 'text',
    });

    const items = parseTallyCollection<Record<string, unknown>>(String(res.data), 'STOCKITEM');
    console.log(`Success! Found ${items.length} Stock Item(s) in Tally.`);
    items.slice(0, 10).forEach((item, idx) => {
      console.log(`  ${idx + 1}. ${item.NAME || item['@_NAME']} (${item.BASEUNITS || 'Nos'}) - AlterID: ${item.ALTERID}`);
    });
  } catch (err) {
    console.error('Tally Connection Failed:', err instanceof Error ? err.message : err);
    console.log('\nChecklist:');
    console.log('1. Open TallyPrime and load a company (Educational/Trial Mode is fine).');
    console.log('2. Press F1 -> Settings -> Connectivity -> Client/Server configuration.');
    console.log('3. Set TallyPrime acts as: Both, Enable ODBC: Yes, Port: 9000.');
  }
}

main();
