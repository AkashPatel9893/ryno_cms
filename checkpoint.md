# `ryno_cms` Checkpoint Log (`checkpoint.md`)

> **MANDATORY REPO CONTEXT LOG — READ BEFORE STARTING, APPEND BEFORE FINISHING**
>
> Every AI agent, subagent, automated workflow, or API-driven coding session working inside `ryno_cms` **MUST** follow these non-negotiable rules:
>
> 1. **Read First:** Before starting work, read the latest entries below to pick up current branch state, CMS feature parity status, and known blockers in `ryno_cms`.
> 2. **Always Log Your Work:** Before finishing a task, pausing, or handing off, append a new structured entry at the bottom of `./checkpoint.md` (work summary, files touched, API/contract impact, verification run, open blockers/handoff notes).
> 3. **STRICT APPEND-ONLY — NEVER EDIT ANOTHER AGENT'S WORK:**
>    - **ALWAYS ADD** a new entry at the **bottom** of this file with a unique Checkpoint ID (`CP-YYYYMMDD-NNN`).
>    - **DO NOT edit, rewrite, shorten, reorder, or delete** any entry that you did not author yourself.
>    - You may only update your **own** entry from the **same** active run/session (e.g., `IN_PROGRESS` → `DONE`). To fix, continue, or supersede an earlier entry, **append a new entry** referencing `Follows up on: CP-...`.
> 4. **No Secrets or PII:** Never write tokens, admin credentials, API keys, OTPs, or personal user data into this file.

---

## Entry Template (Copy & Append at Bottom)

```markdown
***

## CP-YYYYMMDD-NNN — <Short Task Title>

- **Timestamp:** YYYY-MM-DD HH:MM TZ
- **Agent / API / Author:** <Agent name, model, or API caller + conversation/run ID if available>
- **Branch:** <e.g., main>
- **Status:** `IN_PROGRESS` | `DONE` | `BLOCKED` | `AUDIT_ONLY`
- **Follows up on:** <`None` or `CP-...`>
- **Work Summary:**
  - <Concrete bullets of what was done or found>
- **Files Touched / Created:**
  - `<path/to/file>` — <brief note>
- **API / Schema / Contract Impact:** <`None` or exact endpoints/fields affected>
- **Verification Run:** <Exact commands/tests run and pass/fail results; state explicitly if not run>
- **Open Blockers / Handoff Notes:** <What the next agent/developer needs to know>
```

---

## CP-20261211-001 — Admin CMS 197-Route API Parity Audit & Per-Repo Checkpoint Initialization

- **Timestamp:** 2026-12-11 20:06 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `main`
- **Status:** `AUDIT_ONLY`
- **Follows up on:** Workspace `CP-20261211-001`, `CP-20261211-002`, `CP-20261211-004` (split into per-repo `checkpoint.md`)
- **Work Summary:**
  - Audited all **197 backend Admin/CMS routes** against `ryno_cms`: **113 wired**, **57 incomplete/broken**, and **15 actionable missing features**.
  - **Key Open Gaps Identified (tracked in `../TODO.md`):**
    - **PR #31 Easebuzz KYC Evidence (0% wired):** Driver & Vehicle verification panels do not display DigiLocker Aadhaar, RC Lookup, or DL Lookup verification status/payloads yet.
    - **Fare Card Waiting Time Bug:** `features/pricing/components/fare-card-editor.tsx:109` exposes a single `free_loading_minutes` (`max: 240`) input mislabeled `"At each stop"` even though backend treats it as one combined pickup+drop pool; needs separate Loading vs Unloading inputs once backend split is finalized.
    - **Multi-Language (`en`/`hi`) CMS Support:** Content/templates & vehicle/goods catalog localization management needed alongside mobile app i18n.
    - **High-Priority Parity & VAPT:** Refunds, Banner/Promo management, RBAC guards, Enterprise CRM/ERP views, and broken/incomplete admin endpoints detailed in `../TODO.md` §5.3 & §6.
- **Files Touched / Created:**
  - `checkpoint.md` — Created dedicated repo-local append-only checkpoint log.
  - `AGENTS.md`, `.agents/rules/checkpoint-log.md` — Scoped mandatory checkpoint logging to `./checkpoint.md`.
- **API / Schema / Contract Impact:** None (audit + checkpoint setup only; no Next.js app code modified).
- **Verification Run:** Read-only audit; no `next build` / lint runs executed.
- **Open Blockers / Handoff Notes:**
  - Waiting on user confirmation for loading vs unloading split rules and next CMS sprint priority (see `../TODO.md`).

---

## CP-20261212-001 — CMS Ops Alerts Center, Global Audit Log, Staff RBAC Fixes & Typed Settings / Checkout Payment Config

- **Timestamp:** 2026-12-12 09:30 IST
- **Agent / API / Author:** Antigravity — CMS Engineer 1 (Subagent `3f611d01-b6b5-405e-8e8f-c207b53d4dbb`, parent `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** `CP-20261211-001`
- **Work Summary:**
  - **Ops Alerts Center (`features/alerts/components/alerts-screen.tsx`):** Implemented full screen backed by `GET /admin/alerts`, `GET /admin/alerts/{id}`, `POST /admin/alerts/{id}/acknowledge`, and `POST /admin/alerts/{id}/resolve` (enforcing 3–2000 char note). Added status filter pills (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`, `ALL`), severity filter, search filter, cursor `Pager`, inline Acknowledge/Resolve dialogs, and Detail inspection modal with `details` key-value table, ack/resolve metadata, and deep links to `/orders`, `/safety`, `/payments`, `/partners`, `/support`, `/customers`, and `/audit`.
  - **Global Audit Log (`features/audit/components/audit-screen.tsx`):** Implemented two-tab screen: Tab 1 (Admin action feed via `GET /admin/admin-actions/feed`) with `entity_type` (common + custom), `action_type`, `admin_user_id` (staff dropdown when `can("staff.manage")` else UUID input), `entity_id`, toggleable timezone-aware reporting `period` (`from`/`to`), cursor `Pager`, and row-click diff modal using `JsonDiffView`. Tab 2 (Entity timeline via `GET /admin/audit` + `GET /admin/admin-actions`) deduplicates paired admin-action audit rows while preserving `correlation_id`, `actor_name`/`actor_type`, `reason`, `details`, and `JsonDiffView`. Supports URL deep links (`?admin_user_id=...` and `?entity_type=...&entity_id=...`).
  - **Staff & Roles (`features/staff/components/staff-screen.tsx`, `staff-admin.tsx`):** Fixed P0 crash for admins lacking `audit.read` by gating `/admin/admin-actions/feed` independently on `useWorkspace().can("audit.read")` and reading workspace context from `useWorkspace()`. Updated "You" card with `displayNameOf(user)` + "Change password" button (`openChangePasswordDialog`). Updated `areas` RBAC reference matrix to cover all 23 backend permissions. In `StaffDirectory` & `RolePermissions`: self-protection (`currentUserId` disables self `role_code`/`status` edit and replaces self `Reset` with Change password note), renders all `role_codes[]` badges, `created_at`, and `"View actions"` audit link (`can("audit.read")`), fixed search placeholder to `"Search name or email"`, surfaces `sessions_revoked` (password reset), `sessions_refreshed` (role permission update), and `details.allowed_domains` (`EMAIL_DOMAIN_NOT_ALLOWED`), and locks `staff.manage` checked+disabled on `ADMIN_SUPER`.
  - **Business Rules & Checkout Payments (`features/settings/components/settings-screen.tsx`, `setting-editor-modal.tsx`, `checkout-payments-panel.tsx`):** Fixed P0 403 bug by removing `/admin/markets` and sourcing market scopes from `useWorkspace().markets` / `activeMarket` ("All markets (Global)" vs per-market). Built typed editors for `payouts.limits`, `incentives.stacking`, `incentives.caps`, `referrals.policy` (customer referee never exposes trips and always sends `trips: null`; driver referee shows `trips` 1–1000 only for `TRIPS_COMPLETED`), and `referrals.driver_referrer_enabled`, with `422 SETTING_VALUE_INVALID` error parsing and `409 VERSION_CONFLICT` in-modal reload. Added `"Checkout payments"` tab gated on `can("payments.manage")` with `GET/PUT /admin/payment-methods` (`env_enabled` kill-switch + `effective` live status + optimistic `version` + reason) and `GET/POST/PUT/DELETE /admin/payment-options` CRUD table with filters and dialogs.
