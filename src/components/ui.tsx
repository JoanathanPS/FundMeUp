import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import type { Profile } from '../domain/types'
import { hueOf, initials } from '../lib/format'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink/85',
  secondary: 'border border-line-2 bg-surface text-ink hover:border-ink-3',
  ghost: 'text-ink-2 hover:text-ink hover:bg-line/50',
  danger: 'border border-danger/40 text-danger hover:bg-danger-soft',
}
const base =
  'inline-flex items-center justify-center gap-2 rounded-md px-4 h-10 text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap'

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={cx(base, variants[variant], className)} {...p} />
}

export function ButtonLink({ variant = 'primary', className, ...p }: LinkProps & { variant?: Variant }) {
  return <Link className={cx(base, variants[variant], className)} {...p} />
}

const field =
  'w-full rounded-md border border-line-2 bg-surface px-3 text-sm text-ink placeholder:text-ink-3 focus:border-escrow focus:outline-none focus:ring-2 focus:ring-escrow/20'

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(field, 'h-10', className)} {...p} />
}

export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(field, 'py-2 leading-relaxed', className)} {...p} />
}

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(field, 'h-10 pr-8', className)} {...p}>
      {children}
    </select>
  )
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-ink-3">{hint}</span>}
    </label>
  )
}

type Tone = 'neutral' | 'money' | 'escrow' | 'review' | 'danger'
const tones: Record<Tone, string> = {
  neutral: 'bg-line/60 text-ink-2',
  money: 'bg-money-soft text-money',
  escrow: 'bg-escrow-soft text-escrow',
  review: 'bg-review-soft text-review',
  danger: 'bg-danger-soft text-danger',
}
export function Pill({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', tones[tone], className)}>
      {children}
    </span>
  )
}

export function Avatar({ profile, size = 36 }: { profile: Pick<Profile, 'id' | 'displayName'>; size?: number }) {
  const h = hueOf(profile.id)
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full font-medium"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: `hsl(${h} 35% 85%)`,
        color: `hsl(${h} 45% 25%)`,
      }}
    >
      {initials(profile.displayName)}
    </span>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'money' | 'escrow' | 'review' }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-ink-3">{label}</div>
      <div
        className={cx(
          'tabular mt-1 font-serif text-2xl',
          tone === 'money' && 'text-money',
          tone === 'escrow' && 'text-escrow',
          tone === 'review' && 'text-review',
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-ink-3">{sub}</div>}
    </div>
  )
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="border-b border-line pb-8 pt-10 sm:pt-14">
      {eyebrow && <div className="mb-3 text-xs uppercase tracking-[0.14em] text-ink-3">{eyebrow}</div>}
      <h1 className="max-w-3xl text-4xl leading-[1.08] sm:text-5xl">{title}</h1>
      {children && <div className="mt-4 max-w-2xl text-ink-2">{children}</div>}
    </header>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-2 px-6 py-10 text-center">
      <div className="font-serif text-lg">{title}</div>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-ink-2">{children}</div>}
    </div>
  )
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('mt-12', className)}>
      <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-line pb-2">
        <h2 className="text-2xl">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
