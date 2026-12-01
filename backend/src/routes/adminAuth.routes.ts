import { Router } from 'express';
import { MfaChallengePurpose } from '@prisma/client';
import { getCsrfToken } from '../controllers/auth.controller.js';
import {
  adminChangePassword,
  adminLogin,
  adminLogout,
  confirmMfaEnrollment,
  getAdminMe,
  regenerateRecoveryCodes,
  startMfaEnrollment,
  verifyMfaChallenge,
} from '../controllers/adminAuth.controller.js';
import { requireAuth, requireOwnerChallenge } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import {
  mfaVerifyRateLimiter,
  ownerLoginFailureLimiter,
  ownerLoginIpRateLimiter,
} from '../middleware/rateLimit.middleware.js';
import {
  requireMfa,
  requireOwner,
  requireRecentAuth,
} from '../middleware/role.middleware.js';

const adminAuthRoutes = Router();

adminAuthRoutes.get('/csrf', getCsrfToken);

adminAuthRoutes.post(
  '/login',
  ownerLoginIpRateLimiter,
  ownerLoginFailureLimiter.check,
  requireCsrf,
  adminLogin,
);

adminAuthRoutes.post(
  '/mfa/enroll/start',
  mfaVerifyRateLimiter,
  requireCsrf,
  requireOwnerChallenge(MfaChallengePurpose.ENROLLMENT),
  startMfaEnrollment,
);

adminAuthRoutes.post(
  '/mfa/enroll/confirm',
  mfaVerifyRateLimiter,
  requireCsrf,
  requireOwnerChallenge(MfaChallengePurpose.ENROLLMENT),
  confirmMfaEnrollment,
);

adminAuthRoutes.post(
  '/mfa/verify',
  mfaVerifyRateLimiter,
  requireCsrf,
  requireOwnerChallenge(MfaChallengePurpose.LOGIN_CHALLENGE),
  verifyMfaChallenge,
);

adminAuthRoutes.get('/me', requireAuth, requireOwner, requireMfa, getAdminMe);
adminAuthRoutes.post('/logout', requireCsrf, adminLogout);

adminAuthRoutes.post(
  '/mfa/recovery-codes/regenerate',
  requireCsrf,
  requireAuth,
  requireOwner,
  requireMfa,
  requireRecentAuth,
  regenerateRecoveryCodes,
);

adminAuthRoutes.post(
  '/change-password',
  requireCsrf,
  requireAuth,
  requireOwner,
  requireMfa,
  requireRecentAuth,
  adminChangePassword,
);

export default adminAuthRoutes;
