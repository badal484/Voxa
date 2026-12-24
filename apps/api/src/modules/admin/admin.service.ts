import { PLACEMENT_ITEMS, SKILLS } from '@voxa/learning-engine';
import {
  APPROVAL_RULES,
  SCENARIOS,
  type AdminRole,
  type OfferBody,
  type PaidPlan,
} from '@voxa/shared';
import { randomInt } from 'node:crypto';
import { and, desc, eq, gte, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { promoCodeBodySchema } from '@voxa/shared';
import type { Deps } from '../../container.js';
import {
  cancelFeedback,
  adminAuditLog,
  adminSessions,
  adminUsers,
  conversationSessions,
  deviceTokens,
  entitlementGrants,
  learnerProfiles,
  notifications,
  offers,
  promoCodes,
  refreshTokens,
  subscriptions,
  users,
  webhookEvents,
} from '../../db/schema.js';
import { AppError, isUniqueViolation } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { BillingService } from '../billing/billing.service.js';
import { maskEmail, type AdminAuthService, type AdminContext } from './admin-auth.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;
/** No 0/O or 1/I, so codes read out loud or typed from print don't fail. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class AdminService {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'logger'>,
    private readonly auth: Pick<AdminAuthService, 'audit'>,
    private readonly billing: Pick<BillingService, 'entitlement' | 'grant' | 'revokeGrant'>,
  ) {}

  // ─── Dashboard ────────────────────────────────────────────────────────────

  async dashboard() {
    const { db, now } = this.deps;
    const at = now();
    const dayAgo = new Date(at.getTime() - DAY_MS).toISOString();
    const weekAgo = new Date(at.getTime() - 7 * DAY_MS).toISOString();
    const iso = at.toISOString();
    const [learners] = await db
      .select({
        total: sql<number>`count(*)::int`,
        newToday: sql<number>`count(*) filter (where ${users.createdAt} > ${dayAgo}::timestamptz)::int`,
      })
      .from(users);
    const [practice] = await db
      .select({
        sessionsToday: sql<number>`count(*) filter (where ${conversationSessions.createdAt} > ${dayAgo}::timestamptz)::int`,
        minutesToday: sql<number>`coalesce(sum(${conversationSessions.durationSeconds}) filter (where ${conversationSessions.createdAt} > ${dayAgo}::timestamptz), 0)::int / 60`,
        activeToday: sql<number>`count(distinct ${conversationSessions.userId}) filter (where ${conversationSessions.createdAt} > ${dayAgo}::timestamptz)::int`,
        activeWeek: sql<number>`count(distinct ${conversationSessions.userId})::int`,
      })
      .from(conversationSessions)
      .where(
        and(
          eq(conversationSessions.status, 'completed'),
          gte(conversationSessions.createdAt, new Date(weekAgo)),
        ),
      );
    const [subs] = await db
      .select({
        trials: sql<number>`count(*) filter (where ${subscriptions.status} = 'trial' and (${subscriptions.expiresAt} is null or ${subscriptions.expiresAt} > ${iso}::timestamptz))::int`,
        paying: sql<number>`count(*) filter (where ${subscriptions.status} in ('active', 'cancelled_active', 'billing_issue') and (${subscriptions.expiresAt} is null or ${subscriptions.expiresAt} > ${iso}::timestamptz))::int`,
        billingIssues: sql<number>`count(*) filter (where ${subscriptions.status} = 'billing_issue')::int`,
        newPaidToday: sql<number>`count(*) filter (where ${subscriptions.status} = 'active' and ${subscriptions.createdAt} > ${dayAgo}::timestamptz)::int`,
      })
      .from(subscriptions);
    const [webhooks] = await db
      .select({
        failedToday: sql<number>`count(*) filter (where ${webhookEvents.error} is not null and ${webhookEvents.receivedAt} > ${dayAgo}::timestamptz)::int`,
        lastAt: sql<string | null>`max(${webhookEvents.receivedAt})`,
      })
      .from(webhookEvents);
    const [pushes] = await db
      .select({
        sentToday: sql<number>`count(*) filter (where ${notifications.pushed})::int`,
        openedToday: sql<number>`count(*) filter (where ${notifications.openedAt} is not null)::int`,
      })
      .from(notifications)
      .where(gte(notifications.createdAt, new Date(dayAgo)));
    const cancelReasons = await db
      .select({ reason: cancelFeedback.reason, count: sql<number>`count(*)::int` })
      .from(cancelFeedback)
      .where(gte(cancelFeedback.createdAt, new Date(at.getTime() - 30 * DAY_MS)))
      .groupBy(cancelFeedback.reason)
      .orderBy(desc(sql`count(*)`));
    return {
      learners,
      practice,
      subscriptions: subs,
      webhooks,
      notifications: pushes,
      cancelReasons,
      at: iso,
    };
  }

  // ─── Users ────────────────────────────────────────────────────────────────

  async searchUsers(q: string | undefined, limit: number, offset: number) {
    const conds: SQL[] = [];
    if (q) {
      const term = q.trim();
      if (UUID.test(term)) conds.push(eq(users.id, term));
      else if (term.includes('@')) conds.push(sql`lower(${users.email}) = ${term.toLowerCase()}`);
      else
        conds.push(
          or(
            ilike(users.email, `${term.replace(/[%_]/g, '')}%`),
            ilike(learnerProfiles.displayName, `%${term.replace(/[%_]/g, '')}%`),
          )!,
        );
    }
    const rows = await this.deps.db
      .select({
        id: users.id,
        email: users.email,
        status: users.status,
        createdAt: users.createdAt,
        lastSeenAt: users.lastSeenAt,
        displayName: learnerProfiles.displayName,
        level: learnerProfiles.cefrLevel,
      })
      .from(users)
      .leftJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset(offset);
    return rows.map((r) => ({ ...r, email: maskEmail(r.email) }));
  }

  async userDetail(id: string) {
    const { db } = this.deps;
    const [u] = await db
      .select({ user: users, profile: learnerProfiles })
      .from(users)
      .leftJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
      .where(eq(users.id, id));
    if (!u) throw new AppError('NOT_FOUND', 'User not found');
    const [entitlement, subs, grants, sessions, notes, devices] = await Promise.all([
      this.billing.entitlement(id),
      db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, id))
        .orderBy(desc(subscriptions.lastEventAt)),
      db
        .select()
        .from(entitlementGrants)
        .where(eq(entitlementGrants.userId, id))
        .orderBy(desc(entitlementGrants.createdAt)),
      db
        .select({
          id: conversationSessions.id,
          scenarioId: conversationSessions.scenarioId,
          status: conversationSessions.status,
          durationSeconds: conversationSessions.durationSeconds,
          createdAt: conversationSessions.createdAt,
        })
        .from(conversationSessions)
        .where(eq(conversationSessions.userId, id))
        .orderBy(desc(conversationSessions.createdAt))
        .limit(20),
      db
        .select({
          id: notifications.id,
          category: notifications.category,
          title: notifications.title,
          status: notifications.status,
          suppressedReason: notifications.suppressedReason,
          pushed: notifications.pushed,
          openedAt: notifications.openedAt,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(eq(notifications.userId, id))
        .orderBy(desc(notifications.createdAt))
        .limit(30),
      db
        .select({
          id: deviceTokens.id,
          platform: deviceTokens.platform,
          appVersion: deviceTokens.appVersion,
          lastSeenAt: deviceTokens.lastSeenAt,
          invalidAt: deviceTokens.invalidAt,
        })
        .from(deviceTokens)
        .where(eq(deviceTokens.userId, id)),
    ]);
    const p = u.profile;
    return {
      id: u.user.id,
      email: maskEmail(u.user.email),
      status: u.user.status,
      createdAt: u.user.createdAt,
      lastSeenAt: u.user.lastSeenAt,
      profile: p && {
        displayName: p.displayName,
        nativeLanguage: p.nativeLanguage,
        goal: p.goal,
        level: p.cefrLevel,
        score: p.score,
        timezone: p.timezone,
        ageBand: p.ageBand,
      },
      entitlement,
      subscriptions: subs.map((s) => ({
        id: s.id,
        store: s.store,
        productId: s.productId,
        plan: s.plan,
        status: s.status,
        expiresAt: s.expiresAt,
        willRenew: s.willRenew,
        environment: s.environment,
      })),
      grants,
      sessions,
      notifications: notes,
      devices,
    };
  }

  async revealPii(admin: AdminContext, id: string, reason: string) {
    const [u] = await this.deps.db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, id));
    if (!u) throw new AppError('NOT_FOUND', 'User not found');
    await this.auth.audit(admin, {
      action: 'user.pii_reveal',
      targetType: 'user',
      targetId: id,
      reason,
    });
    return { email: u.email };
  }

  async grantAccess(admin: AdminContext, id: string, plan: PaidPlan, days: number, reason: string) {
    await this.mustExist(id);
    const g = await this.billing.grant({
      userId: id,
      plan,
      days,
      reason: 'support',
      adminId: admin.id,
      note: reason,
    });
    await this.auth.audit(admin, {
      action: 'user.grant',
      targetType: 'user',
      targetId: id,
      after: { plan, days, grantId: g.id },
      reason,
    });
    return {
      grantId: g.id,
      expiresAt: g.expiresAt.toISOString(),
      entitlement: await this.billing.entitlement(id),
    };
  }

  async revokeGrant(admin: AdminContext, userId: string, grantId: string, reason: string) {
    const [g] = await this.deps.db
      .select()
      .from(entitlementGrants)
      .where(and(eq(entitlementGrants.id, grantId), eq(entitlementGrants.userId, userId)));
    if (!g || !(await this.billing.revokeGrant(grantId)))
      throw new AppError('NOT_FOUND', 'Active grant not found');
    await this.auth.audit(admin, {
      action: 'user.grant_revoke',
      targetType: 'user',
      targetId: userId,
      before: g,
      reason,
    });
    return { ok: true };
  }

  /** Log out everywhere. */
  async revokeSessions(admin: AdminContext, id: string, reason: string) {
    await this.mustExist(id);
    const rows = await this.deps.db
      .update(refreshTokens)
      .set({ revokedAt: this.deps.now() })
      .where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    await this.auth.audit(admin, {
      action: 'user.revoke_sessions',
      targetType: 'user',
      targetId: id,
      after: { revoked: rows.length },
      reason,
    });
    return { revoked: rows.length };
  }

  async setBlocked(admin: AdminContext, id: string, blocked: boolean, reason: string) {
    const [before] = await this.deps.db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, id));
    if (!before) throw new AppError('NOT_FOUND', 'User not found');
    if (before.status === 'pending_deletion')
      throw new AppError('CONFLICT', 'This account is being deleted');
    const status = blocked ? 'disabled' : 'active';
    await this.deps.db
      .update(users)
      .set({ status, updatedAt: this.deps.now() })
      .where(eq(users.id, id));
    if (blocked) {
      await this.deps.db
        .update(refreshTokens)
        .set({ revokedAt: this.deps.now() })
        .where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
    }
    await this.auth.audit(admin, {
      action: blocked ? 'user.block' : 'user.unblock',
      targetType: 'user',
      targetId: id,
      before,
      after: { status },
      reason,
    });
    return { status };
  }

  private async mustExist(id: string) {
    const [u] = await this.deps.db.select({ id: users.id }).from(users).where(eq(users.id, id));
    if (!u) throw new AppError('NOT_FOUND', 'User not found');
  }

  // ─── Offers ───────────────────────────────────────────────────────────────

  listOffers() {
    return this.deps.db.select().from(offers).orderBy(desc(offers.createdAt)).limit(200);
  }

  private async offer(id: string) {
    const [o] = await this.deps.db.select().from(offers).where(eq(offers.id, id));
    if (!o) throw new AppError('NOT_FOUND', 'Offer not found');
    return o;
  }

  private offerValues(b: OfferBody) {
    if (b.storeMapping.grantPlan === 'free')
      throw new AppError('VALIDATION_FAILED', 'A grant must be for a paid plan');
    if (b.type === 'grant' && !(b.storeMapping.grantPlan && b.storeMapping.grantDays)) {
      throw new AppError('VALIDATION_FAILED', 'A grant offer needs grantPlan and grantDays');
    }
    if (
      b.type !== 'grant' &&
      !(b.storeMapping.offeringId || b.storeMapping.appleOfferId || b.storeMapping.googleOfferId)
    ) {
      throw new AppError(
        'VALIDATION_FAILED',
        'A store offer needs a RevenueCat offering or a store offer id',
      );
    }
    return {
      key: b.key,
      type: b.type,
      title: b.title,
      label: b.label,
      storeMapping: b.storeMapping,
      rules: b.rules,
      discountPercent: b.discountPercent,
      startsAt: new Date(b.startsAt),
      endsAt: new Date(b.endsAt),
      userValidityHours: b.userValidityHours ?? null,
      maxRedemptions: b.maxRedemptions ?? null,
      priority: b.priority,
    };
  }

  async createOffer(admin: AdminContext, b: OfferBody) {
    const id = newId();
    const values = { id, ...this.offerValues(b), status: 'draft', createdByAdminId: admin.id };
    try {
      await this.deps.db.insert(offers).values(values);
    } catch (err) {
      if (isUniqueViolation(err)) throw new AppError('CONFLICT', 'An offer with this key exists');
      throw err;
    }
    await this.auth.audit(admin, {
      action: 'offer.create',
      targetType: 'offer',
      targetId: id,
      after: values,
    });
    return this.offer(id);
  }

  async updateOffer(admin: AdminContext, id: string, b: OfferBody) {
    const before = await this.offer(id);
    if (!['draft', 'pending_approval', 'paused'].includes(before.status)) {
      throw new AppError('CONFLICT', 'Pause the offer before editing it');
    }
    await this.deps.db
      .update(offers)
      .set({
        ...this.offerValues(b),
        status: 'draft',
        approvedByAdminId: null,
        updatedAt: this.deps.now(),
      })
      .where(eq(offers.id, id));
    const after = await this.offer(id);
    await this.auth.audit(admin, {
      action: 'offer.update',
      targetType: 'offer',
      targetId: id,
      before,
      after,
    });
    return after;
  }

  /** Big discounts wait for a second person (four-eyes rule). */
  async submitOffer(admin: AdminContext, id: string) {
    const o = await this.offer(id);
    if (!['draft', 'paused'].includes(o.status))
      throw new AppError('CONFLICT', `A ${o.status} offer can't be submitted`);
    const needsApproval =
      o.discountPercent > APPROVAL_RULES.offerDiscountPercent && !o.approvedByAdminId;
    const status = needsApproval ? 'pending_approval' : 'active';
    await this.deps.db
      .update(offers)
      .set({ status, updatedAt: this.deps.now() })
      .where(eq(offers.id, id));
    await this.auth.audit(admin, {
      action: o.status === 'paused' ? 'offer.resume' : 'offer.submit',
      targetType: 'offer',
      targetId: id,
      after: { status },
    });
    return this.offer(id);
  }

  async approveOffer(admin: AdminContext, id: string) {
    const o = await this.offer(id);
    if (o.status !== 'pending_approval') throw new AppError('CONFLICT', 'Nothing to approve');
    if (o.createdByAdminId === admin.id)
      throw new AppError('FORBIDDEN', 'A second person must approve this offer');
    await this.deps.db
      .update(offers)
      .set({ status: 'active', approvedByAdminId: admin.id, updatedAt: this.deps.now() })
      .where(eq(offers.id, id));
    await this.auth.audit(admin, { action: 'offer.approve', targetType: 'offer', targetId: id });
    return this.offer(id);
  }

  async setOfferStatus(admin: AdminContext, id: string, status: 'paused' | 'ended') {
    const o = await this.offer(id);
    if (o.status === 'ended') throw new AppError('CONFLICT', 'This offer has ended');
    await this.deps.db
      .update(offers)
      .set({ status, updatedAt: this.deps.now() })
      .where(eq(offers.id, id));
    await this.auth.audit(admin, {
      action: `offer.${status === 'paused' ? 'pause' : 'end'}`,
      targetType: 'offer',
      targetId: id,
      before: { status: o.status },
    });
    return this.offer(id);
  }

  // ─── Promo codes ──────────────────────────────────────────────────────────

  listPromoCodes() {
    return this.deps.db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt)).limit(500);
  }

  async createPromoCodes(admin: AdminContext, b: z.infer<typeof promoCodeBodySchema>) {
    const codes = b.code
      ? [b.code]
      : Array.from(
          { length: b.count ?? 1 },
          () =>
            `${b.prefix ?? ''}${Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}`,
        );
    const rows = codes.map((code) => ({
      id: newId(),
      code,
      plan: b.plan,
      days: b.days,
      maxRedemptions: b.code ? (b.maxRedemptions ?? null) : 1,
      expiresAt: b.expiresAt ? new Date(b.expiresAt) : null,
      partner: b.partner ?? null,
      createdByAdminId: admin.id,
    }));
    const inserted = await this.deps.db
      .insert(promoCodes)
      .values(rows)
      .onConflictDoNothing()
      .returning({ code: promoCodes.code });
    if (b.code && inserted.length === 0) throw new AppError('CONFLICT', 'That code already exists');
    await this.auth.audit(admin, {
      action: 'promo.create',
      targetType: 'promo_code',
      targetId: b.code ?? `${b.prefix ?? ''}* x${inserted.length}`,
      after: { plan: b.plan, days: b.days, count: inserted.length, partner: b.partner },
    });
    return { codes: inserted.map((r) => r.code) };
  }

  async deactivatePromo(admin: AdminContext, id: string) {
    const rows = await this.deps.db
      .update(promoCodes)
      .set({ active: false })
      .where(eq(promoCodes.id, id))
      .returning({ code: promoCodes.code });
    if (rows.length === 0) throw new AppError('NOT_FOUND', 'Code not found');
    await this.auth.audit(admin, {
      action: 'promo.deactivate',
      targetType: 'promo_code',
      targetId: rows[0]!.code,
    });
    return { ok: true };
  }

  // ─── Audit log and admins ─────────────────────────────────────────────────

  auditLog(f: {
    adminId?: string;
    action?: string;
    targetType?: string;
    targetId?: string;
    limit: number;
    offset: number;
  }) {
    const conds: SQL[] = [];
    if (f.adminId) conds.push(eq(adminAuditLog.adminId, f.adminId));
    if (f.action) conds.push(ilike(adminAuditLog.action, `${f.action.replace(/[%_]/g, '')}%`));
    if (f.targetType) conds.push(eq(adminAuditLog.targetType, f.targetType));
    if (f.targetId) conds.push(eq(adminAuditLog.targetId, f.targetId));
    return this.deps.db
      .select({ entry: adminAuditLog, adminName: adminUsers.name })
      .from(adminAuditLog)
      .leftJoin(adminUsers, eq(adminUsers.id, adminAuditLog.adminId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
      .limit(f.limit)
      .offset(f.offset)
      .then((rows) => rows.map((r) => ({ ...r.entry, adminName: r.adminName })));
  }

  listAdmins() {
    return this.deps.db
      .select({
        id: adminUsers.id,
        email: adminUsers.email,
        name: adminUsers.name,
        role: adminUsers.role,
        status: adminUsers.status,
        totpEnabled: sql<boolean>`${adminUsers.totpEnabledAt} is not null`,
        lastLoginAt: adminUsers.lastLoginAt,
      })
      .from(adminUsers)
      .orderBy(adminUsers.createdAt);
  }

  async createAdmin(
    admin: AdminContext | null,
    b: { email: string; name: string; role: AdminRole },
  ) {
    const id = newId();
    try {
      await this.deps.db.insert(adminUsers).values({
        id,
        email: b.email.toLowerCase(),
        name: b.name,
        role: b.role,
        createdByAdminId: admin?.id ?? null,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new AppError('CONFLICT', 'An admin with this email exists');
      throw err;
    }
    await this.auth.audit(admin, {
      action: 'admin.create',
      targetType: 'admin',
      targetId: id,
      after: { email: b.email, role: b.role },
    });
    return { id };
  }

  async updateAdmin(
    admin: AdminContext,
    id: string,
    b: { role?: AdminRole; status?: 'active' | 'disabled'; resetTotp?: boolean },
  ) {
    if (id === admin.id && (b.status === 'disabled' || (b.role && b.role !== admin.role))) {
      throw new AppError('CONFLICT', "You can't disable yourself or change your own role");
    }
    const [before] = await this.deps.db.select().from(adminUsers).where(eq(adminUsers.id, id));
    if (!before) throw new AppError('NOT_FOUND', 'Admin not found');
    if (
      before.role === 'super_admin' &&
      (b.status === 'disabled' || (b.role && b.role !== 'super_admin'))
    ) {
      const [n] = await this.deps.db
        .select({ n: sql<number>`count(*)::int` })
        .from(adminUsers)
        .where(and(eq(adminUsers.role, 'super_admin'), eq(adminUsers.status, 'active')));
      if ((n?.n ?? 0) <= 1) throw new AppError('CONFLICT', 'Keep at least one active super admin');
    }
    await this.deps.db
      .update(adminUsers)
      .set({
        ...(b.role ? { role: b.role } : {}),
        ...(b.status ? { status: b.status } : {}),
        ...(b.resetTotp ? { totpSecret: null, totpEnabledAt: null, totpLastStep: null } : {}),
        updatedAt: this.deps.now(),
      })
      .where(eq(adminUsers.id, id));
    if (b.status === 'disabled' || b.resetTotp || b.role) {
      await this.deps.db
        .update(adminSessions)
        .set({ revokedAt: this.deps.now() })
        .where(and(eq(adminSessions.adminId, id), isNull(adminSessions.revokedAt)));
    }
    await this.auth.audit(admin, {
      action: 'admin.update',
      targetType: 'admin',
      targetId: id,
      before: { role: before.role, status: before.status },
      after: b,
    });
    return { ok: true };
  }

  // ─── Content (read-only for now) ──────────────────────────────────────────

  content() {
    return {
      scenarios: SCENARIOS.map((s) => ({ ...s })),
      skills: SKILLS.map((s) => ({ ...s })),
      placementItems: PLACEMENT_ITEMS.map((i) => ({ ...i })),
    };
  }

  async userIdsByEmail(emails: string[]) {
    if (emails.length === 0) return [];
    return this.deps.db
      .select({ id: users.id })
      .from(users)
      .where(
        inArray(
          sql`lower(${users.email})`,
          emails.map((e) => e.toLowerCase()),
        ),
      );
  }
}
