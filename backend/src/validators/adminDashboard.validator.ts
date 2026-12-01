import { z } from 'zod';
import { optionalIsoDateSchema } from '../utils/adminQuery.js';

export const adminDashboardSummaryQuerySchema = z
  .object({
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
  })
  .strict();
