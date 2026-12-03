import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

interface ErrorResponse {
  success: false;
  message: string;
  code: string;
  details?: unknown;
  stack?: string;
}

function isPrismaInternalError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError ||
    err instanceof Prisma.PrismaClientUnknownRequestError ||
    err instanceof Prisma.PrismaClientValidationError ||
    err instanceof Prisma.PrismaClientInitializationError ||
    err instanceof Prisma.PrismaClientRustPanicError
  );
}

/**
 * Centralized Express error-handling middleware.
 * Strictly withholds database internals, filesystem paths, secrets, and stack traces in production.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const isProduction = env.NODE_ENV === 'production';
  let statusCode = 500;
  let message = 'Internal server error';
  let code = 'INTERNAL_ERROR';
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message =
      isProduction && statusCode >= 500 && statusCode !== 503
        ? 'Internal server error'
        : err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation failed';
    code = 'VALIDATION_ERROR';
    details = err.flatten().fieldErrors;
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      statusCode = 409;
      message = 'Resource conflict';
      code = 'CONFLICT';
    } else {
      statusCode = 500;
      message = 'Internal server error';
      code = 'DATABASE_ERROR';
    }
  } else if (isPrismaInternalError(err)) {
    statusCode = 500;
    message = 'Internal server error';
    code = 'DATABASE_ERROR';
  } else if (
    err instanceof Error &&
    'status' in err &&
    (err as { status?: number }).status === 413
  ) {
    statusCode = 413;
    message = 'Request payload exceeds maximum allowed size';
    code = 'PAYLOAD_TOO_LARGE';
  } else if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    statusCode = 400;
    message = 'Invalid JSON payload';
    code = 'INVALID_JSON';
  } else if (err instanceof Error) {
    message = isProduction ? 'Internal server error' : err.message;
  }

  if (statusCode >= 500) {
    console.error('[errorHandler]', {
      requestId: req.requestId ?? null,
      method: req.method,
      path: req.originalUrl?.split('?')[0] ?? req.path,
      statusCode,
      code,
      errorName: err instanceof Error ? err.name : typeof err,
    });
  }

  const response: ErrorResponse = {
    success: false,
    message,
    code,
  };

  if (
    details !== undefined &&
    (!isProduction || statusCode < 500)
  ) {
    response.details = details;
  }

  if (!isProduction && err instanceof Error && err.stack) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}
