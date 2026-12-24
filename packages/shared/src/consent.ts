import { z } from 'zod';
import { emailSchema } from './auth.js';

/**
 * Parental consent for learners under 13 (child mode). Until a parent approves, a child can
 * look around but not talk to the coach: speaking sends their voice, which children's privacy
 * laws treat as personal data. See docs/adr/0011-parental-consent.md.
 */
export const PARENTAL_CONSENT_STATUSES = [
  /** 13 or older: no consent needed. */
  'not_needed',
  /** Under 13 and no parent asked yet. */
  'needed',
  /** Email sent; waiting for the parent. */
  'pending',
  'granted',
  /** The parent said no or withdrew consent. */
  'refused',
] as const;
export const parentalConsentStatusSchema = z.enum(PARENTAL_CONSENT_STATUSES);
export type ParentalConsentStatus = z.infer<typeof parentalConsentStatusSchema>;

export const parentalConsentSchema = z.object({
  status: parentalConsentStatusSchema,
  /** Shown back to the child, masked (e.g. "p•••@gmail.com"). */
  parentEmail: z.string().nullable(),
});
export type ParentalConsent = z.infer<typeof parentalConsentSchema>;

/** POST /v1/me/parental-consent */
export const requestParentalConsentBodySchema = z.object({ parentEmail: emailSchema }).strict();
export type RequestParentalConsentBody = z.infer<typeof requestParentalConsentBodySchema>;

/** What the parent's page can do (form field `action`). */
export const PARENT_ACTIONS = ['approve', 'refuse', 'delete'] as const;
export const parentActionBodySchema = z
  .object({ action: z.enum(PARENT_ACTIONS), confirm: z.literal('yes').optional() })
  .refine((v) => v.action !== 'delete' || v.confirm === 'yes', {
    message: "Tick the box to confirm it can't be undone",
    path: ['confirm'],
  });

/** Hides most of an email address. */
export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}•••@${domain}`;
}
