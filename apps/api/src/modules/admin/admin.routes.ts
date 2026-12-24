import {
  adminCreateBodySchema,
  adminRequestCodeBodySchema,
  adminTotpBodySchema,
  adminUpdateBodySchema,
  adminSupportReplyBodySchema,
  adminSupportUpdateBodySchema,
  adminVerifyCodeBodySchema,
  auditQuerySchema,
  campaignBodySchema,
  campaignTestBodySchema,
  grantAccessBodySchema,
  offerBodySchema,
  pageQuerySchema,
  promoCodeBodySchema,
  revealPiiBodySchema,
  segmentRulesSchema,
  supportQueueQuerySchema,
  userActionBodySchema,
  userSearchQuerySchema,
} from '@voxa/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../container.js';
import { AppError } from '../../lib/errors.js';
import { parse } from '../../middleware/validate.js';
import { can, requireAdmin, type AdminAuthService } from './admin-auth.service.js';
import type { AdminService } from './admin.service.js';
import type { SupportService } from '../support/support.service.js';
import type { CampaignsService } from './campaigns.service.js';
import { segmentCount } from './segments.js';

const idParam = z.object({ id: z.uuid() });
const grantParam = z.object({ id: z.uuid(), grantId: z.uuid() });

/**
 * The admin panel API. Separate sign-in (email code + authenticator) and sessions; learner
 * tokens never work here. Every route checks a permission; every change is audited.
 */
