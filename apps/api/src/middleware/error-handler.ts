import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiError } from '@voxa/shared';
import { AppError } from '../lib/errors.js';

export const notFound: RequestHandler = (req, _res, next) => {
  next(new AppError('NOT_FOUND', `No route for ${req.method} ${req.path}`));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = String(req.id ?? '');
  let appError: AppError;
  if (err instanceof AppError) {
    appError = err;
  } else if (err?.type === 'entity.parse.failed') {
    appError = new AppError('BAD_REQUEST', 'The request body is not valid JSON');
  } else if (err?.type === 'entity.too.large') {
    appError = new AppError('BAD_REQUEST', 'The request body is too large');
  } else {
    req.log?.error({ err }, 'unhandled error');
    appError = new AppError('INTERNAL', 'Something went wrong on our side. Please try again.');
  }
  if (appError.status >= 500 && err instanceof AppError) req.log?.error({ err }, appError.message);
  if (appError.headers) res.set(appError.headers);
  const body: ApiError = {
    error: {
      code: appError.code,
      message: appError.message,
      requestId,
      ...(appError.details !== undefined ? { details: appError.details } : {}),
    },
  };
  res.status(appError.status).json(body);
};