- **Files Touched / Created:**
  - `features/alerts/components/alerts-screen.tsx` — Full Ops Alerts Center implementation.
  - `features/audit/components/audit-screen.tsx` — Full Global Audit Log & deduplicated Entity Timeline implementation.
  - `features/staff/components/staff-screen.tsx` — Independent `audit.read` gating, `displayNameOf`, Change password button, and full 23-permission RBAC matrix.
  - `features/staff/components/staff-admin.tsx` — Self-edit guards, `role_codes[]` badges, `created_at`, audit links, `sessions_revoked`/`sessions_refreshed`, `allowed_domains`, and `ADMIN_SUPER` `staff.manage` lock.
  - `features/settings/components/settings-screen.tsx` — Workspace market scoping, RBAC tabbing for Business rules & Checkout payments.
  - `features/settings/components/setting-editor-modal.tsx` — Typed business-rule editors, `422` detail parsing, `409` reload flow.
  - `features/settings/components/checkout-payments-panel.tsx` — Payment method switches (`env_enabled`/`effective`) and Easebuzz netbanking/wallet options CRUD.
- **API / Schema / Contract Impact:** Wired `/admin/alerts*`, `/admin/admin-actions/feed`, `/admin/admin-actions`, `/admin/audit`, `/admin/staff*`, `/admin/roles*`, `/admin/settings*`, `/admin/payment-methods`, and `/admin/payment-options*` strictly matching read-only backend schemas; removed unauthorized `/admin/markets` call from Settings.
- **Verification Run:**
  - `npx eslint features/alerts features/audit features/staff features/settings --max-warnings=0` — **PASS** (0 errors, 0 warnings).
  - `npx prettier --check features/alerts features/audit features/staff features/settings` — **PASS**.
  - `npx tsc --noEmit` — **0 errors** across all 7 touched files; 1 pre-existing/sibling-owned error remains in `features/dashboard/components/dashboard-lists.tsx:178` (`'zonesState.data' is possibly 'null'`), which is outside this worker's write scope.
- **Open Blockers / Handoff Notes:**
  - Parent / Dashboard engineer should resolve `features/dashboard/components/dashboard-lists.tsx:178` so full-repo `tsc --noEmit` exits 0.

---

## CP-20261212-002 — CMS Marketing, Data Import/Export, Support, Safety & Customers Parity + P0 Fixes

