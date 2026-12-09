import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter: Transporter | null = null;
const testOutbox: Array<{ to: string; subject: string; text: string }> = [];

export function getTestEmailOutbox(): ReadonlyArray<{
  to: string;
  subject: string;
  text: string;
}> {
  if (env.NODE_ENV !== 'test') {
    return [];
  }
  return testOutbox;
}

export function clearTestEmailOutbox(): void {
  if (env.NODE_ENV === 'test') {
    testOutbox.length = 0;
  }
}

function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) {
    return null;
  }

  if (cachedTransporter) {
    return cachedTransporter;
  }

  const auth =
    env.SMTP_USER && env.SMTP_PASSWORD
      ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
      : undefined;

  cachedTransporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 5000,
    auth,
  });

  return cachedTransporter;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDurationLabel(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(ms / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} minute${totalMinutes === 1 ? '' : 's'}`;
  }
  const hours = Math.round(totalMinutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

function buildBrandEmailHtml(params: {
  title: string;
  greetingName: string;
  bodyHtml: string;
  actionLabel?: string;
  actionUrl?: string;
  footerNote: string;
}): string {
  const safeName = escapeHtml(params.greetingName);
  const safeTitle = escapeHtml(params.title);
  const safeFooter = escapeHtml(params.footerNote);

  const ctaBlock =
    params.actionLabel && params.actionUrl
      ? `<p style="margin:24px 0;"><a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;background-color:#059669;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;">${escapeHtml(params.actionLabel)}</a></p>
         <p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#475569;">If the button above does not work, copy and paste this link into your browser:<br /><a href="${escapeHtml(params.actionUrl)}" style="color:#0F766E;word-break:break-all;">${escapeHtml(params.actionUrl)}</a></p>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${safeTitle}</title></head>
<body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:Inter,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background-color:#091E1A;padding:24px 28px;color:#FFFFFF;">
        <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;">RAJBULL <span style="color:#34D399;">VPS</span></div>
        <div style="font-size:12px;color:#CBD5E1;margin-top:4px;">Power. Performance. Control.</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 12px;font-size:20px;color:#0F172A;">${safeTitle}</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hello ${safeName},</p>
        <div style="font-size:14px;line-height:1.6;color:#334155;">${params.bodyHtml}</div>
        ${ctaBlock}
        <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#475569;border-top:1px solid #E2E8F0;padding-top:16px;">${safeFooter}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendViaResend(options: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<boolean> {
  if (!env.RESEND_API_KEY) {
    return false;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.SMTP_FROM,
      to: [options.to],
      subject: options.subject,
      text: options.text,
      html: options.html,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`Resend API error: HTTP ${response.status}`);
  }
  return true;
}

async function deliverMail(options: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<boolean> {
  if (env.NODE_ENV === 'test') {
    testOutbox.push({ to: options.to, subject: options.subject, text: options.text });
    // In test mode, avoid external network calls unless explicitly testing SMTP failure
    if (!env.SMTP_HOST && !env.RESEND_API_KEY) {
      return true;
    }
  }

  if (env.EMAIL_PROVIDER === 'resend') {
    if (!env.RESEND_API_KEY) {
      if (env.NODE_ENV === 'development') {
        console.warn(`Email delivery skipped (${options.subject}): RESEND_API_KEY is not configured.`);
      }
      return env.NODE_ENV === 'test';
    }
    return sendViaResend(options);
  }

  const transporter = getTransporter();
  if (!transporter) {
    // Never log raw verification or reset tokens when SMTP is not configured.
    if (env.NODE_ENV === 'development') {
      console.warn(`Email delivery skipped (${options.subject}): SMTP_HOST is not configured.`);
    }
    return env.NODE_ENV === 'test';
  }

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
  });

  return true;
}

/**
 * Sends a verification link built strictly from trusted env.FRONTEND_URL.
 */
