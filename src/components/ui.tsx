import { Check, Info, Loader2, TriangleAlert, X } from 'lucide-react';
import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { num, useApp } from '../lib/app';

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

// ───────────── buttons ─────────────

type Variant = 'primary' | 'olive' | 'outline' | 'ghost' | 'whatsapp' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-saffron-500 text-ink hover:bg-saffron-400 active:bg-saffron-600 font-semibold',
  olive: 'bg-olive-800 text-sand-50 hover:bg-olive-700 active:bg-olive-900 font-semibold',
  outline: 'border border-sand-300 bg-white text-ink hover:border-olive-600 hover:bg-olive-50 font-medium',
  ghost: 'text-olive-800 hover:bg-olive-100 font-medium',
  whatsapp: 'bg-wa-dark text-white hover:brightness-110 font-semibold',
  danger: 'bg-clay-600 text-white hover:bg-clay-700 font-semibold',
};
const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3 text-[13px] rounded-lg gap-1.5',
  md: 'h-11 px-4 text-sm rounded-xl gap-2',
  lg: 'h-13 px-6 text-base rounded-xl gap-2.5',
};

export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra = '') =>
  cx('inline-flex items-center justify-center whitespace-nowrap transition-colors disabled:opacity-50 disabled:pointer-events-none select-none', VARIANTS[variant], SIZES[size], extra);

export function Button({ variant = 'primary', size = 'md', loading, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || loading} className={buttonClass(variant, size, className)}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ variant = 'primary', size = 'md', className, ...rest }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link {...rest} className={buttonClass(variant, size, className)} />;
}

export function AButton({ variant = 'primary', size = 'md', className, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size }) {
  return <a {...rest} className={buttonClass(variant, size, className)} />;
}

// ───────────── form fields ─────────────

const inputClass = 'w-full h-11 rounded-xl border border-sand-300 bg-white px-3 text-[15px] text-ink placeholder:text-sand-400 focus:border-olive-600 focus:outline-none focus:ring-2 focus:ring-olive-200 disabled:bg-sand-100 disabled:text-sand-600';

export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1 block text-[13px] font-medium text-sand-700">{label}</span>}
      {children}
      {error ? <span className="mt-1 block text-xs text-clay-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-sand-500">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...rest} className={cx(inputClass, invalid && 'border-clay-600', className)} />;
}

