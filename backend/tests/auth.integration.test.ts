import 'dotenv/config';
import { Prisma, UserRole, UserStatus } from '@prisma/client';
import * as OTPAuth from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Enforce isolated test database and test environment BEFORE importing app/env.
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
const { disconnectPrisma, getPrismaClient } = await import('../src/lib/prisma.js');
const { clearRateLimitersForTest } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const { clearTestEmailOutbox, getTestEmailOutbox } = await import(
  '../src/services/email.service.js'
);
const { hashPassword } = await import('../src/utils/password.js');
const { hashToken } = await import('../src/utils/token.js');

const app = createApp();
const prisma = getPrismaClient();

function extractTokenFromEmail(subjectIncludes: string): string {
  const outbox = getTestEmailOutbox();
  const msg = [...outbox].reverse().find((m) => m.subject.includes(subjectIncludes));
  if (!msg) {
    throw new Error(`No email found in test outbox matching: ${subjectIncludes}`);
  }
  const match = msg.text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) {
    throw new Error(`No token found in email body for: ${subjectIncludes}`);
  }
  return decodeURIComponent(match[1]);
}

async function getCsrf(agent: ReturnType<typeof request.agent>): Promise<string> {
  const res = await agent.get('/api/auth/csrf');
  expect(res.status).toBe(200);
  expect(res.body.data?.csrfToken).toBeTypeOf('string');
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

describe('Phase 4 Authentication & Authorization Integration Suite', () => {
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

  it('rejects invalid email, weak password, mismatch, role injection, and unexpected fields on registration', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    const badEmail = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Test Customer',
        email: 'not-an-email',
        password: 'ValidPassphrase!2026',
        confirmPassword: 'ValidPassphrase!2026',
      });
    expect(badEmail.status).toBe(400);

    const weakPw = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Test Customer',
        email: 'customer@example.com',
        password: 'Short123!',
        confirmPassword: 'Short123!',
      });
    expect(weakPw.status).toBe(400);

    const mismatch = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Test Customer',
        email: 'customer@example.com',
        password: 'ValidPassphrase!2026',
        confirmPassword: 'DifferentPassphrase!2026',
      });
    expect(mismatch.status).toBe(400);

    const roleInjection = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Test Customer',
        email: 'customer@example.com',
        password: 'ValidPassphrase!2026',
        confirmPassword: 'ValidPassphrase!2026',
        role: 'OWNER',
      });
    expect(roleInjection.status).toBe(400);

    const unexpectedField = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Test Customer',
        email: 'customer@example.com',
        password: 'ValidPassphrase!2026',
        confirmPassword: 'ValidPassphrase!2026',
        extraField: true,
      });
    expect(unexpectedField.status).toBe(400);
  });

  it('registers a valid customer and handles duplicate registration safely without overwriting', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    // Valid registration
    const validRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Test Customer',
        email: 'Customer@Example.com',
        password: 'ValidPassphrase!2026',
        confirmPassword: 'ValidPassphrase!2026',
      });
    expect(validRes.status).toBe(201);
    expect(validRes.body.success).toBe(true);
    expect(JSON.stringify(validRes.body)).not.toContain('passwordHash');

    // Duplicate registration returns generic non-enumerating response and keeps single record
    const dupRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Attacker Overwrite',
        email: 'customer@example.com',
        password: 'AnotherPassphrase!2026',
        confirmPassword: 'AnotherPassphrase!2026',
      });
    expect(dupRes.status).toBe(201);

    const users = await prisma.user.findMany({ where: { email: 'customer@example.com' } });
    expect(users).toHaveLength(1);
    expect(users[0]?.fullName).toBe('Test Customer');
    expect(users[0]?.role).toBe(UserRole.CUSTOMER);
  });

  it('enforces email verification, atomic single-use tokens, login, session checks, logout, and logout-all', async () => {
    const agent = request.agent(app);
    let csrf = await getCsrf(agent);

    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Verified Customer',
        email: 'verify@example.com',
        password: 'Correct Horse Battery Staple',
        confirmPassword: 'Correct Horse Battery Staple',
      });

    // Unverified login blocked
    const unverifiedLogin = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'verify@example.com',
        password: 'Correct Horse Battery Staple',
      });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.code).toBe('EMAIL_NOT_VERIFIED');

    const verifyToken = extractTokenFromEmail('Verify your RAJBULL VPS');

    // Concurrent verification consumption: only 1 succeeds
    const [v1, v2] = await Promise.all([
      agent.post('/api/auth/verify-email').set('X-CSRF-Token', csrf).send({ token: verifyToken }),
      agent.post('/api/auth/verify-email').set('X-CSRF-Token', csrf).send({ token: verifyToken }),
    ]);
    const statuses = [v1.status, v2.status].sort();
    expect(statuses).toEqual([200, 400]);

    // Reuse fails
    const reuseRes = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: verifyToken });
    expect(reuseRes.status).toBe(400);

    // Wrong password fails generically
    const badPwLogin = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'verify@example.com',
        password: 'WrongPasswordValue1234',
      });
    expect(badPwLogin.status).toBe(401);
    expect(badPwLogin.body.code).toBe('INVALID_CREDENTIALS');

    // Correct login sets HttpOnly cookie and omits raw session token from JSON
    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'verify@example.com',
        password: 'Correct Horse Battery Staple',
      });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.email).toBe('verify@example.com');
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();
    const cookies = loginRes.headers['set-cookie'] as unknown as string[];
    const sessionCookie = cookies.find((c) => c.startsWith('rb_customer_session='));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');

    csrf = loginRes.body.data.csrfToken as string;

    // Missing cookie -> 401
    const unauthMe = await request(app).get('/api/auth/me');
    expect(unauthMe.status).toBe(401);

    // Authenticated /me works with no-store header
    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.headers['cache-control']).toContain('no-store');
    expect(meRes.body.user.role).toBe('CUSTOMER');

    // Session rotation on second login
    const agent2 = request.agent(app);
    const csrf2 = await getCsrf(agent2);
    const login2 = await agent2
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({
        email: 'verify@example.com',
        password: 'Correct Horse Battery Staple',
      });
    expect(login2.status).toBe(200);
    const csrf2Auth = login2.body.data.csrfToken as string;
    const activeSessions = await prisma.session.findMany({ where: { revokedAt: null } });
    expect(activeSessions).toHaveLength(2);

    // Logout revokes agent's session
    const logoutRes = await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf);
    expect(logoutRes.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);

    // agent2 still works, then logout-all revokes it too
    expect((await agent2.get('/api/auth/me')).status).toBe(200);
    const logoutAllRes = await agent2
      .post('/api/auth/logout-all')
      .set('X-CSRF-Token', csrf2Auth);
    expect(logoutAllRes.status).toBe(200);
    expect((await agent2.get('/api/auth/me')).status).toBe(401);
  });

  it('rejects expired, revoked, and suspended account sessions immediately', async () => {
    const pwHash = await hashPassword('CustomerPassphrase!2026');
    const user = await prisma.user.create({
      data: {
        fullName: 'Suspended Check',
        email: 'susp@example.com',
        passwordHash: pwHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'susp@example.com', password: 'CustomerPassphrase!2026' });

    expect((await agent.get('/api/auth/me')).status).toBe(200);

    // Suspend account -> existing session immediately rejected
    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.SUSPENDED },
    });
    expect((await agent.get('/api/auth/me')).status).toBe(401);

    // Restore active, then expire session -> rejected
    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.ACTIVE },
    });
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await agent.get('/api/auth/me')).status).toBe(401);

    // Suspended account login attempt -> 403
    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.SUSPENDED },
    });
    const suspLogin = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'susp@example.com', password: 'CustomerPassphrase!2026' });
    expect(suspLogin.status).toBe(403);
  });

  it('handles forgot-password, reset-password expiration/reuse, and change-password session revocation', async () => {
    const pwHash = await hashPassword('InitialPassword!2026');
    await prisma.user.create({
      data: {
        fullName: 'Reset User',
        email: 'reset@example.com',
        passwordHash: pwHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const agent = request.agent(app);
    let csrf = await getCsrf(agent);

    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'reset@example.com', password: 'InitialPassword!2026' });
    expect(loginRes.status).toBe(200);
    csrf = loginRes.body.data.csrfToken as string;

    // Forgot password returns generic response
    const forgotRes = await agent
      .post('/api/auth/forgot-password')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'reset@example.com' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.data?.token).toBeUndefined();

    const resetToken = extractTokenFromEmail('Password Reset');

    // Expire token manually -> rejected
    await prisma.passwordResetToken.updateMany({
      where: { tokenHash: hashToken(resetToken) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expiredReset = await agent
      .post('/api/auth/reset-password')
      .set('X-CSRF-Token', csrf)
      .send({
        token: resetToken,
        password: 'UpdatedPassword!2026',
        confirmPassword: 'UpdatedPassword!2026',
      });
    expect(expiredReset.status).toBe(400);

    // Restore valid expiry -> reset succeeds, revokes sessions, prevents reuse
    await prisma.passwordResetToken.updateMany({
      where: { tokenHash: hashToken(resetToken) },
      data: { expiresAt: new Date(Date.now() + 600000) },
    });
    const validReset = await agent
      .post('/api/auth/reset-password')
      .set('X-CSRF-Token', csrf)
      .send({
        token: resetToken,
        password: 'UpdatedPassword!2026',
        confirmPassword: 'UpdatedPassword!2026',
      });
    expect(validReset.status).toBe(200);

    // Existing session was revoked (no auto-login)
    expect((await agent.get('/api/auth/me')).status).toBe(401);

    // Token reuse blocked
    const anonCsrf = await getCsrf(agent);
    const reuseReset = await agent
      .post('/api/auth/reset-password')
      .set('X-CSRF-Token', anonCsrf)
      .send({
        token: resetToken,
        password: 'AnotherPassword!2026',
        confirmPassword: 'AnotherPassword!2026',
      });
    expect(reuseReset.status).toBe(400);

    // Sign in with new password and test change-password
    const loginNew = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', anonCsrf)
      .send({ email: 'reset@example.com', password: 'UpdatedPassword!2026' });
    expect(loginNew.status).toBe(200);
    const authCsrf = loginNew.body.data.csrfToken as string;

    const changeRes = await agent
      .post('/api/auth/change-password')
      .set('X-CSRF-Token', authCsrf)
      .send({
        currentPassword: 'UpdatedPassword!2026',
        newPassword: 'FinalChangedPass!2026',
        confirmPassword: 'FinalChangedPass!2026',
      });
    expect(changeRes.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('enforces CSRF protection, untrusted origin rejection, and rate limiting', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    // Missing CSRF token
    const missingCsrf = await agent.post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'AnyPassword1234',
    });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.code).toBe('CSRF_INVALID');

    // Invalid CSRF token
    const badCsrf = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', 'invalid.token')
      .send({
        email: 'nobody@example.com',
        password: 'AnyPassword1234',
      });
    expect(badCsrf.status).toBe(403);
    expect(badCsrf.body.code).toBe('CSRF_INVALID');

    // Untrusted browser origin
    const badOrigin = await agent
      .post('/api/auth/login')
      .set('Origin', 'https://evil-attacker.example')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'nobody@example.com',
        password: 'AnyPassword1234',
      });
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body.code).toBe('UNTRUSTED_ORIGIN');

    // Rate limiting: 5 failed login attempts trigger 429 on 6th attempt
    for (let i = 0; i < 5; i++) {
      const r = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrf)
        .send({ email: 'ratelimit@example.com', password: 'WrongPassword1234' });
      expect(r.status).toBe(401);
    }
    const rateLimited = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'ratelimit@example.com', password: 'WrongPassword1234' });
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body.code).toBe('RATE_LIMITED');
  });

  it('enforces single-owner invariant, blocks customer admin access, requires owner TOTP MFA, prevents TOTP replay & recovery code reuse', async () => {
    const ownerPw = 'OwnerSuperSecurePassphrase!2026';
    const ownerHash = await hashPassword(ownerPw);
    await prisma.user.create({
      data: {
        fullName: 'RAJBULL Owner',
        email: 'owner@example.com',
        passwordHash: ownerHash,
        role: UserRole.OWNER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    // Multiple owner creation blocked at DB level
    await expect(
      prisma.user.create({
        data: {
          fullName: 'Second Owner',
          email: 'owner2@example.com',
          passwordHash: ownerHash,
          role: UserRole.OWNER,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' } as Partial<Prisma.PrismaClientKnownRequestError>);

    // Create verified customer
    const custHash = await hashPassword('CustomerSecurePass!2026');
    await prisma.user.create({
      data: {
        fullName: 'Ordinary Customer',
        email: 'cust@example.com',
        passwordHash: custHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    // Customer cannot login via /api/admin/auth/login
    const custAgent = request.agent(app);
    const custCsrf = await getCsrf(custAgent);
    const custOnAdmin = await custAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', custCsrf)
      .send({ email: 'cust@example.com', password: 'CustomerSecurePass!2026' });
    expect(custOnAdmin.status).toBe(401);

    // Logged-in customer cannot access /api/admin/auth/me
    await custAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', custCsrf)
      .send({ email: 'cust@example.com', password: 'CustomerSecurePass!2026' });
    expect((await custAgent.get('/api/admin/auth/me')).status).toBe(401);

    // Owner cannot bypass MFA via customer /api/auth/login
    const ownerBypassAgent = request.agent(app);
    const bypassCsrf = await getCsrf(ownerBypassAgent);
    const ownerOnCust = await ownerBypassAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', bypassCsrf)
      .send({ email: 'owner@example.com', password: ownerPw });
    expect(ownerOnCust.status).toBe(401);

    // Owner Login Step 1 -> issues MFA enrollment challenge, NOT admin access
    const ownerAgent = request.agent(app);
    let csrf = await getCsrf(ownerAgent);
    const step1 = await ownerAgent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'owner@example.com', password: ownerPw });
    expect(step1.status).toBe(200);
    expect(step1.body.data.mfaRequired).toBe(true);
    expect(step1.body.data.enrollmentRequired).toBe(true);
    csrf = step1.body.data.csrfToken as string;

    // Accessing /api/admin/auth/me before completing MFA fails
    expect((await ownerAgent.get('/api/admin/auth/me')).status).toBe(401);

    // Start MFA enrollment
    const enrollStart = await ownerAgent
      .post('/api/admin/auth/mfa/enroll/start')
      .set('X-CSRF-Token', csrf);
    expect(enrollStart.status).toBe(200);
    const manualKey = enrollStart.body.data.manualEntryKey as string;
    expect(manualKey).toBeTypeOf('string');

    // Invalid MFA code rejected
    const badEnrollConfirm = await ownerAgent
      .post('/api/admin/auth/mfa/enroll/confirm')
      .set('X-CSRF-Token', csrf)
      .send({ code: '000000' });
    expect(badEnrollConfirm.status).toBe(401);

    // Valid TOTP completes enrollment & returns 10 single-use recovery codes
    const totp = new OTPAuth.TOTP({
      issuer: 'RAJBULL VPS',
      label: 'owner@example.com',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(manualKey),
    });
    const code1 = totp.generate();
    const confirmRes = await ownerAgent
      .post('/api/admin/auth/mfa/enroll/confirm')
      .set('X-CSRF-Token', csrf)
      .send({ code: code1 });
    expect(confirmRes.status).toBe(200);
    const recoveryCodes = confirmRes.body.data.recoveryCodes as string[];
    expect(recoveryCodes).toHaveLength(10);
    csrf = confirmRes.body.data.csrfToken as string;

    // Owner /me now succeeds
    const adminMe = await ownerAgent.get('/api/admin/auth/me');
    expect(adminMe.status).toBe(200);
    expect(adminMe.body.user.role).toBe('OWNER');
    expect(adminMe.body.user.mfaVerified).toBe(true);

    // Logout owner
    const adminLogout = await ownerAgent
      .post('/api/admin/auth/logout')
      .set('X-CSRF-Token', csrf);
    expect(adminLogout.status).toBe(200);
    expect((await ownerAgent.get('/api/admin/auth/me')).status).toBe(401);

    // Re-login owner -> LOGIN_CHALLENGE; test TOTP replay rejection in same 30s time step
    const ownerAgent2 = request.agent(app);
    let csrf2 = await getCsrf(ownerAgent2);
    const step1Again = await ownerAgent2
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({ email: 'owner@example.com', password: ownerPw });
    expect(step1Again.status).toBe(200);
    expect(step1Again.body.data.enrollmentRequired).toBe(false);
    csrf2 = step1Again.body.data.csrfToken as string;

    const replayAttempt = await ownerAgent2
      .post('/api/admin/auth/mfa/verify')
      .set('X-CSRF-Token', csrf2)
      .send({ code: code1 });
    expect(replayAttempt.status).toBe(401);
    expect(replayAttempt.body.code).toBe('MFA_CODE_REPLAYED');

    // Use a single-use recovery code to sign in
    const recoveryCode = recoveryCodes[0]!;
    const recoveryVerify = await ownerAgent2
      .post('/api/admin/auth/mfa/verify')
      .set('X-CSRF-Token', csrf2)
      .send({ code: recoveryCode });
    expect(recoveryVerify.status).toBe(200);
    expect(recoveryVerify.body.data.mfaMethod).toBe('recovery_code');

    // Reusing the same recovery code fails
    const ownerAgent3 = request.agent(app);
    let csrf3 = await getCsrf(ownerAgent3);
    const step1Third = await ownerAgent3
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', csrf3)
      .send({ email: 'owner@example.com', password: ownerPw });
    csrf3 = step1Third.body.data.csrfToken as string;

    const reusedRecovery = await ownerAgent3
      .post('/api/admin/auth/mfa/verify')
      .set('X-CSRF-Token', csrf3)
      .send({ code: recoveryCode });
    expect(reusedRecovery.status).toBe(401);

    // Audit logs must never contain raw password or TOTP secret
    const logs = await prisma.auditLog.findMany();
    const serializedLogs = JSON.stringify(logs);
    expect(serializedLogs).not.toContain(ownerPw);
    expect(serializedLogs).not.toContain(manualKey);
  });

  it('allows owner re-login and MFA verification when client still carries an existing or stale owner session cookie', async () => {
    const ownerPw = 'OwnerSuperSecurePassphrase!2026';
    await prisma.user.create({
      data: {
        fullName: 'RAJBULL Owner',
        email: 'owner-relogin@example.com',
        passwordHash: await hashPassword(ownerPw),
        role: UserRole.OWNER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });

    const agent = request.agent(app);
    let csrf = await getCsrf(agent);

    // First login & MFA enrollment creates an active rb_owner_session cookie on the client
    const enrollStep1 = await agent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'owner-relogin@example.com', password: ownerPw });
    expect(enrollStep1.status).toBe(200);
    csrf = enrollStep1.body.data.csrfToken as string;

    const enrollStart = await agent
      .post('/api/admin/auth/mfa/enroll/start')
      .set('X-CSRF-Token', csrf);
    expect(enrollStart.status).toBe(200);
    const secret = enrollStart.body.data.manualEntryKey as string;

    const totp = new OTPAuth.TOTP({
      issuer: 'RAJBULL VPS',
      label: 'owner-relogin@example.com',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });

    const enrollConfirm = await agent
      .post('/api/admin/auth/mfa/enroll/confirm')
      .set('X-CSRF-Token', csrf)
      .send({ code: totp.generate() });
    expect(enrollConfirm.status).toBe(200);
    const recoveryCodes = enrollConfirm.body.data.recoveryCodes as string[];

    // Simulate client still holding rb_owner_session without calling /logout first:
    // Refresh admin CSRF token (issued for current owner session context), then run regular login Step 1
    const adminCsrfRes = await agent.get('/api/admin/auth/csrf');
    expect(adminCsrfRes.status).toBe(200);
    csrf = adminCsrfRes.body.data.csrfToken as string;
    const regularStep1 = await agent
      .post('/api/admin/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'owner-relogin@example.com', password: ownerPw });
    expect(regularStep1.status).toBe(200);
    expect(regularStep1.body.data.mfaRequired).toBe(true);
    expect(regularStep1.body.data.enrollmentRequired).toBe(false);
    csrf = regularStep1.body.data.csrfToken as string;

    // Step 2 MFA verify must accept the challenge-scoped CSRF token even if a stale session was previously held
    const verifyRes = await agent
      .post('/api/admin/auth/mfa/verify')
      .set('X-CSRF-Token', csrf)
      .send({ code: recoveryCodes[0]! });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.user.role).toBe('OWNER');

    const meRes = await agent.get('/api/admin/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.mfaVerified).toBe(true);
  });

  it('handles verification link parameters, resend invalidation, expired/invalid/already-verified tokens, multi-account registration, and protected route blocks', async () => {
    const agent = request.agent(app);
    const csrf = await getCsrf(agent);

    // 1. Register first customer without verifying yet
    const reg1 = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'First User',
        email: 'first.verify@example.com',
        password: 'StrongPassword!2026',
        confirmPassword: 'StrongPassword!2026',
      });
    expect(reg1.status).toBe(201);

    const outboxAfterFirst = getTestEmailOutbox();
    const firstMsg = [...outboxAfterFirst]
      .reverse()
      .find((m) => m.to === 'first.verify@example.com');
    expect(firstMsg).toBeDefined();
    expect(firstMsg?.text).toContain('/verify-email?token=');
    expect(firstMsg?.text).toContain('email=first.verify%40example.com');

    const firstToken = extractTokenFromEmail('Verify your RAJBULL VPS');

    // Unverified user is blocked from login and protected customer endpoints
    const blockedLogin = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'first.verify@example.com',
        password: 'StrongPassword!2026',
      });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('EMAIL_NOT_VERIFIED');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect((await agent.get('/api/customer/dashboard/summary')).status).toBe(401);
    expect((await agent.get('/api/orders')).status).toBe(401);

    // 2. User chooses to register another customer using a different email without being trapped
    const reg2 = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Second User',
        email: 'second.verify@example.com',
        password: 'StrongPassword!2026',
        confirmPassword: 'StrongPassword!2026',
      });
    expect(reg2.status).toBe(201);

    // 3. Resend verification email for first user -> previous token invalidated
    const resendRes = await agent
      .post('/api/auth/resend-verification')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'first.verify@example.com' });
    expect(resendRes.status).toBe(200);

    const latestToken = extractTokenFromEmail('Verify your RAJBULL VPS');
    expect(latestToken).not.toBe(firstToken);

    const staleAttempt = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: firstToken });
    expect(staleAttempt.status).toBe(400);
    expect(staleAttempt.body.code).toBe('VERIFICATION_TOKEN_SUPERSEDED');

    // 4. Invalid token rejected
    const invalidAttempt = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: 'nonexistent-token-1234567890' });
    expect(invalidAttempt.status).toBe(400);
    expect(invalidAttempt.body.code).toBe('INVALID_VERIFICATION_TOKEN');

    // 5. Expired token rejected clearly
    await prisma.emailVerificationToken.updateMany({
      where: { tokenHash: hashToken(latestToken) },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredAttempt = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: latestToken });
    expect(expiredAttempt.status).toBe(400);
    expect(expiredAttempt.body.code).toBe('VERIFICATION_TOKEN_EXPIRED');

    // 6. Request another fresh link and verify successfully
    const resend2 = await agent
      .post('/api/auth/resend-verification')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'first.verify@example.com' });
    expect(resend2.status).toBe(200);
    const freshToken = extractTokenFromEmail('Verify your RAJBULL VPS');

    const verifyOk = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: freshToken });
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.data.email).toBe('first.verify@example.com');

    // 7. Reusing consumed token after verification returns EMAIL_ALREADY_VERIFIED cleanly
    const alreadyVerifiedAttempt = await agent
      .post('/api/auth/verify-email')
      .set('X-CSRF-Token', csrf)
      .send({ token: freshToken });
    expect(alreadyVerifiedAttempt.status).toBe(400);
    expect(alreadyVerifiedAttempt.body.code).toBe('EMAIL_ALREADY_VERIFIED');

    // 8. Resend on already-verified account keeps non-enumerating 200 & leaves user verified
    const resendVerified = await agent
      .post('/api/auth/resend-verification')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'first.verify@example.com' });
    expect(resendVerified.status).toBe(200);

    // 9. Verified user signs in cleanly
    const loginOk = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({
        email: 'first.verify@example.com',
        password: 'StrongPassword!2026',
      });
    expect(loginOk.status).toBe(200);
    expect(loginOk.body.data.user.emailVerified).toBe(true);
  });
});
