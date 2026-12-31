# CITY: what it is and how it works

A simple guide for anyone. No technical knowledge needed.

---

## 1. What is CITY?

CITY helps run apartment residences.

In a residence, someone has to collect the monthly charges, fix what breaks, warn people when the water is cut and keep the contracts. That person is the **syndic** (the residence manager). Usually it is done with paper, phone calls and WhatsApp groups.

CITY puts all of it in one place:

- **A website** for the people who manage the residence.
- **A mobile app** for the people who live there.

Both are connected. When the manager publishes a message on the website, residents see it in the app within seconds.

---

## 2. The main functions

| Function | What it does | Who uses it |
|---|---|---|
| **Residences and buildings** | Create a residence, add its buildings and apartments | Super Admin, Admin |
| **Accounts** | Give each person their own access | Super Admin, Admin, Sub-Admin |
| **Subscriptions** | What an Admin pays to use CITY | Super Admin, Admin |
| **Monthly charges** | Create the bills and record the payments | Admin, Sub-Admin; residents see theirs |
| **Announcements and alerts** | Inform the residents right away | Admin, Sub-Admin; residents receive them |
| **Repairs** | Report a problem and follow it until it is fixed | Admin, Sub-Admin, residents |
| **Posts and chat** | Neighbours share and talk together | Residents |
| **Staff and tasks** | Follow the guards, cleaners and their work | Admin; Sub-Admin updates task progress |
| **Documents and contracts** | Keep files, see when a contract ends | Admin; Sub-Admin can read |
| **Reports** | Download or print the numbers | Super Admin, Admin, Sub-Admin |
| **Activity log** | See who did what, and when | Super Admin, Admin |

Section 5 explains how they work.

---

## 3. Who uses it?

There are four kinds of users. Each one is created by someone above them.

```
Super Admin          owns the CITY platform
   └── Admin         manages one residence
         └── Sub-Admin     looks after one building
               └── Resident      lives in one apartment
```

| Who | In real life | Uses |
|---|---|---|
| **Super Admin** | The owner of the CITY business | Website |
| **Admin** | The syndic of a residence | Website |
| **Sub-Admin** | The person in charge of one building | Website |
| **Resident** | The owner of an apartment | Mobile app |

Each residence has one Admin. Each building has at most one Sub-Admin.

---

## 4. How it all starts

1. The **Super Admin** creates a residence, for example "Les Oliviers", and decides how many buildings and residents it may have.
2. The **Super Admin** creates the account of the residence's **Admin**.
3. The Admin needs a **paid subscription**. Without one, they cannot log in.
4. The **Admin** adds the buildings: A, B, C…
5. The **Admin** creates a **Sub-Admin** for a building, if they want help.
6. The **Admin** or **Sub-Admin** adds the **residents**, each with their building, floor and apartment.
7. Each resident receives an email and a temporary password, and opens the app.

**About passwords:** every new account starts with a temporary password that works for the first login only. The person must then choose their own.

---

## 5. How the main functions work

### Subscriptions

The Super Admin sells a subscription to each Admin. This is how CITY earns money.

- Paid and still valid: the Admin can work.
- Unpaid or expired: the Admin **and their Sub-Admins** are blocked.
- Residents are never blocked.
- The Admin sees a warning 15 days before the end.

The Admin can also record a subscription for each Sub-Admin. That one is only for tracking and does not block anyone.

### Monthly charges

1. The Admin sets the charges once. Some apply to everyone, others to one building only (an elevator, for example).
2. Each month, the Admin chooses the month and clicks one button. CITY creates the bill of every apartment that has an owner.
3. The resident sees the amount in the app.
4. The resident pays the syndic in cash, by card or by bank transfer.
5. The Admin or Sub-Admin marks it as paid, and it shows as paid in the app.

The resident is told at both moments: when a new charge arrives, and when their payment is recorded, with what is left to pay.

A resident can also pay several months at once, or only a part. The Admin picks the resident and types the amount: the oldest month is paid first, and what is left stays due. If a payment was recorded by mistake, deleting it makes the amount due again.

**Example:** cleaning costs 2,500 DZD for everyone, and the elevator costs 1,000 DZD in building A. An apartment in A pays 3,500 DZD. An apartment in B pays 2,500 DZD.

Clicking twice for the same month does not bill people twice.

**Automatic, if the Admin wants it** ("Configuration", then "Automatique"):

- the charges are sent by themselves every month, on the day the Admin chooses;
- a polite reminder is sent once when a charge is still unpaid after some days (10, for example);
- residents can see what the residence received and spent each month, without any names.

These three are off until the Admin switches them on.

### Announcements and alerts

- An **announcement** is normal news: "Parking cleaning on Saturday".
- An **alert** is urgent: "Elevator out of order".

If the Admin publishes, the whole residence receives it. If a Sub-Admin publishes, only their building receives it.

### Repairs

