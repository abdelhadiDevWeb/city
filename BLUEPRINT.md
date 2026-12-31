# CITY — Project Blueprint

How the platform is built, who can do what, and how data moves between the roles.
Written from the code as of commit `662d7cd` (2026-11-23).

---

## 1. What CITY is

CITY is a **residential property-management (syndic) platform** for Algeria (amounts in DZD, wilaya/daïra/baladia addresses, Edahabia/CIB payment modes).

It has three parts that share one backend:

| Part | Folder | Stack | Who uses it |
|---|---|---|---|
| **API server** | `server/` | Bun + Express + Mongoose (MongoDB) + Socket.IO, optional Redis | Everyone, indirectly |
| **Web dashboard** | `client/` | Next.js (App Router), React, Tailwind, i18n FR / EN / AR | Super Admin, Admin, Sub-Admin |
| **Mobile app** | `city-app/` | Expo / React Native (expo-router), Socket.IO client, Expo push | Residents |

Deployment: `render.yaml` deploys only the server (Render, Frankfurt, free plan, Redis off). The web client calls the API through a same-origin `/api/*` rewrite (`client/next.config.ts`), so cookies stay first-party.

```mermaid
flowchart LR
  subgraph Web["Web dashboard (Next.js)"]
    SA[Super Admin]
    AD[Admin]
    SUB[Sub-Admin]
  end
  subgraph Mobile["Mobile app (Expo)"]
    RES[Resident]
  end
  Web -- "/api/* rewrite (same origin)" --> API
  Mobile -- "HTTPS + x-mobile-app: true" --> API
  Mobile <-- "Socket.IO: notifications + chat" --> API
  Web <-- "Socket.IO: notifications" --> API
  API[(Express API + Socket.IO)] --> DB[(MongoDB)]
  API -. optional .-> R[(Redis: rate limits + socket adapter)]
  API -- "Expo push" --> EXPO[Expo Push Service] --> Mobile
```

---

## 2. The four roles

There are three account collections, and one email may exist in only one of them (`isLoginEmailTaken` checks all three).

| Role | Collection | Attached to | Created by | Logs in on |
|---|---|---|---|---|
| `super_admin` | `SuperAdmin` | Whole platform | Startup seed (`DEFAULT_SUPER_ADMIN_*` env) or another Super Admin | Web |
| `admin` | `Admin` (role=admin) | **One residence** (`idResidence`) | Super Admin | Web |
| `sub_admin` | `Admin` (role=sub_admin) | **One building** (`idBatiment`), plus its residence | Super Admin, or the residence's Admin | Web |
| `resident` | `User` | One apartment → building → residence | Super Admin, Admin, or Sub-Admin | Mobile |

The database enforces **one admin per residence** and **one sub-admin per building** with unique partial indexes (`server/models/Admin.ts`).

### 2.1 Hierarchy

```mermaid
flowchart TD
  SA[Super Admin<br/>platform owner] -->|creates & sets quotas| R[Residence<br/>maxBatiments, maxResidents]
  SA -->|creates, sells plan to| A[Admin<br/>1 per residence]
  R --> B1[Bâtiment<br/>etages, maxAppartements]
  R --> B2[Bâtiment]
  A -->|creates buildings, sells plan to| S[Sub-Admin<br/>1 per building]
  B1 --- S
  B1 --> AP[Appartement<br/>nom, etage]
  AP -->|idProprietaire| U[Resident User]
```

### 2.2 The subscription gate (core business rule)

Admin and sub-admin accounts are **only active while a paid subscription covers today**. The status is computed on every check, never stored (`server/services/accountStatus.service.ts`):

- **Admin** is active if it has an `AbonnementUser` with `statutPaiement = true` and `debut ≤ now < fin`.
- **Sub-admin** is active if **its residence's admin** is active. The sub-admin's own subscription (sold by the admin) is shown as "à jour / impayé" for tracking but does **not** gate login.
- An inactive account gets `403 "Compte inactif : aucun abonnement payé en cours. Contactez le Super Admin."` at login, at token refresh (which also revokes the session family), and on every admin route through `loadActiveAdmin()`.
- Super Admins and Residents are never gated.

