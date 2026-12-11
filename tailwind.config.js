/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        marino: {
          50: '#f2f5f9',
          100: '#e3e9f1',
          200: '#c4d1e1',
          600: '#2b4c74',
          700: '#1e3a5f',
          800: '#172d4a',
          900: '#0f1f33',
          400: '#7d9cc2',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
