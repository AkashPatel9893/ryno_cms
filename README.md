# Ryno Ops (CMS)

The operations console for Ryno staff. Next.js 16 (App Router, Turbopack) with React Query. This
is the one doc for the CMS. What the CMS still needs from the backend is in
[../BACKEND_TODO.md](../BACKEND_TODO.md).

## Run

```bash
pnpm install
pnpm dev --port 3000
```

- `BACKEND_API_URL` in `.env.local` is the backend. Today it is the AWS server
  `https://54-252-167-25.sslip.io`. **Treat it as production**: real riders, real money.
- The browser only calls `/api/v1/*` on this app. `app/api/v1/[[...path]]/route.ts` forwards it to
  the backend, so there is no CORS setup.
- Live updates use WebSockets, which that proxy can't carry, so the browser connects to the backend directly at
  `NEXT_PUBLIC_BACKEND_WS_URL` (`wss://…` for the AWS server, `ws://localhost:8000` locally; with no value the sockets
  stay off and screens fall back to polling). Today only Support is live: `/ws/admin/support/inbox` (tickets, replies, counts, the sidebar badge) and
  `/ws/admin/support/queue` (live-chat queue), kept open by `useSupportLive` in the workspace. They need
  `support.manage`; without it the sockets stay off and the screens fall back to refresh and 15-second polling.
  `lib/cms/live-socket.ts` handles the auth message, ping, reconnect and token renewal for any future socket.
- Staff sign in with phone and password (`POST /auth/admin/login`). Everyone signs in themselves.
- Live API docs: `https://54-252-167-25.sslip.io/docs`.

Checks before handing over work:

```bash
npx tsc --noEmit && npx eslint features components app lib && npx prettier --check .
```

`pnpm test:e2e` runs the Playwright tests in `tests/e2e`.

## Screens

| Menu               | Route         | What staff do there                                                                                                                                  |
| ------------------ | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard          | `/`           | The period at a glance, alerts, zones right now, documents expiring soon, new web enquiries                                                          |
| Live map           | `/live-map`   | Map of drivers, waiting orders, SOS and zones; active trips; assign or redispatch                                                                    |
| Orders             | `/orders`     | Order register, order detail, cancel, reassign, refunds and the refund queue, invoice                                                                |
| Safety             | `/safety`     | Incidents and SOS (owner, response steps, notes, close, open on live map) and goods claims (approve, partly, reject)                                 |
| Support            | `/support`    | Ticket inbox, chat queue, replies and internal notes                                                                                                 |
| Drivers & KYC      | `/partners`   | Rider counts, all drivers, applications, document review (approve, reject, fix expiry), expiring documents, invitations                              |
| Zones & vehicles   | `/zones`      | Markets, zones (create, edit, change shape, drivers online now), vehicle types and their images                                                      |
| Rider incentives   | `/incentives` | Incentive programmes (create, edit, start, end), payouts to riders (read only), partner rewards                                                      |
| Pricing            | `/pricing`    | Fare rules (edit, preview, publish), surge rules, tip settings, booking notes and restricted items (per language and vehicle, with customer preview) |
| Payments & reports | `/payments`   | Collections, finance statement, payouts (run, fix stuck ones), reconciliation, audit history                                                         |
| Customers          | `/customers`  | Customers with a side panel, business accounts (credit, GSTIN), web enquiries                                                                        |
| Marketing          | `/marketing`  | Coupons, campaigns, creative library, referrals (read only), App content (the customer app's "How it works" steps)                                   |
| Analytics          | `/analytics`  | Revenue, demand, dispatch speed, customers, drivers, areas, ratings, cancellations                                                                   |
| Staff              | `/staff`      | Staff, roles and permissions, password reset, staff activity                                                                                         |
| Business rules     | `/settings`   | Platform settings for all markets or one market: change or reset                                                                                     |
| Data import/export | `/data`       | Templates, imports (validate, commit), exports                                                                                                       |

Every admin API in the live spec has a screen, except these, on purpose:

- `POST /admin/pricing-plans` and `.../activate`: the same thing as fare rules, but with no reason
  and no audit. Pricing uses fare rules.
- `GET /admin/creative-assets/{id}`: the list already returns everything shown.
- There is no admin list of payouts. A payout stuck at the bank raises a `PAYOUT_NEEDS_ATTENTION`
  alert (`related_entity_type` `driver_payout`), and the Payouts tab lists those alerts.

### Vehicle details

- The apps no longer ask for make, model and fuel type. In a driver's review, the Vehicles table
  shows "Details missing" until staff fill them from the RC with Fill details
  (`PATCH /admin/vehicles/{id}`, with a reason; only changed fields are sent). Until then the
  vehicle can't be approved or go online (`VEHICLE_DETAILS_MISSING`). The fuel decides whether PUC
  is needed.
- A fleet owner's vehicle with no driver yet is not in that table (the review lists only assigned
  vehicles), so it can't be filled from here yet.

### Live map

