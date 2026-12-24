import {
  APPROVAL_RULES,
  segmentRulesSchema,
  type CampaignBody,
  type CampaignStatus,
  type NotificationCategory,
} from '@voxa/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import { adminUsers, campaigns, notifications, users, type CampaignRow } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { badVariables, fillVariables } from '../notifications/templates.js';
import type { AdminAuthService, AdminContext } from './admin-auth.service.js';
import { segmentCount, segmentPage } from './segments.js';

const BATCH = 200;
const EDITABLE: CampaignStatus[] = ['draft', 'pending_approval', 'approved'];

export class CampaignsService {
  constructor(
    private readonly deps: Pick<Deps, 'db' | 'now' | 'logger' | 'enqueueCampaign'>,
    private readonly auth: Pick<AdminAuthService, 'audit'>,
    private readonly notifications: Pick<NotificationsService, 'notifyText'>,
  ) {}

  async list(limit: number, offset: number) {
    return this.deps.db
      .select()
      .from(campaigns)
      .orderBy(desc(campaigns.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async get(id: string): Promise<CampaignRow> {
    const [c] = await this.deps.db.select().from(campaigns).where(eq(campaigns.id, id));
    if (!c) throw new AppError('NOT_FOUND', 'Campaign not found');
    return c;
  }

  private check(body: Pick<CampaignBody, 'title' | 'body'>) {
    const bad = [...badVariables(body.title), ...badVariables(body.body)];
    if (bad.length > 0) {
      throw new AppError(
        'VALIDATION_FAILED',
        `Fix these variables before sending: ${bad.join(', ')}`,
        {
          variables: bad,
        },
      );
    }
  }

  async create(admin: AdminContext, body: CampaignBody) {
    this.check(body);
    const id = newId();
    const row = {
      id,
      name: body.name,
      category: body.category,
      segment: body.segment,
      title: body.title,
      body: body.body,
      deepLink: body.deepLink ?? null,
      status: 'draft',
      createdByAdminId: admin.id,
    };
    await this.deps.db.insert(campaigns).values(row);
    await this.auth.audit(admin, {
      action: 'campaign.create',
      targetType: 'campaign',
      targetId: id,
      after: row,
    });
    return this.get(id);
  }

  /** Any edit sends the campaign back to draft: it needs a new test and approval. */
  async update(admin: AdminContext, id: string, body: CampaignBody) {
    const before = await this.get(id);
    if (!EDITABLE.includes(before.status as CampaignStatus)) {
      throw new AppError('CONFLICT', `A ${before.status} campaign can't be edited`);
    }
    this.check(body);
    await this.deps.db
      .update(campaigns)
      .set({
        name: body.name,
        category: body.category,
        segment: body.segment,
        title: body.title,
        body: body.body,
        deepLink: body.deepLink ?? null,
        status: 'draft',
        approvedByAdminId: null,
        testSentAt: null,
        updatedAt: this.deps.now(),
      })
      .where(eq(campaigns.id, id));
    const after = await this.get(id);
    await this.auth.audit(admin, {
      action: 'campaign.update',
      targetType: 'campaign',
      targetId: id,
      before,
      after,
    });
    return after;
  }

  async preview(id: string) {
    const c = await this.get(id);
    return {
      audienceSize: await segmentCount(
        this.deps.db,
        segmentRulesSchema.parse(c.segment),
        this.deps.now(),
      ),
    };
  }

  /**
   * Required before submitting: sends to the given learner accounts, or to the learner account
   * with the admin's own email. Bypasses caps (dedupe key per test).
   */
  async testSend(admin: AdminContext, id: string, userIds?: string[]) {
    const c = await this.get(id);
    let targets = userIds ?? [];
    if (targets.length === 0) {
      const [self] = await this.deps.db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${admin.email.toLowerCase()}`);
      if (!self) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Sign in to the app with your admin email, or choose test learners',
        );
      }
      targets = [self.id];
    }
    const at = this.deps.now();
    const results = [];
    for (const userId of targets) {
      results.push(
        await this.notifications.notifyText(
          userId,
          { category: 'account', dedupeKey: `campaign-test:${id}:${at.getTime()}`, campaignId: id },
          {
            title: `[Test] ${fillVariables(c.title, { name: 'Alex' })}`,
            body: fillVariables(c.body, { name: 'Alex' }),
            deepLink: c.deepLink,
          },
        ),
      );
    }
    await this.deps.db.update(campaigns).set({ testSentAt: at }).where(eq(campaigns.id, id));
    await this.auth.audit(admin, {
      action: 'campaign.test_send',
      targetType: 'campaign',
      targetId: id,
      after: { targets },
    });
    return { sent: results.filter((r) => r.status === 'sent').length };
  }

  /** Big audiences wait for a second person; small ones are approved at once. */
  async submit(admin: AdminContext, id: string) {
    const c = await this.get(id);
    if (c.status !== 'draft') throw new AppError('CONFLICT', 'Only a draft can be submitted');
    if (!c.testSentAt) throw new AppError('CONFLICT', 'Send a test first');
    const { audienceSize } = await this.preview(id);
    if (audienceSize === 0) throw new AppError('CONFLICT', 'Nobody is in this audience');
    const needsApproval = audienceSize > APPROVAL_RULES.campaignAudience;
    await this.deps.db
      .update(campaigns)
      .set({
        status: needsApproval ? 'pending_approval' : 'approved',
        audienceSize,
        approvedByAdminId: needsApproval ? null : admin.id,
        updatedAt: this.deps.now(),
      })
      .where(eq(campaigns.id, id));
    await this.auth.audit(admin, {
      action: 'campaign.submit',
      targetType: 'campaign',
      targetId: id,
      after: { audienceSize, needsApproval },
    });
    return this.get(id);
  }

  async approve(admin: AdminContext, id: string) {
    const c = await this.get(id);
    if (c.status !== 'pending_approval') throw new AppError('CONFLICT', 'Nothing to approve');
    if (c.createdByAdminId === admin.id) {
      throw new AppError('FORBIDDEN', 'A second person must approve a large campaign');
    }
    await this.deps.db
      .update(campaigns)
      .set({ status: 'approved', approvedByAdminId: admin.id, updatedAt: this.deps.now() })
      .where(eq(campaigns.id, id));
    await this.auth.audit(admin, {
      action: 'campaign.approve',
      targetType: 'campaign',
      targetId: id,
    });
    return this.get(id);
  }

  async send(admin: AdminContext, id: string) {
    const c = await this.get(id);
    if (!['approved', 'paused'].includes(c.status))
      throw new AppError('CONFLICT', 'Approve the campaign first');
    await this.deps.db
      .update(campaigns)
      .set({
        status: 'sending',
        startedAt: c.startedAt ?? this.deps.now(),
        updatedAt: this.deps.now(),
      })
      .where(eq(campaigns.id, id));
    await this.deps.enqueueCampaign(id);
    await this.auth.audit(admin, {
      action: c.status === 'paused' ? 'campaign.resume' : 'campaign.send',
      targetType: 'campaign',
      targetId: id,
    });
    return this.get(id);
  }

  async setStatus(admin: AdminContext, id: string, to: 'paused' | 'cancelled') {
    const c = await this.get(id);
    const from: CampaignStatus[] =
      to === 'paused'
        ? ['sending']
        : ['draft', 'pending_approval', 'approved', 'sending', 'paused'];
    if (!from.includes(c.status as CampaignStatus))
      throw new AppError('CONFLICT', `A ${c.status} campaign can't be ${to}`);
    await this.deps.db
      .update(campaigns)
      .set({
        status: to,
        updatedAt: this.deps.now(),
        ...(to === 'cancelled' ? { finishedAt: this.deps.now() } : {}),
      })
      .where(eq(campaigns.id, id));
    await this.auth.audit(admin, {
      action: `campaign.${to === 'paused' ? 'pause' : 'cancel'}`,
      targetType: 'campaign',
      targetId: id,
    });
    return this.get(id);
  }

  /** The big red button: every running campaign stops before its next batch. */
  async emergencyStop(admin: AdminContext, reason: string) {
    const stopped = await this.deps.db
      .update(campaigns)
      .set({ status: 'paused', updatedAt: this.deps.now() })
      .where(inArray(campaigns.status, ['sending', 'approved']))
      .returning({ id: campaigns.id });
    await this.auth.audit(admin, {
      action: 'campaign.emergency_stop',
      reason,
      after: { stopped: stopped.map((s) => s.id) },
    });
    return { stopped: stopped.length };
  }

  async stats(id: string) {
    const c = await this.get(id);
    const [row] = await this.deps.db
      .select({
        total: sql<number>`count(*)::int`,
        sent: sql<number>`count(*) filter (where ${notifications.status} = 'sent')::int`,
        pushed: sql<number>`count(*) filter (where ${notifications.pushed})::int`,
        suppressed: sql<number>`count(*) filter (where ${notifications.status} = 'suppressed')::int`,
        opened: sql<number>`count(*) filter (where ${notifications.openedAt} is not null)::int`,
      })
      .from(notifications)
      .where(
        and(eq(notifications.campaignId, id), sql`${notifications.dedupeKey} like 'campaign:%'`),
      );
    return { status: c.status, audienceSize: c.audienceSize, ...row };
  }

  /**
   * Worker job: sends in batches, re-reading the status before each batch so pause, cancel and
   * the emergency stop take effect within one batch. Safe to rerun: dedupe keys skip learners
   * who already got it.
   */
  async run(id: string): Promise<{ status: string; processed: number }> {
    const { db, now } = this.deps;
    let c = await this.get(id);
    const rules = segmentRulesSchema.parse(c.segment);
    let cursor = '00000000-0000-0000-0000-000000000000';
    let processed = 0;
    const stats = { targeted: 0, sent: 0, suppressed: 0, failed: 0, ...(c.stats ?? {}) };
    for (;;) {
      c = await this.get(id);
      if (c.status !== 'sending') return { status: c.status, processed };
      const page = await segmentPage(db, rules, now(), cursor, BATCH);
      if (page.length === 0) break;
      for (const learner of page) {
        try {
          const outcome = await this.notifications.notifyText(
            learner.id,
            {
              category: c.category as NotificationCategory,
              dedupeKey: `campaign:${id}`,
              campaignId: id,
              deferrable: false,
            },
            {
              title: fillVariables(c.title, { name: learner.name ?? '' })
                .replace(/\s+,/g, ',')
                .trim(),
              body: fillVariables(c.body, { name: learner.name ?? '' })
                .replace(/\s+,/g, ',')
                .trim(),
              deepLink: c.deepLink,
            },
          );
          if (outcome.status === 'duplicate') continue;
          stats.targeted++;
          if (outcome.status === 'sent') stats.sent++;
          else stats.suppressed++;
        } catch (err) {
          stats.failed++;
          this.deps.logger.error(
            { err, campaignId: id, userId: learner.id },
            'campaign send failed',
          );
        }
        processed++;
      }
      cursor = page.at(-1)!.id;
      await db.update(campaigns).set({ stats }).where(eq(campaigns.id, id));
    }
    await db
      .update(campaigns)
      .set({ status: 'done', finishedAt: now(), stats })
      .where(and(eq(campaigns.id, id), eq(campaigns.status, 'sending')));
    return { status: 'done', processed };
  }
}

export const adminNames = (db: Deps['db'], ids: string[]) =>
  ids.length === 0
    ? Promise.resolve([])
    : db
        .select({ id: adminUsers.id, name: adminUsers.name })
        .from(adminUsers)
        .where(inArray(adminUsers.id, ids));
