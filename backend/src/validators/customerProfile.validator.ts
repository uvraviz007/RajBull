import { z } from 'zod';

export const customerUpdateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must not exceed 100 characters')
      .optional(),
    phoneNumber: z
      .string()
      .trim()
      .regex(/^[0-9+\-\s()]{5,25}$/, 'Invalid phone number format')
      .nullable()
      .optional(),
    companyName: z
      .string()
      .trim()
      .min(1, 'Company name cannot be empty')
      .max(120, 'Company name must not exceed 120 characters')
      .nullable()
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one profile field must be provided',
  });
