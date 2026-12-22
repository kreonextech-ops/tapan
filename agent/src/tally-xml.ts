import { XMLParser } from 'fast-xml-parser';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  processEntities: { maxTotalExpansions: 200000 },
});

export function escapeXml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatTallyDate(isoDate: string): string {
  // Converts 'YYYY-MM-DD' -> 'YYYYMMDD'
  return isoDate.replace(/-/g, '').slice(0, 8);
}

function companyTag(companyName?: string): string {
  if (!companyName || !companyName.trim()) return '';
  return `<SVCURRENTCOMPANY>${escapeXml(companyName.trim())}</SVCURRENTCOMPANY>`;
}

/**
 * Exports Stock Items with AlterID > lastAlterId using a TDL Collection filter.
 */
export function buildExportStockItemsXml(lastAlterId: number, companyName?: string): string {
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>TapanStockItemsExport</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        ${companyTag(companyName)}
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="TapanStockItemsExport" ISMODIFY="No">
            <TYPE>StockItem</TYPE>
            <FETCH>NAME, GUID, MASTERID, ALTERID, PARENT, BASEUNITS, CLOSINGBALANCE</FETCH>
            <FILTER>TapanAlterFilter</FILTER>
          </COLLECTION>
          <SYSTEM TYPE="Formulae" NAME="TapanAlterFilter">$AlterID &gt; ${Number(lastAlterId) || 0}</SYSTEM>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Exports Ledgers with AlterID > lastAlterId using a TDL Collection filter.
 */
export function buildExportLedgersXml(lastAlterId: number, companyName?: string): string {
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>TapanLedgersExport</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        ${companyTag(companyName)}
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="TapanLedgersExport" ISMODIFY="No">
            <TYPE>Ledger</TYPE>
            <FETCH>NAME, GUID, MASTERID, ALTERID, PARENT, OPENINGBALANCE, CLOSINGBALANCE</FETCH>
            <FILTER>TapanLedgerAlterFilter</FILTER>
          </COLLECTION>
          <SYSTEM TYPE="Formulae" NAME="TapanLedgerAlterFilter">$AlterID &gt; ${Number(lastAlterId) || 0}</SYSTEM>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Exports lightweight GUIDs for deletion reconciliation.
 */
export function buildExportGuidsXml(type: 'Voucher' | 'StockItem', companyName?: string): string {
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>TapanGuids_${type}</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        ${companyTag(companyName)}
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="TapanGuids_${type}" ISMODIFY="No">
            <TYPE>${type}</TYPE>
            <FETCH>GUID</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Exports Vouchers with AlterID > lastAlterId using a TDL Collection filter.
 */
export function buildExportVouchersXml(lastAlterId: number, companyName?: string): string {
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>TapanVouchersExport</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        ${companyTag(companyName)}
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="TapanVouchersExport" ISMODIFY="No">
            <TYPE>Voucher</TYPE>
            <FETCH>GUID, MASTERID, ALTERID, VOUCHERTYPENAME, VOUCHERNUMBER, DATE, NARRATION, PARTYLEDGERNAME, ALLINVENTORYENTRIES.STOCKITEMNAME, ALLINVENTORYENTRIES.ISDEEMEDPOSITIVE, ALLINVENTORYENTRIES.ACTUALQTY, ALLINVENTORYENTRIES.BILLEDQTY, ALLINVENTORYENTRIES.GODOWNNAME</FETCH>
            <FILTER>TapanVoucherAlterFilter</FILTER>
          </COLLECTION>
          <SYSTEM TYPE="Formulae" NAME="TapanVoucherAlterFilter">$AlterID &gt; ${Number(lastAlterId) || 0}</SYSTEM>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Creates/Alters a Godown in Tally (Raw Material, Half Finished, Completed Product).
 */
export function buildImportGodownXml(
  payload: { name: string; parent?: string; tallyGuid?: string },
  companyName?: string
): string {
  const guidTag = payload.tallyGuid ? `<GUID>${escapeXml(payload.tallyGuid)}</GUID>` : '';
  const parentTag =
    payload.parent && payload.parent !== 'Primary'
      ? `<PARENT>${escapeXml(payload.parent)}</PARENT>`
      : '<PARENT/>';
  return `<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>All Masters</REPORTNAME>
        <STATICVARIABLES>
          ${companyTag(companyName)}
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <GODOWN NAME="${escapeXml(payload.name)}" ACTION="Alter">
            ${guidTag}
            <NAME>${escapeXml(payload.name)}</NAME>
            ${parentTag}
          </GODOWN>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

/**
 * Creates/Alters a Stock Item in Tally (auto-creates Unit and Stock Group if needed).
 */
export function buildImportStockItemXml(
  payload: { name: string; unit?: string; parent?: string; tallyGuid?: string; openingBalance?: number },
  companyName?: string
): string {
  const guidTag = payload.tallyGuid ? `<GUID>${escapeXml(payload.tallyGuid)}</GUID>` : '';
  const unit = payload.unit || 'Nos';
  const groupName = payload.parent && payload.parent !== 'Primary' ? payload.parent : '';
  const groupXml = groupName
    ? `<STOCKGROUP NAME="${escapeXml(groupName)}" ACTION="Alter">
            <NAME>${escapeXml(groupName)}</NAME>
            <PARENT/>
          </STOCKGROUP>`
    : '';
  const parentTag = groupName ? `<PARENT>${escapeXml(groupName)}</PARENT>` : '<PARENT/>';
  const openingQty =
    payload.openingBalance && payload.openingBalance > 0
      ? `<OPENINGBALANCE>${payload.openingBalance} ${escapeXml(unit)}</OPENINGBALANCE>`
      : '';

  return `<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>All Masters</REPORTNAME>
        <STATICVARIABLES>
          ${companyTag(companyName)}
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <UNIT NAME="${escapeXml(unit)}" ACTION="Alter">
            <NAME>${escapeXml(unit)}</NAME>
            <ISSIMPLEUNIT>Yes</ISSIMPLEUNIT>
          </UNIT>
          ${groupXml}
          <STOCKITEM NAME="${escapeXml(payload.name)}" ACTION="Alter">
            ${guidTag}
            <NAME>${escapeXml(payload.name)}</NAME>
            ${parentTag}
            <BASEUNITS>${escapeXml(unit)}</BASEUNITS>
            ${openingQty}
          </STOCKITEM>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export interface StockJournalLine {
  stockItemName: string;
  godownName: string;
  qty: number;
  unit: string;
  rate?: number;
}

export interface StockJournalPayload {
  tallyGuid: string;
  voucherDate: string; // YYYY-MM-DD
  voucherNumber?: string;
  narration: string;
  outEntries: StockJournalLine[]; // Consumed (e.g. from Raw Material godown)
  inEntries: StockJournalLine[];  // Produced (e.g. into Half Finished or Completed Product godown)
}

/**
 * Builds a Tally Stock Journal XML (VCHTYPE="Stock Journal") with GUID/REMOTEID for idempotency.
 */
export function buildImportStockJournalXml(
  payload: StockJournalPayload,
  companyName?: string
): string {
  const dateStr = formatTallyDate(payload.voucherDate);

  const outXml = payload.outEntries
    .map((line) => {
      const qtyText = `${line.qty} ${escapeXml(line.unit || 'Nos')}`;
      return `
      <INVENTORYENTRIESOUT.LIST>
        <STOCKITEMNAME>${escapeXml(line.stockItemName)}</STOCKITEMNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <ACTUALQTY>${qtyText}</ACTUALQTY>
        <BILLEDQTY>${qtyText}</BILLEDQTY>
        <BATCHALLOCATIONS.LIST>
          <GODOWNNAME>${escapeXml(line.godownName)}</GODOWNNAME>
          <BATCHNAME>Primary Batch</BATCHNAME>
          <ACTUALQTY>${qtyText}</ACTUALQTY>
          <BILLEDQTY>${qtyText}</BILLEDQTY>
        </BATCHALLOCATIONS.LIST>
      </INVENTORYENTRIESOUT.LIST>`;
    })
    .join('\n');

  const inXml = payload.inEntries
    .map((line) => {
      const qtyText = `${line.qty} ${escapeXml(line.unit || 'Nos')}`;
      return `
      <INVENTORYENTRIESIN.LIST>
        <STOCKITEMNAME>${escapeXml(line.stockItemName)}</STOCKITEMNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <ACTUALQTY>${qtyText}</ACTUALQTY>
        <BILLEDQTY>${qtyText}</BILLEDQTY>
        <BATCHALLOCATIONS.LIST>
          <GODOWNNAME>${escapeXml(line.godownName)}</GODOWNNAME>
          <BATCHNAME>Primary Batch</BATCHNAME>
          <ACTUALQTY>${qtyText}</ACTUALQTY>
          <BILLEDQTY>${qtyText}</BILLEDQTY>
        </BATCHALLOCATIONS.LIST>
      </INVENTORYENTRIESIN.LIST>`;
    })
    .join('\n');

  return `<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          ${companyTag(companyName)}
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER REMOTEID="${escapeXml(payload.tallyGuid)}" VCHTYPE="Stock Journal" ACTION="Create">
            <DATE>${dateStr}</DATE>
            <VOUCHERTYPENAME>Stock Journal</VOUCHERTYPENAME>
            ${payload.voucherNumber ? `<VOUCHERNUMBER>${escapeXml(payload.voucherNumber)}</VOUCHERNUMBER>` : ''}
            <NARRATION>${escapeXml(payload.narration)}</NARRATION>
            ${outXml}
            ${inXml}
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export interface TallyImportResult {
  success: boolean;
  created: number;
  altered: number;
  errors: number;
  errorMessage?: string;
  rawXml: string;
}

export function parseTallyImportResponse(xml: string): TallyImportResult {
  try {
    const parsed = parser.parse(xml);
    const resp = parsed?.RESPONSE || parsed?.ENVELOPE?.BODY?.DATA?.IMPORTRESULT || parsed?.ENVELOPE?.BODY?.IMPORTRESULT;
    const created = Number(resp?.CREATED ?? 0);
    const altered = Number(resp?.ALTERED ?? 0);
    const errors = Number(resp?.ERRORS ?? 0);
    const lineError = resp?.LINEERROR || parsed?.ENVELOPE?.BODY?.DATA?.LINEERROR;

    const success = errors === 0 && !lineError && (created > 0 || altered > 0 || xml.includes('CREATED'));
    return {
      success,
      created,
      altered,
      errors,
      errorMessage: lineError ? String(lineError) : errors > 0 ? 'Tally reported import errors' : undefined,
      rawXml: xml,
    };
  } catch (err) {
    return {
      success: false,
      created: 0,
      altered: 0,
      errors: 1,
      errorMessage: err instanceof Error ? err.message : 'Failed to parse Tally XML response',
      rawXml: xml,
    };
  }
}

export function parseTallyCollection<T = Record<string, unknown>>(xml: string, tagName: string): T[] {
  const parsed = parser.parse(xml);
  const data = parsed?.ENVELOPE?.BODY?.DATA?.COLLECTION;
  if (!data) return [];
  const items = data[tagName];
  if (!items) return [];
  return Array.isArray(items) ? items : [items];
}
