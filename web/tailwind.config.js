/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#0b0d10',
          900: '#11141a',
          850: '#161a21',
          800: '#1b2029',
          700: '#252b36',
          600: '#333b49',
          500: '#475163',
          400: '#6b7689',
          300: '#94a0b4',
          200: '#c3cbd9',
          100: '#e6eaf2',
        },
        accent: {
          400: '#6ea8fe',
          500: '#3d8bfd',
          600: '#1f6feb',
        },
        ok: '#3fb950',
        warn: '#d29922',
        bad: '#f85149',
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Cascadia Mono', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};