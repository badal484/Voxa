import {
  isChild,
  isMinor,
  permissionsFor,
  type AdminSupportListItem,
  type AdminSupportQueue,
  type AdminSupportTicket,
  type CreateSupportTicketBody,
  type SupportCategory,
  type SupportPriority,
  type SupportStatus,
  type SupportTicket,
  type SupportTicketSummary,
} from '@voxa/shared';
import { and, asc, desc, eq, isNull, ne, sql, type SQL } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import {
  adminUsers,
  conversationSessions,
  learnerProfiles,
  supportMessages,
  supportTickets,
  users,
  type SupportTicketRow,
} from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { AdminAuthService, AdminContext } from '../admin/admin-auth.service.js';
import type { BillingService } from '../billing/billing.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { SupportDrafter } from './drafter.js';

/** A learner with this many unresolved requests is asked to wait for replies first. */
export const MAX_OPEN_TICKETS = 5;
/** Keeps one thread readable; past this the learner starts a new request. */
export const MAX_MESSAGES_PER_TICKET = 100;
const TEAM_NAME = 'Voxa Support';

const subjectFrom = (message: string): string => {
  const line = message.split('\n')[0]!.trim();
  return line.length > 80 ? `${line.slice(0, 77)}…` : line;
};
const firstName = (name: string | null) => (name ? (name.split(' ')[0] ?? name) : TEAM_NAME);

function summary(t: SupportTicketRow): SupportTicketSummary {
  return {
    id: t.id,
    number: t.number,
    category: t.category,
    subject: t.subject,
    status: t.status,
    unread: t.learnerUnread,
    createdAt: t.createdAt.toISOString(),
    lastMessageAt: t.lastMessageAt.toISOString(),
  };
}

/**
 * Help requests: learners write from the app, the team answers from the admin panel. A team
 * reply notifies the learner; internal notes never leave the team. Claude can draft a reply,
 * but only a person sends it.
 */
