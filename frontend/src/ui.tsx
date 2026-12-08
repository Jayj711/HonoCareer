import {
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

/* ------------------------------- 提示条 ------------------------------- */

export type ToastKind = 'ok' | 'err' | 'info'
interface Toast {
  id: number
  kind: ToastKind
  text: string
}

let toasts: Toast[] = []
let toastSeq = 0
const toastListeners = new Set<() => void>()

function emitToasts() {
  toastListeners.forEach((fn) => fn())
}

export function toast(kind: ToastKind, text: string) {
  const id = ++toastSeq
  toasts = [...toasts, { id, kind, text }].slice(-4)
  emitToasts()
  window.setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    emitToasts()
  }, kind === 'err' ? 6000 : 3000)
}

function subscribeToasts(fn: () => void) {
  toastListeners.add(fn)
  return () => {
    toastListeners.delete(fn)
  }
}

export function Toaster() {
  const list = useSyncExternalStore(subscribeToasts, () => toasts)
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
      {list.map((t) => (
        <div
          key={t.id}
          className={cx(
            'rounded-lg border px-3 py-2 text-sm shadow-lg backdrop-blur',
            t.kind === 'ok' && 'border-emerald-700/60 bg-emerald-950/90 text-emerald-200',
            t.kind === 'err' && 'border-rose-700/60 bg-rose-950/90 text-rose-200',
            t.kind === 'info' && 'border-sky-700/60 bg-sky-950/90 text-sky-200',
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}

/* ------------------------------- 基础控件 ------------------------------- */

type BtnVariant = 'primary' | 'ghost' | 'danger' | 'soft'

export function Btn({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant
  size?: 'sm' | 'md'
}) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1 rounded-md border font-medium transition',
        'disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
        variant === 'primary' &&
          'border-sky-600 bg-sky-600 text-white hover:bg-sky-500',
        variant === 'ghost' &&
          'border-slate-700 bg-transparent text-slate-300 hover:border-slate-500 hover:text-white',
        variant === 'soft' &&
          'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-700/70',
        variant === 'danger' &&
          'border-rose-800 bg-rose-950/60 text-rose-300 hover:bg-rose-900/60',
        className,
      )}
    />
  )
}

const fieldCls =
  'w-full rounded-md border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-sm text-slate-100 ' +
  'outline-none placeholder:text-slate-500 focus:border-sky-600'

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(fieldCls, className)} />
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(fieldCls, 'font-mono text-xs leading-5', className)} />
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(fieldCls, className)} />
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-xs font-medium text-slate-400">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-slate-500">{hint}</span> : null}
    </label>
  )
}

export function Card({
  title,
  desc,
  actions,
  children,
  className,
}: {
  title?: ReactNode
  desc?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('rounded-xl border border-slate-800 bg-slate-900/50', className)}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
          <div>
            {title ? <h2 className="text-sm font-semibold text-slate-100">{title}</h2> : null}
            {desc ? <p className="mt-0.5 text-xs text-slate-500">{desc}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

const TONES: Record<string, string> = {
  gray: 'border-slate-700 bg-slate-800/60 text-slate-300',
  green: 'border-emerald-800 bg-emerald-950/60 text-emerald-300',
  amber: 'border-amber-800 bg-amber-950/60 text-amber-300',
  red: 'border-rose-800 bg-rose-950/60 text-rose-300',
  blue: 'border-sky-800 bg-sky-950/60 text-sky-300',
}

export function Badge({
  tone = 'gray',
  children,
}: {
  tone?: keyof typeof TONES
  children: ReactNode
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] leading-4',
        TONES[tone],
      )}
    >
      {children}
    </span>
  )
}

export function Json({ value, max = 1400 }: { value: unknown; max?: number }) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return (
    <pre className="max-h-72 overflow-auto rounded-md border border-slate-800 bg-slate-950/80 p-2 text-[11px] leading-5 text-slate-300">
      {text.length > max ? `${text.slice(0, max)}\n…（已截断）` : text}
    </pre>
  )
}

export function Empty({ text = '暂无数据' }: { text?: string }) {
  return <p className="py-6 text-center text-xs text-slate-500">{text}</p>
}

export function Spinner() {
  return (
    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-slate-500 border-t-transparent align-middle" />
  )
}

export function Kv({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex gap-2 py-0.5 text-xs">
      <span className="w-24 shrink-0 text-slate-500">{k}</span>
      <span className="min-w-0 break-all text-slate-300">{v}</span>
    </div>
  )
}
