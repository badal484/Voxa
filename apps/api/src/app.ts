import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Deps } from './container.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { genRequestId } from './middleware/request-id.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import { AccessTokens } from './modules/auth/tokens.js';
import { healthRoutes } from './modules/health/health.routes.js';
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
  app.use(express.json({ limit: '100kb' }));

  const tokens = new AccessTokens(deps.env);
  const auth = new AuthService(deps, tokens);
  const users = new UsersService(deps);

  app.use('/health', healthRoutes(deps));
  app.use('/v1/auth', authRoutes(deps, auth, tokens));
  app.use('/v1/me', usersRoutes(deps, users, auth, tokens));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
