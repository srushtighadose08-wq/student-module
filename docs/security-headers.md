# Browser Security Headers

Vercel applies the response headers in `vercel.json` to application routes.
The CSP is currently `Content-Security-Policy-Report-Only`: verify the
production Supabase project origin and review browser CSP reports on all portal,
authentication, storage, and Realtime workflows before changing it to enforced
`Content-Security-Policy`.
The policy omits `upgrade-insecure-requests`: all configured resource endpoints
are HTTPS/WSS, and browsers ignore that directive in Report-Only mode.

The policy permits inline style attributes through `style-src-attr
'unsafe-inline'` because the React UI uses numerous `style={{...}}` attributes.
Script execution remains limited to same-origin files; inline scripts,
`unsafe-eval`, and wildcard origins are not allowed.

The Supabase HTTPS and WSS origins in the policy are the configured workspace
project origin. Update them to the exact production project origin if it differs;
do not use a wildcard or include credentials or keys in CSP sources.

HSTS is not configured in this repository. Confirm Vercel/domain HTTPS and
platform HSTS behavior separately before adding an application HSTS header.
