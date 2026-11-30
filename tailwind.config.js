/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef7f1',
          100: '#d5ecdd',
          200: '#aed9bd',
          300: '#7fbf98',
          400: '#4fa273',
          500: '#2f855a',
          600: '#256b48',
          700: '#1e543a',
          800: '#193f2d',
          900: '#143324',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
