import 'dotenv/config';
import { UserRole, UserStatus } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL?.endsWith('/rajbull_vps_test')) {
  throw new Error(
    'Safety guard: integration tests must only run against rajbull_vps_test (set TEST_DATABASE_URL).',
  );
}

const { createApp } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { clearTestEmailOutbox, getTestEmailOutbox } = await import(
  '../src/services/email.service.js'
);
const { hashToken } = await import('../src/utils/token.js');

const app = createApp();
const prisma = getPrismaClient();

function extractVerificationUrl(subjectIncludes: string): string {
  const outbox = getTestEmailOutbox();
  const msg = [...outbox].reverse().find((m) => m.subject.includes(subjectIncludes));
  if (!msg) {
    throw new Error(`No email found matching: ${subjectIncludes}`);
  }
  const match = msg.text.match(/https?:\/\/[^\s]+\/verify-email\?[^\s]+/);
  if (!match?.[0]) {
    throw new Error(`No verification URL found in email body for: ${subjectIncludes}`);
  }
  return match[0];
}

function extractTokenFromUrl(urlStr: string): string {
  const url = new URL(urlStr);
  const token = url.searchParams.get('token');
  if (!token) {
    throw new Error(`Missing token param in URL: ${urlStr}`);
  }
  return token;
}

async function getCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  return res.body.data.csrfToken as string;
}

async function cleanTestDb(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "mfa_challenges", "mfa_recovery_codes", "user_mfa", "password_reset_tokens", "email_verification_tokens", "sessions" RESTART IDENTITY CASCADE',
  );
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "audit_logs" DISABLE TRIGGER "audit_logs_immutable_trigger"; TRUNCATE TABLE "audit_logs", "users" RESTART IDENTITY CASCADE; ALTER TABLE "audit_logs" ENABLE TRIGGER "audit_logs_immutable_trigger";',
  );
  clearRateLimitersForTest();
  clearTestEmailOutbox();
}

