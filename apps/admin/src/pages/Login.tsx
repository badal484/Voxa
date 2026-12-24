import type { AdminSessionResponse } from '@voxa/shared';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { post, setToken } from '../api';
import { useAuth } from '../auth';
import { Button, ErrorText, Field, Input } from '../ui';

type Step =
  | { kind: 'email' }
  | { kind: 'code'; email: string }
  | { kind: 'enrol'; token: string; secret: string; uri: string }
  | { kind: 'totp'; token: string };

/** Email code, then the authenticator app (set up on first sign-in). */
export function Login() {
  const { signedIn } = useAuth();
  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    if (step.kind === 'enrol')
      void QRCode.toDataURL(step.uri, { margin: 1, width: 200 }).then(setQr);
  }, [step]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setValue('');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      if (step.kind === 'email') {
        const email = value.trim().toLowerCase();
        await post('/auth/request-code', { email });
        setStep({ kind: 'code', email });
      } else if (step.kind === 'code') {
        const res = await post<AdminSessionResponse>('/auth/verify-code', {
          email: step.email,
          code: value.trim(),
        });
        setToken(res.token);
        if (res.next === 'enrol_totp') {
          const enrol = await post<{ secret: string; otpauthUri: string }>('/auth/totp/enrol');
          setStep({ kind: 'enrol', token: res.token, secret: enrol.secret, uri: enrol.otpauthUri });
        } else {
          setStep({ kind: 'totp', token: res.token });
        }
      } else {
        await post('/auth/totp/verify', { code: value.trim() });
        await signedIn(step.token);
      }
    });

  const copy = {
    email: {
      title: 'Sign in to Voxa Admin',
      label: 'Work email',
      button: 'Email me a code',
      type: 'email',
    },
    code: { title: 'Check your email', label: '6-digit code', button: 'Continue', type: 'text' },
    enrol: {
      title: 'Set up your authenticator',
      label: 'Code from the app',
      button: 'Finish setup',
      type: 'text',
    },
    totp: {
      title: 'Authenticator code',
      label: 'Code from the app',
      button: 'Sign in',
      type: 'text',
    },
  }[step.kind];

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <form
        className="w-full max-w-sm space-y-5 rounded-2xl border border-line bg-white p-7 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-lg bg-brand text-sm font-black text-white"
          >
            V
          </span>
          <span className="text-sm font-semibold text-ink-soft">Voxa Admin</span>
        </div>
        <h1 className="text-xl font-bold">{copy.title}</h1>
        {step.kind === 'code' && (
          <p className="text-sm text-ink-soft">
            If {step.email} has admin access, a code is on its way.
          </p>
        )}
        {step.kind === 'enrol' && (
          <div className="space-y-3 text-sm text-ink-soft">
            <p>
              Scan this with Google Authenticator, 1Password or a similar app. It's required for
              every sign-in.
            </p>
            {qr && (
              <img
                src={qr}
                alt="Authenticator QR code"
                className="mx-auto size-48 rounded-lg border border-line"
              />
            )}
            <p className="break-all rounded-lg bg-canvas p-2 font-mono text-xs">{step.secret}</p>
          </div>
        )}
        <Field label={copy.label}>
          <Input
            autoFocus
            required
            type={copy.type}
            inputMode={step.kind === 'email' ? 'email' : 'numeric'}
            autoComplete={step.kind === 'email' ? 'username' : 'one-time-code'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <ErrorText error={error} />
        <Button type="submit" className="w-full" disabled={busy || !value.trim()}>
          {busy ? 'Please wait…' : copy.button}
        </Button>
      </form>
    </main>
  );
}