- **Timestamp:** 2026-12-12 09:42 IST
- **Agent / API / Author:** Antigravity — CMS Engineer 5 (Subagent `22a2914e-87d3-4643-8e35-e905d1a45c85`, parent `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** `CP-20261211-001`
- **Work Summary:**
  - **Marketing (`features/marketing/components/{marketing-screen,marketing-dialogs,how-it-works}.tsx`):**
    - Fixed P0 Home Banners by wiring `/admin/creative-assets`, `markets` / `activeMarket`, and active coupons into campaign creation (`CreateCampaignModal` + updated `campaignDialog`) with `creative_asset_id`, `coupon_code`, `deep_link`, and `market_id`, live thumbnail preview, and prevention of invalid `CUSTOMER` + `INCENTIVE` (`422 FORMAT_NOT_ALLOWED`).
    - Added Edit Campaign (`PATCH /admin/campaigns/{id}` with `version`, `reason`, `title`, `description`, `deep_link`, `start_at`, `end_at`), Campaign Detail modal (`GET /admin/campaigns/{id}` with `JsonDiffView` audit history), creative thumbnails, `clicks`/`unique_clickers`/`conversions`/`coupon_code`/`deep_link` columns, `clicks` & `conversions` KPIs on market-scoped summary, `q`/`audience`/`status`/`format`/`market_id` filters + cursor `Pager`, `version` passed on publish/pause, and `"Coming soon"` notes/badges for non-live audiences/formats.
    - Upgraded Coupons (permission-gated on `pricing.manage`) with `q` search, `description`, `valid_from`, `vehicle_type_codes` selector (`/admin/vehicle-types`), `valid_until` extension dialog (`PATCH /admin/coupons/{id}`), `max_uses_per_customer`, `reversed_count`, and detail modal (`GET /admin/coupons/{id}`).
    - Upgraded Creative Library (`q` search, cursor `Pager`, `size_bytes`, `created_at`, click-to-copy asset ID) and Referrals (`referrer_type`, `referee_type`, `market_id` filters, milestone timestamps `onboarded_at`/`referrer_rewarded_at`/`referee_rewarded_at`/`expired_at`, and link to `/settings` for `referrals.policy`).
    - Upgraded App Content (`how-it-works.tsx`) to load all keys via `GET /admin/content`, switch or create any valid `snake_case` key (`^[a-z][a-z0-9_]{1,63}$`), edit `en`/`hi` step blocks, and show `"Coming soon"` pills for `kn`/`ta`/`te` and legal docs (`terms`, `privacy`, `partner_agreement`).
  - **Data Import / Export (`features/data/components/{data-screen,transfer-history}.tsx`):**
    - Fixed P0 `TransferHistory` field bugs (`r.record_count` instead of nonexistent `r.total_rows`, working `"View errors"` modal calling `GET /admin/data/imports/{id}/errors` showing all errors without 10-row truncation), added RBAC-safe `dataset`/`status`/`direction` filters, and wired resuming `UPLOADED`/`VALIDATED`/`NEEDS_REVIEW` import jobs into the Import wizard.
    - Fixed P0 403 crash for single-permission admins by splitting `useApi` into separate permission-gated queries (`data.import`, `data.export`, `orders.manage`, `customers.manage`, `partners.manage`).
    - Wired all 5 backend export datasets (`order_register`, `customers`, unscoped `business_accounts` via `exportData("business_accounts", null)`, `finance_statement`, `reconciliation`), passed `activeMarket?.id` on scoped exports, added optional `market_id` and editable commit `reason` on the import wizard, surfaced `notes` & `required_permission` on Templates, and added `"Coming soon"` badges for `.xlsx` and `driver_settlements`.
  - **Support (`features/support/components/{support-screen,ticket-panel}.tsx`):**
    - Fixed P0 missing ticket `description` by fetching `GET /admin/support/tickets/{id}` (`TicketDetail`) and rendering initial `description`, `history[]` (`JsonDiffView`), `trip_id`, `payment_id`, `resolved_at`, `handoff_requested_at`, clickable `tel:` link (`requester.phone_full`), and bot `actions` pills.
    - Added `channel` (`ALL` | `TICKET` | `LIVE_CHAT`) and `WAITING_INTERNAL` / `CLOSED` status filter tabs in `support-screen.tsx`, plus active staff assignment dropdown gated on `can("staff.manage")` alongside one-click `"Assign to me"`.
  - **Safety (`features/safety/components/{safety-screen,incident-panel,claim-panel}.tsx`):**
    - Added cursor `Pager` + debounced search to both Incidents and Claims queues.
    - Fixed `IncidentPanel` 403 bug by gating `GET /admin/staff` on `can("staff.manage")` and filtering options to `ADMIN_SUPER`/`OPS_AGENT`/`SAFETY` roles (keeping `"Assign to me"` when `staff.manage` is absent), safely guarded nullable `vehicle.make`/`model`, and improved incident `log` actor & details display.
    - Fixed `ClaimPanel` client validation (`APPROVED` with null `claimed_amount` requires explicit positive amount; `PARTIAL` requires `< claimed_amount`) and rendered `claim.history` `before`/`after` changes via `JsonDiffView`.
  - **Customers, Business Accounts & Web Enquiries (`features/customers/components/{customers-screen,customer-side-panel,customer-dialogs}.tsx`):**
    - Fixed `CustomerSidePanel` to query `GET /admin/order-register?customer_id=${customer.id}` (gated on `can("orders.manage")`) instead of the phone-digit `q` workaround.
    - Scoped Customers tab to active `market_id`, added `status` filter (`ALL` | `ACTIVE` | `SUSPENDED` | `BLOCKED`), and added `data.export`-gated CSV export.
    - Added `q`/`status` filters, cursor `Pager`, detail modal (`GET /admin/business-accounts/{id}`), unscoped CSV export (`exportData("business_accounts", null)`), and searchable BUSINESS customer picker + manual UUID fallback in `CreateBusinessAccountModal`.
    - Gated `GET /admin/web-enquiries` strictly on `can("support.manage")`, removed nonexistent `e.company_name`, rendered `note`/`follow_up_at`/`owner_user_id`, added `q`/`status` filters + `Pager` + `FOLLOW_UP` quick action + detail/history modal (`GET /admin/web-enquiries/{id}` with `JsonDiffView`), and upgraded `triageWebEnquiryDialog` with `owner_user_id`, `follow_up_at`, `version`, and prefilled/clearable `note`.
- **Files Touched / Created:**
  - `features/marketing/components/marketing-dialogs.tsx` — Campaign create/edit/detail dialogs & asset/market/coupon/deep-link wiring.
  - `features/marketing/components/marketing-screen.tsx` — Marketing KPIs, Campaigns, Coupons, Creatives, Referrals upgrades.
  - `features/marketing/components/how-it-works.tsx` — Multi-key App Content manager + roadmap badges.
  - `features/data/components/data-screen.tsx` — Independent RBAC queries, all 5 exports, import wizard market/reason/resume/full errors, templates metadata.
  - `features/data/components/transfer-history.tsx` — `record_count` fix, full `/errors` modal, filters, resume import action.
  - `features/support/components/support-screen.tsx` — `channel`, `WAITING_INTERNAL`, `CLOSED` filters.
  - `features/support/components/ticket-panel.tsx` — `TicketDetail` description/history/metadata/phone `tel:`, bot `actions` pills, staff assignee dropdown.
  - `features/safety/components/safety-screen.tsx` — Cursor `Pager` for Incidents & Claims.
  - `features/safety/components/incident-panel.tsx` — `staff.manage` gating + safety role filter, nullable vehicle make/model guard, enriched log rendering.
  - `features/safety/components/claim-panel.tsx` — Strict claim amount validation + `JsonDiffView` decision history.
  - `features/customers/components/customer-side-panel.tsx` — Direct `customer_id` order-register lookup.
  - `features/customers/components/customer-dialogs.tsx` — Searchable customer picker for B2B account create, B2B/Enquiry detail modals, upgraded triage dialog.
  - `features/customers/components/customers-screen.tsx` — Market-scoped Customers + status + CSV export, B2B filters/Pager/CSV export, RBAC-gated Web Enquiries with full triage & history.
- **API / Schema / Contract Impact:** Strictly aligned with read-only backend routers for marketing, coupons, campaigns, creative-assets, referrals, content, data transfers/imports/exports/templates, support inbox/tickets/messages, safety incidents/claims, customers, business-accounts, web-enquiries, and order-register (`customer_id`). Zero backend modifications.
- **Verification Run:**
  - `cd /Users/akash/Desktop/main/ryno/ryno_cms && npx tsc --noEmit` — **PASS** (exit 0).
  - `npx eslint features/safety features/support features/customers features/marketing features/data --max-warnings=0` — **PASS** (exit 0, 0 errors, 0 warnings).
  - `npx prettier --check features/safety features/support features/customers features/marketing features/data` — **PASS** (exit 0).
- **Open Blockers / Handoff Notes:**
  - None. Backend remained strictly read-only (`git status` clean).

---

## CP-20261212-003 — Full CMS Backend Parity Sprint Complete (Phase 0 Foundations + Partners/KYC + Pricing/Zones/Payments/Incentives + Orders/Live Map/Dashboard/Analytics + Production Build & 18-Route Smoke QA)

- **Timestamp:** 2026-12-12 09:45 IST
- **Agent / API / Author:** Antigravity (Conversation `77450815-595d-4ad2-9715-4dca958dab28`, coordinating Phase 0 + 5 parallel disjoint CMS engineers)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** `CP-20261211-001`, `CP-20261212-001`, `CP-20261212-002`
- **Work Summary:**
  - **Phase 0 Shared Foundations (`app/api/`, `lib/cms/`, `lib/store/`, `components/cms/`, `features/auth/`):**
    - Built canonical `WorkspaceProvider`/`useWorkspace()` (`lib/cms/workspace-context.tsx`) exposing all 23 backend `PermCode`s (`can`, `canAny`, `canAll`), `AccessDenied`, `PermissionGate`, and `activeMarket` / `markets[]` from `GET /admin/workspace`.
    - Added Global **`MarketSwitcher`** (`components/cms/market-switcher.tsx`) persisted via `workspaceSlice` (`selectedMarketId`), eliminating hardcoded `"Bengaluru · INR"` and unauthorized `/admin/markets` calls across screens.
    - Hardened Auth & Proxy: wired `POST /api/v1/auth/logout` (`logoutAdmin`, single-session + `"Sign out all devices"`), added voluntary `openChangePasswordDialog` (`POST /auth/admin/change-password`), kept temporary-password tokens strictly in memory, added per-browser `device_uuid`, added `ryno:admin_token_refreshed` event for live workspace permission refresh + WS re-auth, added cross-tab `storage` sign-out sync, fixed Next.js proxy `204/304` `null` body handling, and forwarded `/health/ready` dependency `checks` (`database`, `redis`) into `BackendHealth`.
    - Fixed shared `Modal` (`components/cms/modal.tsx`) so dialogs without `fields` render Submit buttons and numeric inputs pass `step="any"`, fixed `lib/cms/exports.ts` (strip empty filter strings preventing `422 INVALID_FILTERS`, omit period/market for unscoped `business_accounts`), added reusable `JsonDiffView`, gated `Sidebar`, `useNavCounts` (SOS-only badge), `CommandSearch` (independent RBAC queries + exact `ORD-*` lookup), `AlertsPopover` (open/critical badge, `>=3` char resolve, link to `/alerts`), and `useSupportLive` (`support.manage`), and registered `/alerts` and `/audit` routes.
  - **Drivers, Fleet & PR #31 Easebuzz KYC (`features/partners/` — Engineer 2):**
    - Added `kyc-evidence.tsx` (DigiLocker Aadhaar photo side-by-side with Selfie + mismatch alerts, Instant DL Lookup & Instant RC Lookup cards + `problems[]`, in-app zoomable/rotatable `ImageLightbox`, signed-URL expiry countdown & refresh).
    - Fixed `EXPIRY_TYPES` allowlist (enabling `"RC"` expiry fix), preset rejection/resubmission reason codes, `Request resubmission` & `Fix expiry` on `DriverSidePanel`, primary bank selection, `owner_authorization`, `ends_at` on suspend, dedicated **`"Pending checks"`** tab, Driver filters, Invitations search/status/Pager, and Expiring Docs `"RC"` label + driver review links.
  - **Pricing, Zones, Payments & Incentives (`features/{pricing,zones,payments,incentives}/` — Engineer 3):**
    - Added Zone-level Fare Cards, contiguous `distance_bands` slab editor, `commission_free_components` (all 12 backend components), order-wide `free_loading_minutes` (`max 1440`), accurate Fare Preview (`apply_surge`, `stop_count`, custom km/min, `subtotal`/`tax_amount`), fixed Tip Settings P0 validation & Surge `RESTRICTED` filtering, Booking Notes `sort_order` + `Coming soon` for `kn`/`ta`/`te`.
    - Fixed P0 `createMarketDialog` (`state` instead of `country_code`), safe `is_active: false` vehicle creation with cargo dims/`sort_order`, removed throwing `is_recommended`, market-scoped Payments/Statement/Reconciliation, deduplicated Payments Audit History with `JsonDiffView`, Payouts auto-resolving linked alerts + `PAYOUT_PAID_AFTER_REVERSAL` + retry confirm, and Incentives `startProgram` `description` preservation + `program_id` claims filter + Programme detail.
  - **Orders, Refunds, Live Map, Dashboard & Analytics (`features/{orders,live-map,dashboard,analytics}/` — Engineer 4):**
    - Fixed P0 Reassign guard (`CONFIRMED` only), P0 Partial Refund (`SUCCESS` + `PARTIALLY_REFUNDED`, non-`CASH`, reserving refund math, optional `destination` via `POST /payments/{id}/refunds`), added eligible-drivers picker + Re-dispatch, enriched Order Detail (`stops[]` + live `GET /trips/{id}` waiting timers, `items[]`, `cancellation`, `assignments[]`, `trips[]`, `admin_actions[]` + `JsonDiffView`), wired Refund Queue **Retry** & **Close** + `REQUESTED`/`CLOSED` pills.
    - Fixed Live Map `pricing.manage` crash + live 7-day waiting queue + driver filters, fixed Dashboard null-money & rendered `today_*`/`revenue_series`+comparison/`rides_by_customer_type_and_group`/`open_web_enquiries_count`, and upgraded Analytics with all comparison/actor/distribution fields + paginated Customers/Drivers/Ratings tabs.
  - _(Alerts, Audit, Staff, Settings/Checkout Payments logged in `CP-20261212-001`; Marketing, Data, Support, Safety, Customers logged in `CP-20261212-002`.)_
- **Files Touched / Created:** `app/api/v1/[[...path]]/route.ts`, `app/api/health/route.ts`, `app/(workspace)/{alerts,audit}/page.tsx`, `lib/cms/{types,auth,format,exports,live-socket,workspace-context,client}.ts(x)`, `lib/store/workspace-slice.ts`, `components/cms/{account-menu,alerts-popover,backend-health,command-search,json-diff,market-switcher,modal,nav-counts,navigation,query-provider,sidebar,workspace}.ts(x)`, `features/auth/components/{change-password-dialog,login-gate}.tsx`, and all 15 feature areas under `features/`. Zero edits inside `ryno-logis-fastapi-backend/`.
- **API / Schema / Contract Impact:** Full parity across all backend-supported admin REST & WS contracts; read-only backend gaps logged in `../TODO.md` §5.3.B.
- **Verification Run:**
  - `npx tsc --noEmit` → **PASS (0 errors)**
  - `npx eslint features components app lib --max-warnings=0` → **PASS (0 errors, 0 warnings)**
  - `npx prettier --check features components app lib` → **PASS**
  - `pnpm build` (`next build`, Next.js 16.4.6 Turbopack) → **PASS (26/26 routes compiled & prerendered)**
  - Live `next start --port 3099` HTTP smoke test across all 18 workspace routes (`/` through `/data`, including `/alerts` & `/audit`) → **18/18 HTTP 200**, live `/api/health` → `{"status":"healthy","checks":{"database":"ok","redis":"ok"}}`.
  - `git -C ../ryno-logis-fastapi-backend status -s` → **empty (strictly untouched)**.
- **Open Blockers / Handoff Notes:**
  - Read-only backend follow-ups documented in `../TODO.md` §5.3.B (`profile.py` admin name, `geography/languages.py` `kn`/`ta`/`te`, `VehicleResponse.assignment_id`, `PendingOnboardingItem.digilocker_status`, `GET /admin/payouts`).
  - When running Playwright E2E tests (`pnpm test:e2e`), update legacy OTP selectors in `tests/e2e/sign-in.spec.ts` and `"Verification"`/`"Back to partners"` labels in `tests/e2e/driver-review.spec.ts` to match current UI.

---

## CP-20261212-004 — CMS VAPT Security Hardening, Interactive Leaflet Zones Polygon Editor & Playwright E2E Suite Overhaul

- **Timestamp:** 2026-12-12 10:15 IST
- **Agent / API / Author:** Antigravity — Worker D (Subagent `1eb28d23-b44f-45cb-ba13-546e242fac56`, parent `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-003`
- **Work Summary:**
  - **CMS VAPT Security Hardening (`TODO.md` §4.2):**
    - **`next.config.ts`:** Added strict HTTP security headers on `/(.*)`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`, and `Content-Security-Policy` (`default-src 'self'`, `script-src 'self' 'unsafe-inline'` with `'unsafe-eval'` dev-only, `img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https:`, `connect-src 'self' ws: wss: https:`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`).
    - **`app/api/v1/[[...path]]/route.ts`:** Blocked path traversal (`..`, `%2e`, `%2f`, `%5c`, double-encoded variants, backslashes, control chars, empty segments) with `400 INVALID_PATH`, enforced strict first-segment allowlist (`admin`, `auth`, `config`, `payments`, `trips`, `vehicle-types`, `public`) rejecting all others with `403 PATH_NOT_ALLOWED`, stripped incoming `cookie` headers before proxying, and replaced `503 BACKEND_UNAVAILABLE` error payload so `BACKEND_BASE` IP/URL and internal `err.message` are never leaked.
    - **HttpOnly BFF Session Hardening (`lib/server/backend.ts`, `app/api/auth/{login,refresh,logout,change-password}/route.ts`, `lib/cms/auth.ts`, `components/cms/query-provider.tsx`):**
      - Added server-only BFF auth routes with same-origin CSRF checks (`Origin`/`Referer` verification → `403 CSRF_ORIGIN_MISMATCH`) and `Cache-Control: no-store`.
      - `POST /api/auth/login` sets `ryno_admin_refresh_token` in an `HttpOnly; SameSite=Strict; Path=/api/auth` cookie (`Secure` in production HTTPS) and strips `refresh_token` from JSON returned to browser JS (never setting a persistent cookie on `must_change_password` temp sessions).
      - `POST /api/auth/refresh` reads and rotates the `HttpOnly` refresh cookie (`401 NO_SESSION` when absent; clears cookie on `401`/`403`) and returns `{ access_token }` only.
      - `POST /api/auth/logout` forwards revocation best-effort and always clears the `HttpOnly` cookie (`204`).
      - `POST /api/auth/change-password` rotates the `HttpOnly` refresh cookie and returns `{ access_token }` only.
      - Refactored `lib/cms/auth.ts` to keep `access_token` strictly in module memory (zero `localStorage` tokens; purges legacy `ryno_admin_access_token` / `ryno_admin_refresh_token` keys), restore sessions on page reload via `ensureAdminToken()` → `POST /api/auth/refresh` (with `window.__RYNO_TEST_TOKEN__` fallback), and synchronize cross-tab sign-out via non-secret timestamp key (`ryno_cms_logout_at`) in `QueryProvider`.
      - Added URL credential parameter scrubbing (`email`, `password`, `phone`, `code`, `token`) in `LoginGate` (`features/auth/components/login-gate.tsx`).
    - **`features/safety/components/claim-panel.tsx`:** Added `safeHttpUrl` (`^https?://` + `URL` protocol check) gating all external claim photo `<a href>` and `<img src>` elements (`rel="noopener noreferrer"`) to eliminate `javascript:` / `data:` XSS.
    - **Removed Hardcoded Public IP Fallbacks:** Eliminated `54-252-167-25.sslip.io` from `lib/cms/live-socket.ts` (gracefully stays `"off"` when `NEXT_PUBLIC_BACKEND_WS_URL` is unset), `app/api/v1/[[...path]]/route.ts`, and `app/api/health/route.ts` (server-side `lib/server/backend.ts` falls back only to `http://127.0.0.1:8000` if `BACKEND_API_URL` is unset).
  - **Interactive Leaflet Polygon Drawing on Zones (`TODO.md` §2.3):**
    - Created `features/zones/components/zone-boundary.ts` (shared SSR-safe parser/formatter) and `features/zones/components/zone-polygon-editor.tsx` (dynamically imported with `ssr: false`): OpenStreetMap tiles with dark-mode filter, click-to-add vertices (synchronous ref updates so rapid clicks never drop points), numbered draggable vertex pins, faint sibling zone outlines, `"Undo last point"`, `"Clear shape"`, `"Fit shape"`, and 100% two-way sync with the `[lat, lng]` textarea.
    - Wired `ZonePolygonEditor` into both **Add Zone** and a new controlled **`EditZoneShapeModal`** (`Change the shape of <zone>`) in `features/zones/components/zones-screen.tsx`, with responsive styles in `app/globals.css`.
  - **Playwright E2E Suite Updated & Verified (`TODO.md` §2.3):**
    - Added `tests/e2e/helpers.ts` (`ALL_PERMISSIONS`, `mockWorkspacePayload`, `mockSignedInSession` via `/api/auth/refresh`, `mockSignedOutSession`) and updated all E2E specs (`sign-in`, `driver-review`, `content-audit`, `loading`, `order-audit`, `orders`, `record-modal`, `revenue-chart`, `theme`) to align with email+password BFF auth, full RBAC `permissions[]`, and current CMS labels (`"Full review"`, `"Back to drivers"`, `"Payments & reports"`, `"Admin actions"`, `"Campaigns & home banners"`).
    - Added `tests/e2e/zones-and-security.spec.ts` covering security headers, proxy traversal (`400 INVALID_PATH`) & allowlist (`403 PATH_NOT_ALLOWED`), CSRF (`403 CSRF_ORIGIN_MISMATCH`), `claim-panel` `javascript:` XSS blocking, and Add/Edit Zone interactive Leaflet polygon drawing.
    - Updated `playwright.config.ts` with optional `PW_CHANNEL` support and deterministic sequential execution (`workers: 1`) against `next dev --webpack`.
- **Files Touched / Created:**
  - `next.config.ts` — Security headers + CSP.
  - `lib/server/backend.ts` — Server-only BFF backend URL, CSRF check, HttpOnly cookie & token stripping helpers.
  - `app/api/auth/{login,refresh,logout,change-password}/route.ts` — HttpOnly BFF auth endpoints.
  - `app/api/v1/[[...path]]/route.ts` — Path traversal guard, first-segment allowlist, cookie strip, non-leaking 503.
  - `app/api/health/route.ts` — Shared `getBackendBase()`.
  - `lib/cms/auth.ts`, `components/cms/query-provider.tsx`, `lib/cms/live-socket.ts`, `features/auth/components/login-gate.tsx` — In-memory access token, BFF auth wiring, cross-tab logout sync, URL credential scrub, zero hardcoded IP in client bundle.
  - `features/safety/components/claim-panel.tsx` — `safeHttpUrl` XSS guard for claim photos.
  - `features/zones/components/{zone-boundary.ts,zone-polygon-editor.tsx,zones-screen.tsx}`, `app/globals.css` — Interactive Leaflet polygon drawing for Add Zone & Edit Zone Boundary.
  - `playwright.config.ts`, `tests/e2e/{helpers,sign-in,driver-review,content-audit,loading,order-audit,orders,record-modal,revenue-chart,theme,zones-and-security}.spec.ts` — Updated & expanded E2E specs.
- **API / Schema / Contract Impact:** Added Next.js BFF routes `/api/auth/{login,refresh,logout,change-password}` wrapping existing backend `/api/v1/auth/{admin/login,refresh,logout,admin/change-password}` with `HttpOnly; SameSite=Strict; Path=/api/auth` refresh cookies; zero backend edits.
- **Verification Run:**
  - `npx tsc --noEmit` → **PASS (0 errors)**
  - `npx eslint features components app lib tests --max-warnings=0` → **PASS (0 errors, 0 warnings)**
  - `npx prettier --check features components app lib tests` → **PASS**
  - `pnpm build` (`next build`, Next.js 16.4.6 Turbopack) → **PASS (30/30 routes compiled & prerendered)**
  - `PW_CHANNEL=chrome NO_PROXY=127.0.0.1,localhost npx playwright test --workers=1` → **PASS (22/22 tests passed in Chromium)**
  - `git -C ../ryno-logis-fastapi-backend status -s` → **empty (strictly untouched)**
- **Open Blockers / Handoff Notes:**
  - None. To run Playwright E2E locally when `ms-playwright` headless shell is not downloaded, pass `PW_CHANNEL=chrome NO_PROXY=127.0.0.1,localhost pnpm test:e2e`.

---

## CP-20261212-005 — Verification of All Uncommitted Changes (Read-Only Audit)

- **Timestamp:** 2026-12-12 18:30 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-004`
- **Work Summary:** Reviewed every uncommitted change in this repo (own and other agents') and ran all checks. No code changed in this entry.
- **Files Touched / Created:** `checkpoint.md` only.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `tsc --noEmit`, `eslint`, `prettier --check` PASS. Playwright 22/22 PASS using installed Chrome (`PW_CHANNEL=chrome`; bundled Playwright browser not downloaded). Proxy allow-list covers every API prefix the CMS calls (admin, payments, trips, config). BFF auth routes match backend `/auth/admin/login`, `/auth/refresh`, `/auth/logout`, `/auth/admin/change-password`. Backend only trusts X-Forwarded-For from configured proxies.
- **Open Blockers / Handoff Notes:** (1) README still says `NEXT_PUBLIC_BACKEND_WS_URL` defaults to the AWS server; the code now has no default (sockets off when unset). `.env.local` sets both values. (2) `window.__RYNO_TEST_TOKEN__` test hook in `lib/cms/auth.ts` also ships in production builds; consider gating to e2e. (3) Changes were staged by another process during this audit; nothing edited here except this entry.

---

## CP-20261212-006 — Phone Layout Fixes (375 px) + README Socket Note

- **Timestamp:** 2026-12-12 19:10 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-005`
- **Work Summary:** Measured all 19 workspace pages at 375 / 768 / 1280 px (mocked session, empty data). Fixed on phones: the top bar's buttons (355 px) no longer overflow (breadcrumb section name hidden ≤640 px since the page heading shows it; `header-right` no longer shrinks; Backend health shows only its dot on phones, label kept in `aria-label`); `.orders` page wrapper column capped at the page width (`minmax(0, 1fr)`), fixing Partners stat row (619 px) and Customers tabs; stat cards wrap long values. README: live sockets stay off when `NEXT_PUBLIC_BACKEND_WS_URL` is empty (no AWS default any more).
- **Files Touched / Created:** `app/globals.css`, `components/cms/backend-health.tsx`, `README.md`, `checkpoint.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `tsc --noEmit`, `eslint`, `prettier --check` PASS; Playwright 22/22 PASS (Chrome); width sweep 57/57 page×width checks with no horizontal overflow.
- **Open Blockers / Handoff Notes:** With empty mock data 14 of 19 pages showed the error screen (they need real response shapes), so their bodies were not measured on a phone; only the shared shell was. Check those on a real phone after signing in.

---

## CP-20261212-007 — External Packages Audit, Dependency Updates, Security Overrides & P0/P1 Usage Fixes

- **Timestamp:** 2026-12-12 18:55 IST
- **Agent / API / Author:** Antigravity Coordinator + Parallel External Packages Auditor (`b5cd9c72`) & Engineer (`6be3067f`) (Conversation `77450815-595d-4ad2-9715-4dca958dab28`)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** `CP-20261212-006`
- **Work Summary:**
  - **Dependencies & security hygiene:**
    - Removed unused devDependency `@tailwindcss/turbopack`.
    - Upgraded safe minor/patch versions (`next` & `eslint-config-next` `16.4.6` → `16.5.1`, `axios` `1.22.0`, `@reduxjs/toolkit` `2.16.0`, `@tanstack/react-query` `5.108.7`, `@hookform/resolvers` `7.0.13`, `radix-ui` `1.8.4`, `lucide-react` `1.90.0`, `react-hook-form` `7.93.0`, `tailwind-merge` `3.7.3`, `@playwright/test` `1.66.0`, `lint-staged` `17.7.0`, `prettier` `3.10.2`) and aligned `@types/node` to `^24` matching local Node 24.
    - Added version-scoped `pnpm-workspace.yaml` overrides (`cross-spawn@>=7.0.0 <7.1.1` → `>=7.1.1`, `minimatch@>=7.0.0 <=11.0.7` → `>=11.0.8`), dropping `pnpm audit` from 5 dev advisories to **0 vulnerabilities**.
  - **P0 fixes:**
    - **Leaflet (`zone-polygon-editor.tsx`, `zones-screen.tsx`, `live-map-canvas.tsx`, `app/globals.css`):** cancelled `requestAnimationFrame` on unmount, guarded `map.current?.invalidateSize()`, reset refs on unmount, caught dynamic `import("leaflet")` failures, fixed dark-mode hydration flash (`resolvedTheme === "dark"`), memoized `marketZones` & `editingSiblingZones` so the 30s driver poll no longer wipes draggable vertex pins mid-drag, removed dead non-interactive hover tooltip, and fixed `.zone-polygon-map.leaflet-container` selector.
    - **Axios (`lib/cms/api.ts`):** added `timeout: 30_000`, prioritized `axios.isCancel(error)` at top of interceptor, added `Blob` JSON error decoding (`readErrorPayload`) so export/download errors and `403 PASSWORD_CHANGE_REQUIRED` sign-out work properly, and guarded `crypto.randomUUID()` with non-HTTPS fallback.
    - **Tailwind CSS v4 (`app/globals.css`, `app/theme.css`):** moved `@import "react-day-picker/style.css"` above `@custom-variant`, wrapped bare element resets in `@layer base` so utility classes are not overridden, and added `@theme inline` color mappings + `--destructive` theme tokens so `components/ui/*` utilities emit CSS rules.
    - **Redux Toolkit (`lib/store/workspace-slice.ts`, `lib/store/store.ts`):** removed impure `localStorage` side effects from `setSelectedMarketId` reducer, wrapped `readStoredMarketId()` in `try/catch`, and moved persistence into a `createListenerMiddleware` registered in `makeStore`.
  - **P1 fixes:**
    - Replaced deprecated Zod v3 `.email()` with `z.string().trim().pipe(z.email(...))` in `login-gate.tsx`.
    - Replaced deprecated Next.js 16 `next/image` `priority` prop with `preload` across `sidebar.tsx`, `login-brand.tsx`, and `login-gate.tsx`.
    - Fixed `useApi` in `lib/cms/use-api.ts` to return `result.isLoading` and guard `enabled && paths.length > 0`, configured `QueryClient` defaults in `query-provider.tsx`, and deduplicated the 60s `/admin/alerts?status=OPEN&limit=50` poll between `workspace.tsx` and `nav-counts.ts`.
    - Switched Motion from full `motion` to `<LazyMotion features={domAnimation} strict>` + `m.*` across all 5 animated components (cutting largest shared JS chunk from `336.1 KB` → `245.8 KB`) and made `workspace.tsx` section transitions opacity-only so `position: fixed` overlays are never trapped.
    - Cleaned `next.config.ts` (removed unused `agentFeedback`, `cacheComponents`, `partialPrefetching`; added `experimental.optimizePackageImports: ["lucide-react", "radix-ui"]`).
- **Files Touched / Created:**
  - `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `next.config.ts`
  - `app/globals.css`, `app/theme.css`
  - `lib/cms/api.ts`, `lib/cms/use-api.ts`, `lib/store/workspace-slice.ts`, `lib/store/store.ts`
  - `components/cms/query-provider.tsx`, `components/cms/sidebar.tsx`, `components/cms/workspace.tsx`, `components/cms/account-menu.tsx`, `components/cms/alerts-popover.tsx`, `components/cms/backend-health.tsx`, `components/cms/period-control.tsx`
  - `features/auth/components/login-brand.tsx`, `features/auth/components/login-gate.tsx`, `features/live-map/components/live-map-canvas.tsx`, `features/zones/components/zone-polygon-editor.tsx`, `features/zones/components/zones-screen.tsx`
- **API / Schema / Contract Impact:** None.
- **Verification Run:**
  - `npx tsc --noEmit` → **PASS (`0` errors)**
  - `npx eslint features components app lib tests --max-warnings=0` → **PASS (`0` errors, `0` warnings)**
  - `npx prettier --check features components app lib tests` → **PASS**
  - `pnpm build` (`Next.js 16.5.1 Turbopack`) → **PASS (`30` routes, `29/29` static pages)**
  - `PW_CHANNEL=chrome NO_PROXY=127.0.0.1,localhost npx playwright test --workers=1` → **PASS (`22/22` passed)**
  - `pnpm audit` → **PASS (`0` vulnerabilities)**
- **Open Blockers / Handoff Notes:** None (held major upgrades `motion@15`, `react-day-picker@10`, `eslint@10`, `typescript@7` for future dedicated migrations).

---

## CP-20261212-008 — Dropdown Arrow Tiled / Missing After Base-Layer Move

- **Timestamp:** 2026-12-12 19:30 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Branch:** `main`
- **Status:** `DONE`
- **Follows up on:** commit `3f0e839` (CSS moved into `@layer base`)
- **Work Summary:** The `select:not([multiple]):not([size])` arrow rule had moved into `@layer base`, so unlayered page rules using the `background:` shorthand (`.zones-form select`, `.live-reason select`, `.orders-filters select`, …) reset its repeat/position/size. In dark mode the arrow image tiled across the whole box; in light mode those dropdowns lost the arrow. Moved only that rule back out of the layer (its selector is more specific, so it wins again). Checked on Zones and Live map in dark and light: `no-repeat`, one arrow at the right.
- **Files Touched / Created:** `app/globals.css`, `checkpoint.md`. Also changed one separator `***` to `---` above CP-20261212-007 (separator only, no entry text) so the pre-commit Prettier check passes.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** tsc, lint, format:check PASS. Playwright 21/22 on the first run (`zones-and-security.spec.ts` security-headers test timed out while an Android build was using the CPU), then that test PASS on re-run.
- **Open Blockers / Handoff Notes:** Not committed.

---

## CP-20261213-001 — Full Read-Only CMS Test After the App Test; Display Fixes

- **Timestamp:** 2026-12-13 23:40 IST
- **Agent / API / Author:** Claude Code (Opus 5.5)
- **Status:** `DONE`
- **Follows up on:** CP-20261212-008
- **Work Summary:**
  - Opened every screen against the live backend, read only: Dashboard, Live map, Orders (register, refunds, admin actions, order detail), Ops alerts, Safety, Support, Drivers & KYC, Zones & vehicles, Rider incentives, Pricing, Payments & reports (all tabs), Customers, Marketing (all tabs), Analytics, Staff, Business rules, Data, Audit log. No failed API calls or console errors. Today's test trip, cash payment, Help chat ticket and the test driver appear correctly.
  - Fixed: codes turned into words lost their capitals ("Upi", "Sos", "Kyc", "Pan", "Puc", "Rc"). `label()` now keeps known abbreviations upper case.
  - Fixed: "Tata Tata" on vehicle documents. New `vehicleName()` (each word once), used in driver verification, document groups, KYC evidence and the safety incident panel.
  - Fixed: coupons listed vehicle codes (`TATA_ACE`); they now show vehicle names.
  - Fixed: cancelled and failed orders showed payment "Pending"; they now say "Not charged".
  - Fixed: order assignments and trip attempts showed "Driver 668b13b9"; they show the assigned driver's name.
  - Fixed: the audit log and Staff activity showed "Staff e7993977" for staff with no name; they now use email, else phone, from the staff list.
  - Fixed: Dashboard alerts now show when they were last seen (several open alerts are from November).
  - Fixed: go-online reasons read "driver doc missing"; now "not uploaded", "not verified yet" or "expired".
  - Fixed: "Use Change password" hint and "1 keys configured".
- **Files Touched:** `lib/cms/format.ts`, `features/audit/components/audit-screen.tsx`, `features/dashboard/components/dashboard-screen.tsx`, `features/marketing/components/{marketing-screen,how-it-works}.tsx`, `features/orders/components/{orders-screen,order-detail-panel}.tsx`, `features/partners/components/{document-groups.ts,driver-verification.tsx,kyc-evidence.tsx}`, `features/safety/components/incident-panel.tsx`, `features/staff/components/{staff-admin,staff-screen}.tsx`, `README.md`.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** tsc, eslint, prettier PASS. Fixes checked in the browser on live data. Playwright 22/22 PASS.
- **Open Blockers / Handoff Notes:** Not changed (settings, not bugs): customer tips are off in Pricing, which is why the app shows no tip option. Six `DRIVER_GPS_LOST` alerts from 5–28 Nov are still open; ops can resolve them (not done here, it is a write). Document photos still "unavailable" (BACKEND_TODO B6). Not committed.

---

## CP-20261219-001 — Reviewed CMS Operations for Split Payments

- **Timestamp:** 2026-12-19 00:47 IST
- **Agent / API / Author:** Codex
- **Branch:** `main`
- **Status:** `AUDIT_ONLY`
- **Follows up on:** Workspace `CP-20261218-001`
- **Work Summary:**
  - Current order register and detail support wallet holds, wallet and remainder amounts, live payment state, and split refund handling. Fare Cards support configurable commission.
  - The existing business customer views do not implement the workbook's vendor intake, hub/POD payments and three-party notification flow.
- **Files Touched / Created:**
  - `checkpoint.md` — Appended this review.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `git diff HEAD --check` and `tsc --noEmit --incremental false` passed. All six mocked cases in `pr33-pr34-parity.spec.ts` and `order-live-polling.spec.ts` passed on a fresh localhost server. A prior rerun against an existing server could not connect after it shut down.
- **Open Blockers / Handoff Notes:** Live deployment and transactions were not exercised.

---

## CP-20261219-002 — CMS Order and Payment Test Recheck

- **Timestamp:** 2026-12-19 01:05 IST
- **Agent / API / Author:** Codex
- **Branch:** main
- **Status:** AUDIT_ONLY
- **Follows up on:** CP-20261219-001
- **Work Summary:** Re-ran PR #33–34 parity, order polling, order register and order audit tests against the current working tree.
- **Files Touched / Created:** checkpoint.md. Test config and results were outside the checkout.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** Playwright passed all nine mocked cases in pr33-pr34-parity.spec.ts, order-live-polling.spec.ts, orders.spec.ts and order-audit.spec.ts on localhost. No live refund was sent.
- **Open Blockers / Handoff Notes:** Enterprise intake and POD operations remain outside covered consumer tests.

---

## CP-20261219-003 — Staging Payment Test Preflight

- **Timestamp:** 2026-12-19 01:22 IST
- **Agent / API / Author:** Codex
- **Branch:** main
- **Status:** BLOCKED
- **Follows up on:** CP-20261219-002
- **Work Summary:** Checked this client's configured API target for the full-credit and split-payment staging trips. The shared remote host could not be verified as staging.
- **Files Touched / Created:** checkpoint.md only.
- **API / Schema / Contract Impact:** None.
- **Verification Run:** Read-only configuration check. No staging trip or transaction was started.
- **Open Blockers / Handoff Notes:** Need the confirmed staging URL and test account access.

---

## CP-20261219-004 — End-to-End Payment Flow CMS Access & Mocked Verification

- **Timestamp:** 2026-12-19 02:15 IST
- **Agent / API / Author:** Antigravity
- **Branch:** main (HEAD `77cd15b` + preserved working tree; local Next.js dev server `http://localhost:3000` pointed at `https://54-252-167-25.sslip.io`)
- **Status:** DONE
- **Follows up on:** CP-20261219-003
- **Work Summary:** Checked live Admin CMS access against the authorized backend and ran mocked Playwright verification for Cases 1–2 payment/split/polling coverage.
  - **Live CMS Access:** Local CMS `/api/health` returned `200 {"status":"healthy","checks":{"database":"ok","redis":"ok"}}` against `https://54-252-167-25.sslip.io`, and `/api/v1/admin/orders` returned `401` unauthenticated. No admin credentials are stored in workspace `.env*` files, and Chrome DevTools attachment failed due to macOS `EPERM` on `DevToolsActivePort`. Live CMS inspection of `#ORD-261218-YJDRACJ6` and `#ORD-261218-GCLG8KMG` is therefore **BLOCKED** pending an authenticated admin session.
  - **Mocked CMS E2E Verification:** Executed Playwright (`PW_CHANNEL=chrome`) against local CMS mocks covering full-wallet captured payment (`payment_split_mode: "wallet"`, `ORDER_WALLET_PART`), split `WALLET + CASH` payment records (`payment_split_mode: "split"`), `WALLET + UPI` over-refund protection, live order auto-polling from `AWAITING_PAYMENT` to terminal settled state, and order filtering/export — **8/8 passed**.
  - **Case 4 (Workbook Gaps):** Confirmed CMS has no B2B POD payment-before-OTP intake/workflow or non-UPI top-up fee configuration (Blocked).
- **Files Touched / Created:** `ryno_cms/checkpoint.md` only (all existing staged/unstaged changes preserved untouched).
- **API / Schema / Contract Impact:** None.
- **Verification Run:** `curl http://localhost:3000/api/health` (`200`), `curl http://localhost:3000/api/v1/admin/orders` (`401`), and `PW_CHANNEL=chrome pnpm exec playwright test tests/e2e/pr33-pr34-parity.spec.ts tests/e2e/order-live-polling.spec.ts tests/e2e/orders.spec.ts` (`6/6` + `2/2` = `8/8` passed, mocked).
- **Open Blockers / Handoff Notes:** Provide test admin credentials or an authenticated CMS browser session to complete live CMS record verification for `#ORD-261218-YJDRACJ6` and `#ORD-261218-GCLG8KMG`.
