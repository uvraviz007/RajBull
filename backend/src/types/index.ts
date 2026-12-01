import type { MfaChallengePurpose, UserRole } from '@prisma/client';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  code?: string;
}

export interface SafeUserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
}

export interface AuthContext {
  userId: string;
  sessionId: string;
  fullName: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  mfaVerified: boolean;
  lastAuthAt: Date;
}

export interface MfaChallengeContext {
  challengeId: string;
  userId: string;
  email: string;
  fullName: string;
  purpose: MfaChallengePurpose;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
    mfaChallenge?: MfaChallengeContext;
    requestId?: string;
  }
}
