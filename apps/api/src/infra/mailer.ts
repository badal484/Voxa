import type { Env } from '../config/env.js';
import type { Logger } from '../lib/logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}

/** Development only: writes emails to the log instead of sending them. */
export class ConsoleMailer implements Mailer {
  constructor(private readonly logger: Logger) {}
  async send(message: EmailMessage): Promise<void> {
    this.logger.info(
      { email: { to: message.to, subject: message.subject } },
      `\n${message.text}\n`,
    );
  }
}

export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}
  async send(message: EmailMessage): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, ...message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
  }
}

export function createMailer(env: Env, logger: Logger): Mailer {
  if (env.EMAIL_PROVIDER === 'resend') return new ResendMailer(env.RESEND_API_KEY!, env.EMAIL_FROM);
  return new ConsoleMailer(logger);
}

export function otpEmail(to: string, code: string, minutes: number): EmailMessage {
  return {
    to,
    subject: `${code} is your Voxa code`,
    text: `Your Voxa sign-in code is ${code}.\n\nIt works for ${minutes} minutes. If you didn't ask for it, you can ignore this email.`,
    html: `<div style="font-family:Inter,Arial,sans-serif;color:#12142B;max-width:480px">
<p style="font-size:16px">Your Voxa sign-in code:</p>
<p style="font-size:34px;font-weight:700;letter-spacing:6px;color:#5146E5">${code}</p>
<p style="font-size:14px;color:#4A4E69">It works for ${minutes} minutes. If you didn't ask for it, you can ignore this email.</p>
</div>`,
  };
}
