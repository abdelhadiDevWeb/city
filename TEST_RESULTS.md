# CITY: test results (24 December 2026)

Everything was tested twice: by a script calling the server as every role, and by real clicks in a browser on the website and the app. The data was made up, in throwaway databases. Nothing was committed or pushed.

**PASS** = the expected result was seen. **FIXED** = it failed, was corrected and tested again.

## Automatic checks (final code)

| Check | Result |
|---|---|
| Server: 114 routes, as every role, allowed and refused calls | **1085 / 1085 PASS** |
| Request limits, on the real settings | 10 / 10 PASS |
| Business rules (`bun test`) | 39 / 39 PASS |
| Website and app calls all match a server route | 99 / 99 PASS |
| Type-checks: server, website, app | PASS |
| Website production build | PASS |
| Website lint | 150 remarks (19 errors), mostly React style. Not fixed |
| App lint | 1 error, `notifications.ts:38`, probably a false alarm |
| `bun run test:realtime` | **FAIL 4 / 12**: this old script does not send the login the server now requires. The live features themselves were tested and work |

## Real use in the browser

| Phase | Result | Main things checked |
|---|---|---|
| Platform (Super Admin) | PASS, FIXED | Login, 5 wrong passwords then lock, residences, quotas, plans, admins, unpaid access refused, second Super Admin, search |
| Residence setup | PASS, FIXED | Forced password change, buildings, sub-admin, charge / incident / payment types |
| Residents | PASS, FIXED | Add, edit, move flat, search, delete; duplicates and full quota refused |
| Sub-admin limits | PASS, FIXED | Sees and exports only their own building |
| Mobile app | PASS, FIXED | Session kept, posts, photo, event, likes, comments, profile, password, notifications, incidents |
| Live updates | PASS, FIXED | Announcements, alerts, chats, reconnection after a cut |
| Maintenance | PASS, FIXED | Report, assign, repair, history, costs, staff, tasks |
| Money | PASS, FIXED | Charges, payments, receipts, expenses, invoices, budget; same totals everywhere |
| Documents, reports, log | PASS, FIXED | Expiry, upload / download, fake and too-large files refused, CSV exports |
| Isolation and endings | PASS | A second residence sees nothing of the first; unpaid staff blocked; deletions leave nothing behind |
| Languages | PASS, FIXED | Every page and tab in Arabic (right to left) and English, for admin and Super Admin; Arabic for sub-admin |
| Phone width (375 px) | PASS, FIXED | Admin and Super Admin pages, and the app in dark and light |
| Server switched off | PASS, FIXED | Every page explains the problem and recovers |

## Bugs found and fixed

### Serious
| Bug | Where |
|---|---|
| Changing a resident's flat, floor, building or national ID was ignored, while the site said "updated" | `resident.service.ts`, `resident.routes.ts` |
| Two people recording the same payment could count it twice | `finances.service.ts` |
| When loading failed, the manager's dashboard showed "account not linked to a residence" or a false 0 DZD; the Super Admin's loaded forever | `MonEspace.tsx`, `SuperAdminOverview.tsx` |
| Platform income used the plan price instead of the money received | `stats.service.ts` |
| An expired admin could still manage sub-admins; a deleted Super Admin kept access for a while | `admin.service.ts`, `auth.ts` |
| Sessions were lost during a short server outage | `api.ts` (website and app) |
| Live updates stopped after an expired session | `socket.ts`, `app-state.tsx` |
| Resending or deleting an alert did not work | `annonces-api.ts` |

### Medium
- Residents with the same name were mixed up in debts and the dashboard (now matched by account).
- Editing an invoice did not save its "Service"; late invoices were not marked overdue.
- A contract could end before it started; expired contracts counted in the budget; "Add document" had no file box.
- Receipts could share the same number; letters did not show the full debt.
- Photos and messages stayed after a building or residence was deleted.
- Refused deletions said nothing for documents, buildings, sub-admins and Super Admins.
- On phones, the website's top bar cut off the bell and profile menu, action buttons ran off the screen, and the Super Admin dashboard was too wide.
- The app rounded amounts (6 600,5 shown as 6 601) and showed neighbours as online when they were not.
- About 400 texts were not translated, including "Invalid email or password" and the 404 page.

### Small
Cents in amounts, commas for French Excel, export by period, print layout, faint grey text in the app, dark language button, search wording, buttons hidden under the emergency button.

## Decided and done (25 December 2026)

| Decision | What changed |
|---|---|
| Neighbours on one Wi-Fi blocked each other | Limits now follow the account: 120 requests a minute each. Without a login, 600 per internet address. Sign-in: 10 tries a minute per address and email, and 60 failures a minute per address. Tested with 30 neighbours on one address |
| Admin stuck after their residence was deleted | "Abonnements" lets the Super Admin give them another residence, or delete the account and free the email. Works for left-over sub-admins too (delete only) |
| No screen for bad posts | New tab "Publications des résidents" in "Annonces & Alertes": read posts, photos and comments, and remove them. It disappears live in the app and is written in the activity log |
| One click on "Paid" cut the access | A window now says who loses access before it happens. Marking as paid still takes one click |
| Manual payments did not reduce the debt (26 December) | "Enregistrer un paiement" now starts with who is paying. The oldest month is paid first, a part payment leaves the rest due, and deleting any payment of a bill makes it due again. "Autre paiement" stays for money that is not for a debt |
| Residents were not told about payments and new charges (26 December) | They now get a notice in the app, and a phone notification, when a payment is recorded (with what is left to pay) or a new monthly charge is sent. Missed notices of the last 30 days are listed when the app opens |
| The app showed the newest unpaid month as "next payment" (26 December) | It now shows the oldest one, which is the month a payment settles first |

## New functions (26 December 2026)

| Function | Checked in the browser |
|---|---|
| Unpaid list: one line per resident | Months opened, part payment of 5 000 left 5 500 due, French, Arabic, phone width |
| Automatic charges, reminders, accounts for residents ("Configuration" > "Automatique") | All off until the admin switches them on. Saved, next date shown. The sending itself was tested through the server |
| Import residents from Excel or CSV | Excel-format file made by a script: 2 created, 3 refused with the reason. Passwords must be downloaded before closing |
| Photo when reporting a problem | Sent from the app, seen by the admin |
| "Où va mon argent ?" in the app | Month totals and categories, previous month, no names |
| PDF receipt in the app | Content checked. Making the PDF on a phone is not tested |
| App in Arabic | Sign-in, home, payments, accounts, notifications, profile, chat, reports. Switch in the profile and on the sign-in page |

## Decisions for you (not changed)

1. **An admin can mark their own sub-admin's subscription as paid.** Is this wanted?
2. Quotas can be set below what already exists, and floors below an occupied one.
3. A national ID of any length is accepted (a real one has 18 digits).
4. The sub-admin of building B is notified about building A.
5. Payment methods in payment forms are a fixed list, not the ones set in Configuration.
6. Repair and invoice due dates are free text; the date of an expense cannot be chosen.
7. The activity log is written only in French.

## Not tested

- Lock-screen notifications, the real camera, iPhone and Android specifics: need a phone build.
- The app's Arabic direction (it restarts once), the PDF receipt and the camera on a real phone.
- A file saved by Excel itself (the test file has the same format).
- The hosted server and thousands of users at once.
- Delete confirmations inside the app: they do not open in the web version (tested through the server).
- Print windows opened from documents and reports; paper output on a real printer.
- The sub-admin pages at phone width (they use the same parts as the admin pages).
- The app's in-app banner wording was corrected but not seen on screen.
