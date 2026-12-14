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
