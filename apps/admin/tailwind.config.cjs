/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [require('@snap3d/config/tailwind')],
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
}
