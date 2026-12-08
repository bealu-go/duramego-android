# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 15

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Outbound URL Validation (IPv6 & Reserved Ranges) | `src/telegram-bot.ts` | 235 | Webhook and download URL checks missed bracketed IPv6 (`[::1]`), mapped IPv4 (`[::ffff:127.0.0.1]`), CGNAT, link-local, unspecified IPs, embedded credentials, and `.internal` hosts. | High | Fixed | Replaced substring checks with `net.isIP`-based IPv4/IPv6 CIDR inspection, unbracketed IPv6 normalization, credential rejection, and public multi-label hostname enforcement. |
| Push Endpoint URL Validation | `src/server.ts` | 2696 | `POST /push/subscribe` accepted any `http`/`https` URL, letting signed-in accounts store internal endpoints invoked on `POST /push/test`. | High | Fixed | Enforced `isValidWebhookUrl(b.data.endpoint)` on `POST /push/subscribe` so only public `https://` endpoints are stored. |
| Admin Photo Upload RBAC & MIME Sanitization | `src/server.ts` | 3017 | Menu and shop photo updates required strict admin-only authorization and safe MIME filtering to prevent non-admin overwrites or SVG/script payloads. | High | Fixed | Restricted `PATCH /admin/merchants/:id/image` and `PATCH /admin/items/:id/image` to `ADMIN` sessions only (`403` for customers/merchants) and enforced `sanitizeImageDataUrl()` (`png`/`jpeg`/`jpg`/`webp` base64 allowlist + `<= 450KB` limit) paired with `safeImgUrl()` + `esc()` on the client. |
| Driver Dispatch Offer Phone Redaction | `src/server.ts` | 2494 | Broadcast dispatch offers exposed recipient contact info before a driver actually accepted the delivery task. | Medium | Fixed | Omitted `receiverPhone` from `GET /driver/offers` responses so recipient phone numbers remain hidden until a driver accepts the order and views `GET /driver/orders`. |
| Server-Enforced Option & Choice Pricing | `src/server.ts` | 1438 | Customizable item choices and paid add-ons needed server-side validation so clients could not tamper with prices or select multiple free base options. | Medium | Fixed | Parsed allowed `MenuOption` records (`choice` vs `addon`, grouped choices, non-negative ETB prices) in `POST /orders`, deduplicated per-group choices, auto-filled missing required choice groups, and computed all subtotals server-side. |
| Dynamic Image URL Sanitization | `web/index.html` | 1077 | Dynamic `merchant.imageUrl` and `item.imageUrl` values were interpolated into `<img src="...">` attributes without scheme validation or HTML escaping. | Medium | Fixed | Updated `safeImgUrl()` to allow only relative `/...`, `http(s)://`, or validated raster `data:image/(png\|jpeg\|jpg\|webp);base64,...` URIs and applied `esc()` across all image render sites. |
| Unbounded Caches & Category Filtering | `src/server.ts` | 356 | `GET /merchants` accepted arbitrary `vertical` strings into an unbounded cache, and `POST /visit` daily unique tracking had no per-day memory ceiling. | Medium | Fixed | Restricted `vertical` to the four valid store categories, bounded `merchantsCache` to 100 entries, and capped daily unique sets at 50,000 entries. |
| Host & Email Header Sanitization | `src/server.ts` | 82 | `reqOrigin()` accepted colons anywhere in forwarded host headers, and `sendAdminEmailDetailed()` passed unstripped subjects to SMTP. | Low | Fixed | Restricted `reqOrigin()` host parsing to strict `hostname[:port]` format with `godelivery.et` fallback and stripped CR/LF characters from email subjects. |
| Session Token Storage & Transmission | `src/server.ts` | 380 | Browser login tokens previously relied on client-readable storage. | High | Fixed | Migrated web sessions to `HttpOnly` cookies (`dm_sess`) with `GET /auth/session` restoration. |
| Token Revocation & Session Expiry | `src/server.ts` | 385 | Long-lived JWTs lacked per-user invalidation on password reset/change or logout-all. | High | Fixed | Reduced JWT lifetime to 7 days and added persistent per-user token version counters (`tv:<userId>`). |
| Cross-Site Request Forgery Protection | `src/server.ts` | 395 | Cookie-authenticated mutations needed explicit same-origin or custom header verification. | Medium | Fixed | Enforced `Origin` or `X-Requested-With: fetch` verification on all cookie-authenticated write routes. |
| Browser Security Headers | `src/server.ts` | 49 | Responses needed strict browser isolation and content policies without breaking preview frames. | Medium | Fixed | Added `Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Referrer-Policy`, `X-Content-Type-Options`, and HTTPS `Strict-Transport-Security`. |
| Brute-Force Lockouts & Rate Limiting | `src/server.ts` | 190 | Repeated login guesses and admin setup routes needed tighter scoped rate controls. | Medium | Fixed | Scoped login fail counters per visitor IP + phone, added rate limiting on `/auth/admin-setup`, and tightened merchant registration/inquiry limits. |
| Public Merchant Data & APK Validation | `src/server.ts` | 860 | Unauthenticated merchant listings and APK uploads needed coordinate redaction and binary structure verification. | Medium | Fixed | Redacted shop GPS coordinates (`lat`/`lon`) and item prices when unauthenticated, and enforced ZIP EOCD + Android manifest validation on APK uploads. |
| Dependency Vulnerability Audit | `package.json` | 1 | Third-party validation library required an advisory upgrade. | High | Fixed | Upgraded `zod` to `^4.6.7`; `bun audit` confirms 0 vulnerabilities across 168 packages. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Password Hashing & Reset | `src/server.ts` | Passwords are hashed with `bcrypt` (`10` rounds), resets require Telegram OTP, and changing or resetting a password immediately rotates the user's token version. |
| Role & Resource Access Control | `src/server.ts` | Route middleware verifies signed-in user role and resource ownership across customer, merchant, driver, and admin endpoints, including admin-only photo management and backup exports. |
| Database Queries | `src/server.ts` | Uses Prisma ORM parameterized queries and Zod schema validation across all database reads and writes. |
| Web Rendering & Escape Helpers | `web/index.html`, `web/landing.js`, `web/phase4.js` | Dynamic strings pass through `esc()` (escaping `&`, `<`, `>`, `"`, `'`, `\`), image URIs pass through `safeImgUrl()`, and interactive URLs use `data-href` attributes instead of inline script interpolation. |
| Pricing & Fee Integrity | `src/rules.ts` | Server computes item subtotals, option add-ons, distance fees (`MIN_STARTING_FEE = 30` ETB), and platform cuts using integer arithmetic with server-side validation. |
| Transport & Downloads | `src/server.ts` | APK downloads set `X-Content-Type-Options: nosniff` alongside safe content-disposition headers and validated `https://` redirect targets. |

---

## PoC Verification

### 1. Admin-Only Photo Upload Authorization & SVG Payload Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Authorization & Unsafe Image Payload Risk |
| Impact | High |
| Affected File | `src/server.ts:3017` and `src/rules.ts:264` |
| Test Scenario | Customer and Merchant tokens call `PATCH /admin/merchants/:id/image`, and Admin submits `data:image/svg+xml;base64,...` |

#### How It Was Fixed
Bound both photo management routes to the `admin` middleware (rejecting non-admin tokens with `403`) and filtered every `imageUrl` payload through `sanitizeImageDataUrl()` (`/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]{16,450000}$/i`), returning `400 INVALID_IMAGE` for SVG or script payloads.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed-in customer or merchant sends `PATCH /admin/merchants/:id/image` | `admin` role middleware checks `req.user.role === 'ADMIN'` -> **Rejected (`403`)** |
| 2 | Signed-in admin sends `imageUrl: "data:image/svg+xml;base64,..."` (`src/server.ts:3024`) | `sanitizeImageDataUrl` matches only raster `png|jpeg|jpg|webp` base64 -> returns `null` |
| 3 | Route checks `!clean` (`src/server.ts:3025`) | **Handled Safely (`400 { "error": "INVALID_IMAGE" }`)**, no update persisted |

#### Conclusion
**Fix Verified** - Only the authenticated Admin can upload/remove storefront or sub-item photos, and SVG/non-raster payloads are rejected cleanly (`src/features-phase4.test.ts`).

---

### 2. Driver Offer Recipient Phone Redaction & Server-Side Option Pricing
#### Summary
| Field | Value |
|---|---|
| Issue Type | Pre-Assignment PII Exposure & Client Option Tampering |
| Impact | Medium |
| Affected File | `src/server.ts:2494` and `src/server.ts:1438` |
| Test Scenario | Inspect `GET /driver/offers` for an errand with `receiverPhone` and place an order with `Best Juice` flavor choices + add-ons |

#### How It Was Fixed
Stripped `receiverPhone` from unassigned dispatch offer payloads in `GET /driver/offers`, and resolved all choice/addon selections in `POST /orders` against the database `optionsJson` definitions with per-group deduplication and integer pricing.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Customer creates an errand with `receiverName: "Secret Recipient"` and `receiverPhone: "0977998811"` | Dispatch waves broadcast offer to available drivers |
| 2 | Driver polls `GET /driver/offers` (`src/server.ts:2529`) | Returned `order` object contains `receiverName` only; `receiverPhone === undefined` |
| 3 | Customer orders `Best Juice` `Normal Juice` (ETB 120) with `["Papaya", "Extra Vimto"]` (`src/server.ts:1443`) | Server validates flavor choice (`+0`) and `Extra Vimto` (`+20`) -> `subtotal === 140` |

#### Conclusion
**Fix Verified** - Recipient phone numbers stay hidden from competing unassigned offers, and customizable flavor/add-on totals are enforced strictly on the server (`src/features-phase4.test.ts`).

---

### 3. IPv6 & Mapped-IPv4 URL Bypass and Push Endpoint Validation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side Request Forgery Bypass in URL Validation |
| Impact | High |
| Affected File | `src/telegram-bot.ts:235` and `src/server.ts:2696` |
| Test Scenario | `isValidWebhookUrl('https://[::1]/telegram/webhook')`, `isValidWebhookUrl('https://[::ffff:127.0.0.1]/telegram/webhook')`, and `POST /push/subscribe` with `endpoint: "https://[::1]:8080/internal-hook"` |

#### How It Was Fixed
Normalized bracketed IPv6 hosts, parsed IPv4 and IPv6 addresses with `net.isIP`, blocked loopback (`::1`, `127.0.0.0/8`), unspecified (`::`, `0.0.0.0/8`), private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), CGNAT (`100.64.0.0/10`), link-local (`169.254.0.0/16`, `fe80::/10`), IPv4-mapped IPv6 addresses, embedded credentials, and internal single-label domains, and applied the same validator to `POST /push/subscribe`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Test payload `https://[::1]:8080/internal-hook` arrives at `POST /push/subscribe` (`src/server.ts:2695`) | Zod parses JSON structure and passes `endpoint` to `isValidWebhookUrl` |
| 2 | `isValidWebhookUrl` strips `[` and `]` around `::1` and checks `net.isIP('::1')` (`src/telegram-bot.ts:253`) | `net.isIP('::1')` returns `6`, triggering `isPrivateOrReservedIp('::1') === true` |
| 3 | `isValidWebhookUrl` returns `false` to `POST /push/subscribe` (`src/server.ts:2697`) | **Handled Safely** (`400 { "error": "INVALID" }`, never persisted or fetched) |

