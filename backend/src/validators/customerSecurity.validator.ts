import { z } from 'zod';

export const customerSessionIdParamSchema = z
  .object({
    sessionId: z.string().uuid('Invalid session ID'),
  })
  .strict();
