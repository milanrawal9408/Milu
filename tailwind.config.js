/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{js,ts,jsx,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        island: {
          bg: '#121214',
          card: '#1a1a1e',
          border: 'rgba(255, 255, 255, 0.08)',
          accent: '#6366f1'
        }
      }
    }
  },
  plugins: []
}
