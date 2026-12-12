/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: {
          primary: '#0B0E14',
          card: '#161B22',
          elevated: '#1C222B',
        },
        border: {
          subtle: '#30363D',
        },
        accent: {
          cyan: '#00F2FE',
          emerald: '#00E676',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        cyan: '0 0 20px rgba(0, 242, 254, 0.18)',
        emerald: '0 0 20px rgba(0, 230, 118, 0.2)',
      },
    },
  },
  plugins: [],
};