export class SupportService {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'logger'> & { supportDrafter: SupportDrafter },
    private readonly notifications: Pick<NotificationsService, 'notify'>,
    private readonly billing: Pick<BillingService, 'entitlement'>,
    private readonly auth: Pick<AdminAuthService, 'audit'>,
  ) {}

  // ─── Learner ──────────────────────────────────────────────────────────────

  async create(userId: string, body: CreateSupportTicketBody): Promise<SupportTicket> {
    const { db, now } = this.deps;
    const at = now();
    const [open] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportTickets)
      .where(and(eq(supportTickets.userId, userId), ne(supportTickets.status, 'resolved')));
    if ((open?.n ?? 0) >= MAX_OPEN_TICKETS) {
      throw new AppError(
        'CONFLICT',
        'You already have several open requests. Please reply in one of them and we’ll get back to you.',
      );
    }
    if (body.sessionId) {
      const [s] = await db
        .select({ id: conversationSessions.id })
        .from(conversationSessions)
        .where(
          and(eq(conversationSessions.id, body.sessionId), eq(conversationSessions.userId, userId)),
        );
      if (!s) throw new AppError('NOT_FOUND', 'Conversation not found');
    }
    const [profile] = await db
      .select({ ageBand: learnerProfiles.ageBand })
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, userId));
    // Reports about the AI and anything from a child are read first.
    const priority: SupportPriority =
      body.category === 'report_reply' || isChild(profile?.ageBand) ? 'high' : 'normal';

    const id = newId();
    await db.transaction(async (tx) => {
      await tx.insert(supportTickets).values({
        id,
        userId,
        category: body.category,
        priority,
        subject: subjectFrom(body.message),
        sessionId: body.sessionId ?? null,
        platform: body.device?.platform ?? null,
        appVersion: body.device?.appVersion ?? null,
        osVersion: body.device?.osVersion ?? null,
        lastFrom: 'learner',
        lastMessageAt: at,
        createdAt: at,
      });
      await tx.insert(supportMessages).values({
        id: newId(),
        ticketId: id,
        author: 'learner',
        body: body.message,
        createdAt: at,
      });
    });
    this.deps.logger.info({ ticketId: id, category: body.category, priority }, 'support request');
    return this.get(userId, id);
  }

  async list(userId: string): Promise<{ items: SupportTicketSummary[] }> {
    const rows = await this.deps.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, userId))
      .orderBy(desc(supportTickets.lastMessageAt))
      .limit(50);
    return { items: rows.map(summary) };
  }

  /** Opening a request marks the team's replies as read. */
  async get(userId: string, id: string): Promise<SupportTicket> {
    const { db } = this.deps;
    const t = await this.ownTicket(userId, id);
    if (t.learnerUnread) {
      await db
        .update(supportTickets)
        .set({ learnerUnread: false })
        .where(eq(supportTickets.id, id));
    }
    const rows = await db
      .select({ m: supportMessages, adminName: adminUsers.name })
      .from(supportMessages)
      .leftJoin(adminUsers, eq(adminUsers.id, supportMessages.adminId))
      .where(and(eq(supportMessages.ticketId, id), ne(supportMessages.author, 'note')))
      .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
    return {
      ...summary({ ...t, learnerUnread: false }),
      messages: rows.map(({ m, adminName }) => ({
        id: m.id,
        from: m.author === 'learner' ? ('learner' as const) : ('team' as const),
        authorName: m.author === 'learner' ? null : firstName(adminName),
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /** A learner's reply reopens the request for the team. */
  async reply(userId: string, id: string, message: string): Promise<SupportTicket> {
    const { db, now } = this.deps;
    const at = now();
    await this.ownTicket(userId, id);
    await this.mustHaveRoom(id);
    await db.transaction(async (tx) => {
      await tx
        .insert(supportMessages)
        .values({ id: newId(), ticketId: id, author: 'learner', body: message, createdAt: at });
      await tx
        .update(supportTickets)
        .set({ status: 'open', lastFrom: 'learner', lastMessageAt: at, resolvedAt: null })
        .where(eq(supportTickets.id, id));
    });
    return this.get(userId, id);
  }

  /** "My problem is solved." */
  async resolveOwn(userId: string, id: string): Promise<SupportTicket> {
    await this.ownTicket(userId, id);
    await this.deps.db
      .update(supportTickets)
      .set({ status: 'resolved', resolvedAt: this.deps.now() })
      .where(eq(supportTickets.id, id));
    return this.get(userId, id);
  }

  /** Unread team replies, for the badge on the help entry. */
  async unreadCount(userId: string): Promise<number> {
    const [row] = await this.deps.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportTickets)
      .where(and(eq(supportTickets.userId, userId), eq(supportTickets.learnerUnread, true)));
    return row?.n ?? 0;
  }

  // ─── Team ─────────────────────────────────────────────────────────────────

  async queue(
    admin: AdminContext,
    q: {
      status?: SupportStatus;
      category?: SupportCategory;
      assigned: 'me' | 'unassigned' | 'all';
      limit: number;
      offset: number;
    },
  ): Promise<AdminSupportQueue> {
    const { db } = this.deps;
    const where: SQL[] = [];
    if (q.status) where.push(eq(supportTickets.status, q.status));
    if (q.category) where.push(eq(supportTickets.category, q.category));
    if (q.assigned === 'me') where.push(eq(supportTickets.assigneeId, admin.id));
    if (q.assigned === 'unassigned') where.push(isNull(supportTickets.assigneeId));

    const rows = await db
      .select({
        t: supportTickets,
        displayName: learnerProfiles.displayName,
        ageBand: learnerProfiles.ageBand,
        assigneeName: adminUsers.name,
      })
      .from(supportTickets)
      .leftJoin(learnerProfiles, eq(learnerProfiles.userId, supportTickets.userId))
      .leftJoin(adminUsers, eq(adminUsers.id, supportTickets.assigneeId))
      .where(where.length ? and(...where) : undefined)
      // Most urgent first, then whoever has waited longest.
      .orderBy(
        sql`case ${supportTickets.priority} when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`,
        asc(supportTickets.lastMessageAt),
      )
      .limit(q.limit)
      .offset(q.offset);

    const counts = await db
      .select({ status: supportTickets.status, n: sql<number>`count(*)::int` })
      .from(supportTickets)
      .groupBy(supportTickets.status);
    const byStatus: Record<SupportStatus, number> = { open: 0, waiting: 0, resolved: 0 };
    for (const c of counts) byStatus[c.status] = c.n;

    const plans = await Promise.all(
      rows.map(({ t }) => this.billing.entitlement(t.userId).then((e) => e.plan)),
    );
    return {
      items: rows.map((r, i) => this.listItem(r, plans[i] ?? 'free')),
      counts: byStatus,
    };
  }

  async detail(id: string): Promise<AdminSupportTicket> {
    const { db } = this.deps;
    const [row] = await db
      .select({
        t: supportTickets,
        displayName: learnerProfiles.displayName,
        ageBand: learnerProfiles.ageBand,
        nativeLanguage: learnerProfiles.nativeLanguage,
        cefrLevel: learnerProfiles.cefrLevel,
        joinedAt: users.createdAt,
        assigneeName: adminUsers.name,
      })
      .from(supportTickets)
      .innerJoin(users, eq(users.id, supportTickets.userId))
      .leftJoin(learnerProfiles, eq(learnerProfiles.userId, supportTickets.userId))
      .leftJoin(adminUsers, eq(adminUsers.id, supportTickets.assigneeId))
      .where(eq(supportTickets.id, id));
    if (!row) throw new AppError('NOT_FOUND', 'Request not found');
    const entitlement = await this.billing.entitlement(row.t.userId);
    const messages = await db
      .select({ m: supportMessages, adminName: adminUsers.name })
      .from(supportMessages)
      .leftJoin(adminUsers, eq(adminUsers.id, supportMessages.adminId))
      .where(eq(supportMessages.ticketId, id))
      .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
    return {
      ...this.listItem(row, entitlement.plan),
      context: {
        platform: row.t.platform,
        appVersion: row.t.appVersion,
        osVersion: row.t.osVersion,
        sessionId: row.t.sessionId,
      },
      learnerProfile: {
        nativeLanguage: row.nativeLanguage,
        cefrLevel: row.cefrLevel,
        ageBand: row.ageBand,
        teenMode: isMinor(row.ageBand),
        joinedAt: row.joinedAt.toISOString(),
        todayMinutesUsed: entitlement.usage.talkMinutesToday,
        todayMinutesLimit: entitlement.usage.dailyTalkMinutes,
      },
      messages: messages.map(({ m, adminName }) => ({
        id: m.id,
        from: m.author,
        authorName: m.author === 'learner' ? null : (adminName ?? TEAM_NAME),
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /**
   * A reply goes to the learner (inbox and push, outside their quiet hours); a note stays with
   * the team. Whoever answers an unassigned request takes it.
   */
  async teamReply(
    admin: AdminContext,
    id: string,
    b: { message: string; internal: boolean; resolve: boolean },
  ): Promise<AdminSupportTicket> {
    const { db, now } = this.deps;
    const at = now();
    const t = await this.ticket(id);
    if (!b.internal) await this.mustHaveRoom(id);
    const messageId = newId();
    await db.transaction(async (tx) => {
      await tx.insert(supportMessages).values({
        id: messageId,
        ticketId: id,
        author: b.internal ? 'note' : 'team',
        adminId: admin.id,
        body: b.message,
        createdAt: at,
      });
      await tx
        .update(supportTickets)
        .set({
          ...(t.assigneeId ? {} : { assigneeId: admin.id }),
          ...(b.internal
            ? {}
            : {
                status: b.resolve ? ('resolved' as const) : ('waiting' as const),
                resolvedAt: b.resolve ? at : null,
                lastFrom: 'team',
                lastMessageAt: at,
                learnerUnread: true,
              }),
        })
        .where(eq(supportTickets.id, id));
      await this.auth.audit(
        admin,
        {
          action: b.internal ? 'support.note' : 'support.reply',
          targetType: 'support_ticket',
          targetId: id,
          after: { messageId, resolve: b.resolve },
        },
        tx,
      );
    });
    if (!b.internal) {
      try {
        await this.notifications.notify(t.userId, {
          templateKey: 'support_reply',
          vars: { number: t.number },
          dedupeKey: `support_reply:${messageId}`,
          deferrable: true,
        });
      } catch (err) {
        // The reply is saved and shows in the app; a failed push must not lose it.
        this.deps.logger.warn({ err, ticketId: id }, 'support reply notification failed');
      }
    }
    return this.detail(id);
  }

  async update(
    admin: AdminContext,
    id: string,
    b: { status?: SupportStatus; priority?: SupportPriority; assigneeId?: string | null },
  ): Promise<AdminSupportTicket> {
    const { db, now } = this.deps;
    const t = await this.ticket(id);
    if (b.assigneeId) {
      const [a] = await db
        .select({ role: adminUsers.role, status: adminUsers.status })
        .from(adminUsers)
        .where(eq(adminUsers.id, b.assigneeId));
      if (!a || a.status !== 'active' || !permissionsFor(a.role).includes('support.write')) {
        throw new AppError('VALIDATION_FAILED', 'That team member can’t answer support requests');
      }
    }
    const before = { status: t.status, priority: t.priority, assigneeId: t.assigneeId };
    await db.transaction(async (tx) => {
      await tx
        .update(supportTickets)
        .set({
          ...b,
          ...(b.status === 'resolved' && t.status !== 'resolved' ? { resolvedAt: now() } : {}),
          ...(b.status && b.status !== 'resolved' ? { resolvedAt: null } : {}),
        })
        .where(eq(supportTickets.id, id));
      await this.auth.audit(
        admin,
        { action: 'support.update', targetType: 'support_ticket', targetId: id, before, after: b },
        tx,
      );
    });
    return this.detail(id);
  }

  /** A suggested reply for the agent to edit. Nothing is sent or saved. */
  async draft(id: string): Promise<{ draft: string }> {
    const t = await this.detail(id);
    const visible = t.messages.flatMap((m) =>
      m.from === 'note' ? [] : [{ from: m.from, body: m.body }],
    );
    try {
      const draft = await this.deps.supportDrafter.draft({
        ticketNumber: t.number,
        category: t.category,
        learner: {
          displayName: t.learner.displayName,
          nativeLanguage: t.learnerProfile.nativeLanguage,
          plan: t.learner.plan,
          todayMinutesUsed: t.learnerProfile.todayMinutesUsed,
          todayMinutesLimit: t.learnerProfile.todayMinutesLimit,
          childMode: t.learner.childMode,
          teenMode: t.learnerProfile.teenMode,
        },
        context: { platform: t.context.platform, appVersion: t.context.appVersion },
        messages: visible,
      });
      return { draft };
    } catch (err) {
      this.deps.logger.error({ err, ticketId: id }, 'support draft failed');
      throw new AppError('SERVICE_UNAVAILABLE', 'Couldn’t write a draft right now. Try again.');
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private listItem(
    r: {
      t: SupportTicketRow;
      displayName: string | null;
      ageBand: string | null;
      assigneeName: string | null;
    },
    plan: string,
  ): AdminSupportListItem {
    return {
      id: r.t.id,
      number: r.t.number,
      category: r.t.category,
      subject: r.t.subject,
      status: r.t.status,
      priority: r.t.priority,
      learner: {
        id: r.t.userId,
        displayName: r.displayName,
        plan,
        childMode: isChild(r.ageBand),
      },
      assignee:
        r.t.assigneeId && r.assigneeName ? { id: r.t.assigneeId, name: r.assigneeName } : null,
      lastFrom: r.t.lastFrom === 'team' ? 'team' : 'learner',
      createdAt: r.t.createdAt.toISOString(),
      lastMessageAt: r.t.lastMessageAt.toISOString(),
    };
  }

  private async ticket(id: string): Promise<SupportTicketRow> {
    const [t] = await this.deps.db.select().from(supportTickets).where(eq(supportTickets.id, id));
    if (!t) throw new AppError('NOT_FOUND', 'Request not found');
    return t;
  }

  /** Another learner's request reads as missing, never as forbidden. */
  private async ownTicket(userId: string, id: string): Promise<SupportTicketRow> {
    const t = await this.ticket(id);
    if (t.userId !== userId) throw new AppError('NOT_FOUND', 'Request not found');
    return t;
  }

  private async mustHaveRoom(id: string) {
    const [row] = await this.deps.db
      .select({ n: sql<number>`count(*)::int` })
      .from(supportMessages)
      .where(and(eq(supportMessages.ticketId, id), ne(supportMessages.author, 'note')));
    if ((row?.n ?? 0) >= MAX_MESSAGES_PER_TICKET) {
      throw new AppError('CONFLICT', 'This conversation is full. Please start a new request.');
    }
  }
}