```mermaid
sequenceDiagram
  participant SA as Super Admin
  participant API
  participant A as Admin
  SA->>API: POST /abonnements (plan: nom, prix, duree months, cible=admin)
  SA->>API: POST /admins (role=admin, idResidence)
  A->>API: POST /auth/login
  API-->>A: 403 inactive (no paid subscription)
  SA->>API: POST /abonnements/souscriptions (idAdmin, plan, debut, statutPaiement)
  Note over API: fin = debut + plan.duree months; overlapping periods rejected
  SA->>API: PATCH /abonnements/souscriptions/:id {statutPaiement:true}
  A->>API: POST /auth/login
  API-->>A: 200 + access token (sub-admins of this residence now active too)
```

---

## 3. Permission matrix

**Legend:** ✅ allowed · 🔒 allowed, limited to own scope · ❌ forbidden. "Own residence" = `admin.idResidence`; "own building" = `admin.idBatiment`.

| Module / action | Super Admin | Admin | Sub-Admin | Resident |
|---|---|---|---|---|
| **Super Admins** list/create/update/delete (`/super-admins`) | ✅ (cannot delete self or the last one) | ❌ | ❌ | ❌ |
| **Platform stats** (`/stats`) | ✅ | ❌ | ❌ | ❌ |
| **Residences**: list, create, delete (cascade) | ✅ | ❌ | ❌ | ❌ |
| Residence details | ✅ any | 🔒 own | ❌ | ❌ |
| Residence edit name/location | ✅ (+ quotas) | ⚠️ any residence (see §8) | ❌ | ❌ |
| **Buildings** create | ✅ (no quota) | 🔒 own residence, quota `maxBatiments` | ❌ | ❌ |
| Buildings update/delete | ✅ | 🔒 own residence (⚠️ see §8) | ❌ | ❌ |
| **Admin accounts** (`/admins`) | ✅ create admin or sub-admin | 🔒 create/edit/delete sub-admins of own residence only | ❌ | ❌ |
| **Plans** (`/abonnements`) list | ✅ | ✅ | ❌ | ❌ |
| Plans create/update/delete | ✅ | ❌ | ❌ | ❌ |
| Subscriptions of admins | ✅ | ❌ | ❌ | ❌ |
| Subscriptions of sub-admins (assign, mark paid, delete, KPIs) | ✅ all | 🔒 own residence's sub-admins | ❌ | ❌ |
| **Residents** list/create/update/delete | ✅ all (optional `?idResidence`) | 🔒 own residence | 🔒 own building | ❌ |
| **Finances** (charges, payments, expenses, invoices, generate) | ✅ any residence (`?idResidence`, defaults to newest) | 🔒 own residence | 🔒 charges: own building; expenses/invoices: whole residence | ❌ |
| **Maintenance** incidents | ❌ | 🔒 own residence | 🔒 whole residence | ❌ |
| **Personnel & tasks** | ✅ any residence | 🔒 own residence | 🔒 whole residence | ❌ |
| **Announcements & alerts** read | ❌ | 🔒 | 🔒 | 🔒 own residence (mobile) |
| Announcements & alerts write/resend | ❌ | 🔒 | 🔒 | ❌ |
| **Documents & contracts** | ❌ | 🔒 | 🔒 | ❌ |
| **Configuration** (charge types, incident types, payment modes) | ❌ | 🔒 | 🔒 | ❌ |
| **Mon espace** (`/mon-espace`) | ❌ | 🔒 all buildings of residence | 🔒 own building only | ❌ |
| **Push token** register/unregister | – | – | – | ✅ |

The web sidebar mirrors this (`client/app/dashboard/nav.ts`): Super Admin gets the platform menu, Admin and Sub-Admin share the "manager" menu. The comment says it plainly: the UI gate is cosmetic, the API enforces the real rules.