export async function sendVerificationEmail(
  email: string,
  fullName: string,
  rawToken: string,
): Promise<boolean> {
  const baseUrl = env.FRONTEND_URL.replace(/\/$/, '');
  const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}`;
  const expiryLabel = formatDurationLabel(env.EMAIL_VERIFICATION_TTL_MS);

  return deliverMail({
    to: email,
    subject: 'Verify your RAJBULL VPS email address',
    text: `Hello ${fullName},\n\nPlease verify your email address for RAJBULL VPS by opening:\n${verifyUrl}\n\nThis link is single-use and expires in ${expiryLabel}. If you did not create this account, you can ignore this message.`,
    html: buildBrandEmailHtml({
      title: 'Verify Your Email Address',
      greetingName: fullName,
      bodyHtml: `<p>Thank you for creating a RAJBULL VPS account. Confirm your email address below to activate sign-in access.</p><p><strong>Expiration notice:</strong> This single-use verification link expires in <strong>${escapeHtml(expiryLabel)}</strong>.</p>`,
      actionLabel: 'Verify Email Address',
      actionUrl: verifyUrl,
      footerNote: `This verification link is single-use and expires in ${expiryLabel}. If you did not register, no action is needed.`,
    }),
  });
}

/**
 * Sends a password reset link built strictly from trusted env.FRONTEND_URL.
 */
export async function sendPasswordResetEmail(
  email: string,
  fullName: string,
  rawToken: string,
): Promise<boolean> {
  const baseUrl = env.FRONTEND_URL.replace(/\/$/, '');
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const expiryLabel = formatDurationLabel(env.PASSWORD_RESET_TTL_MS);

  return deliverMail({
    to: email,
    subject: 'RAJBULL VPS Password Reset Request',
    text: `Hello ${fullName},\n\nA password reset was requested for your RAJBULL VPS account. Open the link below to set a new password:\n${resetUrl}\n\nThis link expires in ${expiryLabel}. If you did not request a reset, you can safely ignore this email.`,
    html: buildBrandEmailHtml({
      title: 'Reset Your Password',
      greetingName: fullName,
      bodyHtml: `<p>We received a request to reset your RAJBULL VPS password. Use the button below to choose a new password.</p><p><strong>Expiration notice:</strong> This reset link expires in <strong>${escapeHtml(expiryLabel)}</strong>.</p>`,
      actionLabel: 'Reset Password',
      actionUrl: resetUrl,
      footerNote: `This reset link expires in ${expiryLabel} and can only be used once. If you did not request this, your password has not changed.`,
    }),
  });
}

/**
 * Sends account security notifications (password changes, resets, or MFA updates).
 */
export async function sendSecurityNotificationEmail(
  email: string,
  fullName: string,
  subject: string,
  summary: string,
): Promise<boolean> {
  return deliverMail({
    to: email,
    subject: `RAJBULL VPS Security Notice: ${subject}`,
    text: `Hello ${fullName},\n\n${summary}\n\nIf you did not authorize this change, revoke active sessions and secure your account immediately.`,
    html: buildBrandEmailHtml({
      title: subject,
      greetingName: fullName,
      bodyHtml: `<p>${escapeHtml(summary)}</p><p>All previous active sessions have been revoked for your security.</p>`,
      footerNote:
        'This is an automated security notification from RAJBULL VPS.',
    }),
  });
}

/**
 * Notifies a customer that their VPS has been manually provisioned.
 * Strictly omits passwords, private keys, raw reveal tokens, and internal provider notes.
 */
export async function sendVpsProvisionedEmail(params: {
  email: string;
  fullName: string;
  orderNumber: string;
  serverId: string;
  hostname: string;
  displayName: string;
  ipv4Address: string | null;
  region: string | null;
  connectionProtocol: string;
  connectionPort: number;
}): Promise<boolean> {
  const baseUrl = env.FRONTEND_URL.replace(/\/$/, '');
  const portalUrl = `${baseUrl}/dashboard/servers/${encodeURIComponent(params.serverId)}`;
  const ipLine = params.ipv4Address ?? 'Pending assignment in portal';
  const regionLine = params.region ?? 'Default region';

  return deliverMail({
    to: params.email,
    subject: `Your RAJBULL VPS is Ready (${params.hostname})`,
    text: `Hello ${params.fullName},\n\nYour VPS for order ${params.orderNumber} has been provisioned and is now active.\n\nServer: ${params.displayName}\nHostname: ${params.hostname}\nIPv4 Address: ${ipLine}\nRegion: ${regionLine}\nAccess Protocol: ${params.connectionProtocol} (Port ${params.connectionPort})\n\nSign in to your RAJBULL VPS portal to view server details and perform your one-time initial credential reveal:\n${portalUrl}\n\nFor security, credentials are never sent by email.`,
    html: buildBrandEmailHtml({
      title: 'Your VPS Is Ready',
      greetingName: params.fullName,
      bodyHtml: `<p>Your VPS for order <strong>${escapeHtml(params.orderNumber)}</strong> has been provisioned and activated.</p>
<ul style="padding-left:18px;margin:12px 0;">
  <li><strong>Server:</strong> ${escapeHtml(params.displayName)}</li>
  <li><strong>Hostname:</strong> ${escapeHtml(params.hostname)}</li>
  <li><strong>IPv4 Address:</strong> ${escapeHtml(ipLine)}</li>
  <li><strong>Region:</strong> ${escapeHtml(regionLine)}</li>
  <li><strong>Protocol / Port:</strong> ${escapeHtml(params.connectionProtocol)} / ${params.connectionPort}</li>
</ul>
<p>Sign in to your customer portal to securely reveal your initial access details using the one-time credential reveal workflow.</p>`,
      actionLabel: 'Open Server Portal',
      actionUrl: portalUrl,
      footerNote:
        'For your security, RAJBULL VPS never sends server passwords or secret tokens over email.',
    }),
  });
}
