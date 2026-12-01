import { z } from 'zod';

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidIanaTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const adminUpdateSettingsSchema = z
  .object({
    businessDisplayName: z.string().trim().min(1).max(120).nullable().optional(),
    publicContactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email('Invalid public contact email')
      .max(254)
      .nullable()
      .optional(),
    publicContactPhone: z.string().trim().min(5).max(30).nullable().optional(),
    businessAddress: z.string().trim().min(1).max(500).nullable().optional(),
    defaultDisplayTimezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidIanaTimeZone, 'Invalid IANA timezone')
      .nullable()
      .optional(),
    publicWebsiteUrl: z
      .string()
      .trim()
      .url('Invalid public website URL')
      .max(255)
      .refine(isHttpUrl, 'Public website URL must use http or https')
      .nullable()
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one setting field must be provided',
  });
