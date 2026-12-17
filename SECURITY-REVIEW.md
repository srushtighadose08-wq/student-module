# Security Review Summary

## Scope

Read-only Phase 6B.1 audit of the `student-module` LMS repository.

No application files, database records, dependencies, or deployment settings were modified as part of the audit. This summary and commit are the only resulting repository change.

## Confirmed Findings

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | vercel.json | 1-8 | No CSP or security response-header configuration is present for the Vercel deployment. | 8/10 |

### Finding 1: Missing Browser Security Response Headers

**Category:** Security Misconfiguration

**Status:** CONFIRMED VULNERABILITY

**Evidence:** `vercel.json` contains only the SPA rewrite configuration and no CSP, `X-Content-Type-Options`, frame restrictions, referrer policy, or permissions policy.

**Impact:** The browser receives no repository-configured defense-in-depth CSP or security-header policy. If a future XSS, injection, or unsafe third-party resource issue is introduced, browser enforcement cannot provide an additional containment boundary.

**Preconditions:** The application is deployed with this configuration and a separate injection or unsafe script/resource condition exists.

**Recommended remediation:** Add a restrictive CSP and appropriate response headers, while validating that Supabase, Vite assets, and required origins remain functional. Do not permit broad `script-src 'unsafe-inline'` or wildcard rules unless technically unavoidable.

**Suggested regression test:** Assert Vercel response headers contain a CSP, `X-Content-Type-Options: nosniff`, a frame restriction, and a conservative referrer policy.

## Existing Security Controls

- Supabase publishable URL/key values are read from Vite environment variables and no service-role key is present in source.
- `.env` and `.env.*` files are ignored except `.env.example`.
- The authentication context uses Supabase sign-in, sign-up, verification, recovery, refresh, and sign-out services.
- Approved users are resolved through existing account RPCs; browser role metadata and portal selection are not trusted for authorization.
- Protected portal routes require sessions, approved account state, and matching authoritative roles.
- RPC calls require explicit argument objects except a contract allowlist of zero-argument RPCs.
- Direct browser database writes were not found; writes are mediated by RPC or private Storage APIs.
- External resource URLs are limited to HTTP/HTTPS and DOM HTML rendering APIs were not found.
- Private Storage buckets are identified by the database contract.
- Notification Realtime subscriptions use a recipient filter and clean up channels.
- `npm audit --json` reported no known vulnerabilities.

## Unverified Backend Requirements

The live Supabase database was not queried or modified. The contract alone cannot verify deployed behavior.

- RLS policy deployment, enabled status, and policy drift.
- Ownership, execution grants, search-path behavior, and guards for 106 contract-described SECURITY DEFINER RPCs.
- The deployed Storage bucket configuration, MIME enforcement, signed URL behavior, and storage policies.
- Realtime publication and RLS behavior for notification records.
- Supabase Auth password, email, recovery, redirect, MFA, session duration, and abuse-control settings.
- Live function constraints, advisory locks, transaction boundaries, concurrency guards, and table constraints.
- Malware scanning and object signature validation for private uploads.

The database contract lists 106 RPCs, all marked as `SECURITY DEFINER` and using an empty search path in its exported definitions.

## 30-Category Audit

| Category | Status |
|---|---|
| 1. Broken Access Control | PARTIAL PROTECTION |
| 2. IDOR / BOLA | UNVERIFIED |
| 3. Exposed API Keys | CONTROL PRESENT |
| 4. Price Manipulation | NOT APPLICABLE |
| 5. Negative Quantity Exploit | UNVERIFIED for academic/library quantities |
| 6. Fake Payment | NOT APPLICABLE |
| 7. Coupon and Reward Abuse | NOT APPLICABLE |
| 8. Privilege Escalation | PARTIAL PROTECTION |
| 9. Authentication and OTP Bypass | UNVERIFIED |
| 10. Prompt Injection | NOT APPLICABLE |
| 11. Cross-Site Scripting | CONTROL PRESENT |
| 12. Malicious File Upload | PARTIAL PROTECTION |
| 13. Environment Variable Exposure | CONTROL PRESENT |
| 14. SQL / NoSQL Injection | CONTROL PRESENT / UNVERIFIED backend dynamic SQL |
| 15. JWT Vulnerabilities | UNVERIFIED |
| 16. Rate Limit / DoS | UNVERIFIED |
| 17. RLS Bypass | UNVERIFIED |
| 18. Predictable Security Tokens | CONTROL PRESENT |
| 19. CSRF | PARTIAL PROTECTION |
| 20. CORS Misconfiguration | UNVERIFIED |
| 21. SSRF | NOT APPLICABLE |
| 22. Session Management | PARTIAL PROTECTION |
| 23. OAuth / SSO | NOT APPLICABLE |
| 24. Prototype Pollution | NOT APPLICABLE |
| 25. Regular Expression DoS | CONTROL PRESENT |
| 26. WebSocket Hijacking | UNVERIFIED |
| 27. Server-Side Template Injection | NOT APPLICABLE |
| 28. Dependency Vulnerabilities | CONTROL PRESENT |
| 29. Mass Assignment | CONTROL PRESENT |
| 30. Security Misconfiguration | PARTIAL PROTECTION |

## LMS-Specific Assessment

Frontend usability controls are present for role portals, account status, registration restrictions, and protected routes. Backend RLS and RPC enforcement are required for academic mutations and remain unverified from repository-only evidence.

Special review areas remain:

- Marks, attendance, test, enrollment, allocation, promotion, and library-quantity integrity.
- Test-answer/result exposure and server-enforced deadlines or attempt limits.
- Faculty, HOD, and cross-department approval authority.
- Historical record modification and concurrent approval/registration requests.
- Suspended and pending account access.
- Notification recipient isolation and audit-log integrity.
- Private file access, orphan uploads, quotas, and malware scanning.
- MFA and account enumeration controls in Supabase Auth dashboard configuration.

## Required Supabase Dashboard Checks

- Email confirmation requirements and recovery redirect allowlists.
- Password policy and session/JWT duration.
- MFA enforcement and challenge policy for privileged users.
- Auth rate limits and provider abuse protections.
- Realtime publication and notification table filters.
- Private bucket configuration and signed URL expiry.
- Storage malware/scanning options if available.
- CORS and allowed origins.
- RPC execution grants and RLS deployment parity.

## Dependency Result

`npm audit --json` reported no known vulnerabilities across 129 total dependencies, including 18 production dependencies.

## Commands Executed

- `git status --short`
- `git ls-files '.env*' '*.pem' '*.key' '*secret*' '*credential*'`
- `npm audit --json`
- Repository searches for unsafe DOM APIs, direct database writes, Storage, Realtime, environment variables, and external URL handling
- Database-contract object summaries for RPCs, RLS policies, table permissions, and Storage buckets

No live database or Supabase API was contacted.