| Super Admin menu | Manager (Admin / Sub-Admin) menu |
|---|---|
| Tableau de bord (platform overview) | Tableau de bord (Mon Espace) |
| Résidences & Bâtiments | Bâtiments & Sous-Admins |
| Résidents & Propriétaires | Résidents & Propriétaires |
| Personnel & Tâches | Finances & Charges |
| Statistiques | Maintenance & Pannes |
| Gestion Abonnements | Personnel & Tâches |
| Rapports & Exports | Annonces & Alertes |
| Mon profil | Documents & Contrats |
| | Rapports & Exports |
| | Configuration & Types |

---

## 4. Authentication and security

### 4.1 Login and session flow

```mermaid
sequenceDiagram
  participant B as Browser (Next.js)
  participant API
  B->>API: GET /api/auth/csrf
  API-->>B: signed session cookie (city.sid) + csrf cookie + csrfToken
  B->>API: POST /api/auth/login {email,password} + x-csrf-token
  Note over API: find account across SuperAdmin → Admin → User<br/>argon2id verify; 5 failures = 15 min lock<br/>dummy hash for unknown emails (no enumeration)<br/>then subscription check for Admin
  API-->>B: accessToken (JSON, kept in memory only)<br/>refresh cookie (httpOnly, path /api/auth)<br/>auth-hint cookie (for Next proxy redirect)
  B->>API: any /api/* with Authorization: Bearer
  B->>API: POST /api/auth/refresh (cookie)
  Note over API: rotate refresh token; reuse of an old token revokes the whole family
```

| Piece | Detail |
|---|---|
| Access token | JWT HS256 with `sub`, `roles`, `idResidence`, plus issuer/audience/jti; short TTL, held in JS memory only (`client/lib/api.ts`) |
| Refresh token | Opaque random string, stored as SHA-256 in `RefreshToken`, rotated on every refresh, grouped by `family`, TTL index cleans expired ones |
| CSRF | Signed double-submit cookie (`csrf-csrf`). **Skipped entirely when the request sends `x-mobile-app: true`** |
| Ending access | `services/revocation.service.ts`: deleting an account, or changing or resetting its password, stops its access tokens and closes its sockets at once |
| Two-step sign-in | Optional, Super Admin: TOTP code or one-time backup code (`/api/auth/deux-etapes/*`, `services/deuxEtapes.service.ts`) |
| Hardening | helmet, CORS allow-list (localhost/LAN allowed in dev), hpp, express-mongo-sanitize, 64 KB body limit, 120 req/min global, 10 req/min on auth, no compression on `/api/auth` (BREACH) |
| Web route guard | `client/proxy.ts` redirects to `/login` if the auth-hint cookie is absent; `SessionGate` then calls `/api/me` before rendering anything |
| Mobile | Logs in with `x-mobile-app: true`, keeps the access token in a ref, no refresh flow |

### 4.2 Bootstrapping

On every start the server builds indexes, then `ensureDefaultAccounts()` creates a Super Admin (and optionally a default admin / sub-admin) from `DEFAULT_*` env vars **only if none exists**.

---

## 5. Data model

```mermaid
erDiagram
  Residence ||--o{ Batiment : has
  Residence ||--o| Admin : "1 admin"
  Batiment ||--o| Admin : "1 sub_admin"
  Batiment ||--o{ Appartement : has
  Appartement |o--o| User : "idProprietaire"
  Residence ||--o{ User : residents
  Abonnement ||--o{ AbonnementUser : "plan → subscription"
  Admin ||--o{ AbonnementUser : subscribes
  Residence ||--o{ Charge : "co-ownership dues"
  Residence ||--o{ Depense : "expenses + invoices"
  Residence ||--o{ Incident : "incidents + equipment"
  Residence ||--o{ Personnel : staff
  Residence ||--o{ Tache : tasks
  Residence ||--o{ Annonce : "announcements + alerts"
  Residence ||--o{ DocumentSyndic : "documents + contracts"
  Residence ||--|| ConfigResidence : settings
```