describe('Phase 10 Email Verification & Account Validation E2E Suite', () => {
  beforeAll(async () => {
    await cleanTestDb();
  });

  beforeEach(async () => {
    await cleanTestDb();
  });

  afterAll(async () => {
    await cleanTestDb();
    await disconnectPrisma();
  });

  it('covers registration, hashed 30m token, duplicate prevention, login-before-verify block, verification, and login-after-verify', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    // 1. New user registration
    const reg = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        password: 'StrongPassword!2026',
        confirmPassword: 'StrongPassword!2026',
      });
    expect(reg.status).toBe(201);

    const user = await prisma.user.findUnique({
      where: { email: 'aarav@example.com' },
      include: { emailVerificationTokens: true },
    });
    expect(user).not.toBeNull();
    expect(user!.emailVerifiedAt).toBeNull();
    expect(user!.emailVerificationTokens).toHaveLength(1);

    const verifyUrl = extractVerificationUrl('Verify your RAJBULL VPS email');
    const rawToken = extractTokenFromUrl(verifyUrl);
    // Token stored in DB must be hashed, never plaintext
    expect(user!.emailVerificationTokens[0]!.tokenHash).toBe(hashToken(rawToken));
    expect(user!.emailVerificationTokens[0]!.tokenHash).not.toBe(rawToken);
    // Expiration window should be <= 30m (default 1800000ms)
    const ttlMs =
      user!.emailVerificationTokens[0]!.expiresAt.getTime() -
      user!.emailVerificationTokens[0]!.createdAt.getTime();
    expect(ttlMs).toBeGreaterThan(0);
    expect(ttlMs).toBeLessThanOrEqual(30 * 60 * 1000 + 5000);

    // 2. Duplicate registration returns generic 201 and does not create a second user
    const dup = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Duplicate User',
        email: 'AARAV@example.com',
        password: 'AnotherStrongPassword!2026',
        confirmPassword: 'AnotherStrongPassword!2026',
      });
    expect(dup.status).toBe(201);
    expect(await prisma.user.count({ where: { email: 'aarav@example.com' } })).toBe(1);

    // 3. Login before verification is blocked
    const loginBefore = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'aarav@example.com', password: 'StrongPassword!2026' });
    expect(loginBefore.status).toBe(403);
    expect(loginBefore.body.code).toBe('EMAIL_NOT_VERIFIED');

    // 4. Successful verification
    const verifyRes = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: rawToken });
    expect(verifyRes.status).toBe(200);

    const verifiedUser = await prisma.user.findUnique({ where: { email: 'aarav@example.com' } });
    expect(verifiedUser?.emailVerifiedAt).not.toBeNull();

    // 5. Reused token is rejected
    const reuseRes = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: rawToken });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.code).toBe('EMAIL_ALREADY_VERIFIED');

    // 6. Login after verification succeeds with HttpOnly cookie & CSRF
    const loginAfter = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'aarav@example.com', password: 'StrongPassword!2026' });
    expect(loginAfter.status).toBe(200);
    expect(loginAfter.body.data?.user?.emailVerified).toBe(true);
    const setCookies = (loginAfter.headers['set-cookie'] ?? []) as string[];
    expect(setCookies.some((c) => c.includes('HttpOnly'))).toBe(true);

    // 7. Protected route works with verified session, fails after logout
    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);

    const nextCsrf = loginAfter.body.data.csrfToken as string;
    const logoutRes = await agent.post('/api/auth/logout').set('X-CSRF-Token', nextCsrf);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('rejects invalid, tampered, expired, and superseded tokens, and validates resend + rate limits', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Priya Nair',
        email: 'priya@example.com',
        password: 'StrongPassword!2026',
        confirmPassword: 'StrongPassword!2026',
      });

    const firstToken = extractTokenFromUrl(extractVerificationUrl('Verify your RAJBULL VPS email'));

    // Invalid / non-existent token
    const invalidRes = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: '0'.repeat(64) });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.code).toBe('INVALID_VERIFICATION_TOKEN');

    // Modified / tampered token
    const tamperedToken = `${firstToken.slice(0, -4)}ABCD`;
    const tamperedRes = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: tamperedToken });
    expect(tamperedRes.status).toBe(400);
    expect(tamperedRes.body.code).toBe('INVALID_VERIFICATION_TOKEN');

    // Resend invalidates old token and issues a fresh one
    const resendRes = await agent
      .post('/api/auth/resend-verification')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'priya@example.com' });
    expect(resendRes.status).toBe(200);

    const oldTokenRes = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: firstToken });
    expect(oldTokenRes.status).toBe(400);
    expect(oldTokenRes.body.code).toBe('VERIFICATION_TOKEN_SUPERSEDED');

    // Expired token is rejected
    const secondToken = extractTokenFromUrl(extractVerificationUrl('Verify your RAJBULL VPS email'));
    await prisma.emailVerificationToken.updateMany({
      where: { tokenHash: hashToken(secondToken) },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredRes = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: secondToken });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.code).toBe('VERIFICATION_TOKEN_EXPIRED');

    // Rate limiting on resend-verification (3 per hour per IP+email)
    await agent.post('/api/auth/resend-verification').set('X-CSRF-Token', csrf).send({ email: 'priya@example.com' });
    await agent.post('/api/auth/resend-verification').set('X-CSRF-Token', csrf).send({ email: 'priya@example.com' });
    const limitedRes = await agent
      .post('/api/auth/resend-verification')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'priya@example.com' });
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.body.code).toBe('RATE_LIMITED');
  });

  it('uses production FRONTEND_URL in verification links, blocks unauthorized & expired sessions, and handles disabled accounts', async () => {
    const originalFrontendUrl = env.FRONTEND_URL;
    (env as { FRONTEND_URL: string }).FRONTEND_URL = 'https://portal.rajbullvps.com';

    try {
      const agent = request.agent(app);
      const csrf = await getCsrf(agent);

      await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrf)
        .send({
          fullName: 'Rohan Mehta',
          email: 'rohan@example.com',
          password: 'StrongPassword!2026',
          confirmPassword: 'StrongPassword!2026',
        });

      const verifyUrl = extractVerificationUrl('Verify your RAJBULL VPS email');
      expect(verifyUrl.startsWith('https://portal.rajbullvps.com/verify-email?token=')).toBe(true);

      const token = extractTokenFromUrl(verifyUrl);
      const verifyRes = await agent
        .post('/api/auth/verify-email')
        .set('X-CSRF-Token', csrf)
        .send({ token });
      expect(verifyRes.status).toBe(200);

      // Unauthorized protected API access
      const unauthOrders = await request(app).get('/api/orders');
      expect(unauthOrders.status).toBe(401);

      // Login, then expire session in DB
      const loginRes = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrf)
        .send({ email: 'rohan@example.com', password: 'StrongPassword!2026' });
      expect(loginRes.status).toBe(200);

      await prisma.session.updateMany({
        where: { user: { email: 'rohan@example.com' } },
        data: { expiresAt: new Date(Date.now() - 10_000) },
      });
      const expiredSessionRes = await agent.get('/api/auth/me');
      expect(expiredSessionRes.status).toBe(401);

      // Disabled account cannot log in
      await prisma.user.update({
        where: { email: 'rohan@example.com' },
        data: { status: UserStatus.SUSPENDED, role: UserRole.CUSTOMER },
      });
      const disabledAgent = request.agent(app);
      const disabledCsrf = await getCsrf(disabledAgent);
      const disabledLogin = await disabledAgent
        .post('/api/auth/login')
        .set('X-CSRF-Token', disabledCsrf)
        .send({ email: 'rohan@example.com', password: 'StrongPassword!2026' });
      expect(disabledLogin.status).toBe(403);
      expect(disabledLogin.body.code).toBe('ACCOUNT_UNAVAILABLE');
    } finally {
      (env as { FRONTEND_URL: string }).FRONTEND_URL = originalFrontendUrl;
    }
  });

  it('rolls back registration cleanly when email delivery fails', async () => {
    const originalProvider = env.EMAIL_PROVIDER;
    const originalResendKey = env.RESEND_API_KEY;
    const originalSmtpHost = env.SMTP_HOST;

    (env as { EMAIL_PROVIDER: 'smtp' | 'resend' }).EMAIL_PROVIDER = 'resend';
    (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = 're_test_invalid_key';
    (env as { SMTP_HOST?: string }).SMTP_HOST = undefined;

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }));

    try {
      const agent = request.agent(app);
      const csrf = await getCsrf(agent);

      const res = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrf)
        .send({
          fullName: 'Rollback User',
          email: 'rollback@example.com',
          password: 'StrongPassword!2026',
          confirmPassword: 'StrongPassword!2026',
        });

      expect(res.status).toBe(503);
      expect(res.body.code).toBe('EMAIL_DELIVERY_FAILED');
      // User must NOT be left in DB when verification email fails to send
      expect(await prisma.user.findUnique({ where: { email: 'rollback@example.com' } })).toBeNull();
    } finally {
      fetchSpy.mockRestore();
      (env as { EMAIL_PROVIDER: 'smtp' | 'resend' }).EMAIL_PROVIDER = originalProvider;
      (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = originalResendKey;
      (env as { SMTP_HOST?: string }).SMTP_HOST = originalSmtpHost;
    }
  });
});
