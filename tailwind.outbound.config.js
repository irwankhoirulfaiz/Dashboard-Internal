// Tailwind khusus modul Outbound (dulu Play CDN di outbound.html). Mode gelap per-modul: kelas "dark" di wrapper .mod-outbound.
export default {
  darkMode: ['variant', '.mod-outbound.dark &'],
  content: ['./src/modules/outbound/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        shopee: { DEFAULT: '#7a1224', dark: '#4e0b17', light: '#9c2436' },
        lavender: { DEFAULT: '#7c6bb0', dark: '#4b3f72', light: '#a89ee0' },
      },
    },
  },
};
