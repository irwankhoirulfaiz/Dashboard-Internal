// Command Palette: ketik "/" di kolom chat. Tiap command di-map ke kalimat pertanyaan yang sudah kena kata kunci deteksi topik di engine.
export const SLASH_COMMANDS = [
  { cmd: '/late', icon: '🕒', label: 'Late Arrival', desc: 'Cek unit yang Late Arrival hari ini', query: 'Ada unit Late Arrival hari ini?' },
  { cmd: '/convoy', icon: '🚚', label: 'Convoy', desc: 'Cek unit yang jalan Convoy/beriringan', query: 'Ada unit Convoy hari ini?' },
  { cmd: '/report', icon: '📋', label: 'Report Trip', desc: 'Rekap lengkap trip Inbound hari ini', query: 'Buatkan report lengkap trip Inbound hari ini' },
  { cmd: '/vendor', icon: '🏢', label: 'Vendor', desc: 'Analisa performa & keterlambatan vendor', query: 'Vendor mana yang paling sering telat?' },
  { cmd: '/queue', icon: '🚦', label: 'Antrian Inbound', desc: 'Report Antrian Inbound (ECO vs STD)', query: 'Buatkan Report Antrian Inbound (ECO vs STD) hari ini' },
  { cmd: '/stock', icon: '📦', label: 'Stock', desc: 'Cek stock inventory yang udah menipis', query: 'Stock barang apa aja yang udah menipis?' },
  { cmd: '/dw', icon: '👷', label: 'DW Fulfillment', desc: 'Report pemenuhan Daily Worker', query: 'Buatkan Report DW Fulfillment hari ini' },
  { cmd: '/summary', icon: '🧾', label: 'Summary', desc: 'Rekap semua trip hari ini', query: 'Rekap semua trip hari ini' },
  { cmd: '/panduan', icon: '📖', label: 'Panduan Rest Time', desc: 'Cara pakai Rest Time & Asset Usage Monitoring', query: 'Jelasin cara pakai Rest Time Monitoring dari awal sampai akhir' },
  { cmd: '/prework', icon: '📝', label: 'Panduan Pre-Work', desc: 'Kenapa Check In diblok Pre-Work & solusinya', query: 'Kenapa Check In di Rest Time bisa diblok karena Pre-Work dan gimana solusinya?' },
];

export function matchCommands(value) {
  if (!value.startsWith('/')) return [];
  const token = value.slice(1).toLowerCase();
  return SLASH_COMMANDS.filter((c) => c.cmd.slice(1).toLowerCase().startsWith(token) || c.label.toLowerCase().includes(token));
}
