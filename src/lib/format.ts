import type { Paise } from '../domain/types'

const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const compactFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 })

/** ₹1,23,456 — Indian digit grouping, no paise. */
export const inr = (p: Paise) => inrFmt.format(Math.round(p / 100))

/** ₹1.2L / ₹3.4Cr — for tight spaces. */
export function inrShort(p: Paise): string {
  const r = p / 100
  if (r >= 1e7) return `₹${compactFmt.format(r / 1e7)}Cr`
  if (r >= 1e5) return `₹${compactFmt.format(r / 1e5)}L`
  if (r >= 1e3) return `₹${compactFmt.format(r / 1e3)}k`
  return inr(p)
}

export const toPaise = (rupees: number | string) => Math.round(Number(rupees) * 100)

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
export const formatDate = (iso: string) => dateFmt.format(new Date(iso))

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.round((now - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`
  const mo = Math.round(d / 30)
  if (mo < 12) return `${mo} month${mo === 1 ? '' : 's'} ago`
  return formatDate(iso)
}

export function daysUntil(isoDate: string, now = Date.now()): number {
  return Math.ceil((new Date(isoDate).getTime() - now) / 86_400_000)
}

export const pct = (x: number) => `${Math.round(x * 100)}%`

export function initials(name: string): string {
  return name
    .replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

/** Stable hue from an id, for monogram avatars. */
export function hueOf(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360
  return h
}
