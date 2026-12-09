# Production Email Verification & Deployment Guide

This guide covers configuring a production transactional email provider (Resend, Amazon SES, Postmark, or Zoho SMTP), DNS authentication records (SPF, DKIM, DMARC), and environment variables for **RAJBULL VPS**.

---

## 1. Email Provider Configuration

The backend supports both **Resend HTTP API** and **Standard SMTP** (`backend/src/services/email.service.ts`).

### Option A: Resend (Recommended for Fast Setup)
1. Create an account at Resend and add your sending domain (e.g., `rajbullvps.com`).
2. Add the SPF/DKIM DNS records Resend provides (see Section 2).
3. Set in `backend/.env`:
   ```env
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_live_your_api_key_here
   SMTP_FROM="RAJBULL VPS <no-reply@rajbullvps.com>"
   ```

### Option B: Production SMTP (Amazon SES / Postmark / Zoho / Brevo)
Set in `backend/.env`:
```env
EMAIL_PROVIDER=smtp
SMTP_HOST=email-smtp.ap-south-1.amazonaws.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your_smtp_username
SMTP_PASSWORD=your_smtp_password
SMTP_FROM="RAJBULL VPS <no-reply@rajbullvps.com>"
```
*(Use `SMTP_PORT=587` and `SMTP_SECURE=false` for STARTTLS if required by your provider.)*

---

## 2. DNS Records for Your Verified Sending Domain (SPF, DKIM, DMARC)

Add these DNS records at your domain registrar / Cloudflare so verification emails land in the primary inbox instead of spam:

1. **SPF (TXT record on `@` or sending subdomain):**
   - Resend: `v=spf1 include:amazonses.com ~all` (or the exact `include:` value shown in your provider dashboard).
   - Amazon SES: `v=spf1 include:amazonses.com ~all`
   - Zoho Mail: `v=spf1 include:zoho.in ~all` (or `zoho.com`)
2. **DKIM (CNAME or TXT records):**
   - Copy the exact 1–3 DKIM `CNAME` or `TXT` records provided by Resend / SES / Postmark / Zoho into your DNS zone and verify status = **Verified**.
3. **DMARC (TXT record on `_dmarc`):**
   - Start with monitoring, then enforce:
     ```text
     _dmarc.yourdomain.com  TXT  "v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.com; adkim=s; aspf=s"
     ```

---

## 3. Production Environment Variable Checklist

### Backend (`backend/.env`)
- `NODE_ENV=production`
- `PORT=5001`
- `TRUST_PROXY=true` (required behind Nginx/Caddy/Cloudflare/load balancer for HTTPS & IP rate limiting)
- `FRONTEND_URL=https://yourdomain.com` (verification & password-reset links are built strictly from this)
- `CORS_ALLOWED_ORIGINS=https://yourdomain.com`
- `DATABASE_URL=postgresql://...` (least-privilege runtime DB user over TLS)
- `MIGRATION_DATABASE_URL=postgresql://...`
- `SESSION_SECRET=<64-char hex>`
- `MFA_ENCRYPTION_KEY=<distinct 64-char hex>`
- `VPS_CREDENTIAL_ENCRYPTION_KEY=<distinct 64-char hex>`
- `MONITORING_TOKEN_HMAC_SECRET=<distinct 64-char hex>`
- `EMAIL_VERIFICATION_TTL_MS=1800000` (30 minutes)
- `EMAIL_PROVIDER` + `RESEND_API_KEY` or `SMTP_*` + `SMTP_FROM`
- `RAZORPAY_KEY_ID=rzp_live_...`, `RAZORPAY_KEY_SECRET=...`, `RAZORPAY_WEBHOOK_SECRET=...`

### Frontend (`frontend/.env.local` or hosting env)
- `NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api`
- `NEXT_PUBLIC_SITE_URL=https://yourdomain.com`
- `NEXT_PUBLIC_ENABLE_INDEXING=true`

---

## 4. Production Deployment Steps
1. Provision PostgreSQL 16 and run database migrations:
   ```bash
   cd backend
   npm ci
   npx prisma migrate deploy
   npm run prisma:generate
   npm run build
   ```
2. Create the single Owner Admin account:
   ```bash
   npm run create:owner
   ```
3. Build and start Backend (`npm run start`) and Frontend (`npm ci && npm run build && npm run start`) behind HTTPS (Nginx / Caddy / Cloudflare).
4. Verify `GET https://api.yourdomain.com/api/ready` returns `{"status":"ready","database":"connected"}` and test a full registration -> email link -> login flow on your live domain.