| Model | Key fields | Notes |
|---|---|---|
| `Residence` | nom, localisation, maxBatiments (5), maxResidents (100) | Quotas only editable by Super Admin |
| `Batiment` | nom, etages, maxAppartements (50) | Name unique per residence (case/accent-insensitive) |
| `Appartement` | idBatiment, nom, etage, idProprietaire | Created on the fly when a resident is added |
| `User` (resident) | identity, idResidence/idBatiment/idAppartement, pushTokens | |
| `Admin` | identity, wilaya/daira/baladia, role, idResidence, idBatiment | |
| `Abonnement` (plan) | nom, prix, duree (months), cible admin/sub_admin | |
| `AbonnementUser` (subscription) | idAdmin, plan, debut, fin, statutPaiement, mode, montant | Drives account activation |
| `Charge` | logement, resident, telephone (text copies), moisImpayes, totalDu, statut impaye/paye, payment info | Holds both dues and recorded payments |
| `Depense` | typeDepense depense/facture, categorie, fournisseur, montant, statut | |
| `Incident` | titre, lieu, priorite, statut Nouveau→Planifié/En cours→Résolu, isPanneEquipement, cout | Also holds equipment breakdowns |
| `Personnel` / `Tache` | staff (poste, horaire, statut) / tasks (assigneA as text, echeance, urgente) | |
| `Annonce` | titre, contenu, audience, canaux, epinglee, isAlerte, niveauAlerte | Alerts are announcements with `isAlerte=true` |
| `DocumentSyndic` | typeDoc contrat/document, prestataire, debut/fin, montantAnnuel | Metadata only, no file storage |
| `ConfigResidence` | typesCharges, typesIncidents, modesPaiement, automatisation (chargesAuto, jourCharges, rappelAuto, rappelJours, comptesVisibles) | Auto-created on first read with 4 Algerian payment modes |

Many dates on operational models are stored as **French-formatted strings** (`toLocaleDateString("fr-FR")`), not `Date`.

---

## 6. End-to-end workflows

### 6.1 Onboarding a new residence (Super Admin → Admin → Sub-Admin → Residents)

```mermaid
flowchart TD
  A1["1. Super Admin creates Residence<br/>(nom, localisation, quotas)"] --> A2["2. Super Admin creates Admin<br/>role=admin, idResidence"]
  A2 --> A3["3. Super Admin creates a plan<br/>and a paid subscription for the Admin"]
  A3 --> A4["4. Admin logs in → Mon Espace"]
  A4 --> A5["5. Admin adds buildings<br/>(up to maxBatiments)"]
  A5 --> A6["6. Admin creates a Sub-Admin per building<br/>(optional: sells a sub_admin plan)"]
  A6 --> A7["7. Admin / Sub-Admin add residents<br/>building + floor + flat name"]
  A7 --> A8["Flat is found or created (≤ maxAppartements),<br/>claimed atomically, resident gets a temporary password"]
  A8 --> A9["8. Resident logs in on mobile"]
```

Resident creation rules (`server/services/resident.service.ts`):

1. The building must be in the actor's scope (residence for admin, building for sub-admin).
2. Floor must be between 0 and `batiment.etages`.
3. The residence's resident count must be under `maxResidents`.
4. Email must be unused across all account types.
5. The flat is reused if it exists and is free on the same floor, otherwise created if under `maxAppartements`.
6. Password = the one provided, or the default **`City@2026`**, returned in the response as `temporaryPassword`.

### 6.2 Monthly dues and payments (Finances)

```mermaid
flowchart LR
  G["POST /finances/generer<br/>(Admin: all buildings · Sub-Admin: own building)"] --> C["One Charge per flat<br/>statut=impaye, totalDu=3500, moisImpayes=1"]
  C --> E["POST /finances/encaisser/:id<br/>mode, reference"]
  E --> P["Charge → paye<br/>datePaiement, encaissePar = actor name"]
  C --> R["POST /finances/reglements<br/>one amount, oldest month first"]
  R --> P
  R --> A["Part payment: own paye row (idChargeSource)<br/>the debt keeps the rest (totalDu, dejaPaye)"]
  M["POST /finances/paiements<br/>(money that is not for a debt)"] --> P
  C --> V["Residence view shows per-flat<br/>paye / impaye / aucun"]
```

