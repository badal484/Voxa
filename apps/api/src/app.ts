import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Deps } from './container.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { genRequestId } from './middleware/request-id.js';
import { AdminAuthService } from './modules/admin/admin-auth.service.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { AdminService } from './modules/admin/admin.service.js';
import { CampaignsService } from './modules/admin/campaigns.service.js';
import { assessmentsRoutes } from './modules/assessments/assessments.routes.js';
import { AssessmentsService } from './modules/assessments/assessments.service.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { billingRoutes } from './modules/billing/billing.routes.js';
import { BillingService } from './modules/billing/billing.service.js';
import { webhooksRoutes } from './modules/billing/webhooks.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { AccessTokens } from './modules/auth/tokens.js';
import { conversationsRoutes } from './modules/conversations/conversations.routes.js';
import { learnerConsentRoutes, parentConsentRoutes } from './modules/consent/consent.routes.js';
import { ConsentService } from './modules/consent/consent.service.js';
import { ConversationsService } from './modules/conversations/conversations.service.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { internalRoutes } from './modules/internal/internal.routes.js';
import { learningRoutes } from './modules/learning/learning.routes.js';
import { wordsRoutes } from './modules/words/words.routes.js';
import { offersRoutes } from './modules/offers/offers.routes.js';
import { OffersService } from './modules/offers/offers.service.js';
import { notificationsRoutes } from './modules/notifications/notifications.routes.js';
import { supportRoutes } from './modules/support/support.routes.js';
import { SupportService } from './modules/support/support.service.js';
import { NotificationsService } from './modules/notifications/notifications.service.js';
import { LearningService } from './modules/learning/learning.service.js';
import { usersRoutes } from './modules/users/users.routes.js';
import { UsersService } from './modules/users/users.service.js';

export function createApp(deps: Deps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', deps.env.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger: deps.logger,
      genReqId: genRequestId,
      autoLogging: { ignore: (req) => req.url?.startsWith('/health') ?? false },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      // Mobile apps send no Origin header; browsers (admin, web checkout) must be on the allow-list.
      origin: (origin, cb) => cb(null, !origin || deps.env.CORS_ORIGINS.includes(origin)),
      credentials: false,
      maxAge: 600,
    }),
  );
  const jsonSmall = express.json({ limit: '100kb' });
  app.use((req, res, next) =>
    req.path.startsWith('/internal/') ? next() : jsonSmall(req, res, next),
  );

  const tokens = new AccessTokens(deps.env);
  const auth = new AuthService(deps, tokens);
  const users = new UsersService(deps);
  const consent = new ConsentService(deps);
  const billing = new BillingService(deps);
  const learning = new LearningService(deps, async (id) => (await billing.access(id)).plan);
  const notifications = new NotificationsService(deps, deps.push);
  const offers = new OffersService(deps, billing, notifications);
  billing.onChange((e) => offers.onBillingEvent(e));
  billing.onChange(async (e) => {
    // A failed renewal can't wait for the hourly journey run.
    if (e.type === 'BILLING_ISSUE') {
      await notifications.notify(e.userId, {
        templateKey: 'billing_issue',
        dedupeKey: `billing_issue:${e.userId}:${e.at.toISOString().slice(0, 10)}`,
      });
    }
  });
  const conversations = new ConversationsService(deps, learning, billing);
  const assessments = new AssessmentsService(deps, conversations, learning);
  conversations.useAssessments(assessments);

  const adminAuth = new AdminAuthService(deps);
  const adminService = new AdminService(deps, adminAuth, billing);
  const campaigns = new CampaignsService(deps, adminAuth, notifications);
  const support = new SupportService(deps, notifications, billing, adminAuth);

  app.use('/health', healthRoutes(deps));
  app.use('/admin/v1', adminRoutes(deps, adminAuth, adminService, campaigns, support));
  app.use('/v1/auth', authRoutes(deps, auth, tokens));
  app.use('/v1/me/parental-consent', learnerConsentRoutes(deps, consent, tokens));
  app.use('/v1/me', usersRoutes(deps, users, auth, tokens));
  app.use('/parent/consent', parentConsentRoutes(deps, consent));
  app.use('/v1/conversations', conversationsRoutes(deps, conversations, tokens, consent));
  app.use('/v1/assessments', assessmentsRoutes(deps, assessments, tokens, consent));
  app.use('/v1/billing', billingRoutes(deps, billing, tokens));
  app.use('/v1/offers', offersRoutes(deps, offers, tokens));
  app.use('/v1/notifications', notificationsRoutes(deps, notifications, tokens));
  app.use('/v1/support', supportRoutes(deps, support, tokens));
  app.use('/v1', learningRoutes(deps, learning, tokens));
  app.use('/v1/words', wordsRoutes(deps, learning, tokens));
  app.use('/webhooks', webhooksRoutes(deps, billing));
  // The transcript of a 15-minute session can approach 100 KB.
  app.use(
    '/internal/v1',
    express.json({ limit: '512kb' }),
    internalRoutes(deps, conversations, assessments),
  );

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
