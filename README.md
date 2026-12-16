# TSSM's Padmabhooshan Vasantdada Patil Institute of Technology LMS

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the project's Supabase URL and publishable/anon key. Never put a service-role key or privileged database credential in the frontend.
3. Run `npm install`, then `npm run dev`.

The app uses Supabase Auth for email/password signup, login, email confirmation, password reset, session persistence, refresh, and sign-out. No mock-auth fallback is available. Account access is resolved from `get_my_account()` and `get_my_registration()`; registration submissions use `submit_registration`. Registration catalogue reads use the RLS-protected academic tables and do not write directly to them.

## Registration catalogue

The verified registration flow reads active departments and programs, program semesters, active academic years, eligible academic terms (`SELECTION_OPEN` or `ACTIVE`), and active class divisions. The catalogue can be empty until academic terms and divisions are configured. Student registration supports regular and DSY admission; the UI validates DSY program eligibility and semester 3 minimum, and the RPC performs authoritative validation.

The local contract source `docs/database-contract.json` is intentionally excluded from Git. The UI never infers roles from Auth metadata. ADMIN and HOD self-registration is excluded. No migrations or live database operations are run by this frontend.

## Admin portal

The Admin portal uses contract-defined academic lifecycle RPCs, RLS-protected academic catalogue reads, and the read-only audit log RPC. Department/program and academic activity views only display records visible to the authenticated Admin under RLS. The current public contract does not authorize an Admin-wide user/registration directory or privileged account provisioning; those functions remain unavailable in the browser.

## Shared portal services

Student, Faculty, HOD, and Admin routes share Supabase-backed library, announcements, calendar, notifications, profile, and account settings modules. Mutations use the documented RPCs; table reads remain subject to RLS. Private avatars and book covers use authenticated-user object paths, validated image types and size limits, unique names, non-overwriting uploads, and signed URLs.

The public contract currently has no RPC to edit/deactivate library books or change copy status, so those operations are not offered. It also does not describe Realtime publication membership for `notifications`; the UI subscribes only to the authenticated recipient, but the live Realtime feed depends on that table being enabled in the deployment's Realtime publication.

Legacy localStorage-backed mock API pages and mock mutations have been removed from the application source. No database changes, live account mutations, or deployments are performed by this frontend.

## Checks

- `npm test`
- `npm run build`