#### Conclusion
**Fix Verified** - Neither Telegram webhook/APK configuration nor web push subscriptions can target loopback, link-local, IPv6 private, IPv4-mapped IPv6, or internal hostnames.

---

### 4. Unbounded Cache Key & Invalid Category Query on Public Merchant Listing
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cache Pollution via Unvalidated Query Enum |
| Impact | Medium |
| Affected File | `src/server.ts:860` |
| Test Scenario | `GET /merchants?cityId=1&vertical=ArbitraryCategory123` |

#### How It Was Fixed
Constrained `vertical` in `GET /merchants` to the four valid store categories via `z.enum(['Food', 'Grocery', 'Construction Material', 'Local Retail'])` and bounded `merchantsCache` to 100 entries.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `GET /merchants` (`src/server.ts:860`) with an arbitrary `vertical` query string | Reaches Zod query schema validation |
| 2 | Schema checks `vertical` against the four supported categories (`src/server.ts:863`) | Validation fails (`q.success === false`) |
| 3 | Route exits before database query or `merchantsCache.set(...)` (`src/server.ts:865`) | **Handled Safely** (`400 { "error": "INVALID" }`) |

#### Conclusion
**Fix Verified** - Arbitrary query strings cannot pollute the in-memory merchant cache or trigger unnecessary database lookups.

