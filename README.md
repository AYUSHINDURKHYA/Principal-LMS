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

1. Push this repository to GitHub (`.gitignore` already excludes `.env*`, `functions/lib/`, and private key files; `vercel.json` configures SPA routing rewrites to `/index.html`).
2. Import the GitHub repository in [Vercel](https://vercel.com/).
3. Set the Framework Preset to **Vite** (`npm run build`, output directory `dist`).
4. Add all `VITE_FIREBASE_*` (including `VITE_FIREBASE_FUNCTIONS_REGION`) and `VITE_BOOTSTRAP_ADMIN_EMAIL` variables in **Vercel Project Settings → Environment Variables**.
5. Deploy, then add your Vercel domain (`*.vercel.app` or custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**.

---

## Automated Signup Workflow (Firebase Cloud Functions 2nd Gen)

Whenever a **new user** signs up for the first time with Google Sign-In, the app creates their Firestore profile at `users/{uid}` exactly once. This triggers the 2nd-gen Cloud Function `onUserProfileCreated` (`functions/src/index.ts`), which runs two independent, idempotent server-side automations tracked in `signupAutomations/{uid}`:

1. **Google Sheets Registration Sync** (`functions/src/sheetsService.ts`):
   - Uses Google Sheets API v4 with the Cloud Function's Google Cloud service account identity (no keys stored in frontend or GitHub).
   - Auto-creates the worksheet tab and row-1 headers (`Firebase User ID`, `Full Name`, `Email Address`, `Registration Method`, `School Name`, `Registration Date`, `Registration Time`, `Account Status`) if missing.
   - Deduplicates by Firebase UID before appending and sanitizes spreadsheet formulas.
2. **Automated Welcome Email** (`functions/src/emailService.ts`):
   - Sends a formatted institutional welcome email via the **Resend API** (`Subject: Welcome to Principal’s School Management System!`) with provider-level `Idempotency-Key: signup-welcome-<uid>`.
3. **Administrator Monitoring & Safe Retries**:
   - Authorized School Administrators can view live status, separate Google Sheets and Welcome Email outcomes, error details, server configuration health (`getSignupAutomationHealth`), and safely retry only incomplete/failed steps (`retrySignupAutomation`) under **School Settings → Automation Status**.

### Server-Side Setup & Deployment Steps

1. **Ensure Firebase Project Is on Blaze Plan** (required for 2nd-gen Cloud Functions & outbound API calls) and enable the **Google Sheets API** in Google Cloud Console for project `civic-scope-wg33w`.
2. **Create a Google Spreadsheet** and copy its Spreadsheet ID from the URL (`https://docs.google.com/spreadsheets/d/<GOOGLE_SHEET_ID>/edit`).
3. **Share the Spreadsheet as Editor** with your Cloud Functions runtime service account email (typically `<project-number>-compute@developer.gserviceaccount.com` — also displayed automatically inside **School Settings → Automation Status** once functions are deployed).
4. **Configure Resend**:
   - Create an API key and verify your sender domain in [Resend](https://resend.com/).
   - Store the Resend API key in Firebase Secret Manager (never commit it to Git):
     ```bash
     firebase functions:secrets:set RESEND_API_KEY
     ```
5. **Configure `functions/.env`**:
   ```bash
   cp functions/.env.example functions/.env
   ```
   Fill in `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_TAB_NAME` (default `Signups`), `RESEND_FROM_EMAIL`, `FIRESTORE_DATABASE_ID`, `FUNCTIONS_REGION`, and `APP_BASE_URL`.
6. **Deploy Cloud Functions & Firestore Rules**:
   ```bash
   npm --prefix functions install
   npm --prefix functions run build
   firebase deploy --only firestore:rules,functions
   ```
7. **End-to-End Verification**:
   - Sign in with a brand-new Google account -> verify 1 profile in `users/{uid}`, 1 row appended to Google Sheets, 1 welcome email delivered via Resend, and both statuses shown as `Completed` in **School Settings → Automation Status**.
   - Sign out and sign back in with the same account -> verify zero duplicate sheet rows and zero duplicate welcome emails.
