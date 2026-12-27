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

## Live test (27 December 2026)

Done with real clicks on the live website, version `5a1aa60`, inside two made-up test residences. No real data was changed.

**PASS** = the expected result was seen. **HERE** = tested on this computer only, with the same code and a throwaway database.

| Part | Result |
|---|---|
| Before signing in | PASS. 106 private addresses refuse visitors, private pages lead to the sign-in, unknown page gives a 404, foreign websites refused |
| Super Admin | PASS. All pages, residences, buildings and their limits, admins, plans, subscriptions, statistics, log, exports, printing |
| Setup by the Admin | PASS. Buildings, sub-admin, charge and incident types, payment modes, automatic charges settings |
| Residents | PASS. Add, edit, search, import, delete, new password; duplicate email, ID number or flat refused; limit respected |
| Money | PASS. Monthly charges without doubles, part and full payments, receipt, letters, expenses, invoices. Same totals on Finances, Bilan and Reports |
| Daily work | PASS. Incidents, breakdowns, tasks, staff, contracts, documents (fake PDF refused, same file downloaded), announcements, alerts, log |
| Separation of residences | PASS. The Admin of A sees nothing of B, even with B's direct addresses |
| Resident app | PASS in a web copy connected to the live server. Payments, reports with photo, posts, group and private messages, profile, live alerts, Arabic |
| Sub-admin | HERE, PASS. Only their building, read-only pages without edit buttons, forbidden pages refused. The live sign-in was not completed |
| Display for the Admin | PASS in French, English and Arabic on computer, French and Arabic at phone width |
| Display for the Super Admin | PASS in the three languages on computer; phone width HERE, in French |
| Display for the Sub-admin | HERE, PASS in the three languages on computer; phone width in Arabic |
| Unpaid subscription | PASS. The Admin is blocked at once and gets back in after payment. Residents keep their app |
| Too many wrong passwords | PASS. The account was locked |
| Deleting a building | PASS. Its residents go with it, the other building keeps its own. The exact name must be typed |
| Admin whose residence was deleted | PASS. Keeps the account and subscription, and can be given another residence |
| Signing out | PASS. Old pages lead to the sign-in and the server refuses access |
| Cleanup | PASS. All test data deleted; the totals are the same as before the test. Only the activity log lines remain |

### Bugs found and fixed (online since version `57a0350`)

| Bug | Checked after the fix |
|---|---|
| A reload or lost connection at the wrong moment could sign a person out | 3 new automatic tests |
| After "sign out everywhere", an open dashboard page stayed there with errors | On screen: it goes to the sign-in |
| Finances showed zeros and "all up to date" when the server gave no data | On screen |
| In the app, notices about a report disappeared after a reload | On screen |
| The app said "no post" while still loading | On screen |
| New password window said "account created" | On screen |
| An empty report gave an empty file; a blocked print window said "server unreachable" | Not seen on screen |
| Two charge types, incident types or payment modes could have the same name | Automatic script |
| Some messages were not translated; "1 floors"; "1 flats" | Building message and "1 floor" on screen, the rest not |
| Empty cells in the subscriptions file showed `'-`; contracts ending soon were missing from a total | Not seen on screen |
| Small window, log and link details | Not seen on screen |

Checks after the fixes: types PASS, website build PASS, business rules 42 / 42 PASS, server script 1083 / 1085. The 2 others are expected: an old session key now works for 60 more seconds if the new one never arrived, which is what fixes the first bug.

### Improvements made after the test

Tested on a computer with a test database: 1083 of 1085 API checks pass. The other 2 expect the old
sign-in rule, before the 60-second grace. The 42 server tests also pass.

- Ctrl+K finds residences for the Super Admin and opens the chosen one.
- Editing a residence or a building is written in the activity log.
- Closing an incident finishes the tasks created for it from now on. Older tasks have no link and stay as they are.
- The cost of a closed repair becomes an expense, paid or to pay, with the same totals on Home, Finances, Balance and Reports. Incidents closed before this change are not added.
- The server asks the database several things at once instead of one after another.
- The building list is ready when the announcement window opens.
- Default payment modes and activity log lines are shown in French, English and Arabic.

### Not tested live

- The Admin side of the improvements above (closing an incident, repair cost, building list, payment modes): tested on a computer only.
- The sub-admin's own sign-in.
- Creating or deleting a Super Admin, server restart, many users at once, reminders over several days.
- On a phone: camera, locked-screen notifications, "Comment payer ?", delete and sign-out messages. They do not open in the web copy.
- Paper printing.
