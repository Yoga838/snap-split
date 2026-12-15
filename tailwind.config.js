/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          orange: '#F5A623',
          teal: '#35C9C0',
        },
      },
      fontFamily: {
        nunito: ['Nunito', 'sans-serif'],
        courgette: ['Courgette', 'cursive'],
      },
      boxShadow: {
        brutal: '4px 4px 0 0 #111111',
        'brutal-sm': '2px 2px 0 0 #111111',
      },
      borderWidth: {
        3: '3px',
      },
    },
  },
  plugins: [],
};