- Automatic charges and reminders: `automatisation.service.ts` runs at startup and every 30 minutes, acts only between 9h and 20h (Algiers), for residences whose admin has a paid subscription. Charges once per month (`dernierePeriodeAuto`), one reminder per bill (`Charge.rappelLe`). Off by default.
- `GET /me/comptes` gives a resident the month's income and paid expenses by category, only if `comptesVisibles` is on.
- Expenses and supplier invoices are both `Depense` rows; an invoice is paid with `POST /finances/factures/:id/payer`.
- The dashboard reads one payload: `impayes`, `paiements`, `depenses`, `factures`.

### 6.3 Announcements, alerts and notifications

```mermaid
sequenceDiagram
  participant M as Admin / Sub-Admin (web)
  participant API
  participant S as Socket.IO room residence:{id}
  participant X as Expo push
  participant R as Resident (mobile)
  M->>API: POST /annonces or /annonces/alertes
  API->>API: save Annonce
  API->>S: emit new_notification
  S-->>R: in-app banner + notification list (app open)
  API->>X: push to every resident pushToken of the residence
  X-->>R: lock-screen notification (app closed)
  R->>API: GET /annonces (at login) → feed + notification list
```

- `POST /annonces/:id/renvoyer` re-broadcasts with a "[Rappel]" prefix.
- Creating a **maintenance incident** fires the same two channels. Priority Haute is sent as a critical alert.

### 6.4 Maintenance

`Incident` moves through **Nouveau → Planifié / En cours → Résolu**. The view splits incidents into active incidents, equipment breakdowns (`isPanneEquipement`), and history (Résolu, with cost and closing date). Incident types and their service providers live in Configuration.

### 6.5 Personnel and tasks

Staff have a status (En service / Repos / Congé). Tasks move **À faire → En cours → Terminée** and can be marked urgent. Assignment is by name (free text), not a link to a staff record.

### 6.6 Resident mobile app

| Tab / screen | What it does | Backed by the server? |
|---|---|---|
| Login | Real `/api/auth/login`, then joins socket rooms, registers push token, loads announcements | ✅ |
| Home feed | Announcements from the syndic, plus resident posts, likes and comments | Announcements ✅ · posts/likes/comments ❌ local state only |
| Chat | Building group, residence, private DMs over Socket.IO `send_message` | Live relay only, nothing stored, history lost on restart |
| Notifications | Announcements, alerts, maintenance pushes; in-app banner | ✅ |
| Payments | Resident's dues and subscription | ❌ mock data (`city-app/src/data/mock.ts`) |
| Profile / edit / password | Edit profile, change password | ❌ simulated (`wait(600)`), not saved |

### 6.7 Web dashboard pages: real vs. placeholder

| Page | Data source |
|---|---|
| Overview, Résidences, Bâtiments, Résidents, Abonnements, Statistiques, Finances, Maintenance, Personnel, Annonces, Documents, Configuration, Mon Espace | ✅ real API |
| Rapports & Exports | ❌ builds placeholder CSV/PDF files in the browser without real data |

---

## 7. API reference (all under `/api`)

