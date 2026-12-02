import { ServerStatus, SubscriptionStatus } from '@prisma/client';

/**
 * Canonical server lifecycle transitions managed by the owner admin portal.
 */
export const ALLOWED_SERVER_TRANSITIONS: Record<ServerStatus, readonly ServerStatus[]> = {
  [ServerStatus.PENDING]: [
    ServerStatus.PROVISIONING,
    ServerStatus.ACTIVE,
    ServerStatus.FAILED,
    ServerStatus.TERMINATED,
  ],
  [ServerStatus.PROVISIONING]: [
    ServerStatus.ACTIVE,
    ServerStatus.FAILED,
    ServerStatus.SUSPENDED,
    ServerStatus.TERMINATED,
  ],
  [ServerStatus.ACTIVE]: [
    ServerStatus.SUSPENDED,
    ServerStatus.TERMINATED,
    ServerStatus.FAILED,
  ],
  [ServerStatus.SUSPENDED]: [
    ServerStatus.ACTIVE,
    ServerStatus.TERMINATED,
    ServerStatus.FAILED,
  ],
  [ServerStatus.FAILED]: [
    ServerStatus.PROVISIONING,
    ServerStatus.ACTIVE,
    ServerStatus.TERMINATED,
  ],
  [ServerStatus.UNKNOWN]: [
    ServerStatus.ACTIVE,
    ServerStatus.SUSPENDED,
    ServerStatus.TERMINATED,
    ServerStatus.FAILED,
  ],
  [ServerStatus.TERMINATED]: [],
};

export function canTransitionServerStatus(
  from: ServerStatus,
  to: ServerStatus,
): boolean {
  return ALLOWED_SERVER_TRANSITIONS[from].includes(to);
}

export function resolveSubscriptionStatusForServerTransition(params: {
  targetServerStatus: ServerStatus;
  currentSubscriptionStatus: SubscriptionStatus;
}): SubscriptionStatus | null {
  switch (params.targetServerStatus) {
    case ServerStatus.ACTIVE:
      if (
        params.currentSubscriptionStatus === SubscriptionStatus.PENDING ||
        params.currentSubscriptionStatus === SubscriptionStatus.SUSPENDED
      ) {
        return SubscriptionStatus.ACTIVE;
      }
      return null;
    case ServerStatus.SUSPENDED:
      if (
        params.currentSubscriptionStatus === SubscriptionStatus.ACTIVE ||
        params.currentSubscriptionStatus === SubscriptionStatus.PENDING
      ) {
        return SubscriptionStatus.SUSPENDED;
      }
      return null;
    case ServerStatus.TERMINATED:
      if (
        params.currentSubscriptionStatus !== SubscriptionStatus.CANCELLED &&
        params.currentSubscriptionStatus !== SubscriptionStatus.EXPIRED
      ) {
        return SubscriptionStatus.CANCELLED;
      }
      return null;
    default:
      return null;
  }
}
