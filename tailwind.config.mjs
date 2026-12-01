/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}'],
  theme: {
    extend: {
      colors: {
        navy: {
          500: '#0F233F',
          900: '#081323',
        },
        crimson: {
          500: '#B22234',
        },
        charcoal: {
          950: '#0F1217',
          900: '#0F1B2D', // Updated to new Charcoal
          850: '#15253F',
          800: '#1F2630',
          700: '#2A3341',
          600: '#3A4659',
        },
        ivory: {
          50: '#FFFFFF',
          100: '#F6F7F9', // New Soft Ivory
          200: '#E9ECF1',
          300: '#DFD8C5',
          400: '#CEC4AB',
          900: '#2B2821',
        },
        gold: {
          300: '#E4CA97',
          400: '#D8B67A',
          500: '#C6A66A', // Primary Muted Metallic Gold
          600: '#A8894E',
          700: '#8A6D38',
        },
        meridian: {
          gray: '#8C9299', // Soft Neutral Gray
          slate: '#2B3441',
          border: '#2E3846',
          lightBorder: '#E5DFD1',
          muted: '#9DA6B2',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      letterSpacing: {
        widest: '.15em',
        tightest: '-.03em',
      },
      boxShadow: {
        'craft': '0 4px 20px -2px rgba(15, 18, 23, 0.4), 0 2px 6px -1px rgba(15, 18, 23, 0.3)',
        'craft-lift': '0 12px 30px -4px rgba(15, 18, 23, 0.6), 0 4px 12px -2px rgba(15, 18, 23, 0.4)',
        'tactile': '0 2px 8px -1px rgba(0, 0, 0, 0.3), 0 1px 3px -1px rgba(0, 0, 0, 0.2)',
        'gold-glow': '0 0 25px -5px rgba(198, 166, 106, 0.25)',
        'subtle': '0 2px 10px rgba(0, 0, 0, 0.04)',
      },
      transitionTimingFunction: {
        'craft-spring': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
};