| Prefix | Methods | Roles |
|---|---|---|
| `/health` | GET | public |
| `/auth` | GET csrf · POST login, refresh, logout, logout-all | public / authenticated |
| `/me` | GET · GET charges, incidents, comptes · POST incidents (with a photo) | any authenticated · resident |
| `/super-admins` | GET, POST, PUT/:id, DELETE/:id | super_admin |
| `/stats` | GET | super_admin |
| `/residences` | GET, POST, DELETE/:id (SA) · GET/:id, PUT/:id, POST/:id/batiments, PUT/DELETE/:id/batiments/:bid (SA, admin) | |
| `/admins` | POST, PUT/:id, DELETE/:id | super_admin, admin |
| `/abonnements` | GET (SA, admin) · POST/PUT/DELETE plans (SA) · GET /admins (SA) · GET /sous-admins, /sous-admins/kpis, POST/PATCH/DELETE /souscriptions (SA, admin) | |
| `/residents` | GET, POST, POST import (20 lines at most per call), PUT/:id, DELETE/:id | super_admin, admin, sub_admin |
| `/finances` | GET (totals, debts, latest 6 payments) · GET paiements (one page: `page`, `limite`, `recherche`, `mode`, `debut`, `fin`) · POST encaisser/:id, paiements, depenses, factures/:id/payer, generer · PUT/DELETE depenses/:id, charges/:id | super_admin, admin, sub_admin |
| `/maintenance` | GET · POST incidents · PATCH incidents/:id/statut · PUT/DELETE incidents/:id | admin, sub_admin |
| `/personnel` | GET, POST, PUT/DELETE/:id · POST taches, PATCH taches/:id/statut, PUT/DELETE taches/:id | super_admin, admin, sub_admin |
| `/annonces` | GET (+resident) · POST, POST alertes, PUT alertes/:id, PUT/:id, DELETE/:id, POST/:id/renvoyer | admin, sub_admin |
| `/documents` | GET, POST, PUT/:id, DELETE/:id | admin, sub_admin |
| `/configuration` | GET · PUT automatisation (admin only) · POST/PATCH toggle/PUT/DELETE for charges, incidents, paiements | admin, sub_admin |
| `/mon-espace` | GET | admin, sub_admin |
| `/notifications` (alias `/notification`) | POST/DELETE push-token | authenticated |

Socket.IO events: client → `authenticate`, `join_residence`, `join_batiment`, `join_user`, `leave_residence`, `send_message`; server → `connected`, `new_notification`, `new_chat_message`.

---

## 8. Gaps and risks found while reading

These are observations from reading the code; none were tested against a running server.

### Security / authorization

1. **Admin can delete another residence's building.** `updateBatiment` / `removeBatiment` check that `:id` is the admin's residence but never check that `:batimentId` belongs to it (`server/controllers/residence.controller.ts`). Delete cascades to that building's flats, residents and charges.
2. **Admin can rename any residence.** `PUT /residences/:id` has no ownership check for admins (`residence.controller.ts` `update`).
3. **Socket rooms are open.** Any connected client can `join_residence` / `join_batiment` / `join_user` with any id and receive that room's notifications or private messages; `send_message` sends to any room without checking membership (`server/socket/index.ts`). In dev, unauthenticated sockets are allowed.
4. **CSRF bypass by header.** Any request carrying `x-mobile-app: true` skips CSRF (`server/middleware/csrf.ts`). CORS reduces the risk in browsers, but the cookie-authenticated routes (`/auth/refresh`, `/auth/logout`) lose their CSRF protection for any origin CORS accepts.
5. **Default resident password `City@2026`**, returned in the API response, with no forced change on first login (and mobile password change is not implemented).
6. **Sub-admin scope is wider than their building** for maintenance, announcements, documents, configuration, personnel and expenses: they act on the whole residence.

### Data integrity

7. `RefreshToken.deleteMany({ userId })` in residence/building/resident deletion uses a field that doesn't exist (the field is `accountId`), so sessions of deleted residents are not cleaned up. They still fail at refresh because the account is gone.
8. `genererCharges` uses a **hard-coded 3500 DZD**, ignores `ConfigResidence.typesCharges`, and creates **duplicates** if run twice for the same month. Flats without an owner get the placeholder phone `0550123456`.
9. Charges link residents by copied **name and phone strings**; deleting a resident deletes charges by name match, which can hit another resident with the same first name in that residence.
10. Super Admin finance/personnel calls without `?idResidence` silently use **the newest residence**.
11. Deleting a plan deletes all its subscriptions, which can deactivate admins immediately.
12. The access token never includes `idBatiment` (`accessTokenFor` doesn't pass it), so the building socket room is joined only by the mobile app's explicit `join_batiment`.

### Product completeness

13. Mobile payments, posts/likes/comments, profile edit and password change are mock/local only.
14. Chat is not persisted.
15. Rapports on the web is a front-end mock-up with no backend.
16. Documents store metadata only; there is no file upload or storage.
17. A resident can log in on the web dashboard (same login endpoint); they get the manager menu and most pages return 403. Nothing blocks residents at web login.
18. The mobile app has no token refresh, so the session dies when the access token expires.