---

### 5. Host Header Validation & Runtime Client Safeguards
#### Summary
| Field | Value |
|---|---|
| Issue Type | Host Header Sanitization & Client Map/Admin UI Reliability |
| Impact | Low |
| Affected File | `src/server.ts:82`, `web/index.html:1172`, `web/phase1.js:557`, `web/phase2.js:58` |
| Test Scenario | `GET /robots.txt` with `X-Forwarded-Host: evil.com/path?x=1`, landmark tap inside Durame "Pin your address" map (`pickLandmark`), and switching to Admin -> Money tab |

#### How It Was Fixed
Enforced strict `hostname[:port]` validation in `reqOrigin()` with a safe fallback to `godelivery.et`, fixed `lmk.setLatLng` (replacing invalid `lmap.setLatLng`) on map landmark selection, skipped unauthenticated `/quotes` fetches, and anchored `id="adm-backup"` so Admin Money retains Backup & Organized Exports.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `GET /robots.txt` (`src/server.ts:86`) with `X-Forwarded-Host: evil.com/path?x=1` | Passed to `reqOrigin(req)` (`src/server.ts:79`) |
| 2 | Regex `/^[a-z0-9.-]+(:\d{1,5})?$/i` rejects slashes/query chars (`src/server.ts:82`) | Falls back to `godelivery.et` |
| 3 | Response renders `Sitemap: <proto>://godelivery.et/sitemap.xml` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Forwarded host headers with path/query characters are rejected safely, and both the address pin map and Admin Money backup panel operate without runtime errors.
