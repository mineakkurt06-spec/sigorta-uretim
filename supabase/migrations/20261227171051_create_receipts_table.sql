/*
# Create receipts (Makbuzlar) table

1. New Tables
- `receipts` — one row per uploaded payment receipt (makbuz).
  - `id` (uuid, primary key)
  - `user_id` (uuid, not null, defaults to the signed-in user, references auth.users)
  - `sigortali` (text) — insured person name
  - `sigorta_ettiren` (text) — policyholder name
  - `police_no` (text) — policy number printed on the receipt
  - `sigorta_sirketi` (text) — insurance company
  - `odenen_tutar` (numeric) — paid amount
  - `kart_sahibi` (text) — card holder name
  - `kart_bankasi` (text) — card issuing bank
  - `kart_tipi` (text) — card type (Visa/Mastercard/Troy)
  - `kart_son_hane` (text) — LAST 4 DIGITS ONLY; full card number, expiry and CVV are never stored
  - `tanzim_tarihi` (date) — issue date
  - `bitis_tarihi` (date) — policy end date
  - `policy_id` (uuid, nullable, references policies) — link when the policy number matches an existing policy
  - `created_at` (timestamptz, default now())

2. Security
- RLS enabled; owner-scoped: only the signed-in user can see/modify their own receipts.
- CRUD granted to `authenticated` only.

3. Notes
- Uploaded files are NOT persisted: they are sent to the AI reading service
  for extraction and discarded. Only the masked fields above are stored.
*/

CREATE TABLE IF NOT EXISTS public.receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  sigortali text,
  sigorta_ettiren text,
  police_no text,
  sigorta_sirketi text,
  odenen_tutar numeric,
  kart_sahibi text,
  kart_bankasi text,
  kart_tipi text,
  kart_son_hane text,
  tanzim_tarihi date,
  bitis_tarihi date,
  policy_id uuid REFERENCES public.policies(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.receipts TO authenticated;

DROP POLICY IF EXISTS "select_own_receipts" ON public.receipts;
CREATE POLICY "select_own_receipts" ON public.receipts FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_receipts" ON public.receipts;
CREATE POLICY "insert_own_receipts" ON public.receipts FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_receipts" ON public.receipts;
CREATE POLICY "update_own_receipts" ON public.receipts FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_receipts" ON public.receipts;
CREATE POLICY "delete_own_receipts" ON public.receipts FOR DELETE
  TO authenticated USING (auth.uid() = user_id);
