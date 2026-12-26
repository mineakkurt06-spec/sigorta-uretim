# Project memory

## Product intent & audience

- Vite + React app with login, sign-up, and password-reset flows.
- Authentication and data layer run on Supabase; app depends on connection credentials being injected at runtime.

## Brand personality & voice

- (No inferences yet)

## Visual design & UX direction

- Login screen offers "create account" and "forgot password" options; errors are surfaced in-app rather than via console only.
- New pattern: when required external services are unreachable/missing config, render an informative full-screen state (e.g. "database connection missing" with guidance) instead of crashing or showing a blank page.

## Decisions, constraints & rationale

- Root cause of the blank preview: Supabase connection credentials were not reaching the browser; the client library threw on empty config and killed the whole React tree.
- Fix applied in two layers: (1) app now handles missing connection info gracefully — renders a dedicated connection-missing screen instead of throwing; (2) credentials must be connected via the project's database settings (database icon) so the runtime injects them.
- Code reads both `VITE_SUPABASE_*` and plain `SUPABASE_*` env vars, but only `VITE_`-prefixed values are available in the browser (Vite limitation).
- Login form normalizes email input (trims whitespace, lowercases) to avoid typo-driven auth failures.
- A prior login failure was caused by the account simply not existing in Supabase, not an app bug; resolution was sign-up.
- Passwords are never displayable or recoverable; only reset/recreate is supported. Never store passwords, tokens, or recovery codes in memory.
- Keep type-checking and builds clean after changes.

## Open questions & assumptions

- The relevant email likely has no Supabase account yet; expect sign-up via the "create account" flow before login works.
- Verify whether the "forgot password" flow only works after the account exists.
- Unconfirmed whether Supabase requires email confirmation before login.
- Confirm credentials are connected via project database settings; if not, the connection-missing screen will keep showing.