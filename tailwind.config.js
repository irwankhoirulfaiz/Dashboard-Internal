// Tailwind hanya dipakai modul Performance Bagger (dulu lewat Play CDN di performance-bagger.html).
// - Output di-scope ke .mod-performance-bagger oleh postcss.config.js (termasuk preflight),
//   jadi tidak mengubah tampilan shell & modul lain.
// - Mode gelap per-modul: kelas "dark" dipasang di elemen .mod-performance-bagger (bukan di <html>).
export default {
  darkMode: ['variant', '.mod-performance-bagger.dark &'],
  content: ['./src/modules/performance-bagger/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        shopee: { DEFAULT: '#7a1224', dark: '#4e0b17', light: '#9c2436' },
        lavender: { DEFAULT: '#7c6bb0', dark: '#4b3f72', light: '#a89ee0' },
      },
    },
  },
};
