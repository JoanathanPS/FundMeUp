/** @type {import('tailwindcss').Config} */
const c = (v) => `rgb(var(--${v}) / <alpha-value>)`
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: c('paper'),
        surface: c('surface'),
        ink: { DEFAULT: c('ink'), 2: c('ink-2'), 3: c('ink-3') },
        line: { DEFAULT: c('line'), 2: c('line-2') },
        money: { DEFAULT: c('money'), soft: c('money-soft') },
        escrow: { DEFAULT: c('escrow'), soft: c('escrow-soft') },
        review: { DEFAULT: c('review'), soft: c('review-soft') },
        danger: { DEFAULT: c('danger'), soft: c('danger-soft') },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      maxWidth: { page: '72rem' },
    },
  },
  plugins: [],
}
