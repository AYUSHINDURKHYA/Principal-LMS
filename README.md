# Principal's School Management System

A production-ready School ERP and Principal Command Centre built with React, TypeScript, Tailwind CSS, and Firebase (Authentication + Cloud Firestore). Designed to give school leadership instant visibility into daily operations, staffing, early student intervention, parent complaint resolution, and INR fee collection.

## Core Modules

1. **Smart Principal Dashboard**
   - Live operational overview covering total students, teaching & non-teaching staff, today's student and staff attendance, INR fees collected vs. outstanding, academic performance average, pending leave approvals, and unresolved parent complaints.
   - Actionable **Priority Alerts** showing what happened, who is responsible, what action is needed, and resolution status—with click-through navigation directly to the relevant module.
   - Daily & Weekly Operational Summary, filters by date, class, section, and department, visual charts, and downloadable **Executive PDF Summary** (`jsPDF`).

2. **Staff & Teacher Management**
   - Staff directory (teaching & non-teaching profiles, CSV export).
   - Daily staff attendance register with late-arrival tracking.
   - Leave applications with Principal approval/rejection workflow, review notes, and history.
   - Substitute teacher allocation recording absent teacher, substitute, class, section, subject, and period coverage.
   - Academic task and lesson-plan submission tracking (lesson plans, marks entry, report cards, syllabus review).

3. **Student Performance & Attendance Insights**
   - Student database with individual profile drawer, class/section filters, and CSV import/export.
   - Daily attendance marking and monthly attendance report with downloadable **Monthly Attendance PDF**.
   - Examination and subject-wise marks entry with cross-exam performance trend comparison.
   - Transparent, configurable early-support flags (default: `< 75%` attendance, `< 40%` pass mark, `>= 3` consecutive absences) that always require human review, with follow-up notes and teacher/counsellor assignment.

4. **Parent Complaint & Query Management**
   - Structured ticket registration linked to parent and student records across categories (`Academic`, `Transport`, `Fees`, `Discipline`, `Facilities`, `General`).
   - Department/staff assignment, response deadlines, and 5-stage status tracking (`New`, `In Progress`, `Waiting for Parent`, `Resolved`, `Escalated`).
   - Chronological response/resolution history and Principal escalation controls.

5. **Fee & Financial Overview (INR)**
   - Class-wise annual fee structures (`₹` INR formatting), student fee ledgers, concessions/waivers, overdue status, and accounts follow-up tracker.
   - Manual payment recording strictly limited to authorised Accounts Staff / School Administrators (no simulated payment gateway transactions).
   - Official downloadable **PDF Fee Receipts** (`jsPDF`) and class-wise financial CSV/PDF reports.

## Supporting Capabilities

- **Real Google Sign-In & Role-Based Access Control (RBAC)**: Powered by Firebase Authentication (`GoogleAuthProvider`) and enforced server-side in `firestore.rules` for `school_admin`, `principal`, `teacher`, and `accounts_staff`. Self-assignment of administrative roles is blocked.
- **Unauthorised Account Protection**: Authenticated Google accounts that have not been invited by a School Administrator are routed to an **Access Pending** screen without access to school data.
- **Isolated Demo School Workspace**: School Administrators and Principals can switch between their live **Operational School** and a fully populated, isolated **Demo School** (`demo_<uid>`) containing realistic Indian school sample data for evaluation or training—without mixing demo records into live data.
- **School Settings, Notifications & Audit Trail**: Manage school profile, academic session, alert thresholds, classes/sections/subjects, user invites/roles, action-required notifications, and immutable audit logs.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Lucide Icons, Recharts
- **Exports & Receipts**: `jsPDF`, `jspdf-autotable`, RFC-4180 CSV utilities
- **Backend & Security**: Firebase Authentication (Google Sign-In), Cloud Firestore, Firestore Security Rules

---

## Firebase Setup

