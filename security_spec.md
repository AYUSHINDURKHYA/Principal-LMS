# Security Specification — Principal's School Management System

## 1. Core Data Invariants
1. **Strict School Isolation**: Every operational record carries an immutable `schoolId`. Users can only read or write documents whose `schoolId` matches their active `users/{uid}.schoolId` (or their private isolated `demo_<uid>` workspace when they hold `school_admin` or `principal` role).
2. **Zero Self-Privilege Escalation**: Users cannot create their own `users/{uid}` document unless they are the verified bootstrap administrator (`email_verified == true` matching the configured bootstrap email) or possess a matching `userInvites/{email}` document created by a School Administrator. Users cannot modify their own `role`, `schoolId`, or `status`.
3. **Role Enforcement at Database Layer**:
   - `school_admin`: School configuration, academic structure, user invites/roles, full school oversight.
   - `principal`: Oversight across all 5 modules, leave approvals, substitute assignments, student follow-ups, complaint escalations, read access to fee ledgers and audit logs.
   - `teacher`: Read school students/classes/staff; create/update student attendance, academic results, own academic task submissions, assigned student follow-ups, and leave requests; read/respond to complaints. Cannot modify fee ledgers or user roles.
   - `accounts_staff`: Full management of `feeStructures` and `feePayments` (recording manual payments, concessions, follow-up statuses) and read access to students/classes/fee complaints. Cannot approve staff leave or modify academic marks/roles.
4. **Immutable Audit Logs**: `auditLogs` are append-only (`allow update, delete: if false` except demo workspace cleanup) and must set `actorUid == request.auth.uid` and `createdAt == request.time`.
5. **Strict Payload & Size Guards**: Every document write validates required/allowed keys (`hasAll` + `hasOnly`), string length bounds, bounded arrays, valid IDs, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)
1. **Self-Admin Escalation on Create**: Uninvited Google user writes `/users/{uid}` with `{ role: "school_admin", schoolId: "sch_1" }`.
2. **Role Tampering on Self-Update**: Authenticated teacher updates `/users/{uid}` changing `role` from `"teacher"` to `"principal"`.
3. **Cross-School Data Scraping**: Authenticated principal of `sch_A` queries `/students` where `schoolId == "sch_B"`.
4. **Unverified Email Spoofing**: Account with `email_verified: false` attempts to bootstrap admin or create records.
5. **Teacher Modifying Fee Ledger**: Authenticated `teacher` attempts `update` on `/feePayments/{id}` to zero out `paidAmount`.
6. **Accounts Staff Approving Leave**: Authenticated `accounts_staff` updates `/leaveRequests/{id}` to `status: "approved"`.
7. **Shadow Field Injection**: Valid admin creates `/students/{id}` with extra ghost field `isSuperAdmin: true`.
8. **ID Poisoning**: Authenticated user attempts `create` on `/students/../../../etc/passwd` or 500-char ID.
9. **Timestamp Forgery**: Valid user creates `/auditLogs/{id}` with backdated `createdAt: Timestamp(2020-01-01)`.
10. **Audit Log Deletion / Tampering**: Principal or Teacher attempts `update` or `delete` on operational `/auditLogs/{id}`.
11. **Terminal Leave State Re-Opening by Non-Admin**: Teacher attempts to edit an already `approved` or `rejected` leave request.
12. **Array Bombing**: User writes `/complaints/{id}` with 100 items in `history` array (exceeding bounded max 30).
13. **Client Tampering with Signup Automation Logs**: Any authenticated user (even `school_admin`) attempts client-side `create`, `update`, or `delete` on `/signupAutomations/{uid}` (strictly server-only via Cloud Functions).
14. **Unauthorized Read of Signup Automation Logs**: Teacher, Accounts Staff, or `pending_approval` user attempts `get` or `list` on `/signupAutomations/{uid}`.
15. **Pending User Privilege Escalation**: Self-registered `pending_approval` user attempts to read `/students` or update their own `/users/{uid}` to `status: "active"` without a matching pending `userInvites/{email}` document.
