# CITY — Improvement Plan

## Status (2026-11-23)

**Done:** Phases 1–3 and most of Phase 4, plus the UX quick wins.
- **Verified with:**
  - `bun test` in `server/`: 24 unit tests.
  - An end-to-end run of 48 checks against a throwaway local database.
  - Type-checks of the server, web and mobile apps.
  - A web production build.
- **Not done, needs an outside account or a decision:**
  - Online payment: needs a CIB / Edahabia gateway contract.
  - Email/SMS password reset: needs a provider. Staff can already issue one-time passwords from the dashboard.
  - Error tracking: needs a Sentry or similar account.
  - Post photo upload: the mobile photo picker is hidden until an upload endpoint exists.
  - Web dark mode.
  - Mobile Arabic/English translation.
  - Migrating dates stored as French text (2.7): new fields use real dates; old ones are unchanged.
- **Before deploying:**
  - Run `bun run migrate:2026-11` (dry run), then add `--apply`, after a backup.
  - Publish a new mobile build: older app versions can't send chat messages with the new protocol.

Follows [BLUEPRINT.md](BLUEPRINT.md) §8. It starts with the six "fix first" problems, then adds what a second pass over the code turned up.
Effort: **S** = under 1 hour · **M** = half a day · **L** = 1–3 days.

---

## Phase 1 — Security holes (do first, all server-side)

### 1.1 Building routes don't check that the building belongs to the residence · S
**Problem:** `PUT/DELETE /residences/:id/batiments/:batimentId` compares `:id` with the admin's residence but never checks `:batimentId`. An admin can delete another residence's building, and with it the flats, residents and charges.
**Fix:**
- In `residence.service.ts` `updateBatiment` / `deleteBatiment`, take `residenceId` and load with `Batiment.findOne({ _id: batimentId, idResidence: residenceId })`. Return 404 if it doesn't match.
- Apply the same rule to Super Admin calls, so a mismatched URL can never act.

**Files:** `server/services/residence.service.ts`, `server/controllers/residence.controller.ts`

### 1.2 Any admin can rename any residence · S
**Problem:** the `update` controller has no ownership check.
**Fix:** for non-super-admins, call `loadActiveAdmin()`, require `role === "admin"` and `idResidence === req.params.id`, the same pattern as `details`.
**Files:** `server/controllers/residence.controller.ts`

