# Security Summary

**Files Reviewed & Hardened:** `src/server.ts`, `web/index.html`, `web/landing.js`, `web/phase1.js`, `package.json`

## Issues Resolved

| Severity | Area | What Was Hardened |
| --- | --- | --- |
| High | Session Token Storage & Transmission | Replaced `localStorage` JWT storage on web with `HttpOnly` cookie sessions (`dm_sess`) and `GET /auth/session` restoration so browser scripts cannot read or steal login tokens. |
| High | Token Revocation & Session Expiry | Shortened JWT lifetime from 30 days to 7 days and added persistent per-user token version counters (`tv:<userId>`) that immediately invalidate older sessions on password change, password reset, admin account edits, or logout-all. |
| High | Dependency Vulnerability | Upgraded `zod` to `^4.6.7`, resolving known recursion/denial-of-service advisories cleanly with zero remaining package audit warnings. |
| Medium | Cross-Site Request Forgery Protection | Enforced same-origin `Origin` or explicit `X-Requested-With: fetch` verification on all cookie-authenticated state-changing endpoints (`POST`, `PUT`, `PATCH`, `DELETE`). |
| Medium | Browser Security Headers | Added `Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Referrer-Policy`, `X-Content-Type-Options`, and HTTPS `Strict-Transport-Security` without breaking embedded preview frames. |
| Medium | Brute-Force Protection & Rate Limiting | Scoped failed login lockouts per visitor IP + phone number (plus global account lockout & admin Telegram alert), added rate limiting on `/auth/admin-setup`, and tightened limits on merchant registration and inquiries. |
| Medium | Public Merchant Data & APK Validation | Removed exact shop GPS coordinates (`lat`/`lon`) from unauthenticated `GET /merchants` responses and enforced full ZIP End-of-Central-Directory + Android binary manifest checks (`AndroidManifest.xml` and `classes.dex`/`resources.arsc`) on APK uploads. |
| Low | Safe HTML Rendering | Escaped backslashes alongside HTML metacharacters in `esc()` and moved interactive Telegram links into `data-href` attributes instead of interpolated `onclick` JavaScript strings. |

## Safeguards Verified

| Check Area | Current Protection |
| --- | --- |
| Password Hashing & Reset | Passwords are hashed with `bcrypt` (`10` rounds), reset requires Telegram OTP, and changing/resetting a password immediately rotates the user token version. |
| Role & Resource Access Control | Route guards verify database role/ownership on customer, merchant, driver, and admin endpoints, including admin backup downloads over cookie auth. |
| Transport & Downloads | APK downloads set `X-Content-Type-Options: nosniff` alongside safe content-disposition headers. |
| iOS Ordering Path Safety | Domain-agnostic iOS device detection swaps app install buttons to `App for iOS soon` and links users safely to phone dialers (`tel:`) and verified Telegram bot links without hardcoded domains. |

---

## PoC Verification

All checks were executed against the compiled TypeScript codebase, automated test suite, package auditor, and live server running on `http://localhost:3000`:

1. **TypeScript Build, Syntax & Unit Tests**
   - Commands: `tsc --noEmit`, `node --check web/landing.js`, `node --check web/phase1.js`, inline script parse validation on `web/index.html`, and `npx tsx --test src/rules.test.ts src/telegram-bot.test.ts`.
   - Observed: Zero TypeScript/JS errors; all 17 server and Telegram bot integration tests passed (`17/17`).

2. **Dependency Security Audit**
   - Command: `bun audit`
   - Observed: `No vulnerabilities found (checked 168 packages)`.

3. **Security Headers & iOS CTA Verification**
   - Request: `GET http://localhost:3000/` and `GET http://localhost:3000/landing.js`
   - Observed: Status `200`; `Content-Security-Policy`, `Permissions-Policy: camera=(), microphone=(), payment=(), usb=()`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` present; `X-Frame-Options` absent for iframe compatibility; `isIosDevice`, `appCtaLabel`, `openIosOrderDlg`, and `App for iOS soon` helpers present across web entrypoints.

4. **Unauthenticated Coordinate Redaction**
   - Request: Unauthenticated `GET http://localhost:3000/merchants?cityId=1` vs. cookie-authenticated `GET http://localhost:3000/merchants?cityId=1`
   - Observed: Unauthenticated response returned `11` shops with `lat`/`lon` and `priceEtb` completely omitted (`false`); cookie-authenticated response included numeric `lat`/`lon` coordinates (`true`).

5. **HttpOnly Session Cookie, CSRF Guard, Token Revocation & Logout**
   - Requests:
     - `POST /merchant/register` -> Observed `201`, `Set-Cookie: dm_sess=...; HttpOnly` set, and `GET /auth/session` returned `authenticated: true` with no raw `token` field exposed.
     - `POST /auth/change-password` with cookie but without `Origin` or `X-Requested-With: fetch` -> Observed `403 { "error": "CSRF_BLOCKED" }`.
     - `POST /auth/change-password` with `X-Requested-With: fetch` -> Observed `200` and rotated `dm_sess` cookie; replaying the pre-change `Bearer` token returned `401 { "error": "LOGIN_REQUIRED" }`.
     - `POST /auth/logout` (`{ "all": true }`) -> Observed `200`, `Max-Age=0` cookie clear header, and subsequent `GET /auth/session` returned `authenticated: false`.

6. **Per-IP + Phone Brute-Force Lockout**
   - Request: Repeated wrong passwords on `POST /auth/login`
   - Observed: HTTP status sequence `401,401,401,401,401,401,401,401,429` — blocked with `429 TOO_MANY` on the 9th failed attempt.