export function adminRoutes(
  deps: Deps,
  auth: AdminAuthService,
  admin: AdminService,
  campaigns: CampaignsService,
  support: SupportService,
): Router {
  const r = Router();
  r.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // The admin panel gets its own, stricter request budget.
  r.use(async (req, _res, next) => {
    try {
      const hit = await deps.rateLimiter.hit(`admin:ip:${req.ip ?? 'none'}`, 600, 300);
      if (!hit.allowed) {
        throw new AppError('RATE_LIMITED', 'Too many requests', undefined, {
          'Retry-After': String(hit.retryAfterSeconds),
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  // ─── Sign-in ──────────────────────────────────────────────────────────────
  r.post('/auth/request-code', async (req, res) => {
    const { email } = parse(adminRequestCodeBodySchema, req.body);
    await auth.requestCode(email, req.ip ?? null);
    res.status(202).json({ ok: true });
  });
  r.post('/auth/verify-code', async (req, res) => {
    const { email, code } = parse(adminVerifyCodeBodySchema, req.body);
    res.json(
      await auth.verifyCode(email, code, {
        ip: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      }),
    );
  });
  r.post('/auth/totp/enrol', auth.authenticate('pending_totp'), async (req, res) => {
    res.json(await auth.enrolTotp(requireAdmin(req)));
  });
  r.post('/auth/totp/verify', auth.authenticate('pending_totp'), async (req, res) => {
    const { code } = parse(adminTotpBodySchema, req.body);
    res.json(await auth.verifyTotpCode(requireAdmin(req), code));
  });

  // Everything below needs a full session.
  r.use(auth.authenticate('active'));
  r.get('/auth/me', (req, res) => {
    res.json(auth.me(requireAdmin(req)));
  });
  r.post('/auth/logout', async (req, res) => {
    await auth.logout(requireAdmin(req));
    res.status(204).end();
  });

  r.get('/dashboard', can('dashboard.read'), async (_req, res) => {
    res.json(await admin.dashboard());
  });

  // ─── Support ──────────────────────────────────────────────────────────────
  r.get('/support/tickets', can('support.read'), async (req, res) => {
    res.json(await support.queue(requireAdmin(req), parse(supportQueueQuerySchema, req.query)));
  });
  r.get('/support/tickets/:id', can('support.read'), async (req, res) => {
    res.json(await support.detail(parse(idParam, req.params).id));
  });
  r.post('/support/tickets/:id/messages', can('support.write'), async (req, res) => {
    const b = parse(adminSupportReplyBodySchema, req.body);
    res.json(await support.teamReply(requireAdmin(req), parse(idParam, req.params).id, b));
  });
  r.patch('/support/tickets/:id', can('support.write'), async (req, res) => {
    const b = parse(adminSupportUpdateBodySchema, req.body);
    res.json(await support.update(requireAdmin(req), parse(idParam, req.params).id, b));
  });
  r.post('/support/tickets/:id/draft', can('support.write'), async (req, res) => {
    const admin = requireAdmin(req);
    // Each draft is a paid model call.
    const hit = await deps.rateLimiter.hit(`admin:support:draft:${admin.id}`, 60, 3600);
    if (!hit.allowed) {
      throw new AppError('RATE_LIMITED', 'Too many drafts. Try again later.', undefined, {
        'Retry-After': String(hit.retryAfterSeconds),
      });
    }
    res.json(await support.draft(parse(idParam, req.params).id));
  });

  // ─── Users ────────────────────────────────────────────────────────────────
  r.get('/users', can('users.read'), async (req, res) => {
    const q = parse(userSearchQuerySchema, req.query);
    res.json({ items: await admin.searchUsers(q.q, q.limit, q.offset) });
  });
  r.get('/users/:id', can('users.read'), async (req, res) => {
    res.json(await admin.userDetail(parse(idParam, req.params).id));
  });
  r.post('/users/:id/reveal', can('users.pii.read'), async (req, res) => {
    const { reason } = parse(revealPiiBodySchema, req.body);
    res.json(await admin.revealPii(requireAdmin(req), parse(idParam, req.params).id, reason));
  });
  r.post('/users/:id/grants', can('users.write'), async (req, res) => {
    const b = parse(grantAccessBodySchema, req.body);
    res
      .status(201)
      .json(
        await admin.grantAccess(
          requireAdmin(req),
          parse(idParam, req.params).id,
          b.plan,
          b.days,
          b.reason,
        ),
      );
  });
  r.post('/users/:id/grants/:grantId/revoke', can('users.write'), async (req, res) => {
    const { id, grantId } = parse(grantParam, req.params);
    const { reason } = parse(userActionBodySchema, req.body);
    res.json(await admin.revokeGrant(requireAdmin(req), id, grantId, reason));
  });
  r.post('/users/:id/revoke-sessions', can('users.write'), async (req, res) => {
    const { reason } = parse(userActionBodySchema, req.body);
    res.json(await admin.revokeSessions(requireAdmin(req), parse(idParam, req.params).id, reason));
  });
  r.post('/users/:id/block', can('users.write'), async (req, res) => {
    const { reason } = parse(userActionBodySchema, req.body);
    res.json(
      await admin.setBlocked(requireAdmin(req), parse(idParam, req.params).id, true, reason),
    );
  });
  r.post('/users/:id/unblock', can('users.write'), async (req, res) => {
    const { reason } = parse(userActionBodySchema, req.body);
    res.json(
      await admin.setBlocked(requireAdmin(req), parse(idParam, req.params).id, false, reason),
    );
  });

  // ─── Segments ─────────────────────────────────────────────────────────────
  r.post('/segments/preview-count', can('campaigns.read'), async (req, res) => {
    const rules = parse(segmentRulesSchema, req.body);
    res.json({ audienceSize: await segmentCount(deps.db, rules, deps.now()) });
  });

  // ─── Campaigns ────────────────────────────────────────────────────────────
  r.get('/campaigns', can('campaigns.read'), async (req, res) => {
    const q = parse(pageQuerySchema, req.query);
    res.json({ items: await campaigns.list(q.limit, q.offset) });
  });
  r.post('/campaigns', can('campaigns.write'), async (req, res) => {
    res
      .status(201)
      .json(await campaigns.create(requireAdmin(req), parse(campaignBodySchema, req.body)));
  });
  r.post('/campaigns/emergency-stop', can('campaigns.send'), async (req, res) => {
    const { reason } = parse(userActionBodySchema, req.body);
    res.json(await campaigns.emergencyStop(requireAdmin(req), reason));
  });
  r.get('/campaigns/:id', can('campaigns.read'), async (req, res) => {
    res.json(await campaigns.get(parse(idParam, req.params).id));
  });
  r.put('/campaigns/:id', can('campaigns.write'), async (req, res) => {
    res.json(
      await campaigns.update(
        requireAdmin(req),
        parse(idParam, req.params).id,
        parse(campaignBodySchema, req.body),
      ),
    );
  });
  r.get('/campaigns/:id/preview', can('campaigns.read'), async (req, res) => {
    res.json(await campaigns.preview(parse(idParam, req.params).id));
  });
  r.get('/campaigns/:id/stats', can('campaigns.read'), async (req, res) => {
    res.json(await campaigns.stats(parse(idParam, req.params).id));
  });
  r.post('/campaigns/:id/test-send', can('campaigns.write'), async (req, res) => {
    const { userIds } = parse(campaignTestBodySchema, req.body ?? {});
    res.json(await campaigns.testSend(requireAdmin(req), parse(idParam, req.params).id, userIds));
  });
  r.post('/campaigns/:id/submit', can('campaigns.write'), async (req, res) => {
    res.json(await campaigns.submit(requireAdmin(req), parse(idParam, req.params).id));
  });
  r.post('/campaigns/:id/approve', can('campaigns.approve'), async (req, res) => {
    res.json(await campaigns.approve(requireAdmin(req), parse(idParam, req.params).id));
  });
  r.post('/campaigns/:id/send', can('campaigns.send'), async (req, res) => {
    res.json(await campaigns.send(requireAdmin(req), parse(idParam, req.params).id));
  });
  r.post('/campaigns/:id/pause', can('campaigns.send'), async (req, res) => {
    res.json(await campaigns.setStatus(requireAdmin(req), parse(idParam, req.params).id, 'paused'));
  });
  r.post('/campaigns/:id/cancel', can('campaigns.send'), async (req, res) => {
    res.json(
      await campaigns.setStatus(requireAdmin(req), parse(idParam, req.params).id, 'cancelled'),
    );
  });

  // ─── Offers and codes ─────────────────────────────────────────────────────
  r.get('/offers', can('offers.read'), async (_req, res) => {
    res.json({ items: await admin.listOffers() });
  });
  r.post('/offers', can('offers.write'), async (req, res) => {
    res
      .status(201)
      .json(await admin.createOffer(requireAdmin(req), parse(offerBodySchema, req.body)));
  });
  r.put('/offers/:id', can('offers.write'), async (req, res) => {
    res.json(
      await admin.updateOffer(
        requireAdmin(req),
        parse(idParam, req.params).id,
        parse(offerBodySchema, req.body),
      ),
    );
  });
  r.post('/offers/:id/submit', can('offers.write'), async (req, res) => {
    res.json(await admin.submitOffer(requireAdmin(req), parse(idParam, req.params).id));
  });
  r.post('/offers/:id/approve', can('offers.approve'), async (req, res) => {
    res.json(await admin.approveOffer(requireAdmin(req), parse(idParam, req.params).id));
  });
  r.post('/offers/:id/pause', can('offers.write'), async (req, res) => {
    res.json(
      await admin.setOfferStatus(requireAdmin(req), parse(idParam, req.params).id, 'paused'),
    );
  });
  r.post('/offers/:id/end', can('offers.write'), async (req, res) => {
    res.json(await admin.setOfferStatus(requireAdmin(req), parse(idParam, req.params).id, 'ended'));
  });
  r.get('/promo-codes', can('offers.read'), async (_req, res) => {
    res.json({ items: await admin.listPromoCodes() });
  });
  r.post('/promo-codes', can('promo.write'), async (req, res) => {
    res
      .status(201)
      .json(await admin.createPromoCodes(requireAdmin(req), parse(promoCodeBodySchema, req.body)));
  });
  r.post('/promo-codes/:id/deactivate', can('promo.write'), async (req, res) => {
    res.json(await admin.deactivatePromo(requireAdmin(req), parse(idParam, req.params).id));
  });

  // ─── Content, audit, admins ───────────────────────────────────────────────
  r.get('/content', can('content.read'), (_req, res) => {
    res.json(admin.content());
  });
  r.get('/audit-log', can('audit.read'), async (req, res) => {
    res.json({ items: await admin.auditLog(parse(auditQuerySchema, req.query)) });
  });
  r.get('/admins', can('admins.manage'), async (_req, res) => {
    res.json({ items: await admin.listAdmins() });
  });
  r.post('/admins', can('admins.manage'), async (req, res) => {
    res
      .status(201)
      .json(await admin.createAdmin(requireAdmin(req), parse(adminCreateBodySchema, req.body)));
  });
  r.patch('/admins/:id', can('admins.manage'), async (req, res) => {
    res.json(
      await admin.updateAdmin(
        requireAdmin(req),
        parse(idParam, req.params).id,
        parse(adminUpdateBodySchema, req.body),
      ),
    );
  });

  return r;
}
