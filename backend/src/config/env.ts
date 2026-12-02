import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const postgresUrlSchema = z
  .string()
  .min(1)
  .refine(
    (val) => val.startsWith('postgresql://') || val.startsWith('postgres://'),
    'Must be a valid PostgreSQL connection URL',
  );

const booleanStringSchema = z
  .enum(['true', 'false'])
  .default('false')
  .transform((val) => val === 'true');

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(5001),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    FRONTEND_URL: z.string().url().default('http://localhost:3000'),
    CORS_ALLOWED_ORIGINS: z.string().optional(),
    TRUST_PROXY: booleanStringSchema,

    DATABASE_URL: postgresUrlSchema.optional(),
    TEST_DATABASE_URL: postgresUrlSchema.optional(),

    SESSION_SECRET: z.string().min(32).optional(),
    MFA_ENCRYPTION_KEY: z.string().min(32).optional(),
    MFA_ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),
    VPS_CREDENTIAL_ENCRYPTION_KEY: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === '' ? undefined : v)),
    VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),

    CUSTOMER_SESSION_ABSOLUTE_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(7 * 24 * 60 * 60 * 1000),
    CUSTOMER_SESSION_IDLE_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(24 * 60 * 60 * 1000),
    OWNER_SESSION_ABSOLUTE_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(8 * 60 * 60 * 1000),
    OWNER_SESSION_IDLE_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(30 * 60 * 1000),
    RECENT_AUTH_WINDOW_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60 * 1000),
    EMAIL_VERIFICATION_TTL_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(24 * 60 * 60 * 1000),
    PASSWORD_RESET_TTL_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60 * 1000),
    MFA_CHALLENGE_TTL_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(5 * 60 * 1000),

    // Extensible tax configuration in integer basis points (e.g., 1800 = 18.00%). Defaults to 0 until tax policy is finalized.
    DEFAULT_TAX_RATE_BPS: z.coerce.number().int().min(0).max(5000).default(0),

    RAZORPAY_KEY_ID: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === '' ? undefined : v))
      .refine(
        (v) => v === undefined || /^rzp_(test|live)_[A-Za-z0-9]+$/.test(v),
        'RAZORPAY_KEY_ID must start with rzp_test_ or rzp_live_',
      ),
    RAZORPAY_KEY_SECRET: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === '' ? undefined : v)),
    RAZORPAY_WEBHOOK_SECRET: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === '' ? undefined : v)),
    RAZORPAY_CURRENCY: z.literal('INR').default('INR'),

    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_SECURE: booleanStringSchema,
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_FROM: z.string().default('RAJBULL VPS <no-reply@localhost.localdomain>'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production' && data.RAZORPAY_KEY_ID?.startsWith('rzp_live_')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_KEY_ID'],
        message: 'Live Razorpay keys (rzp_live_) are forbidden when NODE_ENV is not production',
      });
    }

    if (
      (data.RAZORPAY_KEY_ID && !data.RAZORPAY_KEY_SECRET) ||
      (!data.RAZORPAY_KEY_ID && data.RAZORPAY_KEY_SECRET)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_KEY_ID'],
        message: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must both be set together',
      });
    }

    if (data.NODE_ENV === 'production') {
      if (!data.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL is required in production mode',
        });
      }
      if (!data.SESSION_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SESSION_SECRET'],
          message: 'SESSION_SECRET is required in production mode',
        });
      }
      if (!data.MFA_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MFA_ENCRYPTION_KEY'],
          message: 'MFA_ENCRYPTION_KEY is required in production mode',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const fields = Object.keys(parsed.error.flatten().fieldErrors);
  console.error(
    `Invalid environment configuration for field(s): ${fields.join(', ') || 'unknown'}`,
  );
  process.exit(1);
}

export const env = parsed.data;
