import { z } from 'zod';
import { pageQuerySchema } from './admin.js';
import { MIN_STREAK_TO_FREEZE, PLAN_LIMITS, STREAK_FREEZES_PER_MONTH } from './billing.js';

// ─── Help articles ──────────────────────────────────────────────────────────

/**
 * The help centre. One source for the app's help screen and for the support reply drafter,
 * so the team and the app never give different answers. Keep every answer true to the app.
 */
export interface HelpArticle {
  id: string;
  topic: 'start' | 'voice' | 'plans' | 'learning' | 'privacy' | 'account';
  question: string;
  answer: string;
}

export const HELP_TOPICS: Record<HelpArticle['topic'], string> = {
  start: 'Getting started',
  voice: 'Talking with your coach',
  plans: 'Plans and payments',
  learning: 'Levels and progress',
  privacy: 'Privacy and safety',
  account: 'Your account',
};

export const HELP_ARTICLES: readonly HelpArticle[] = [
  {
    id: 'how_it_works',
    topic: 'start',
    question: 'How does a conversation work?',
    answer:
      'Pick a conversation on Today and tap Start. Maya speaks first; answer out loud in your own words. She keeps the talk going and adapts to your level. When you finish, you get the three fixes that will help you most, explained in your first language too.',
  },
  {
    id: 'mic_not_working',
    topic: 'voice',
    question: "My coach can't hear me",
    answer:
      'Check that Voxa may use the microphone (your phone’s Settings → Voxa → Microphone). Close other apps that use the microphone, such as calls or voice notes, and try somewhere quieter. A stable Wi-Fi or mobile connection helps. If you can’t talk right now, tap "Type instead" to write to the same coach.',
  },
  {
    id: 'slow_or_cut',
    topic: 'voice',
    question: 'The call is slow or cuts out',
    answer:
      'Live conversations need a steady connection. Move closer to your Wi-Fi or switch between Wi-Fi and mobile data, then start again. Minutes are only counted while you’re talking. If it keeps happening, contact us and tell us roughly when it happened.',
  },
  {
    id: 'wrong_correction',
    topic: 'voice',
    question: 'A correction or reply looks wrong',
    answer:
      'Maya is an AI and can make mistakes. Tap "Report a problem" on the feedback screen, or contact us, and tell us what looked wrong. We read every report and use them to make Maya better.',
  },
  {
    id: 'plans',
    topic: 'plans',
    question: 'What do the plans include?',
    answer: `Free: ${PLAN_LIMITS.free.dailyTalkMinutes} minutes of conversation every day. Pro: ${PLAN_LIMITS.pro.dailyTalkMinutes} minutes a day. Premium: ${PLAN_LIMITS.premium.dailyTalkMinutes} minutes a day. Level tests and notebook reviews are always free. Minutes reset every day. Streak freezes: ${STREAK_FREEZES_PER_MONTH.free} a month on Free, ${STREAK_FREEZES_PER_MONTH.pro} on Pro and Premium.`,
  },
  {
    id: 'cancel',
    topic: 'plans',
    question: 'How do I cancel my subscription?',
    answer:
      'Subscriptions are managed by the App Store or Google Play. On iPhone: Settings → your name → Subscriptions → Voxa. On Android: Google Play → your profile → Payments and subscriptions → Subscriptions → Voxa. Deleting the app does not cancel it. You keep your plan until the end of the period you paid for. In Voxa, You → Manage subscription takes you straight to the right store page.',
  },
  {
    id: 'payment_problem',
    topic: 'plans',
    question: 'My payment didn’t go through',
    answer:
      'When the store can’t take a renewal payment, you usually keep access while you fix it, until the date shown in You → Manage subscription. Tap "Update payment" there, which opens Google Play or the App Store. Common fixes: an expired card, a UPI daily limit, or a mandate waiting for approval in your bank app. We never ask for card details.',
  },
  {
    id: 'refund',
    topic: 'plans',
    question: 'Can I get a refund?',
    answer:
      'Payments go through Apple or Google, so they handle refunds. On iPhone, request one at reportaproblem.apple.com. On Android, open Google Play → Payments and subscriptions → Budget and history, choose the purchase and request a refund. If something went wrong with Voxa itself, contact us too and we’ll help.',
  },
  {
    id: 'restore',
    topic: 'plans',
    question: 'I paid but my plan isn’t showing',
    answer:
      'Open the You tab and tap "Restore purchases", signed in with the same store account you paid with. If your plan still doesn’t show after a few minutes, contact us. Please don’t send card details; we never need them.',
  },
  {
    id: 'level',
    topic: 'learning',
    question: 'How is my level measured?',
    answer:
      'A short spoken placement test gives you a level from A1 to C2 and a Voxa score. Every 14 days, a quick check-in shows how you’ve moved. Your level changes the conversations Maya picks and how she talks to you.',
  },
  {
    id: 'streak',
    topic: 'learning',
    question: 'How do streaks and streak freezes work?',
    answer: `Your streak counts the days in a row you finish a conversation. If you miss a day, a streak freeze is used automatically and your streak keeps going (once you have a streak of at least ${MIN_STREAK_TO_FREEZE} days). Free gives ${STREAK_FREEZES_PER_MONTH.free} freeze a month, Pro and Premium ${STREAK_FREEZES_PER_MONTH.pro}; they refill on the 1st and don’t carry over. If a streak ends, your best streak, score and notebook stay.`,
  },
  {
    id: 'coach',
    topic: 'voice',
    question: 'Can I choose or change my coach?',
    answer:
      'Yes. Maya, Arjun and Grace each have their own voice and manner; all of them understand every accent. Pick one when you start, or change any time in You → Coach. Your memory, notebook and progress stay the same.',
  },
  {
    id: 'words',
    topic: 'learning',
    question: 'How do I look up a word?',
    answer:
      'Tap any word in a correction, on your feedback or in your notebook. You’ll see how to say it, which part to stress, what it means, the word in your language and an example. Tap "Save to notebook" to review it later.',
  },
  {
    id: 'notebook',
    topic: 'learning',
    question: 'What is the notebook?',
    answer:
      'Each fix from your conversations becomes a card in your notebook. Voxa brings it back just before you’d forget it. A quick review keeps the right form in your memory.',
  },
  {
    id: 'memories',
    topic: 'privacy',
    question: 'What does my coach remember about me?',
    answer:
      'Your coach keeps a few facts you share (for example "Has an interview on Friday") so conversations feel personal. See them in the You tab under "What your coach remembers", and forget any of them, or everything, at any time.',
  },
  {
    id: 'voice_stored',
    topic: 'privacy',
    question: 'Is my voice recorded?',
    answer:
      'No. Your voice is turned into text live and the audio isn’t kept. We keep the text of your conversations so Maya can give you feedback and track your progress, until you delete your account.',
  },
  {
    id: 'children',
    topic: 'privacy',
    question: 'Can children and teens use Voxa?',
    answer:
      'Yes. Under 18, Voxa never shows offers or marketing. Under 13, child mode is on too: the coach keeps topics child-friendly, never asks for personal details, and remembers nothing personal. Children under 13 also need a parent to say yes before they talk to the coach: they type a parent’s email in the app, and the parent answers from the link we send.',
  },
  {
    id: 'reminders',
    topic: 'account',
    question: 'How do I change my reminders?',
    answer:
      'Open the You tab and tap "Notifications" to choose which reminders you get, the time and your quiet hours. We never send reminders during your quiet hours. The daily reminder is set on your phone, so it arrives even without internet, and it skips any day you’ve already practised.',
  },
  {
    id: 'my_data',
    topic: 'privacy',
    question: 'Can I get a copy of my data?',
    answer:
      'Yes. Open the You tab and tap "Email me a copy of my data". We email everything we hold about you (profile, conversations, notebook, memories, plans and help requests) to your account’s address as a file any text editor opens. You can ask once every 12 hours.',
  },
  {
    id: 'delete',
    topic: 'account',
    question: 'How do I delete my account?',
    answer:
      'Open the You tab and tap "Delete account". Your data is deleted after 30 days; signing in again before then cancels the deletion. Cancel any subscription in the store first, because deleting your account doesn’t stop store payments.',
  },
  {
    id: 'sign_in',
    topic: 'account',
    question: 'I didn’t get my sign-in code',
    answer:
      'The quickest way in is "Continue with Google": no code needed, and it opens the same account if you used that Gmail before. For email codes, check your spam or promotions folder and that the address is spelled right. Codes expire after a few minutes, so ask for a new one if it’s been a while. Still nothing? Tap "Need help?" on the code screen to email us.',
  },
  {
    id: 'parent_consent',
    topic: 'privacy',
    question: 'I’m a parent. How do I say yes, say no or delete my child’s account?',
    answer:
      'When a child under 13 signs up, they give a parent’s email and we send a link. On that page you can say yes or no, withdraw your yes later, or delete the account and everything in it. Keep the email: the same link works whenever you change your mind. Lost it? Ask your child to tap "Send again", or write to support@voxa.app.',
  },
];

