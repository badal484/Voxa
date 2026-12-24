import { z } from 'zod';
import { emailSchema } from './auth.js';
import { PAID_PLANS } from './billing.js';
import { DEEP_LINKS, NOTIFICATION_CATEGORIES } from './notifications.js';
import { offerRulesSchema, offerTypeSchema, storeMappingSchema } from './offers.js';

// ─── Roles and permissions ──────────────────────────────────────────────────

export const ADMIN_PERMISSIONS = [
  'dashboard.read',
  'users.read',
  'users.pii.read',
  'users.write',
  'offers.read',
  'offers.write',
  'offers.approve',
  'promo.write',
  'campaigns.read',
  'campaigns.write',
  'campaigns.send',
  'campaigns.approve',
  'content.read',
  'support.read',
  'support.write',
  'audit.read',
  'admins.manage',
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

/** Roles are bundles of permissions. */
export const ADMIN_ROLES = {
  super_admin: ADMIN_PERMISSIONS,
  ops: [
    'dashboard.read',
    'users.read',
    'users.pii.read',
    'users.write',
    'offers.read',
    'offers.write',
    'offers.approve',
    'promo.write',
    'campaigns.read',
    'campaigns.write',
    'campaigns.send',
    'campaigns.approve',
    'content.read',
    'support.read',
    'support.write',
    'audit.read',
  ],
  marketing: [
    'dashboard.read',
    'offers.read',
    'offers.write',
    'promo.write',
    'campaigns.read',
    'campaigns.write',
    'campaigns.send',
  ],
  support: [
    'dashboard.read',
    'users.read',
    'users.write',
    'offers.read',
    'campaigns.read',
    'support.read',
    'support.write',
  ],
  content_editor: ['dashboard.read', 'content.read'],
  analyst: ['dashboard.read', 'users.read', 'offers.read', 'campaigns.read', 'content.read'],
} as const satisfies Record<string, readonly AdminPermission[]>;
export type AdminRole = keyof typeof ADMIN_ROLES;
export const adminRoleSchema = z.enum(Object.keys(ADMIN_ROLES) as [AdminRole, ...AdminRole[]]);

export const permissionsFor = (role: string): readonly AdminPermission[] =>
  (ADMIN_ROLES as Record<string, readonly AdminPermission[]>)[role] ?? [];

/** Four-eyes rule thresholds. */
export const APPROVAL_RULES = { campaignAudience: 1000, offerDiscountPercent: 50 } as const;

// ─── Auth ───────────────────────────────────────────────────────────────────

export const adminRequestCodeBodySchema = z.object({ email: emailSchema }).strict();
export const adminVerifyCodeBodySchema = z
  .object({ email: emailSchema, code: z.string().regex(/^\d{6}$/) })
  .strict();
export const adminTotpBodySchema = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();

export const adminMeSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: adminRoleSchema,
  permissions: z.array(z.enum(ADMIN_PERMISSIONS)),
});
export type AdminMe = z.infer<typeof adminMeSchema>;

export const adminSessionResponseSchema = z.object({
  token: z.string(),
  /** enrol: show the QR code first; verify: ask for the code; done: signed in. */
  next: z.enum(['enrol_totp', 'verify_totp', 'done']),
  expiresAt: z.string(),
});
export type AdminSessionResponse = z.infer<typeof adminSessionResponseSchema>;

// ─── Lists ──────────────────────────────────────────────────────────────────

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const userSearchQuerySchema = pageQuerySchema
  .extend({ q: z.string().trim().max(254).optional() })
  .strict();

export const auditQuerySchema = pageQuerySchema
  .extend({
    adminId: z.uuid().optional(),
    action: z.string().max(80).optional(),
    targetType: z.string().max(40).optional(),
    targetId: z.string().max(80).optional(),
  })
  .strict();

// ─── Users ──────────────────────────────────────────────────────────────────

const reason = z.string().trim().min(5).max(500);
export const revealPiiBodySchema = z.object({ reason }).strict();
export const grantAccessBodySchema = z
  .object({
    plan: z.enum(PAID_PLANS),
    days: z.number().int().min(1).max(366),
    reason,
  })
  .strict();
