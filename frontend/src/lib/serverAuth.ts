import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const API_BASE_URL = (
  process.env.INTERNAL_API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://127.0.0.1:5001/api"
).replace(/\/$/, "");

export interface ServerCustomerUser {
  id: string;
  fullName: string;
  email: string;
  role: "CUSTOMER";
  emailVerified: boolean;
}

export interface ServerOwnerUser {
  id: string;
  fullName: string;
  email: string;
  role: "OWNER";
  emailVerified: boolean;
  mfaVerified: boolean;
  lastAuthAt: string;
}

/**
 * Verifies the customer session server-side against the Express backend.
 * Redirects unauthenticated or unauthorized users to /login.
 */
export async function requireServerCustomer(
  redirectBackPath = "/dashboard",
): Promise<ServerCustomerUser> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get("rb_customer_session")?.value;

  if (!sessionCookie) {
    redirect(`/login?next=${encodeURIComponent(redirectBackPath)}`);
  }

  try {
    const response = await fetch(`${API_BASE_URL}/auth/me`, {
      method: "GET",
      headers: {
        Cookie: `rb_customer_session=${sessionCookie}`,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      redirect(`/login?next=${encodeURIComponent(redirectBackPath)}`);
    }

    const payload = (await response.json()) as {
      success?: boolean;
      user?: ServerCustomerUser;
    };

    if (!payload.success || !payload.user || payload.user.role !== "CUSTOMER") {
      redirect(`/login?next=${encodeURIComponent(redirectBackPath)}`);
    }

    return payload.user;
  } catch {
    redirect(`/login?next=${encodeURIComponent(redirectBackPath)}`);
  }
}

/**
 * Verifies the owner session (including MFA completion) server-side against /api/admin/auth/me.
 * Redirects unauthenticated, non-owner, or MFA-incomplete requests to /admin/login.
 */
export async function requireServerOwner(): Promise<ServerOwnerUser> {
  const cookieStore = await cookies();
  const ownerCookie = cookieStore.get("rb_owner_session")?.value;

  if (!ownerCookie) {
    redirect("/admin/login");
  }

  try {
    const response = await fetch(`${API_BASE_URL}/admin/auth/me`, {
      method: "GET",
      headers: {
        Cookie: `rb_owner_session=${ownerCookie}`,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      redirect("/admin/login");
    }

    const payload = (await response.json()) as {
      success?: boolean;
      user?: ServerOwnerUser;
    };

    if (
      !payload.success ||
      !payload.user ||
      payload.user.role !== "OWNER" ||
      !payload.user.mfaVerified
    ) {
      redirect("/admin/login");
    }

    return payload.user;
  } catch {
    redirect("/admin/login");
  }
}
