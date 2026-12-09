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
      .default(30 * 60 * 1000),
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

    EMAIL_PROVIDER: z.enum(['smtp', 'resend']).default('smtp'),
    RESEND_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === '' ? undefined : v)),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_SECURE: booleanStringSchema,
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_FROM: z.string().default('RAJBULL VPS <no-reply@localhost.localdomain>'),

    // Phase 10: VPS Analytics, Infrastructure Monitoring & Alert Management
    MONITORING_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((val) => val === 'true'),
    MONITORING_BACKGROUND_JOBS_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((val) => val === 'true'),
    MONITORING_TOKEN_HMAC_SECRET: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === '' ? undefined : v))
      .refine(
        (v) => v === undefined || v.length >= 32,
        'MONITORING_TOKEN_HMAC_SECRET must be at least 32 characters',
      ),
    MONITORING_AGENT_MAX_FUTURE_DRIFT_SECONDS: z.coerce.number().int().positive().max(3600).default(300),
    MONITORING_AGENT_MAX_PAST_AGE_DAYS: z.coerce.number().int().positive().max(30).default(7),
    MONITORING_DEFAULT_REPORT_INTERVAL_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
    MONITORING_STALE_AFTER_SECONDS: z.coerce.number().int().min(60).max(86400).default(300),
    MONITORING_UNREACHABLE_AFTER_SECONDS: z.coerce.number().int().min(120).max(604800).default(900),
    MONITORING_MIN_AGENT_INGEST_INTERVAL_SECONDS: z.coerce.number().int().min(0).max(3600).default(10),
    MONITORING_INGEST_IP_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
    MONITORING_INGEST_CREDENTIAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(15),
    MONITORING_MAX_PAYLOAD_BYTES: z.coerce.number().int().min(1024).max(65536).default(8192),
    MONITORING_RAW_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    MONITORING_FIVE_MINUTE_RETENTION_DAYS: z.coerce.number().int().min(7).max(365).default(30),
    MONITORING_HOURLY_RETENTION_DAYS: z.coerce.number().int().min(30).max(1095).default(180),
    MONITORING_DAILY_RETENTION_DAYS: z.coerce.number().int().min(90).max(3650).default(730),
    MONITORING_JOB_TICK_SECONDS: z.coerce.number().int().min(5).max(3600).default(60),
    MONITORING_JOB_LEASE_SECONDS: z.coerce.number().int().min(15).max(3600).default(120),
    MONITORING_ALERT_CPU_WARNING_PERCENT: z.coerce.number().min(1).max(100).default(85),
    MONITORING_ALERT_CPU_CRITICAL_PERCENT: z.coerce.number().min(1).max(100).default(95),
    MONITORING_ALERT_MEMORY_WARNING_PERCENT: z.coerce.number().min(1).max(100).default(85),
    MONITORING_ALERT_MEMORY_CRITICAL_PERCENT: z.coerce.number().min(1).max(100).default(95),
    MONITORING_ALERT_DISK_WARNING_PERCENT: z.coerce.number().min(1).max(100).default(85),
    MONITORING_ALERT_DISK_CRITICAL_PERCENT: z.coerce.number().min(1).max(100).default(95),
    MONITORING_ALERT_BANDWIDTH_WARNING_PERCENT: z.coerce.number().min(1).max(100).default(80),
    MONITORING_ALERT_BANDWIDTH_CRITICAL_PERCENT: z.coerce.number().min(1).max(500).default(100),
    MONITORING_ALERT_CONSECUTIVE_SAMPLES: z.coerce.number().int().min(1).max(20).default(3),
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
      if (!data.MONITORING_TOKEN_HMAC_SECRET && !data.VPS_CREDENTIAL_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONITORING_TOKEN_HMAC_SECRET'],
          message:
            'MONITORING_TOKEN_HMAC_SECRET (or VPS_CREDENTIAL_ENCRYPTION_KEY) is required in production mode',
        });
      }
      if (data.EMAIL_PROVIDER === 'resend' && !data.RESEND_API_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['RESEND_API_KEY'],
          message: 'RESEND_API_KEY is required when EMAIL_PROVIDER=resend in production mode',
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
