import { DEEP_LINKS, type NotificationCategory } from '@voxa/shared';

export interface Rendered {
  title: string;
  body: string;
  deepLink: string | null;
}

export interface Template {
  category: NotificationCategory;
  render: (v: Record<string, string | number>) => Rendered;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const name = (v: Record<string, string | number>) => (v.name ? `, ${v.name}` : '');

/**
 * Every automatic message. English for now: the template keys stay the same when other
 * languages are added. Keep them short, warm and honest (no fake urgency).
 */
export const TEMPLATES = {
  onboarding_first_session: {
    category: 'reminders',
    render: (v) => ({
      title: `Maya is ready when you are${name(v)}`,
      body: 'Your first conversation takes 5 minutes. Just say hello.',
      deepLink: DEEP_LINKS.today,
    }),
  },
  daily_reminder: {
    category: 'reminders',
    render: (v) => ({
      title: `Your ${v.minutes}-minute session is ready`,
      body: v.focus ? `Today: ${v.focus}.` : 'A short talk with Maya keeps your English moving.',
      deepLink: DEEP_LINKS.today,
    }),
  },
  review_due: {
    category: 'reminders',
    render: (v) => {
      const n = Number(v.count);
      return {
        title: `${n} ${plural(n, 'phrase', 'phrases')} to review`,
        body: "Two minutes now and you'll remember them for weeks.",
        deepLink: DEEP_LINKS.notebook,
      };
    },
  },
  streak_protect: {
    category: 'reminders',
    render: (v) => ({
      title: `Keep your ${v.streak}-day streak`,
      body: 'A quick 3-minute chat before the day ends is enough.',
      deepLink: DEEP_LINKS.today,
    }),
  },
  lapsed: {
    category: 'reminders',
    render: (v) => ({
      title: `We saved your place${name(v)}`,
      body:
        Number(v.days) >= 14
          ? 'Pick up where you left off: your plan adapts to where you are now.'
          : 'Five minutes today keeps what you learned fresh.',
      deepLink: DEEP_LINKS.today,
    }),
  },
  checkin_due: {
    category: 'progress',
    render: () => ({
      title: 'Your progress check-in is ready',
      body: 'Five minutes to see how much your score has moved.',
      deepLink: DEEP_LINKS.checkin,
    }),
  },
  trial_ending: {
    category: 'account',
    render: (v) => ({
      title: 'Your free trial ends soon',
      body: `It ends on ${v.date}. Keep going, or cancel any time in your store settings before then.`,
      deepLink: DEEP_LINKS.paywall,
    }),
  },
  support_reply: {
    category: 'account',
    render: (v) => ({
      title: `We replied to your request #${v.number}`,
      body: 'Tap to read our answer.',
      deepLink: DEEP_LINKS.support,
    }),
  },
  billing_issue: {
    category: 'account',
    render: () => ({
      title: "We couldn't renew your plan",
      body: 'Please update your payment details in your store settings to keep your progress plan.',
      deepLink: DEEP_LINKS.paywall,
    }),
  },
  offer_available: {
    category: 'offers',
    render: (v) => ({
      title: String(v.title),
      body: String(v.label),
      deepLink: DEEP_LINKS.offer,
    }),
  },
  campaign: {
    category: 'product',
    render: (v) => ({
      title: String(v.title),
      body: String(v.body),
      deepLink: v.deepLink ? String(v.deepLink) : null,
    }),
  },
} satisfies Record<string, Template>;
export type TemplateKey = keyof typeof TEMPLATES;

/** Values a campaign may use in its text: {{name}}. Anything else is a mistake to fix first. */
export const CAMPAIGN_VARIABLES = ['name'] as const;

export function fillVariables(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => vars[k] ?? '');
}

/** Unknown or malformed {{variables}} in campaign text. */
export function badVariables(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) {
    if (!(CAMPAIGN_VARIABLES as readonly string[]).includes(m[1] ?? '')) out.push(m[0]);
  }
  if (/\{\{(?![^}]*\}\})/.test(text)) out.push('{{ (not closed)');
  return out;
}