1. A resident reports a problem in the app: "Water leak on the stairs", urgent. They can add a photo.
2. The managers are told right away.
3. They move it forward step by step: **New → Planned → In progress → Solved**.
4. The resident sees each change in the app.

### Posts and chat

- Residents post messages, photos and events. Neighbours can like and comment.
- Each building has its own group chat.
- A resident can also write privately to a neighbour.

### Staff and tasks

The Admin keeps the list of people who work in the residence (guards, cleaners, technicians) and gives them tasks. The Admin or Sub-Admin updates the progress of each task.

### Documents and contracts

The Admin stores contracts and files (PDF, pictures, Word, Excel). CITY shows when a contract will soon expire or has already expired.

### Reports

Payments, unpaid charges, expenses, residents and repairs can be downloaded for Excel, or printed.

### Activity log

Important actions are written down: payments, new accounts, deletions, password resets. The Admin sees those of their residence. The Super Admin sees everything.

---

## 6. What each person can do

### Super Admin: runs the platform

- Creates and deletes residences and sets their limits.
- Creates the Admins.
- Creates subscription plans (name, price, duration) and marks them paid or unpaid.
- Sees the statistics of the whole platform.
- Can view the residents, staff and reports of any residence.
- Sees the activity log.

### Admin: runs one residence

- Adds buildings, Sub-Admins and residents. Residents can be added all at once from an Excel file.
- Sets the monthly charges, for example "Cleaning: 2,500 DZD".
- Collects payments and records expenses and supplier bills.
- Publishes announcements and urgent alerts.
- Follows repairs from start to finish.
- Manages staff and their tasks.
- Stores contracts and documents.
- Downloads reports.

An Admin only sees their own residence, never another one.

### Sub-Admin: looks after one building

- Adds and manages the residents **of their building**.
- Collects payments **from their building**.
- Publishes announcements and alerts **for their building**.
- Creates and follows repairs **for their building**.
- Can read the documents, settings and staff list of the residence, but cannot change them. The one exception: they can update the progress of a staff task.

### Resident: lives there

- Reads the announcements and alerts.
- Posts messages, photos and events, and likes or comments on posts.
- Chats with their building group, or privately with a neighbour.
- Reports a problem and follows the repair.
- Sees what they owe and what they have paid, and gets a PDF receipt.
- Sees where the money of the residence goes, if the Admin allows it.
- Uses the app in French or Arabic.
- Updates their phone number, email and password. Changing the email asks for the current password.

---

## 7. A day with CITY

- **8:00** Rym sees water on the stairs. She reports it in the app and marks it urgent.
- **8:01** Sofia, the Sub-Admin of building A, sees the report on the website.
- **8:10** Sofia publishes an alert. Everyone in building A sees it in the app.
- **9:00** Sofia sets the repair to "In progress". Rym sees the change.
- **11:00** Sam pays his monthly charges in cash. Ali, the Admin, marks them as paid, and Sam's app shows nothing left to pay.
- **15:00** The leak is fixed. Sofia marks it "Solved".
- **18:00** Rym posts a thank-you photo for the neighbours.

---

## 8. How people are protected

- Each person only sees what concerns them.
- Passwords are stored scrambled, so nobody can read them, not even the Super Admin.
- After 5 wrong passwords, the account is locked for 15 minutes.
- Passwords that are easy to guess, like "password1", are refused.
- When an account is deleted or its password is changed, it is signed out everywhere at once.
- The Super Admin can turn on two-step sign-in in "Mon profil": the password, then a code from their phone. Eight backup codes are given in case the phone is lost.
- A resident can send up to 20 photos a day.
- Deleting a residence or a building requires typing its name, to avoid accidents.
- After a residence is deleted, its Admin keeps their account. In "Abonnements", the Super Admin gives them another residence or deletes the account.
- Marking a subscription as unpaid asks for confirmation, because the Admin loses access at once.
- Admins and Sub-Admins can remove a resident's post or comment in "Annonces & Alertes", tab "Publications des résidents".
- When a resident leaves, their payment history is kept.

---

## 9. What is not ready yet

CITY is still being built and tested. Today:

- **Residents cannot pay online.** They pay the syndic, who records it.
- **There is no "forgot password" by email or SMS.** The manager gives a new temporary password.
- **Phone notifications are in French only**, also for residents who use the app in Arabic.
- **The app or website can sometimes ask people to log in again** when the connection fails for a moment.
- **Phone notifications when the app is closed** have not been tested on a real phone.
- **Full testing is not finished.**

---

## 10. Small dictionary

| Word | Meaning |
|---|---|
| **Residence** | A group of apartment buildings managed together |
| **Syndic** | The person or company that manages the residence |
| **Charges** | The money each apartment pays every month for shared costs |
| **Subscription** | What an Admin pays to use CITY |
| **Incident** | A problem to repair |
| **Quota** | The maximum number of buildings or residents allowed |

---

## 11. CITY in one sentence

**The manager runs the residence from a website, the residents follow everything from their phone, and both always see the same information.**
