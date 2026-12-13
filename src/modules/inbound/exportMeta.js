import { C, normStatus, normShift } from './sheet.js';

export const EXP_STATUS_LABEL = { '': 'All', Early: 'Early Arrival', Ontime: 'On Time', Late: 'Late Arrival' };
export const EXP_COLS = [
  { h: 'No' },
  { h: 'LT', f: function (r) { return r[C.lt]; } },
  { h: 'Vendor', f: function (r) { return r[C.vendor]; } },
  { h: 'Type', f: function (r) { return r[C.type]; } },
  { h: 'Route', f: function (r) { return r[C.route]; } },
  { h: 'Parcel', f: function (r) { return r[C.parcel]; } },
  { h: 'Nopol', f: function (r) { return r[C.nopol]; } },
  { h: 'Driver', f: function (r) { return r[C.driver]; } },
  { h: 'STA', f: function (r) { return r[12]; } },
  { h: 'ATA', f: function (r) { return r[C.ata]; } },
  { h: 'Status', f: function (r) { return normStatus(r[C.status]) || r[C.status]; } },
  { h: 'Shift', f: function (r) { return normShift(r[C.shift]); } },
  { h: 'Arr-Unload', f: function (r) { return r[C.durUnload]; } },
  { h: 'Unload-Finish', f: function (r) { return r[C.durFinishUnload]; } },
  { h: 'Arr-Finish', f: function (r) { return r[C.durFinish]; } }
];
export const EXP_STATUS_COL = 10;
// teks aman buat font bawaan jsPDF (helvetica = Latin-1 saja)
export function pdfTxt(v) { const t = String(v == null ? '' : v).replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '').replace(/\s+/g, ' ').trim(); return t || '-'; }

