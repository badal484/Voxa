import { z } from 'zod';

/**
 * Notification categories. `account` (trial ending, payment problem, security) cannot be
 * switched off; every other category is the learner's choice.
 */
export const NOTIFICATION_CATEGORIES = [
  'account',
  'reminders',
  'progress',
  'coach',
  'product',
  'offers',
] as const;
export const notificationCategorySchema = z.enum(NOTIFICATION_CATEGORIES);
export type NotificationCategory = z.infer<typeof notificationCategorySchema>;
export const MARKETING_CATEGORIES = [
  'product',
  'offers',
] as const satisfies readonly NotificationCategory[];

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');

export const registerDeviceBodySchema = z
  .object({
    token: z.string().min(10).max(4096),
    platform: z.enum(['ios', 'android']),
    appVersion: z.string().max(32).optional(),
    locale: z.string().max(35).optional(),
    /** IANA time zone, sent at every app open so reminders follow a travelling learner. */
    timezone: z.string().max(64).optional(),
    /** The app schedules the daily reminder on the phone (works offline); the server then skips it. */
    localReminders: z.boolean().optional(),
  })
  .strict();
export type RegisterDeviceBody = z.infer<typeof registerDeviceBodySchema>;
export const registerDeviceResponseSchema = z.object({ deviceId: z.string() });

export const categoryPreferenceSchema = z.object({ push: z.boolean(), email: z.boolean() });
export const notificationPreferencesSchema = z.object({
  categories: z.record(notificationCategorySchema, categoryPreferenceSchema),
  quietStart: hhmm,
  quietEnd: hhmm,
  /** Daily reminder time; null means "when I usually practise". */
  reminderTime: hhmm.nullable(),
  /** Consent for offers and product news (required by law in many countries). */
  marketingConsent: z.boolean(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;
export const updatePreferencesBodySchema = notificationPreferencesSchema
  .extend({
    categories: z.partialRecord(notificationCategorySchema, categoryPreferenceSchema.partial()),
  })
  .partial()
  .strict();
export type UpdatePreferencesBody = z.infer<typeof updatePreferencesBodySchema>;

export const inboxItemSchema = z.object({
  id: z.string(),
  category: notificationCategorySchema,
  title: z.string(),
  body: z.string(),
  /** In-app route, e.g. `voxa://notebook`. */
  deepLink: z.string().nullable(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;
export const inboxSchema = z.object({ items: z.array(inboxItemSchema), unread: z.number().int() });
export type Inbox = z.infer<typeof inboxSchema>;

/** Deep links the app understands; anything else opens Today. */
export const DEEP_LINKS = {
  today: 'voxa://today',
  notebook: 'voxa://notebook',
  progress: 'voxa://progress',
  checkin: 'voxa://checkin',
  placement: 'voxa://placement',
  paywall: 'voxa://paywall',
  offer: 'voxa://offer',
  inbox: 'voxa://inbox',
  support: 'voxa://support',
  subscription: 'voxa://subscription',
} as const;
