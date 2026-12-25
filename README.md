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

1. Push this repository to GitHub (`.gitignore` already excludes `.env*`, `.data/`, `functions/lib/`, and private key files; `vercel.json` routes `/api/*` to the Vercel Serverless Functions in `api/` and rewrites all other routes to `/index.html`).
2. Import the GitHub repository in [Vercel](https://vercel.com/).
3. Set the Framework Preset to **Vite** (`npm run build`, output directory `dist`).
4. Add the following in **Vercel Project Settings → Environment Variables**:
   - Client variables: all `VITE_FIREBASE_*` values and `VITE_BOOTSTRAP_ADMIN_EMAIL`.
   - Server-only webhook variables (do **not** prefix with `VITE_`):
     - `MAKE_WEBHOOK_URL` — your `https://hook.<region>.make.com/...` webhook URL.
     - `MAKE_WEBHOOK_API_KEY` — *(Optional)* only if API key verification is enabled in Make.com.
     - `DISPLAY_TIMEZONE` — `Asia/Kolkata`.
     - `FIREBASE_PROJECT_ID` / `FIRESTORE_DATABASE_ID` — *(Optional)* overrides `firebase-applet-config.json` on the server.
5. Deploy (or redeploy after adding env vars), then add your Vercel domain (`*.vercel.app` or custom domain) to **Firebase Console → Authentication → Settings → Authorized domains**.
   - Note: Vercel uses ephemeral `/tmp` storage per serverless instance for temporary log caching, while Make.com keeps the permanent webhook execution history.

---

## Automated Signup Workflow (Make.com Webhook via Cloud Functions 2nd Gen)

Whenever a **new user** signs up for the first time with Google Sign-In, the app creates their Firestore profile at `users/{uid}` exactly once. This triggers the 2nd-gen Cloud Function `onUserProfileCreated` (`functions/src/index.ts`), which sends one idempotent JSON payload to your **Make.com custom webhook** and persists the delivery status in `signupAutomations/{uid}`:

1. **Make.com Custom Webhook** (`functions/src/makeService.ts`):
   - Sends a structured JSON signup payload (including UTC ISO and `Asia/Kolkata` IST date/time fields plus `idempotencyKey: "signup-<uid>"`) to your HTTPS Make.com webhook (`https://hook.<region>.make.com/...`).
   - Validates the destination host, supports optional `MAKE_WEBHOOK_API_KEY` (`x-make-apikey` header), retries transient 429/5xx/network failures with backoff, redacts the secret webhook path from errors, and tracks status in `signupAutomations/{uid}.makeWebhook`.
2. **Administrator Monitoring & Safe Retries**:
   - Authorized School Administrators can view live webhook delivery status, error details, server configuration health (`getSignupAutomationHealth`), and safely retry failed or pending webhook deliveries (`retrySignupAutomation`) under **School Settings → Automation Status**.

### Server-Side Setup & Deployment Steps

1. **Ensure Firebase Project Is on Blaze Plan** (required for 2nd-gen Cloud Functions & outbound HTTP calls).
2. **Configure `functions/.env`**:
   ```bash
   cp functions/.env.example functions/.env
   ```
   - Set `MAKE_WEBHOOK_URL="https://hook.<region>.make.com/<your-webhook-id>"` to connect your Make.com scenario (never commit `functions/.env` to Git).
   - Optionally set `MAKE_WEBHOOK_API_KEY` if you enabled API key verification on your Make.com custom webhook.
   - Verify `FIRESTORE_DATABASE_ID`, `FUNCTIONS_REGION`, `DISPLAY_TIMEZONE` (`Asia/Kolkata`), and `BOOTSTRAP_ADMIN_EMAIL`.
3. **Deploy Cloud Functions & Firestore Rules**:
   ```bash
   npm --prefix functions install
   npm --prefix functions run build
   firebase deploy --only firestore:rules,functions
   ```
4. **End-to-End Verification**:
   - Sign in with a brand-new Google account -> verify 1 profile in `users/{uid}`, 1 Make.com webhook execution, and delivery status shown in **School Settings → Automation Status**.
   - Sign out and sign back in with the same account -> verify zero duplicate webhook triggers.
