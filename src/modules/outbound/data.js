// Pengolahan data import Excel Outbound & kompresi untuk sinkron Firebase (dipindah dari data-processing.js & state-and-compression.js).

export const FB_OUTBOUND_ROOT = 'prDcOutboundMonitoring';
const pad = (n) => String(n).padStart(2, '0');
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatDateTime(d) {
  if (!(d instanceof Date) || isNaN(d)) return '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function formatDateTimeShort(d) {
  if (!(d instanceof Date) || isNaN(d)) return '-';
  return `${pad(d.getDate())} ${MONTH_SHORT[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getFieldValue(row, possibleKeys) {
  const rowKeys = Object.keys(row);
  for (const key of possibleKeys) {
    const foundKey = rowKeys.find((k) => k.trim().toLowerCase() === key.toLowerCase());
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) return row[foundKey];
  }
  return null;
}

// Baris mentah dari sheet_to_json -> data terstruktur. Aging = selisih hari kalender terhadap `now`; shift dari jam complete (00-08, 08-16, 16-24).
export function processRows(data, now = new Date()) {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return data.map((row) => {
    let agingDays = 0;
    const rawCompleteTime = getFieldValue(row, ['Complete Time', 'Completion Time', 'Packed Time', 'Finished Time']);
    let formattedTimeStr = '-', shift = 'Shift 1', compDateObj = null;

    if (rawCompleteTime) {
      const compDate = rawCompleteTime instanceof Date ? rawCompleteTime : new Date(rawCompleteTime);
      if (!isNaN(compDate)) {
        compDateObj = compDate;
        agingDays = Math.floor((todayStart - new Date(compDate.getFullYear(), compDate.getMonth(), compDate.getDate())) / (1000 * 60 * 60 * 24));
        if (agingDays < 0) agingDays = 0;
        formattedTimeStr = formatDateTime(compDate);
        const hour = compDate.getHours();
        if (hour >= 0 && hour < 8) shift = 'Shift 1';
        else if (hour >= 8 && hour < 16) shift = 'Shift 2';
        else shift = 'Shift 3';
      }
    }

    const toNo = getFieldValue(row, ['Transfer Order Number', 'TO Number', 'No TO', 'TO No', 'Order No']) || '-';
    const spxNo = getFieldValue(row, ['SPX Tracking Number', 'SPX Tracking No', 'Tracking Number', 'SPX No', 'Waybill Number', 'Waybill No', 'Airway Bill', 'AWB', 'Resi', 'No Resi', 'Parcel ID', 'SPX ID']) || '-';
    const operatorVal = getFieldValue(row, ['Operator', 'Last Packer', 'Packer', 'Packed By', 'Operator Name', 'Packer Name', 'Created By', 'User', 'Account', 'Worker', 'Staging Operator']) || '-';
    const isHv = String(getFieldValue(row, ['TO High Value', 'High Value', 'HV']) || '').trim().toUpperCase() === 'Y';
    const dgValue = String(getFieldValue(row, ['Dangerous Goods', 'Liquid']) || '').trim().toUpperCase();
    const isLiquid = dgValue.includes('TYPE A') || dgValue.includes('TYPE B');

    return {
      toNo: String(toNo).trim(), spxNo: String(spxNo).trim(), completeTimeStr: formattedTimeStr, completeDateObj: compDateObj, shift,
      lastPacker: String(operatorVal).trim(),
      receiverName: String(getFieldValue(row, ['Receiver Name', 'Destination', 'Hub Name']) || 'Unknown Hub').trim(),
      senderName: String(getFieldValue(row, ['Sender Name', 'Origin']) || '').trim(),
      packingMethod: getFieldValue(row, ['Packing Method', 'Method']) || '',
      isHv, isLiquid, journeyType: getFieldValue(row, ['Journey Type', 'Journey Tipe']) || 'Forward', agingDays,
    };
  });
}

export function applyJourneyFilter(rows, journey) {
  return journey === 'ALL' ? rows : rows.filter((d) => String(d.journeyType).toLowerCase() === String(journey).toLowerCase());
}

// ----- format kolom (satu array per field) + gzip -> base64: ukuran jauh lebih kecil untuk puluhan ribu baris -----
export function toColumnar(rows) {
  if (!rows.length) return { fields: [], length: 0, columns: {} };
  const fields = Object.keys(rows[0]);
  const columns = {};
  fields.forEach((f) => { columns[f] = rows.map((r) => r[f]); });
  return { fields, length: rows.length, columns };
}
export function fromColumnar(columnar) {
  if (!columnar || !columnar.fields || !columnar.length) return [];
  const { fields, length, columns } = columnar;
  const rows = new Array(length);
  for (let i = 0; i < length; i++) {
    const row = {};
    for (let f = 0; f < fields.length; f++) row[fields[f]] = columns[fields[f]][i];
    rows[i] = row;
  }
  return rows;
}
function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  return btoa(binary);
}
function base64ToUint8(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
export async function compressToBase64(jsonStr) {
  const stream = new Blob([jsonStr]).stream().pipeThrough(new CompressionStream('gzip'));
  return uint8ToBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
}
export async function decompressFromBase64(base64) {
  const stream = new Blob([base64ToUint8(base64)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

// Data siap kirim ke Firebase (tanggal jadi ISO string) / dari Firebase (ISO string kembali jadi Date)
export async function packForFirebase(rows) {
  const serializable = rows.map((row) => Object.assign({}, row, { completeDateObj: row.completeDateObj ? row.completeDateObj.toISOString() : null }));
  return compressToBase64(JSON.stringify(toColumnar(serializable)));
}
export async function unpackFromFirebase(dataGz) {
  const rows = fromColumnar(JSON.parse(await decompressFromBase64(dataGz)));
  return rows.map((row) => Object.assign({}, row, { completeDateObj: row.completeDateObj ? new Date(row.completeDateObj) : null }));
}
