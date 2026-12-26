/*
# Add policy cancellation tracking and customer link columns

1. Modified Tables
- `policies`: adds six columns used by the policy cancellation screen and one used when
  linking a policy to a saved customer:
  - `durum` (text, nullable): row status label, e.g. 'aktif' or 'iptal'.
  - `iptal_tarihi` (date, nullable): the date the policy was cancelled.
  - `iptal_nedeni` (text, nullable): the cancellation reason.
  - `iade_tutari` (numeric, nullable): refund amount issued at cancellation.
  - `iptal_net_prim` (numeric, nullable): net premium recalculated at cancellation.
  - `iptal_notu` (text, nullable): free-form cancellation note.
  - `customer_id` (uuid, nullable): optional link to the `customers` row this policy belongs to.
2. Security
- No policy changes: RLS and existing grants on `policies` already cover the table's columns.
  Column-level access is unchanged because table-level grants apply to all columns.
3. Notes
- All additions are nullable with no defaults, so no existing data is affected.
- The operation is idempotent: each column is only added when it does not already exist.
*/

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'policies' AND column_name = 'durum') THEN
    ALTER TABLE public.policies ADD COLUMN durum text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'policies' AND column_name = 'iptal_tarihi') THEN
    ALTER TABLE public.policies ADD COLUMN iptal_tarihi date;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'policies' AND column_name = 'iptal_nedeni') THEN
    ALTER TABLE public.policies ADD COLUMN iptal_nedeni text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'policies' AND column_name = 'iade_tutari') THEN
    ALTER TABLE public.policies ADD COLUMN iade_tutari numeric;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'policies' AND column_name = 'iptal_net_prim') THEN
    ALTER TABLE public.policies ADD COLUMN iptal_net_prim numeric;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'policies' AND column_name = 'iptal_notu') THEN
    ALTER TABLE public.policies ADD COLUMN iptal_notu text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'policies' AND column_name = 'customer_id') THEN
    ALTER TABLE public.policies ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
  END IF;
END $$;
