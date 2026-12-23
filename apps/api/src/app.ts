import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Deps } from './container.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { genRequestId } from './middleware/request-id.js';
import { assessmentsRoutes } from './modules/assessments/assessments.routes.js';
import { AssessmentsService } from './modules/assessments/assessments.service.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { AccessTokens } from './modules/auth/tokens.js';
import { conversationsRoutes } from './modules/conversations/conversations.routes.js';
import { ConversationsService } from './modules/conversations/conversations.service.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { internalRoutes } from './modules/internal/internal.routes.js';
import { learningRoutes } from './modules/learning/learning.routes.js';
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
  const learning = new LearningService(deps);
  const conversations = new ConversationsService(deps, learning);
  const assessments = new AssessmentsService(deps, conversations, learning);
  conversations.useAssessments(assessments);

  app.use('/health', healthRoutes(deps));
  app.use('/v1/auth', authRoutes(deps, auth, tokens));
  app.use('/v1/me', usersRoutes(deps, users, auth, tokens));
  app.use('/v1/conversations', conversationsRoutes(deps, conversations, tokens));
  app.use('/v1/assessments', assessmentsRoutes(deps, assessments, tokens));
  app.use('/v1', learningRoutes(deps, learning, tokens));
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