// ─── Tickets ────────────────────────────────────────────────────────────────

export const SUPPORT_CATEGORIES = [
  'question',
  'technical',
  'billing',
  'account',
  'feedback',
  'report_reply',
] as const;
export const supportCategorySchema = z.enum(SUPPORT_CATEGORIES);
export type SupportCategory = z.infer<typeof supportCategorySchema>;

/** open: waiting for the team. waiting: waiting for the learner. resolved: done (a reply reopens it). */
export const SUPPORT_STATUSES = ['open', 'waiting', 'resolved'] as const;
export const supportStatusSchema = z.enum(SUPPORT_STATUSES);
export type SupportStatus = z.infer<typeof supportStatusSchema>;

export const SUPPORT_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const supportPrioritySchema = z.enum(SUPPORT_PRIORITIES);
export type SupportPriority = z.infer<typeof supportPrioritySchema>;

const messageText = z.string().trim().min(1).max(4000);

export const createSupportTicketBodySchema = z
  .object({
    category: supportCategorySchema,
    message: z.string().trim().min(10, 'Tell us a little more (at least 10 characters)').max(4000),
    /** The conversation this is about, for "report a reply" and call problems. */
    sessionId: z.uuid().optional(),
    device: z
      .object({
        platform: z.enum(['ios', 'android']),
        appVersion: z.string().trim().max(32),
        osVersion: z.string().trim().max(32).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type CreateSupportTicketBody = z.infer<typeof createSupportTicketBodySchema>;

export const supportMessageBodySchema = z.object({ message: messageText }).strict();

export const supportMessageSchema = z.object({
  id: z.uuid(),
  from: z.enum(['learner', 'team']),
  /** First name of the team member, or "Voxa Support". */
  authorName: z.string().nullable(),
  body: z.string(),
  createdAt: z.iso.datetime(),
});

export const supportTicketSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  category: supportCategorySchema,
  subject: z.string(),
  status: supportStatusSchema,
  /** A team reply the learner hasn't opened yet. */
  unread: z.boolean(),
  createdAt: z.iso.datetime(),
  lastMessageAt: z.iso.datetime(),
});
export type SupportTicketSummary = z.infer<typeof supportTicketSummarySchema>;

export const supportTicketSchema = supportTicketSummarySchema.extend({
  messages: z.array(supportMessageSchema),
});
export type SupportTicket = z.infer<typeof supportTicketSchema>;

// ─── Admin ──────────────────────────────────────────────────────────────────

export const supportQueueQuerySchema = pageQuerySchema
  .extend({
    status: supportStatusSchema.optional(),
    category: supportCategorySchema.optional(),
    assigned: z.enum(['me', 'unassigned', 'all']).default('all'),
  })
  .strict();

export const adminSupportReplyBodySchema = z
  .object({
    message: messageText,
    /** A note for the team only; the learner never sees it. */
    internal: z.boolean().default(false),
    /** Mark resolved after replying (otherwise it waits for the learner). */
    resolve: z.boolean().default(false),
  })
  .strict();

export const adminSupportUpdateBodySchema = z
  .object({
    status: supportStatusSchema.optional(),
    priority: supportPrioritySchema.optional(),
    assigneeId: z.uuid().nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');

export interface AdminSupportListItem {
  id: string;
  number: number;
  category: SupportCategory;
  subject: string;
  status: SupportStatus;
  priority: SupportPriority;
  learner: { id: string; displayName: string | null; plan: string; childMode: boolean };
  assignee: { id: string; name: string } | null;
  lastFrom: 'learner' | 'team';
  createdAt: string;
  lastMessageAt: string;
}

export interface AdminSupportTicket extends AdminSupportListItem {
  context: {
    platform: string | null;
    appVersion: string | null;
    osVersion: string | null;
    sessionId: string | null;
  };
  learnerProfile: {
    nativeLanguage: string | null;
    cefrLevel: string | null;
    ageBand: string | null;
    teenMode: boolean;
    joinedAt: string;
    todayMinutesUsed: number;
    todayMinutesLimit: number;
  };
  messages: Array<{
    id: string;
    from: 'learner' | 'team' | 'note';
    authorName: string | null;
    body: string;
    createdAt: string;
  }>;
}

export interface AdminSupportQueue {
  items: AdminSupportListItem[];
  counts: Record<SupportStatus, number>;
}
