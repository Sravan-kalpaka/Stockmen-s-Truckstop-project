/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        oswald: ['Oswald', 'sans-serif'], // This matches your 'oswald' class
      },
      colors: {
        // Ensures standard colors are available
        zinc: require('tailwindcss/colors').zinc,
        amber: require('tailwindcss/colors').amber,
        emerald: require('tailwindcss/colors').emerald,
        rose: require('tailwindcss/colors').rose,
      }
    },
  },
  plugins: [],
}