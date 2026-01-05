/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#e3f2fd',
          100: '#bbdefb',
          200: '#90caf9',
          300: '#64b5f6',
          400: '#42a5f5',
          500: '#1a73e8',
          600: '#1565c0',
          700: '#0d47a1',
          800: '#0a3d91',
          900: '#003366',
        },
        treasury: {
          blue: '#003366',
          lightBlue: '#1a73e8',
          darkBlue: '#00264d',
        },
        success: {
          light: '#e8f5e9',
          DEFAULT: '#4caf50',
          dark: '#388e3c',
        },
        danger: {
          light: '#ffebee',
          DEFAULT: '#f44336',
          dark: '#c62828',
        },
      },
    },
  },
  plugins: [],
}
