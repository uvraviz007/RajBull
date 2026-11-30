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

/**
 * Centralized Express error-handling middleware.
 * Never leaks database internals, secrets, or stack traces in production.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let statusCode = 500;
  let message = 'Internal server error';
  let code = 'INTERNAL_ERROR';
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    code = err.code;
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
  } else if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    statusCode = 400;
    message = 'Invalid JSON payload';
    code = 'INVALID_JSON';
  } else if (err instanceof Error) {
    message = env.NODE_ENV === 'production' ? 'Internal server error' : err.message;
  }

  const response: ErrorResponse = {
    success: false,
    message,
    code,
  };

  if (details !== undefined && env.NODE_ENV !== 'production') {
    response.details = details;
  }

  if (env.NODE_ENV !== 'production' && err instanceof Error && err.stack) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}
