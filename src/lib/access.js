// Dipindah dari auth-guard.js (isi & aturan TIDAK diubah).
// Email yang tidak ada di ACCESS_MAP otomatis dapat akses penuh ke semua tab.
export const ACCESS_MAP = {
  'securty-swat@spx-external.com': ['rest-time'],
  'mmpalangkarayadc@gmail.com': ['outbound'],
};

export const ALL_TABS = ['rest-time', 'performance-bagger', 'inbound', 'odyssey', 'outbound', 'inventory-control'];

// Boleh hapus data (tombol "Hapus"). Dipakai modul lama lewat auth-guard.js;
// di modul React nanti dibaca dari useAuth().canDelete.
export const DELETE_ALLOWED_EMAILS = [
  'pratama.daniel@spxexpress.com',
  'rizky.armanda@spxexpress.com',
  'muhammad.reza@spxexpress.com',
  'irwan.faiz@spxexpress.com',
  'muhammad.subli@spx-external.com',
  'nurmila.wati@spx-external.com',
  'dicky.porwanto@spx-external.com',
  'yoga.parera@spxexpress.com',
  'eka.prayogi@spxexpress.com',
];

// Nama welcome screen untuk email yang tidak ikut format firstname.lastname
export const DISPLAY_NAME_MAP = {
  'mmpalangkarayadc@gmail.com': 'Tim MM Palangka Raya',
  'securty-swat@spx-external.com': 'Security SWAT',
};

const lc = (s) => (s || '').toLowerCase();

export function getAllowedTabs(email) {
  const key = Object.keys(ACCESS_MAP).find((k) => lc(k) === lc(email));
  return key ? ACCESS_MAP[key].slice() : ALL_TABS.slice();
}

export function getCanDelete(email) {
  return DELETE_ALLOWED_EMAILS.some((e) => lc(e) === lc(email));
}

export function getDisplayName(email) {
  const key = Object.keys(DISPLAY_NAME_MAP).find((k) => lc(k) === lc(email));
  if (key) return DISPLAY_NAME_MAP[key];
  const local = (email || '').split('@')[0];
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (!parts.length) return email || '';
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
}
