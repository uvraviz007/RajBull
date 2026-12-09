import { Router } from 'express';
import {
  changePassword,
  forgotPassword,
  getCsrfToken,
  getMe,
  login,
  logout,
  logoutAll,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import {
  customerLoginFailureLimiter,
  customerLoginIpRateLimiter,
  forgotPasswordAccountRateLimiter,
  forgotPasswordIpRateLimiter,
  registerRateLimiter,
  resendVerificationAccountRateLimiter,
  resendVerificationIpRateLimiter,
  resendVerificationRateLimiter,
  verifyEmailRateLimiter,
} from '../middleware/rateLimit.middleware.js';
import { requireCustomer, requireVerifiedEmail } from '../middleware/role.middleware.js';

const authRoutes = Router();

authRoutes.get('/csrf', getCsrfToken);

authRoutes.post('/register', registerRateLimiter, requireCsrf, register);
authRoutes.post('/verify-email', verifyEmailRateLimiter, requireCsrf, verifyEmail);
authRoutes.post(
  '/resend-verification',
  resendVerificationIpRateLimiter,
  resendVerificationAccountRateLimiter,
  resendVerificationRateLimiter,
  requireCsrf,
  resendVerification,
);

authRoutes.post(
  '/login',
  customerLoginIpRateLimiter,
  customerLoginFailureLimiter.check,
  requireCsrf,
  login,
);

authRoutes.get('/me', requireAuth, requireCustomer, requireVerifiedEmail, getMe);
authRoutes.post('/logout', requireCsrf, logout);
authRoutes.post('/logout-all', requireCsrf, requireAuth, requireCustomer, logoutAll);

authRoutes.post(
  '/forgot-password',
  forgotPasswordIpRateLimiter,
  forgotPasswordAccountRateLimiter,
  requireCsrf,
  forgotPassword,
);
authRoutes.post('/reset-password', requireCsrf, resetPassword);
authRoutes.post(
  '/change-password',
  requireCsrf,
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  changePassword,
);

export default authRoutes;
