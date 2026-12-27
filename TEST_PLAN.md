# CITY — End-to-End Test Plan (real browser)

Every workflow is tested by clicking through the real web dashboard and the real mobile app (Expo web build) in Chrome, against the real server. The phases run in the order the business works, because each one depends on data the previous one created.

Each step lists the action and the **expected result**. A step passes only when the expected result is seen on screen (and, where noted, in the other role's screen).

> Last full run: 24 December 2026, results in [TEST_RESULTS.md](TEST_RESULTS.md). It also covered four things missing below: every page at 375 px wide, every page with the server switched off, every page in Arabic and English, and moving a resident to another flat.

---

## 0. Setup

| Item | How |
|---|---|
| Database | Throwaway `city_fulltest` on the local MongoDB, dropped at the end. Your dev database is not touched. |
| Server | `server/` on port 4000, `NODE_ENV=development`, a seeded test Super Admin. |
| Web dashboard | `client/` production build (`next build` + `next start`) on port 3100 (proxies `/api` to the server). |
| Mobile app | `city-app/` as an Expo **web** build on port 8081, `EXPO_PUBLIC_API_URL=http://localhost:4000`. |
| Separate sessions | Logins are stored per address, so each role gets its own address: Super Admin on `localhost:3100`, Admin on `127.0.0.1:3100`, Sub-Admin on `sub.localhost:3100` (add it to `CORS_ORIGINS` for the test). Two residents: `localhost:8081` and `127.0.0.1:8081`. This lets several roles stay signed in at once and watch each other's changes live. |
| Test accounts | Created during the run. One-time passwords are copied from the "Compte créé" dialog and never written into files. |
| Evidence | A GIF recording for each phase, plus a PASS/FAIL table in `TEST_RESULTS.md`. |

**Not testable in a browser:** lock-screen push notifications, which need a real phone build. In-app real-time notifications are tested instead.

---

## Phase 1: Super Admin builds the platform

1. Log in as the Super Admin. → Platform overview with stats.
2. Wrong password 5 times on a throwaway email. → Generic error each time, then locked for 15 minutes (no hint whether the email exists).
3. **Résidences & Bâtiments** → create "Résidence Les Oliviers" (max 2 buildings, 4 residents). → Appears in the list, 0 buildings.
4. Create a second residence, "Résidence Témoin" (used for cross-residence checks).
5. **Gestion Abonnements** → create plan "Annuel Admin" (120 000 DZD, 12 months, target admin) and "Annuel Sous-Admin" (target sub_admin).
6. Create the **Admin** for Les Oliviers, leaving the password empty. → "Compte créé" dialog shows a one-time password once.
7. Try to log in as that admin (Admin tab). → Refused: "Compte inactif : aucun abonnement payé".
8. Assign the "Annuel Admin" subscription starting today, unpaid. → The admin is still refused.
9. Mark it **paid**. → The admin can now log in.
10. Try to delete the "Annuel Admin" plan. → Refused (in use).
11. Create the Admin for Résidence Témoin plus a paid subscription.
12. **Statistiques** → totals reflect 2 residences, 2 admins, 2 subscriptions.

## Phase 2: Admin first login and residence setup

1. Admin logs in with the one-time password. → "Choisissez votre mot de passe" screen; nothing else reachable.
2. A weak password ("abcdefgh") is refused; a mismatched confirmation is refused; a valid one opens the dashboard.
3. **Mon Espace** shows Les Oliviers, its subscription and days left.
4. **Bâtiments & Sous-Admins** → create building "A" (4 floors, max 3 flats) and "B".
5. Try to create a third building. → Quota error (limit 2 set by the Super Admin).
6. Create a Sub-Admin for building A (empty password). → One-time password shown.
7. Give the Sub-Admin the "Annuel Sous-Admin" subscription (paid) and check the sub-admin KPIs.
8. **Configuration & Types** → add charge types "Entretien" 2 500 DZD (all flats) and "Ascenseur" 1 000 DZD (applies to "A"); add an incident type; check the 4 default payment modes.
9. Edit the residence name. → Saved. (Changing quotas is not offered to the admin.)

## Phase 3: Residents

1. Admin → **Résidents** → add Resident 1 (building A, floor 1, flat A1, empty password). → One-time password shown once.
2. Add Resident 2 (A, floor 2, A2) and Resident 3 (B, ground floor, B1).
3. Add a resident with the same email → refused; flat A1 again → refused (already has an owner); floor 9 in A → refused.
4. Fill the residence to its 4-resident quota, then add a 5th → refused with a quota message.
5. Reset Resident 3's password → new one-time password; their old one no longer works.

## Phase 4: Sub-Admin: what they can and can't do

1. Sub-Admin first login → forced password change → dashboard.
2. **Résidents** → sees only building A's residents; adding someone in B is refused.
3. Documents, Configuration, Personnel → "Consultation seule" notice, no create buttons.
4. **Annonces** → publish "Coupure d'eau bâtiment A". → Tagged building A.
5. Create an **alerte** (critical level) for building A.
6. **Maintenance** → create an incident. → Filed under building A.
7. No "Journal d'activité" in the menu; opening its address directly → "Accès non autorisé".

## Phase 5: Mobile app, Resident 1 (building A)

1. Open the app and log in with the one-time password. → Forced password change screen → home feed.
2. Feed shows the Sub-Admin's building-A announcement and alert; the notifications bell has unread items.
3. Close and reopen the tab. → Still signed in (session restored).
4. **Publish a post** (text) and **an event** (title, date, place). → Appears at the top.
5. Like your own post, comment on it, delete the comment, then delete the post.
6. **Profile** → edit phone and email → saved. Name and flat are read-only.
7. Change password from the profile → works; log out and log back in with the new password.
8. **Signaler un problème** → report "Fuite" (urgent). → Appears in "Mes signalements" as "Reçu".
9. **Paiements** → empty state for now (no charges yet).
10. Staff login attempt in the mobile app (the Admin's email) → refused: "réservée aux résidents".

## Phase 6: Real-time between roles

With Resident 1 (`localhost:8081`), Resident 2 (`127.0.0.1:8081`), the Admin and the Sub-Admin all open side by side:

1. Admin publishes a residence-wide announcement. → Both residents see a banner and a new notification immediately, without refreshing.
2. Sub-Admin publishes a building-A announcement. → Residents 1 and 2 (building A) get it; Resident 3 (building B, logged in afterwards) does not see it.
3. **Chat**: Resident 1 writes in the building-A group. → Resident 2 receives it live; after a reload the history is still there.
4. Private message from Resident 1 to Resident 2. → Only Resident 2 receives it.
5. Resident 2 likes Resident 1's new post. → The count updates on Resident 1's screen.
6. Admin deletes an inappropriate post in "Annonces & Alertes", tab "Publications des résidents". → It disappears for the residents.

## Phase 7: Maintenance loop

1. Admin (or Sub-Admin) sees Resident 1's "Fuite" report marked as coming from a resident, building A.
2. Change its status to "Planifié", then "En cours", then "Résolu". → Each change shows in the resident's "Mes signalements".
3. Resolved incident moves to the history with its cost and closing date.
4. Sub-Admin tries to edit an incident from building B. → Refused.

## Phase 8: Billing and payments

1. Admin → **Finances** → generate charges for the current month. → Résultat: 3 created (A1 = 3 500, A2 = 3 500, B1 = 2 500), flats without an owner skipped.
2. Generate the same month again. → 0 created, 3 already existing (no double billing).
3. Resident 1's **Paiements** shows 3 500 DZD to pay with its breakdown; the profile shows "Reste à payer".
4. Admin cashes Resident 1's charge (Carte CIB). → Resident 1 sees it paid after pull-to-refresh, can share the receipt; cashing it again is refused.
5. Sub-Admin's finances show building A only.
6. Admin adds an expense and a supplier invoice, pays the invoice; the "Bilan par catégorie" tab shows the real totals.
7. A negative amount in the payment form is refused.

## Phase 9: Documents, Staff, Reports, Activity log

1. **Documents**: add a contract ending in 30 days → "Expire bientôt"; attach a PDF → download returns the same file; attaching a renamed `.exe` as `.pdf` is refused.
2. **Personnel**: add a staff member, create a task assigned to them, change its status; the Sub-Admin can move the task status forward.
3. **Rapports**: download each CSV (opens in Excel with accents intact) and open "Imprimer / PDF".
4. **Journal d'activité**: shows the cashing, resident creations, password resets, deletions; the Admin sees only their residence; the Super Admin sees everything.

## Phase 10: Cross-residence isolation and the Super Admin view

1. Témoin's admin logs in: sees none of Les Oliviers' residents, finances or documents.
2. Super Admin → **Personnel / Rapports** with the residence picker: switches between the two residences and sees each one's data.
3. Super Admin edits another Super Admin's password → that account must change it at next login. Changing your own password from the edit form is refused (use "Changer mon mot de passe").

## Phase 11: Subscription expiry and destructive actions

1. Super Admin changes the Admin's subscription so it ends in 10 days → the Admin sees the yellow renewal banner.
2. Mark it unpaid, and confirm in the window → the Admin and Sub-Admin are signed out and refused at login; residents are unaffected.
3. Restore it.
4. Delete building B: the confirmation requires typing "B" → its flat, Resident 3's account and charges are removed; Resident 3 can no longer log in.
5. Delete Résidence Témoin (typed confirmation) → everything under it is gone; Témoin's admin is detached.

## Phase 12: UX checks along the way

At each phase, also check:
- Tables at phone width (375 px) show as cards, and lists longer than 25 rows paginate.
- Loading states, empty states and error messages appear (no blank screens).
- A broken address shows the 404 page.
- Arabic switches the dashboard to right-to-left without layout breaks.

## Cleanup

Stop the three dev servers, drop `city_fulltest`, close the tabs opened for the test, and write `TEST_RESULTS.md` (PASS/FAIL per step, with the bugs found and fixed).

---

## Known gaps (to be decided before running)

- **Residents posting images:** not built yet. The photo picker is hidden because the server has no image upload for posts. It can be built first (upload endpoint plus app changes), or Phase 5 can skip it.
- **Sub-Admins posting in the mobile app:** the mobile app is residents-only by design. Sub-admins and admins publish announcements and alerts from the web dashboard, and these appear in the residents' app feed and notifications (Phases 4 and 6). If you want staff to post *inside* the mobile app, that's a new feature.
