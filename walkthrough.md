# Security Summary

**Reviewed Files**: 17
**Issues Resolved**: 18

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Merchant Order Sensitive Field Redaction | `src/server.ts` | 856 | Merchant order endpoints returned raw order rows containing payment proofs, payment references, internal cuts, point discounts, and pickup/errand details beyond customer contact and drop-off coordinates. | High | Fixed | Added `merchantSafeOrder()` (`src/server.ts:856`) across `GET /merchant/orders`, `GET /merchant/orders/history`, and `PATCH /merchant/orders/:id/status` to allow only customer name/phone and delivery GPS (`custLat`, `custLon`) for order coordination while redacting `paymentProof`, `paymentRef`, `deliveryPin`, `platformCut`, `pickupLat`, `pickupLon`, `receiverPhone`, `pointsUsed`, `pointsDiscount`, and internal staff IDs. |
| Public & Customer Merchant Listing Owner ID Removal | `src/server.ts` | 1342 | `GET /merchants` returned internal `ownerId` account identifiers alongside public shop data. | Medium | Fixed | Stripped `ownerId` (alongside commission rates and guest GPS/menu prices) from `GET /merchants` responses so owner user IDs are never exposed. |
| Binary Report Download Headers & Formula Protection | `src/exports.ts` & `src/server.ts` | 23 & 4255 | Excel and PDF admin exports contain customer phones, delivery notes, and order reasons that can be cached by intermediaries or abused as spreadsheet formulas if user text starts with `=`, `+`, `-`, or `@`. | Medium | Fixed | Added `sanitizeSpreadsheetText()` (`src/exports.ts:23`) to prefix dangerous formula starters on string cells and applied `setSensitiveDownloadHeaders()` (`src/server.ts:4255`: `Cache-Control: no-store, private`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`) on `/admin/export.xlsx`, `/admin/export.pdf`, `/admin/statement.xlsx`, `/admin/statement.pdf`, and `/admin/backup`. |
| Outbound URL Validation (IPv6 & Reserved Ranges) | `src/telegram-bot.ts` | 235 | Webhook and download URL checks missed bracketed IPv6 (`[::1]`), mapped IPv4 (`[::ffff:127.0.0.1]`), CGNAT, link-local, unspecified IPs, embedded credentials, and `.internal` hosts. | High | Fixed | Replaced substring checks with IPv4/IPv6 CIDR inspection, unbracketed IPv6 normalization, credential rejection, and public multi-label hostname enforcement. |
| Push Endpoint URL Validation | `src/server.ts` | 2696 | Push subscriptions could store non-public endpoints that the server later fetched during test pushes. | High | Fixed | Enforced `isValidWebhookUrl()` on `POST /push/subscribe` so only public `https://` endpoints are stored. |
| Admin Photo Upload Authorization & File Type Filtering | `src/server.ts` | 3017 | Menu and shop photo updates needed strict admin-only authorization and safe raster file checks to avoid SVG script payloads. | High | Fixed | Restricted `PATCH /admin/merchants/:id/image` and `PATCH /admin/items/:id/image` to `ADMIN` sessions (`403` otherwise) and enforced base64 `png`/`jpeg`/`jpg`/`webp` validation (`<= 450KB`). |
| Driver Dispatch Offer Phone Redaction | `src/server.ts` | 2494 | Unassigned broadcast offers exposed recipient phone numbers before a driver accepted the delivery. | Medium | Fixed | Omitted `receiverPhone` from `GET /driver/offers` until a driver accepts the order and loads assigned order details. |
| Server-Enforced Option & Choice Pricing | `src/server.ts` | 1438 | Custom choices and paid add-ons needed server-side calculation so clients cannot manipulate subtotals. | Medium | Fixed | Validated selected options against DB definitions in `POST /orders`, deduplicated choice groups, and computed subtotals server-side. |
| Dynamic Image URL Filtering | `web/index.html` | 1077 | Dynamic `imageUrl` values needed safe URI filtering before rendering in `<img>` tags. | Medium | Fixed | Enforced `safeImgUrl()` allowlisting relative `/...`, `http(s)://`, or validated raster data URIs combined with `esc()` at all image render sites. |
| Unbounded Caches & Visitor Privacy | `src/server.ts` | 356 & 483 | `GET /merchants` accepted arbitrary category queries, and visitor analytics needed timestamps without storing raw IPs in summaries. | Medium | Fixed | Restricted `vertical` to the four valid store categories, bounded caches to 100 entries, capped daily unique sets at 50,000, and recorded `lastVisitAt` + capped `recent` visit timestamps (`Website` / `Installed App`) without IPs. |
| Host & Email Header Sanitization | `src/server.ts` | 82 | Forwarded host headers and SMTP email subjects needed strict formatting checks. | Low | Fixed | Restricted `reqOrigin()` host parsing to `hostname[:port]` with `godelivery.et` fallback and stripped CR/LF from email subjects. |
| Session Token Storage & Transmission | `src/server.ts` | 380 | Browser login tokens previously relied on client-readable storage. | High | Fixed | Migrated web sessions to `HttpOnly` cookies (`dm_sess`) with `GET /auth/session` restoration. |
| Token Revocation & Session Expiry | `src/server.ts` | 385 | Long-lived login tokens lacked per-user invalidation on password reset/change or logout-all. | High | Fixed | Reduced session token lifetime to 7 days and added persistent per-user token version counters. |
| Cross-Site Request Forgery Protection | `src/server.ts` | 395 | Cookie-authenticated mutations needed explicit same-origin or custom header verification. | Medium | Fixed | Enforced `Origin` or `X-Requested-With: fetch` verification on cookie-authenticated write routes. |
| Browser Security Headers | `src/server.ts` | 49 | Responses needed strong browser isolation and content policies without breaking preview frames. | Medium | Fixed | Added `Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Referrer-Policy`, `X-Content-Type-Options`, and HTTPS `Strict-Transport-Security`. |
| Brute-Force Lockouts & Rate Limiting | `src/server.ts` | 190 | Repeated login guesses and admin setup routes needed scoped rate controls. | Medium | Fixed | Scoped login fail counters per visitor IP + phone, added rate limiting on `/auth/admin-setup`, and tightened merchant registration/inquiry limits. |
| Public Merchant Data & APK Validation | `src/server.ts` | 860 | Unauthenticated merchant listings and APK uploads needed coordinate redaction and file integrity verification. | Medium | Fixed | Redacted shop GPS coordinates (`lat`/`lon`) and item prices when unauthenticated, and verified Android APK zip structure before serving. |
| Dependency Vulnerability Audit | `package.json` | 1 | Third-party validation library required an advisory upgrade. | High | Fixed | Upgraded `zod` to `^4.6.7`; dependency audit confirms 0 vulnerabilities across 168 packages. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Password Hashing & Reset | `src/server.ts` | Passwords are hashed with `bcrypt` (`10` rounds), resets require Telegram OTP, and changing or resetting a password immediately rotates the user's token version. |
| Role & Resource Access Control | `src/server.ts` | Route middleware verifies signed-in user role and resource ownership across customer, merchant, driver, and admin endpoints, including admin-only photo management and binary `.xlsx`/`.pdf` exports. |
| Customer Privacy & Role Scoping | `src/server.ts` | Admin views retain full records behind `admin` auth; merchants see customer phone + delivery GPS (`custLat`, `custLon`) only without payment proofs, payment references, or delivery PINs; public `/merchants` hides `ownerId`; visitor logs expose timestamps and mode without IPs. |
| Database Queries | `src/server.ts` | Uses Prisma ORM parameterized queries and Zod schema validation across all database reads and writes. |
| Web Rendering & Escape Helpers | `web/index.html`, `web/landing.js`, `web/phase4.js` | Dynamic strings pass through `esc()` and image URIs pass through `safeImgUrl()`, while interactive URLs use `data-href` attributes instead of inline script interpolation. |
| Pricing & Fee Integrity | `src/rules.ts` | Server computes item subtotals, option add-ons, distance fees (`MIN_STARTING_FEE = 30` ETB), and platform cuts using integer arithmetic with server-side validation. |
| Sensitive Downloads & Transport | `src/server.ts`, `src/exports.ts` | Excel (`.xlsx`), PDF (`.pdf`), and JSON admin exports neutralize formula-prefix strings and return `Cache-Control: no-store, private` and `X-Content-Type-Options: nosniff`. |

---

## PoC Verification

### 1. Scoped Merchant Order Fields & Public Store Listing Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Role Data Scoping & Internal Account Identifier Exposure |
| Impact | High |
| Affected File | `src/server.ts:856`, `src/server.ts:1342`, and `src/server.ts:2918` |
| Test Scenario | Customer places an order with GPS pin and phone, then Merchant queries `GET /merchant/orders` and customer/guest queries `GET /merchants` |

#### How It Was Fixed
Removed `ownerId` from `GET /merchants` projections (`src/server.ts:1342`) and filtered every order returned to a merchant account through `merchantSafeOrder()` (`src/server.ts:856`), keeping customer phone and drop-off coordinates (`custLat`, `custLon`) available for merchant coordination while omitting `deliveryPin`, `paymentProof`, `paymentRef`, `platformCut`, `receiverPhone`, and internal staff fields (and keeping full visibility for `ADMIN`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed-in customer queries `GET /merchants?cityId=1` (`src/server.ts:1319`) | Projection strips `ownerId` (`m.ownerId === undefined`) |
| 2 | Customer places order `#1` with `lat`, `lon`, and account phone (`src/server.ts:1438`) | Order stored in DB; Admin sees full details |
| 3 | Merchant queries `GET /merchant/orders` (`src/server.ts:2918`) | Filtered by `merchantSafeOrder()` (`src/server.ts:856`) -> **`user.phone`, `custLat`, `custLon` present; `paymentRef`, `deliveryPin`, `receiverPhone` are `undefined`** |

#### Conclusion
**Fix Verified** - Verified in `src/seo-visitors-tracking.test.ts` that `GET /merchants` omits `ownerId` and `GET /merchant/orders` provides customer phone + GPS while stripping delivery PINs, payment references, and recipient-only errand fields.

---

### 2. Sensitive Admin PDF/Excel Downloads, Formula Neutralization & Cache Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthorized Export Access, Cache Retention & Spreadsheet Formula Injection |
| Impact | Medium |
| Affected File | `src/exports.ts:23`, `src/server.ts:4255`, `src/server.ts:4293`, and `src/server.ts:4689` |
| Test Scenario | Non-admin tries to download `/admin/export.xlsx` and `/admin/statement.pdf`, and Admin downloads both Excel `.xlsx` and PDF `.pdf` reports containing order notes |

#### How It Was Fixed
Enforced `admin` middleware on `/admin/export.xlsx`, `/admin/export.pdf`, `/admin/statement.xlsx`, and `/admin/statement.pdf`, sanitized spreadsheet text cells via `sanitizeSpreadsheetText()` (`src/exports.ts:23`), and attached `Cache-Control: no-store, private`, `Pragma: no-cache`, and `X-Content-Type-Options: nosniff` via `setSensitiveDownloadHeaders()` (`src/server.ts:4255`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated or non-admin user requests `GET /admin/export.xlsx` (`src/server.ts:4689`) | `admin` role check rejects request -> **Rejected (`401`/`403`)** |
| 2 | Signed-in admin requests `GET /admin/export.xlsx` (`src/server.ts:4689`) | Workbook builder passes text through `sanitizeSpreadsheetText()` (`src/exports.ts:23`), neutralizing `=`, `+`, `-`, `@` prefixes |
| 3 | Server sends Excel (`PK...`) and PDF (`%PDF-1.4...`) responses (`src/server.ts:4780`, `4857`) | Headers set `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`, and exact attachment MIME types |

#### Conclusion
**Fix Verified** - Verified in `src/seo-visitors-tracking.test.ts` that `.xlsx` exports return valid ZIP/OOXML (`PK`) archives, `.pdf` exports return valid `%PDF-1.4` documents, non-admins are blocked, and `no-store`/`nosniff` headers are enforced.

---

### 3. Admin-Only Photo Upload Authorization & Raster MIME Filtering
#### Summary
| Field | Value |
|---|---|
| Issue Type | Role Authorization & Unsafe Image Payload Risk |
| Impact | High |
| Affected File | `src/server.ts:3017` and `src/rules.ts:264` |
| Test Scenario | Customer and Merchant tokens call `PATCH /admin/merchants/:id/image`, and Admin submits `data:image/svg+xml;base64,...` |

#### How It Was Fixed
Restricted both storefront and menu-item photo routes to `ADMIN` accounts (`403` for customers/merchants) and filtered every `imageUrl` upload through `sanitizeImageDataUrl()`, accepting only raster `png|jpeg|jpg|webp` base64 images within 450KB.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed-in customer or merchant sends `PATCH /admin/merchants/:id/image` | `admin` role check rejects non-admin user -> **Rejected (`403`)** |
| 2 | Signed-in admin sends `imageUrl: "data:image/svg+xml;base64,..."` (`src/server.ts:3024`) | `sanitizeImageDataUrl` matches raster `png|jpeg|jpg|webp` only -> returns `null` |
| 3 | Route checks `!clean` (`src/server.ts:3025`) | **Handled Safely (`400 { "error": "INVALID_IMAGE" }`)** |

#### Conclusion
**Fix Verified** - Only Admin accounts can upload or remove storefront and sub-item photos, and SVG/non-raster payloads are blocked (`src/features-phase4.test.ts`).

---

### 4. Driver Offer Recipient Phone Redaction & Server-Side Option Pricing
#### Summary
| Field | Value |
|---|---|
| Issue Type | Pre-Assignment Contact Exposure & Client Option Tampering |
| Impact | Medium |
| Affected File | `src/server.ts:2494` and `src/server.ts:1438` |
| Test Scenario | Inspect `GET /driver/offers` for an errand with `receiverPhone` and place an order with `Best Juice` flavor choices + add-ons |

#### How It Was Fixed
Stripped `receiverPhone` from unassigned dispatch offer payloads in `GET /driver/offers`, and resolved all choice/add-on selections in `POST /orders` against DB `optionsJson` definitions with per-group deduplication and integer pricing.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Customer creates an errand with `receiverName` and `receiverPhone` | Dispatch wave sends offer to available drivers |
| 2 | Driver polls `GET /driver/offers` (`src/server.ts:2529`) | Returned payload includes `receiverName` only; `receiverPhone === undefined` |
| 3 | Customer orders `Best Juice` `Normal Juice` (ETB 120) with `["Papaya", "Extra Vimto"]` (`src/server.ts:1443`) | Server validates flavor choice (`+0`) and `Extra Vimto` (`+20`) -> `subtotal === 140` |

#### Conclusion
**Fix Verified** - Unassigned riders cannot see recipient phone numbers prior to acceptance, and customizable item totals are strictly calculated on the server.

---

### 5. Private Network URL Blocking on Webhooks & Push Subscriptions
#### Summary
| Field | Value |
|---|---|
| Issue Type | Outbound Request Restrictions on User-Supplied URLs |
| Impact | High |
| Affected File | `src/telegram-bot.ts:235` and `src/server.ts:2696` |
| Test Scenario | `isValidWebhookUrl('https://[::1]/telegram/webhook')`, `isValidWebhookUrl('https://[::ffff:127.0.0.1]/telegram/webhook')`, and `POST /push/subscribe` with `endpoint: "https://[::1]:8080/internal-hook"` |

#### How It Was Fixed
Normalized bracketed IPv6 hosts, inspected both IPv4 and IPv6 addresses to reject loopback, unspecified, private, CGNAT, link-local, mapped IPv4, embedded credentials, and internal single-label domains, and enforced the check on `POST /push/subscribe`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Test payload `https://[::1]:8080/internal-hook` arrives at `POST /push/subscribe` (`src/server.ts:2695`) | Input validated by `isValidWebhookUrl` |
| 2 | `isValidWebhookUrl` strips `[` and `]` around `::1` and inspects the IP (`src/telegram-bot.ts:253`) | Detects IPv6 loopback -> returns `false` |
| 3 | Push route rejects invalid endpoint (`src/server.ts:2697`) | **Handled Safely (`400 { "error": "INVALID" }`)** |

#### Conclusion
**Fix Verified** - Webhook, APK mirror, and web push subscriptions cannot target internal, loopback, or private network hosts.