/** Numeric input that keeps "empty" distinct from zero. */
export function NumberInput({ value, onValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number | null; onValue(value: number | null): void; invalid?: boolean }) {
  return (
    <Input
      {...rest}
      type="number"
      inputMode="decimal"
      dir="ltr"
      className={cx('text-start tnum', rest.className)}
      value={value ?? ''}
      onChange={(e) => onValue(e.target.value === '' ? null : Number(e.target.value))}
    />
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cx(inputClass, 'appearance-none bg-[length:16px] bg-no-repeat pe-3 ps-9 [background-position:left_0.75rem_center]', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236e6757' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cx(inputClass, 'h-auto min-h-24 py-2.5 leading-relaxed', className)} />;
}

/** Pill toggle for yes/no features (mamad, parking…). */
export function Chip({ checked, onChange, children, className }: { checked: boolean; onChange(next: boolean): void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cx(
        'inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors',
        checked ? 'border-olive-800 bg-olive-800 text-sand-50' : 'border-sand-300 bg-white text-sand-700 hover:border-olive-600',
        className,
      )}
    >
      {checked && <Check className="size-3.5" aria-hidden />}
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange(value: T): void; options: Array<{ value: T; label: ReactNode }>; className?: string }) {
  return (
    <div role="radiogroup" className={cx('inline-flex rounded-xl border border-sand-300 bg-white p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium transition-colors', value === o.value ? 'bg-olive-800 text-sand-50' : 'text-sand-700 hover:bg-sand-100')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ───────────── surfaces ─────────────

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx('rounded-2xl border border-sand-200 bg-white', className)}>
      {children}
    </div>
  );
}

export function Page({ children, narrow, className }: { children: ReactNode; narrow?: boolean; className?: string }) {
  return <div className={cx('mx-auto w-full px-4 py-6 sm:py-10', narrow ? 'max-w-2xl' : 'max-w-6xl', className)}>{children}</div>;
}

export function PageHeader({ title, lead, kicker }: { title: ReactNode; lead?: ReactNode; kicker?: ReactNode }) {
  return (
    <header className="mb-6">
      {kicker && <p className="mb-1 text-[13px] font-semibold text-olive-600">{kicker}</p>}
      <h1 className="text-2xl sm:text-3xl">{title}</h1>
      {lead && <p className="mt-2 max-w-2xl text-sand-700">{lead}</p>}
    </header>
  );
}

type Tone = 'olive' | 'saffron' | 'sand' | 'clay';
const TONES: Record<Tone, string> = {
  olive: 'bg-olive-100 text-olive-800',
  saffron: 'bg-saffron-300/50 text-[#6b4300]',
  sand: 'bg-sand-200 text-sand-700',
  clay: 'bg-clay-50 text-clay-700',
};

export function Badge({ tone = 'sand', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', TONES[tone], className)}>{children}</span>;
}

export function Notice({ tone = 'info', title, children, className }: { tone?: 'info' | 'warn' | 'error' | 'ok'; title?: ReactNode; children?: ReactNode; className?: string }) {
  const styles = {
    info: 'border-sand-200 bg-sand-100 text-sand-700',
    warn: 'border-saffron-400/60 bg-saffron-300/25 text-[#5c3a00]',
    error: 'border-clay-600/30 bg-clay-50 text-clay-700',
    ok: 'border-olive-300 bg-olive-50 text-olive-800',
  }[tone];
  const Icon = tone === 'info' ? Info : tone === 'ok' ? Check : TriangleAlert;
  return (
    <div className={cx('flex gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed', styles, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/** The legal disclaimer shown under every tool. */
export function Disclaimer({ className }: { className?: string }) {
  const { t } = useApp();
  return (
    <Notice className={className}>
      {t(
        'معلومات عامة فقط وليست استشارة قانونية أو ضريبية أو مالية. لكل حالة ظروفها — استشر محامياً قبل اتخاذ أي قرار.',
        'מידע כללי בלבד, ואינו ייעוץ משפטי, מיסויי או פיננסי. לכל מקרה נסיבות משלו — התייעצו עם עורך דין לפני קבלת החלטה.',
      )}
    </Notice>
  );
}

export function Money({ value, className, per }: { value: number | null | undefined; className?: string; per?: ReactNode }) {
  return (
    <span className={cx('tnum whitespace-nowrap', className)}>
      <bdi dir="ltr">₪{num(value)}</bdi>
      {per && <span className="ms-1 text-[0.7em] font-normal text-sand-600">{per}</span>}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-5 animate-spin text-olive-600', className)} aria-label="loading" />;
}

export function Empty({ title, children, icon }: { title: ReactNode; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-sand-300 bg-sand-100/60 px-6 py-10 text-center">
      {icon && <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-olive-100 text-olive-700">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-sm text-sand-700">{children}</div>}
    </div>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose(): void; title: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <button type="button" className="absolute inset-0 bg-ink/50" aria-label="close" onClick={onClose} />
      <div className="rise relative max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-sand-50 p-5 pb-8 sm:max-w-md sm:rounded-3xl sm:pb-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg">{title}</h2>
          <button type="button" onClick={onClose} className="flex size-9 items-center justify-center rounded-full hover:bg-sand-200" aria-label="close">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Stat({ label, value, sub, strong }: { label: ReactNode; value: ReactNode; sub?: ReactNode; strong?: boolean }) {
  return (
    <div className={cx('rounded-xl border p-3.5', strong ? 'border-olive-800 bg-olive-800 text-sand-50' : 'border-sand-200 bg-white')}>
      <p className={cx('text-xs', strong ? 'text-olive-200' : 'text-sand-600')}>{label}</p>
      <p className="mt-0.5 text-xl font-bold tnum">{value}</p>
      {sub && <p className={cx('mt-0.5 text-xs', strong ? 'text-olive-200' : 'text-sand-500')}>{sub}</p>}
    </div>
  );
}