export const userActionBodySchema = z.object({ reason }).strict();

// ─── Segments ───────────────────────────────────────────────────────────────

/** All conditions are combined with AND. Leave a field out to not filter on it. */
export const segmentRulesSchema = z
  .object({
    plans: z.array(z.enum(['free', 'pro', 'premium'])).optional(),
    goals: z.array(z.string().max(32)).max(20).optional(),
    nativeLanguages: z.array(z.string().max(16)).max(50).optional(),
    platforms: z.array(z.enum(['ios', 'android'])).optional(),
    /** Days since the last finished practice session. */
    minDaysInactive: z.number().int().min(0).max(3650).optional(),
    maxDaysInactive: z.number().int().min(0).max(3650).optional(),
    signedUpAfter: z.iso.datetime().optional(),
    signedUpBefore: z.iso.datetime().optional(),
    marketingConsent: z.boolean().optional(),
    /** Exclude learners who got any campaign in the last N days. */
    excludeCampaignWithinDays: z.number().int().min(1).max(60).optional(),
    userIds: z.array(z.uuid()).max(10_000).optional(),
  })
  .strict();
export type SegmentRules = z.infer<typeof segmentRulesSchema>;

// ─── Campaigns ──────────────────────────────────────────────────────────────

export const CAMPAIGN_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'sending',
  'paused',
  'done',
  'cancelled',
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

const deepLink = z.enum(Object.values(DEEP_LINKS) as [string, ...string[]]);
export const campaignBodySchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    category: z.enum(NOTIFICATION_CATEGORIES).exclude(['account']),
    segment: segmentRulesSchema,
    title: z.string().trim().min(3).max(120),
    body: z.string().trim().min(3).max(400),
    deepLink: deepLink.nullable().optional(),
  })
  .strict();
export type CampaignBody = z.infer<typeof campaignBodySchema>;
export const campaignTestBodySchema = z
  .object({ userIds: z.array(z.uuid()).min(1).max(10).optional() })
  .strict();

// ─── Offers and codes ───────────────────────────────────────────────────────

export const offerBodySchema = z
  .object({
    key: z.string().regex(/^[a-z0-9_]{3,64}$/, 'lowercase letters, digits and _'),
    type: offerTypeSchema,
    title: z.string().trim().min(3).max(120),
    label: z.string().trim().min(3).max(120),
    storeMapping: storeMappingSchema,
    rules: offerRulesSchema,
    discountPercent: z.number().int().min(0).max(100),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    userValidityHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 60)
      .nullable()
      .optional(),
    maxRedemptions: z.number().int().min(1).nullable().optional(),
    priority: z.number().int().min(0).max(100).default(0),
  })
  .strict()
  .refine((o) => Date.parse(o.endsAt) > Date.parse(o.startsAt), {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  });
export type OfferBody = z.infer<typeof offerBodySchema>;

export const promoCodeBodySchema = z
  .object({
    /** One named code (TEACHER25) ... */
    code: z
      .string()
      .regex(/^[A-Z0-9]{4,40}$/, 'capital letters and digits')
      .optional(),
    /** ... or a batch of random codes for a partner. */
    count: z.number().int().min(1).max(5000).optional(),
    prefix: z
      .string()
      .regex(/^[A-Z0-9]{0,10}$/)
      .optional(),
    plan: z.enum(PAID_PLANS),
    days: z.number().int().min(1).max(366),
    maxRedemptions: z.number().int().min(1).nullable().optional(),
    expiresAt: z.iso.datetime().nullable().optional(),
    partner: z.string().trim().max(100).optional(),
  })
  .strict()
  .refine((b) => !!b.code !== !!b.count, { message: 'Give either code or count' });

// ─── Admins ─────────────────────────────────────────────────────────────────

export const adminCreateBodySchema = z
  .object({ email: emailSchema, name: z.string().trim().min(2).max(100), role: adminRoleSchema })
  .strict();
export const adminUpdateBodySchema = z
  .object({
    role: adminRoleSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
    resetTotp: z.boolean().optional(),
  })
  .strict();