- Leaflet with OpenStreetMap tiles: free and no key, fine for a few staff. If many people use it
  all day, move to a paid tile provider (OSM's tile policy asks heavy users to).
- Dark mode darkens the tiles with a CSS filter (`.live-map-canvas.dark`).
- The backend sends no coordinates in the order or incident lists, so the map reads one detail per
  pin: at most 20 waiting orders and 20 open SOS. Zone counts on the Zones screen and the
  Dashboard are worked out in the browser from driver positions and zone shapes
  (`features/live-map/geo.ts`).
- Safety's "Open on live map" opens `/live-map?sos=<id>`, which centres on that SOS.
- The board re-reads every minute. Refresh reloads it at once and shows "Refreshing…" until the
  new data is in (a few seconds).
- The CMS calls no Google APIs, so there is no key and no cost. Safety's "Open in Google Maps" is
  a plain link.

Showing data: when the backend has no figure, a screen shows "N/A" or a short "no data" message,
never a made-up 0. The Dashboard's "Drivers online now" and "Zones right now" share one live
drivers call.

## Code

| Path                                               | Holds                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------- |
| `app/(workspace)/<slug>/`                          | One `page.tsx` per menu item. It returns null; `workspace.tsx` draws it |
| `components/cms/navigation.ts`                     | Menu: section names, labels, slugs, icons, descriptions                 |
| `components/cms/workspace.tsx`                     | Picks the screen for the current section; each screen loads on its own  |
| `components/cms/ops-ui.tsx`, `ui.tsx`, `modal.tsx` | Shared pieces: `DashCard`, `KpiRow`, `Skeleton`, `Pager`, the dialog    |
| `features/<area>/components/`                      | One folder per area, one file per screen, tab or panel                  |
| `lib/cms/client.ts`                                | API helpers and formatters                                              |
| `app/globals.css`                                  | All styles                                                              |

Shared across screens:

- **Search** (`components/cms/command-search.tsx`): the Search button or ⌘K / Ctrl+K finds orders,
  drivers and customers across all dates (not just the reporting period) and screen names. Picking
  a record opens it on its screen through `lib/cms/open-record.ts`.
- **Menu counts** (`components/cms/nav-counts.ts`): open SOS (red), orders waiting for a driver,
  new support tickets, and driver applications plus documents to review. Refreshed every minute.
  A zero or a failed call shows no count.
- **Loading**: grey placeholders in the shape of the content. `LoadState` shows them while loading
  and an error with "Try again" if the call fails; pass `inline` inside a card.
- **One call per card**: the Dashboard reads each card on its own, so one failing call only
  affects its own card.

How a screen talks to the API (`@/lib/cms/client`):

- `useApi<T>(paths[])` reads with React Query (key `["cms", paths]`) and returns
  `{data, error, loading}`.
- `useEach<T>(paths[])` reads one record per path; one that fails is skipped.
- `api(path, init)` and `post(path, body)` write.
- `actions.dialog({title, body, fields, submit, submitLabel})` opens a form; `submit` may throw to
  show an error in the dialog. A field can be a text box, a select (`options`) or
  `type: "textarea"`.
- `actions.refresh()` re-reads every CMS query; `actions.notify(text)` shows a message;
  `actions.inspect(title, path)` shows a record.

Backend conventions the screens follow:

- Lists are `{items, next_cursor, total_count, as_of}` with `cursor`, `limit` and `q`.
- Period filters are `from` and `to`, at most 366 days apart.
- Every staff change sends a `reason` (3 to 500 characters) and is audited.
- Edits send the row's `version` (`expected_version` for incidents and claims). A stale version is
  refused, so refresh and try again.
- Errors are `{code, message, details}`; staff see `message`.

## Adding a screen

1. Add the section to `navigation.ts` (label, slug, icon, description).
2. Add `app/(workspace)/<slug>/page.tsx` (copy an existing one).
3. Render it in `workspace.tsx`, imported with `dynamic(...)` like the others, so it is only
   downloaded when opened.
4. Put the screen in `features/<area>/components/`.

## Testing on production

There is no test backend, so:

- Only read real data. Never test a write on real records (refunds, payouts, approvals, settings).
- Never call `/api/v1/dev/otp`, and only approve test accounts we created.
- To check a write, patch `XMLHttpRequest` in the browser so GETs return fake data and writes are
  only recorded (axios uses XHR); reload the page to undo it. In the in-app browser the native
  `<dialog>` does not show in screenshots, so read it from the page instead.

Last checked 28 November 2026 against real data: Safety, Rider incentives, Business rules,
Payouts, Reconciliation, Referrals, the Drivers counts, the Zones dialogs, the Customers panel, the
Live map, the Dashboard zone and list cards, and the Zones drivers-online column. The map pins,
SOS focus and the Safety owner change were checked with fake data.
Writes were checked with fake data only. **Not run for real yet:** "Run payouts now" and fixing a
stuck payout (they move money).

Checked again 13 December 2026 (read only) after a full test of both apps: every screen loads with
no failed calls. Codes shown as words keep abbreviations in capitals (`label()` in `lib/cms/format.ts`:
UPI, SOS, KYC, PAN, PUC, RC…), and make and model are shown once each (`vehicleName()`). Staff with no
name are shown by email or phone in the audit log and staff activity. Dashboard alerts show when they
were last seen.

## Open work

- Document photos read "unavailable" in KYC review: the backend does not return `https://` links
  (BACKEND_TODO B6).
- "Approve assignment" shows only when the backend sends `assignment_id` (BACKEND_TODO B32).
- Approving a document asks no reason code; the CMS sends `VERIFIED` because the backend requires
  one. Reject and resubmission still ask for it. A decided card leaves the pending list at once.
