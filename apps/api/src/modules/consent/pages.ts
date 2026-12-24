import type { EmailMessage } from '../../infra/mailer.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What Voxa keeps about a child, in plain words (the same list on the email and the page). */
const WHAT_WE_KEEP = [
  'Their voice while they talk to the coach, turned into text. We keep the text, not the recording.',
  'The English mistakes the coach corrects, and words saved to practise later.',
  'Their age band, first language, goals and progress.',
];
const WHAT_WE_DONT = [
  'No ads, offers or marketing messages.',
  'The coach never asks for their name, school, address, phone number, photos or location.',
  'Nothing personal from their conversations is remembered between sessions.',
];

export function consentEmail(to: string, link: string): EmailMessage {
  const list = (items: string[]) => items.map((i) => `- ${i}`).join('\n');
  return {
    to,
    subject: 'Your child would like to practise English with Voxa',
    text: `Hello,

Someone under 13 gave your email when they signed up for Voxa, an app where learners practise speaking English with an AI coach. We need a parent to agree before they can talk to the coach.

What we keep:
${list(WHAT_WE_KEEP)}

What we never do:
${list(WHAT_WE_DONT)}

Say yes or no here (you can change your mind at any time with the same link, so keep this email):
${link}

If you don't know who this is, you can ignore this email: nothing changes until you say yes.

Voxa`,
    html: `<div style="font-family:Inter,Arial,sans-serif;color:#12142B;max-width:520px;line-height:1.5">
<p style="font-size:18px;font-weight:700">Your child would like to practise English with Voxa</p>
<p>Someone under 13 gave your email when they signed up for Voxa, an app where learners practise speaking English with an AI coach. We need a parent to agree before they can talk to the coach.</p>
<p><b>What we keep</b></p><ul>${WHAT_WE_KEEP.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
<p><b>What we never do</b></p><ul>${WHAT_WE_DONT.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
<p><a href="${esc(link)}" style="display:inline-block;background:#5146E5;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">Say yes or no</a></p>
<p style="font-size:13px;color:#4A4E69">You can change your mind at any time with the same link, so keep this email. If you don't know who this is, ignore it: nothing changes until you say yes.</p>
</div>`,
  };
}

const STATUS_TEXT: Record<string, string> = {
  pending: 'Your child is waiting for your answer.',
  granted: 'You said yes. Your child can talk to the coach.',
  refused: 'You said no. Your child can look around the app but cannot talk to the coach.',
};

/** The parent's page: what we keep, and yes / no / delete. Plain HTML, no scripts. */
export function parentPage(status: string, notice?: string): string {
  const button = (action: string, label: string, primary = false) =>
    `<button name="action" value="${action}" style="font:inherit;padding:12px 18px;border-radius:12px;border:${primary ? '0' : '1px solid #C9CBE0'};background:${primary ? '#5146E5' : '#fff'};color:${primary ? '#fff' : '#12142B'};font-weight:600;cursor:pointer">${esc(label)}</button>`;
  const actions =
    status === 'granted'
      ? button('refuse', 'Withdraw consent')
      : status === 'refused'
        ? button('approve', 'Say yes after all', true)
        : `${button('approve', 'Yes, they can use Voxa', true)} ${button('refuse', 'No')}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Voxa: parent's consent</title></head>
<body style="font-family:Inter,Arial,sans-serif;color:#12142B;background:#F6F6FB;margin:0;padding:24px">
<main style="max-width:560px;margin:0 auto;background:#fff;border-radius:20px;padding:28px;line-height:1.5">
<h1 style="font-size:24px;margin:0 0 8px">Voxa for your child</h1>
${notice ? `<p role="status" style="background:#EEF0FF;padding:12px 14px;border-radius:12px">${esc(notice)}</p>` : ''}
<p><b>${esc(STATUS_TEXT[status] ?? '')}</b></p>
<p>Voxa is an app where learners practise speaking English with an AI coach. Children under 13 need a parent's yes before they can talk to it.</p>
<h2 style="font-size:17px">What we keep</h2><ul>${WHAT_WE_KEEP.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
<h2 style="font-size:17px">What we never do</h2><ul>${WHAT_WE_DONT.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
<form method="post" style="display:flex;gap:10px;flex-wrap:wrap;margin:20px 0">${actions}</form>
<h2 style="font-size:17px">Delete the account</h2>
<p>This removes the account and everything in it. It can't be undone.</p>
<form method="post"><label style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><input type="checkbox" name="confirm" value="yes" required> I understand this can't be undone</label>${button('delete', 'Delete the account and its data')}</form>
<p style="font-size:13px;color:#4A4E69;margin-top:24px">Keep the email with this link: it's how you change your answer later. Questions: support@voxa.app</p>
</main></body></html>`;
}

const shell = (
  title: string,
  body: string,
) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Voxa</title></head>
<body style="font-family:Inter,Arial,sans-serif;color:#12142B;background:#F6F6FB;padding:24px">
<main style="max-width:560px;margin:0 auto;background:#fff;border-radius:20px;padding:28px;line-height:1.5">
<h1 style="font-size:22px">${title}</h1><p>${body}</p>
</main></body></html>`;

export const deletedPage = () =>
  shell(
    'The account is being deleted',
    'Everything in it will be gone within a day. Thank you for letting us know.',
  );

export function closedPage(): string {
  return shell(
    'This link no longer works',
    'The account was deleted, or a newer email replaced this link. Questions: support@voxa.app',
  );
}