### 1.3 Socket rooms are open to anyone · M
**Problem:** clients can `join_residence` / `join_batiment` / `join_user` with any id. `send_message` posts to any room. Dev mode accepts unauthenticated sockets.
**Fix:**
- Always require a valid token at handshake. Keep the dev exemption only behind an explicit flag.
- Join rooms **only from the verified token / DB record** at `connection` and `authenticate`. Remove `join_*` from the client API, or ignore any id that isn't the user's own.
- Put `idBatiment` in the access token (`accessTokenFor` in `auth.service.ts` doesn't pass it today). Residents and sub-admins then get their building room automatically.
- In `send_message`:
  - Take the residence/building from `socket.data.user`, never from the payload.
  - Check that a DM recipient is in the same residence.
  - Stamp the author from the token, not the client.
  - Cap the message size.
- Update `city-app/src/context/app-state.tsx` and `client/lib/socket.ts`: drop the `join_*` emits and drop the `idBatiment || batiment.nom` fallback (it sends a name, not an id).

**Files:** `server/socket/index.ts`, `server/services/auth.service.ts`, `server/services/token.service.ts`, both clients

### 1.4 CSRF bypass with `x-mobile-app: true` · S
**Problem:** any request carrying that header skips CSRF, including the cookie-authenticated `/auth/refresh` and `/auth/logout`.
**Fix:** skip CSRF only when the request has **no cookies to protect**. That covers bearer-only requests, which is what the mobile app sends. If a refresh/session cookie is present, enforce CSRF whatever the header says. Mobile refresh (see 3.5) should send the refresh token in the body, not a cookie.
**Files:** `server/middleware/csrf.ts`

### 1.5 Default resident password `City@2026` · M
**Fix:**
- Generate a random temporary password per resident (e.g. `generateOpaqueToken(9)`). Show it once to the admin.
- Add `mustChangePassword: true` to `User`. While it is set, login returns a flag, and every route except a new `POST /auth/change-password` returns 403.
- Implement real password change on mobile (today `changePassword` is a `wait(600)` stub), and the same for admins on the web profile page.
- Optional later: send credentials by SMS/email instead of showing them.

**Files:** `server/services/resident.service.ts`, `server/models/User.ts`, `server/routes/auth.routes.ts`, `server/services/auth.service.ts`, `city-app/src/context/app-state.tsx`

### 1.6 Sub-admin scope is wider than their building · M
**Problem:** maintenance, announcements, documents, configuration, personnel and expenses all use the whole residence for sub-admins.
**Decide per module first.** Suggested rules:

| Module | Sub-admin should… |
|---|---|
| Residents, charges | own building only (already done) |
| Maintenance incidents | own building (add `idBatiment` to `Incident`) |
| Announcements | read all; create with audience = own building (add `idBatiment` to `Annonce`, push only to that building) |
| Personnel / tasks, documents, expenses | read-only, or own building |
| Configuration | read-only (residence-level settings belong to the admin) |

**Files:** the matching controllers/services and models

---

## Phase 2 — Correctness of money and data

### 2.1 Rework "generate monthly charges" · M
**Problems:**
- The amount is hard-coded at 3,500 DZD and ignores `ConfigResidence.typesCharges`.
- Running it twice creates duplicates.
- Flats with no owner get a fake phone number.

**Fix:**
- Add `periode: "YYYY-MM"` to `Charge`, with a unique index on `{ idAppartement, periode }`. Generate with upsert so it is idempotent, and return created/skipped counts.
- Amount = sum of the **active** charge types whose `appliqueA` matches. Store the line items on the charge.
- Skip flats without an owner, or flag them, rather than invent data.
- Instead of `moisImpayes` on a single document, compute arrears from the unpaid charges per flat.

### 2.2 Link charges to residents by id, not by name and phone · M
**Problem:** `Charge.resident` and `telephone` are text copies. Deleting a resident deletes charges by first-name match, which can delete another resident's charges.
**Fix:**
- Add `idUser` to `Charge`. Set it at generation and payment time, and run a one-off migration for existing rows.
- Delete or archive by `idUser` / `idAppartement` only.
- Better: **don't delete financial history** when a resident leaves. Unassign the flat and keep the charges.

### 2.3 Wrong field in token cleanup · S
`RefreshToken.deleteMany({ userId })` should be `{ accountId, accountType: "User" }`. The bug appears in 3 places: `residence.service.ts` ×2 and `resident.service.ts`.

### 2.4 Super Admin silently falls back to "newest residence" · S
`finances.controller.ts` and `personnel.controller.ts` pick the most recent residence when `idResidence` is missing. Return 400 instead, and make the web UI always send a selected residence.

### 2.5 Deleting a plan deletes subscriptions · S
This can deactivate admins instantly. Block deletion while subscriptions exist (409), or soft-delete the plan (`archived: true`).

### 2.6 Cascade deletes are not atomic · M
Residence and building deletion run about 12 `deleteMany` calls in parallel, so a failure leaves orphans. Wrap them in a MongoDB transaction (needs a replica set; Atlas has one), or switch to soft-delete (`deletedAt`) and purge later. Ask for a typed confirmation in the UI.

### 2.7 Dates stored as French strings · M
`Incident.signaleLe`, `Depense.date`, `Annonce.date`, `Tache.echeance` and `DocumentSyndic.debut/fin` are `"23/11/2026"` strings. They can't be sorted, filtered by range or reported on. Migrate them to `Date` and format in the UI with the active locale (the app supports FR/EN/AR).

### 2.8 Contract status is never recomputed · S
`DocumentSyndic.statut` (Actif / Expire bientôt / Expiré) is stored. Compute it from `fin` when reading instead.

---

## Phase 3 — Robustness and API quality

### 3.1 Request validation on every write route · M
These routes have **no Joi validation**: annonces, config, documents, finances, maintenance, personnel, notifications. Bodies go straight into services: `montant` can be negative or a string, `statut` is any string until Mongoose rejects it, ids aren't checked. Add schemas for each, reusing `middleware/validate.ts`, with `objectId` checks on every `:id` param.

### 3.2 Real subscription expiry warnings · S
Admins only find out they've expired when they get locked out. Add `fin` and days-left to `/me` and `/mon-espace`, and show a banner from 15 days before expiry. Optionally email the Super Admin.

### 3.3 Audit log · M
Record who did what for money and account actions (encaisser, mark subscription paid, delete resident/building/residence, create admin). Add a new `AuditLog` collection and show it read-only to the Super Admin. `encaissePar` already hints at this need.

### 3.4 Tests · L
There are no automated tests; `test:realtime` is a manual script. Start with integration tests (`bun test` + `mongodb-memory-server`) for the permission matrix:
- Every role against every route.
- Cross-residence attempts (1.1, 1.2).
- The subscription gate.
- Charge generation being idempotent.

Add `bun test` and `typecheck` to CI.

### 3.5 Mobile session handling · M
The mobile app has no refresh flow and its access token lives in memory, so the session dies when the token expires or the app restarts. Add:
- A refresh endpoint variant that takes the refresh token in the body for `x-mobile-app` clients.
- Storage in `expo-secure-store`.
- Automatic retry on 401.

### 3.6 Block residents from the web dashboard · S
In `client/app/login/page.tsx` / `SessionGate`, if the role is `resident`, log out and show "use the mobile app". Add `resident` to the client `Role` type so `primaryRole` doesn't return an unexpected value.

### 3.7 Logging hygiene · S
`console.log` calls print push tokens and residence ids (`notifications.controller.ts`, `socket/index.ts`, `push.service.ts`). Move them to the pino logger and drop tokens from the logs.

### 3.8 Clean up dead push tokens · S
Remove tokens that Expo reports as `DeviceNotRegistered` from `User.pushTokens`. Check whether `push.service.ts` already does this. Cap the number of tokens per user.

---

## Phase 4 — Finish the half-built features

| # | Feature | Today | Needed | Effort |
|---|---|---|---|---|
| 4.1 | **Resident payments (mobile)** | mock data | `GET /me/charges` for the resident's own charges and payment history; later, online payment (CIB/Edahabia gateway) | M (read) / L (online pay) |
| 4.2 | **Resident incident reporting** | residents can't report | `POST /me/incidents` with a photo; incident gets `idUser`; resident sees status updates by push | M |
| 4.3 | **Chat persistence** | live relay only | `Message` collection, history endpoint with pagination, unread counts, moderation (delete) by admin | L |
| 4.4 | **Community feed** (posts, likes, comments) | local state | `Post`/`Comment` models, residence-scoped, admin moderation | L |
| 4.5 | **Profile edit (mobile + web)** | stub | `PUT /me` for phone/email with re-verification | S |
| 4.6 | **Assemblées Générales** | hard-coded in the component | `Assemblee`, `Resolution`, `Vote` models; voting weighted by flat (tantièmes); PV export | L |
| 4.7 | **Rapports & Exports** | placeholder files | server-side CSV/PDF from real finances (balance, unpaid list, expenses by category) | M |
| 4.8 | **Document upload** | metadata only | file storage (S3/R2 or GridFS), signed download URLs, size/type limits | M |
| 4.9 | **Tasks ↔ staff link** | `assigneA` is free text | `idPersonnel` reference, so tasks show on the staff record | S |
| 4.10 | **Password reset** | none | "forgot password" via email/SMS code | M |

---

## Phase 5 — Operations

- **Render free plan sleeps.** The first request after idle is slow, and Socket.IO connections drop. Use a paid instance before real users arrive.
- **Redis is off,** so rate limits are per-instance and in memory. Fine for one instance; turn it on if you scale out.
- **Backups:** confirm Atlas point-in-time backups are on, especially because of the hard cascade deletes.
- **Indexes:** check the hot queries (`Charge {idResidence, statut}`, `Annonce {idResidence, createdAt}`, `User {idResidence, pushTokens}`) once the data grows.
- **Monitoring:** add an error tracker (Sentry or similar) to the server and both apps.

---

## Suggested order

| Sprint | Items | Why |
|---|---|---|
| 1 | 1.1, 1.2, 1.4, 2.3, 2.4, 3.6, 3.7 | All small; closes the cross-residence holes right away |
| 2 | 1.3, 1.5, 3.1 | The remaining security work |
| 3 | 3.4 tests, then 2.1, 2.2, 2.5 | Lock in permissions before touching money logic |
| 4 | 1.6, 2.6, 2.7, 2.8, 3.2, 3.5 | Scope rules and data quality |
| 5+ | Phase 4 by business priority: 4.1 → 4.2 → 4.5 → 4.7 first | Real value for residents |
