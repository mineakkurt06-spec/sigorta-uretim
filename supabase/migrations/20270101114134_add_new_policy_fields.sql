/*
# Add fields used by the rebuilt policy entry form

1. Modified Table
- `public.policies` keeps every existing row and column.
- `adres` (text, nullable): policy holder address read from a document or entered manually.
- `komisyon` (numeric, nullable): commission amount in Turkish lira.
- `musavir` (text, nullable): consultant/advisor name.
- `notlar` (text, nullable): free-form policy note.

2. Data Safety
- All additions are nullable, so existing records are unchanged.
- No rows are deleted, renamed, or rewritten.

3. Security
- Existing policies RLS and authenticated grants remain in force.
- The new columns inherit the existing `policies` table access rules.
*/

ALTER TABLE public.policies ADD COLUMN IF NOT EXISTS adres text;
ALTER TABLE public.policies ADD COLUMN IF NOT EXISTS komisyon numeric;
ALTER TABLE public.policies ADD COLUMN IF NOT EXISTS musavir text;
ALTER TABLE public.policies ADD COLUMN IF NOT EXISTS notlar text;
