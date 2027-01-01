// Columns that actually exist on the public.policies table.
// Any payload key not in this list is dropped before insert/update so the
// request doesn't fail with a "column not found" schema error.
const POLICY_COLUMNS = new Set([
  'id',
  'created_at',
  'sigorta_sirketi',
  'musteri_adi',
  'police_no',
  'plaka',
  'net_prim',
  'brut_prim',
  'bitis_tarihi',
  'baslangic_tarihi',
  'tanzim_tarihi',
  'sigorta_turu',
  'agency_id',
  'uretim_tipi',
  'odeme_durumu',
  'payment_method',
  'aciklama',
  'iptal',
  'file_url',
  'file_name',
  'record_type',
  'bank_account_id',
  'branch_group',
  'issuing_agency_id',
  'durum',
  'iptal_tarihi',
  'iptal_nedeni',
  'iade_tutari',
  'iptal_notu',
  'iptal_net_prim',
  'customer_id',
  'adres',
  'komisyon',
  'musavir',
  'notlar',
  'user_id',
]);

export function stripMissingColumns<T extends Record<string, unknown>>(payload: T): Partial<T> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (POLICY_COLUMNS.has(key)) cleaned[key] = value;
  }
  return cleaned as Partial<T>;
}
