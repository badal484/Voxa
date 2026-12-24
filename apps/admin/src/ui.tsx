import {
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark disabled:bg-brand/40',
  secondary: 'bg-white text-ink border border-line hover:bg-canvas disabled:text-ink-soft/50',
  danger: 'bg-bad text-white hover:bg-bad/90 disabled:bg-bad/40',
  ghost: 'text-brand hover:bg-brand-soft',
};

export function Button({
  variant = 'primary',
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:cursor-not-allowed',
        VARIANTS[variant],
        className,
      )}
    />
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="block text-xs text-ink-soft">{hint}</span>}
    </label>
  );
}

const control =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm placeholder:text-ink-soft/60 focus:border-brand';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...p} className={cx(control, p.className)} />
);
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={cx(control, p.className)} />
);
export const TextArea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={cx(control, 'min-h-24', p.className)} />
);

export function Card({
  title,
  actions,
  children,
  className,
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('rounded-2xl border border-line bg-white p-5 shadow-sm', className)}>
      {(title || actions) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

const TONES = {
  neutral: 'bg-canvas text-ink-soft',
  brand: 'bg-brand-soft text-brand',
  good: 'bg-good/10 text-good',
  warn: 'bg-warn/10 text-warn',
  bad: 'bg-bad/10 text-bad',
};
export const Badge = ({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) => (
  <span className={cx('inline-flex rounded-full px-2 py-0.5 text-xs font-semibold', TONES[tone])}>
    {children}
  </span>
);

export const statusTone = (s: string): keyof typeof TONES =>
  (
    ({
      active: 'good',
      done: 'good',
      approved: 'brand',
      sending: 'brand',
      granted: 'good',
      trial: 'brand',
      pending_approval: 'warn',
      paused: 'warn',
      billing_issue: 'warn',
      draft: 'neutral',
      disabled: 'bad',
      cancelled: 'bad',
      ended: 'neutral',
      expired: 'neutral',
    }) as const
  )[s] ?? 'neutral';

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-ink-soft">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-soft">{sub}</div>}
    </div>
  );
}

export function Table({
  head,
  children,
  empty,
}: {
  head: string[];
  children: ReactNode;
  empty?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="px-3 py-8 text-center text-sm text-ink-soft">Nothing here yet.</p>}
    </div>
  );
}
export const Td = ({ children, className }: { children: ReactNode; className?: string }) => (
  <td className={cx('px-3 py-2.5 align-top', className)}>{children}</td>
);

export const ErrorText = ({ error }: { error: unknown }) =>
  error ? (
    <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
      {error instanceof Error ? error.message : String(error)}
    </p>
  ) : null;

/** A sensitive action: asks for a reason that goes into the audit log. */
export function ReasonButton({
  label,
  confirm,
  variant = 'secondary',
  onSubmit,
  disabled,
}: {
  label: string;
  confirm: string;
  variant?: Variant;
  onSubmit: (reason: string) => Promise<unknown>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!open) {
    return (
      <Button variant={variant} disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-xl border border-line bg-canvas p-3">
      <Field label={confirm} hint="Saved in the audit log.">
        <Input
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (at least 5 characters)"
        />
      </Field>
      <ErrorText error={error} />
      <div className="flex gap-2">
        <Button
          variant={variant === 'secondary' ? 'primary' : variant}
          disabled={reason.trim().length < 5 || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onSubmit(reason.trim());
              setOpen(false);
              setReason('');
            } catch (e) {
              setError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          Confirm
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '–';
export const PageTitle = ({ children, sub }: { children: ReactNode; sub?: string }) => (
  <div className="mb-6">
    <h1 className="text-2xl font-bold tracking-tight">{children}</h1>
    {sub && <p className="mt-1 text-sm text-ink-soft">{sub}</p>}
  </div>
);