1. Create or open a project in the [Firebase Console](https://console.firebase.google.com/).
2. **Enable Google Authentication**:
   - Navigate to **Authentication → Sign-in method → Google** and toggle **Enable**.
   - Under **Authentication → Settings → Authorized domains**, add `localhost` and your production domain (e.g., `your-app.vercel.app`).
3. **Create a Cloud Firestore Database**:
   - Navigate to **Firestore Database → Create database** in production mode.
4. **Register a Web App**:
   - Navigate to **Project Settings → General → Your apps → Web (`</>`)** to copy your Firebase Web SDK configuration values.
5. **Deploy Security Rules**:
   - Update the bootstrap administrator email in `firestore.rules` (function `isBootstrapAdmin()`) to match your primary School Administrator's verified Google email.
   - Deploy `firestore.rules` via Firebase CLI:
     ```bash
     firebase deploy --only firestore:rules
     ```
   - **Important Security Review**: Before rolling out to a live school environment, review and harden `firestore.rules` against your institution's privacy policies, verify email domain restrictions if needed, and run automated rules tests against the Firebase Emulator Suite.

---

## Environment Variables

Copy `.env.example` to `.env.local` for local development (never commit `.env.local` or service-account private keys):

```bash
cp .env.example .env.local
```

Configure the following variables:

| Variable | Description |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Firebase Web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain (`<project>.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | Firebase Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase Web App ID |
| `VITE_FIREBASE_DATABASE_ID` | *(Optional)* Named Firestore database ID; leave blank for `(default)` |
| `VITE_BOOTSTRAP_ADMIN_EMAIL` | Verified Google email allowed to initialize the first School Administrator account |

---

## Bootstrapping the First School Administrator

To prevent unauthorised users from claiming administrative privileges, role assignment is strictly controlled:

1. Set `VITE_BOOTSTRAP_ADMIN_EMAIL` in `.env.local` (and in Vercel Environment Variables) to the first School Administrator's Google email address.
2. Ensure the exact same email address is configured inside `isBootstrapAdmin()` in `firestore.rules` and deployed to Firebase.
3. Open the app and sign in with that Google account.
4. Complete the **Initial School Setup** form (school name, code, board, academic session, and optionally seed the isolated Demo School workspace).
5. Once initialized, open **School Settings → Users & Role Access** to invite your **Principal**, **Teachers**, and **Accounts Staff** by their Google email addresses. When an invited user signs in with Google, their pre-assigned role is activated automatically.

---

## Local Development

```bash
# Install dependencies
npm install

# Run development server on port 3000
npm run dev

# Type-check and lint
npm run lint

# Build production bundle
npm run build
```

---

## Deploying to Vercel via GitHub

1. Push this repository to GitHub (`.gitignore` excludes `.env*` and private key files; `vercel.json` serves `/api/*` serverless routes, routes all other paths to `/index.html`, and schedules daily recovery at `/api/recover-signups`).
2. Import the GitHub repository in [Vercel](https://vercel.com/).
3. Set the Framework Preset to **Vite** (`npm run build`, output directory `dist`).
4. Add the frontend `VITE_*` variables and **server-only** automation variables (see `.env.example`) in **Vercel Project Settings → Environment Variables**.
5. Deploy, then add your Vercel domain (`*.vercel.app` or custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**.

---

## Automated Signup Workflow (Zero-Key Apps Script + Firestore REST + Gmail)

No Firebase Blaze upgrade, Cloud Functions, Resend API key, or Google Cloud service-account keys are required. Whenever a **new user** signs in with Google for the first time, the app creates their Firestore profile at `users/{uid}` and calls **`POST /api/signup-automation`** (`keepalive: true`) with their verified Firebase ID token.

### API Routes (`/api/*`)

| Route | Auth | Purpose |
| --- | --- | --- |
| `POST /api/signup-automation` | Verified Firebase ID token (caller's own UID only) | Reads `users/{uid}` via Firestore REST using the caller's own token, then atomically logs one UID-deduplicated row and sends one welcome email via Google Apps Script (`MailApp`) under a script lock (idempotent on repeat logins). |
| `GET /api/automation-health` | Active `school_admin` ID token | Returns non-secret readiness flags, a read-only `Signups` sheet check, and live Gmail authorization/daily quota status. |
| `GET /api/automation-records` | Active `school_admin` ID token (tenant-isolated) | Loads signup automation execution logs from the `Signups` tab ledger scoped to the admin's school and `unassigned` signups. |
| `POST /api/automation-retry` | Active `school_admin` ID token (tenant-isolated) | Safely retries incomplete/failed steps for a given UID without duplicating synced rows or locked emails. |
| `GET/POST /api/recover-signups` | `Bearer <CRON_SECRET>` OR active `school_admin` | Recovers pending, stale-processing, or failed welcome emails logged in the `Signups` tab ledger. Scheduled daily in `vercel.json` (`0 2 * * *`). |

### Zero-Key Setup Steps (Google Sheets Apps Script + Gmail + Vercel)

1. Open Google Sheet `1_sU5P4rT4AyezNoK9SrZOh5T0jywUkRs4BrSs_5bVLc` (ensure tab `Signups` exists) → **Extensions → Apps Script**.
2. Replace `Code.gs` with the contents of **`google-apps-script/SignupAutomation.gs`** and save.
3. In Apps Script **Project Settings → Script Properties**, add:
   - `SHEETS_WEBHOOK_SECRET` = a long random secret (generate with `openssl rand -hex 32`)
   - *(Optional)* `SHEET_TAB_NAME` = `Signups`
   - *(Optional)* `DISPLAY_TIMEZONE` = `Asia/Kolkata`
   - *(Optional)* `WELCOME_EMAIL_SENDER_NAME` = `Principal's School Management System`
4. **Authorize Gmail sending (one-time)**: select **`authorizeAndCheckGmail`** from the editor toolbar and click **Run** → approve the permission prompt ("Send email as you"; `MailApp` does **not** ask for inbox read/delete access).
5. Click **Deploy → New deployment → Web app** (or **Manage deployments → Edit → New version** if updating an existing deployment):
   - **Execute as:** `Me` (welcome emails are sent from this Google account)
   - **Who has access:** `Anyone`
   - Copy the deployed `https://script.google.com/macros/s/.../exec` URL.
6. Add these **server-only** environment variables in **Vercel Project Settings → Environment Variables** (never prefix secrets with `VITE_`):
   - `GOOGLE_APPS_SCRIPT_WEB_APP_URL=https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
   - `SHEETS_WEBHOOK_SECRET=<same-secret-as-Apps-Script-Script-Properties>`
   - `GOOGLE_SHEET_ID=1_sU5P4rT4AyezNoK9SrZOh5T0jywUkRs4BrSs_5bVLc`
   - `GOOGLE_SHEET_TAB_NAME=Signups`
   - `FIREBASE_PROJECT_ID=civic-scope-wg33w`
   - `FIRESTORE_DATABASE_ID=ai-studio-47050fff-f502-4a08-8482-4c98e9e3d5c2`
   - `BOOTSTRAP_ADMIN_EMAIL=ayush.indurkhya@gmail.com`
   - `DISPLAY_TIMEZONE=Asia/Kolkata`
   - `APP_BASE_URL=https://<your-app>.vercel.app`
   - `CRON_SECRET=<random-32+-char-secret>`
   - *(Optional)* `WELCOME_EMAIL_SENDER_NAME=Principal's School Management System`
   - Remove legacy `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `RESEND_WEBHOOK_SECRET` variables from Vercel if present.
7. **End-to-End Acceptance Test** (after deploying to Vercel):
   - Open **School Settings → Automation Status** and verify: Apps Script URL `Configured`, Webhook Secret `Configured`, Google Sheet `Connected (Signups)`, Gmail (Apps Script) `Ready (<N> left today)`.
   - Sign in with a **brand-new Google account** → confirm 1 doc in `users/{uid}`, 1 row appended in `Signups` (with `Asia/Kolkata` IST timestamp and status columns `I–T`), and 1 welcome email received from your connected Gmail account.
   - Sign out and sign back in with the same account → confirm zero duplicate rows and zero duplicate emails.
   - Click **Recover Pending** to confirm completed/sent emails are skipped safely.

> **Gmail Limits & Notes:** Personal `@gmail.com` accounts allow **100 recipients/day**; Google Workspace accounts allow **1,500 recipients/day** (rolling 24-hour window). `MailApp` does not provide delivery/bounce webhooks—`Completed` means Gmail accepted and sent the message, and any bounce replies arrive directly in the script owner's Gmail inbox. Column `N`'s existing header (`Resend Message ID`) is kept unchanged so existing `Signups` sheets stay compatible; it now stores a Gmail reference (`gmail:<uid>:<timestamp>`).
>
> **Limitation:** Without a GCP service-account key, scheduled cron recovery cannot scan Firestore `users/` directly. If a new user closes their browser *before* the very first `POST /api/signup-automation` request leaves the tab, it recovers automatically on their next sign-in. Once logged in the `Signups` tab, cron recovery handles any later email retries automatically.
