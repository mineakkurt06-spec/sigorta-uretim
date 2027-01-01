import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Loader2, QrCode, Upload, X } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { stripMissingColumns } from '@/lib/policyColumns';
import type { Agency, BankAccount, InsuranceBranch, InsuranceCompany, Policy, SubAgent } from '@/lib/types';

type PolicyCreateForm = {
  record_type: string;
  sigorta_sirketi: string;
  musteri_adi: string;
  adres: string;
  police_no: string;
  plaka: string;
  branch_group: string;
  sigorta_turu: string;
  net_prim: string;
  brut_prim: string;
  agency_id: string;
  uretim_tipi: string;
  odeme_durumu: string;
  bank_account_id: string;
  aciklama: string;
  bitis_tarihi: string;
  baslangic_tarihi: string;
  tanzim_tarihi: string;
  komisyon: string;
  durum: string;
  musavir: string;
  notlar: string;
};

type ReadPolicyData = Record<string, string | null | undefined>;
type BarcodeDetectorShape = { detect: (source: ImageBitmap) => Promise<Array<{ rawValue?: string }>> };
type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorShape;

const recordTypes = [
  ['uretim', 'Üretim'],
  ['iptal', 'İptal'],
  ['ek_primli_zeyil', 'Ek Prim Zeyili'],
  ['iadeli_zeyil', 'İadeden Zeyil'],
  ['primsiz_zeyil', 'Primsiz Zeyil'],
];
const branchGroups = [
  ['OTO', 'Oto'],
  ['KONUT', 'Konut'],
  ['IMM', 'İMM'],
  ['FERDI_KAZA', 'Ferdi Kaza'],
  ['HAYAT', 'Hayat'],
];
const productionTypes = [['ic', 'İç Üretim'], ['dis', 'Dış Üretim']];
const paymentStatuses = [['verecek', 'Verecek'], ['verdi', 'Verdi']];
const policyStatuses = [['aktif', 'Aktif'], ['iptal', 'İptal'], ['beklemede', 'Beklemede']];

const initialForm: PolicyCreateForm = {
  record_type: 'uretim', sigorta_sirketi: '', musteri_adi: '', adres: '', police_no: '', plaka: '',
  branch_group: '', sigorta_turu: '', net_prim: '', brut_prim: '', agency_id: '', uretim_tipi: 'ic',
  odeme_durumu: 'verecek', bank_account_id: '', aciklama: '', bitis_tarihi: '', baslangic_tarihi: '',
  tanzim_tarihi: '', komisyon: '', durum: 'aktif', musavir: '', notlar: '',
};

function normalizeTr(value: string): string {
  return value.replace(/İ/g, 'I').replace(/ı/g, 'i').replace(/Ş/g, 'S').replace(/ş/g, 's').replace(/Ğ/g, 'G').replace(/ğ/g, 'g').replace(/Ç/g, 'C').replace(/ç/g, 'c').replace(/Ü/g, 'U').replace(/ü/g, 'u').replace(/Ö/g, 'O').replace(/ö/g, 'o').replace(/\s+/g, ' ').trim().toLowerCase();
}

function parseAmountTr(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, '').replace(/₺|TL/gi, '');
  if (!normalized || !/\d/.test(normalized)) return null;
  const comma = normalized.lastIndexOf(',');
  const dot = normalized.lastIndexOf('.');
  const parsed = comma >= 0 && dot >= 0
    ? comma > dot ? normalized.replace(/\./g, '').replace(',', '.') : normalized.replace(/,/g, '')
    : comma >= 0 ? normalized.replace(',', '.') : normalized;
  const result = Number(parsed);
  return Number.isFinite(result) ? result : null;
}

function formatAmountTr(value: string | number | null | undefined): string {
  if (value == null || value === '') return '';
  const number = typeof value === 'number' ? value : parseAmountTr(value);
  return number == null ? '' : number.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function dateToIso(value: string): string {
  const trimmed = value.trim();
  const tr = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (tr) return `${tr[3]}-${tr[2].padStart(2, '0')}-${tr[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function isoToDate(value: string | null | undefined): string {
  if (!value) return '';
  const iso = value.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return iso ? `${iso[3]}.${iso[2]}.${iso[1]}` : value;
}

function matchOption<T>(value: string, options: T[], getName: (item: T) => string): string {
  const target = normalizeTr(value);
  if (!target) return '';
  const exact = options.find(item => normalizeTr(getName(item)) === target);
  if (exact) return getName(exact);
  const partial = options.find(item => normalizeTr(getName(item)).includes(target) || target.includes(normalizeTr(getName(item))));
  return partial ? getName(partial) : '';
}

function detectBranchGroup(value: string): string {
  const normalized = normalizeTr(value);
  if (normalized.includes('trafik') || normalized.includes('kasko') || normalized.includes('oto') || normalized.includes('imm') || normalized.includes('ferdi')) return normalized.includes('ferdi') ? 'FERDI_KAZA' : normalized.includes('imm') ? 'IMM' : 'OTO';
  if (normalized.includes('konut') || normalized.includes('dask') || normalized.includes('isyeri') || normalized.includes('is yeri')) return 'KONUT';
  if (normalized.includes('hayat')) return 'HAYAT';
  return '';
}

function qrValue(value: string): string {
  try {
    const url = new URL(value);
    return url.searchParams.get('police_no') || url.searchParams.get('policeNo') || url.pathname.split('/').filter(Boolean).pop() || value;
  } catch {
    return value;
  }
}

export function PolicyCreatePage({
  policies,
  companies,
  branches,
  agencies,
  bankAccounts,
  subAgents,
  onSaved,
}: {
  policies: Policy[];
  companies: InsuranceCompany[];
  branches: InsuranceBranch[];
  agencies: Agency[];
  bankAccounts: BankAccount[];
  subAgents: SubAgent[];
  onSaved: () => void;
}) {
  const [form, setForm] = useState<PolicyCreateForm>({ ...initialForm });
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [duplicate, setDuplicate] = useState('');
  const [qrInputKey, setQrInputKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);

  function update<K extends keyof PolicyCreateForm>(key: K, value: PolicyCreateForm[K]) {
    setForm(previous => ({ ...previous, [key]: value }));
    if (key === 'police_no') setDuplicate('');
  }

  const bankNames = [...new Set(bankAccounts.map(bank => bank.bank_name).filter(Boolean))];
  const accountsForBank = form.bank_account_id ? bankAccounts.filter(bank => bank.id === form.bank_account_id) : [];
  const selectedBankName = accountsForBank[0]?.bank_name || '';
  const matchingBranches = form.branch_group ? branches.filter(branch => branch.branch_group === form.branch_group) : branches;
  const branchOptions = matchingBranches.length ? matchingBranches : branches;
  const filteredAgencies = form.uretim_tipi === 'dis' ? agencies.filter(agency => agency.is_external) : agencies.filter(agency => !agency.is_external);
  const agencyOptions = filteredAgencies.length ? filteredAgencies : agencies;

  async function readPolicyFile(file: File) {
    setError('');
    setMessage('');
    setAttachedFile(file);
    setReading(true);
    try {
      if (!isSupabaseConfigured) throw new Error('Veritabanı bağlantısı eksik. Belge okuma servisi kullanılamıyor.');
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Dosya okunamadı.'));
        reader.readAsDataURL(file);
      });
      const { data: { session } } = await supabase.auth.getSession();
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? import.meta.env.SUPABASE_URL ?? '';
      const response = await fetch(`${supabaseUrl}/functions/v1/read-policy-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.SUPABASE_ANON_KEY ?? '',
        },
        body: JSON.stringify({ fileBase64: base64, mimeType: file.type || 'application/pdf', docType: 'policy' }),
      });
      const responseText = await response.text();
      let body: ReadPolicyData | null = null;
      try {
        body = JSON.parse(responseText) as ReadPolicyData;
      } catch {
        if (!response.ok) throw new Error(responseText || `Belge okuma başarısız (${response.status}).`);
      }
      if (!response.ok || !body || typeof body !== 'object' || 'error' in body) throw new Error(body?.error || `Belge okuma başarısız (${response.status}).`);
      const branchGroup = detectBranchGroup(body.branch_group || body.sigorta_turu || '');
      const company = matchOption(body.sigorta_sirketi || '', companies, item => item.name);
      const branch = matchOption(body.sigorta_turu || '', branchOptions, item => item.name);
      const agency = matchOption(body.acente || '', agencyOptions, item => item.name);
      setForm(previous => ({
        ...previous,
        sigorta_sirketi: company || previous.sigorta_sirketi,
        musteri_adi: body.musteri_adi?.trim() || previous.musteri_adi,
        adres: body.adres?.trim() || previous.adres,
        police_no: body.police_no?.trim() || previous.police_no,
        plaka: body.plaka?.trim().toUpperCase() || previous.plaka,
        branch_group: branchGroup || previous.branch_group,
        sigorta_turu: branch || previous.sigorta_turu,
        net_prim: body.net_prim ? formatAmountTr(body.net_prim) : previous.net_prim,
        brut_prim: body.brut_prim ? formatAmountTr(body.brut_prim) : previous.brut_prim,
        agency_id: agency ? agencies.find(item => item.name === agency)?.id || previous.agency_id : previous.agency_id,
        uretim_tipi: body.uretim_tipi === 'dis' ? 'dis' : body.uretim_tipi === 'ic' ? 'ic' : previous.uretim_tipi,
        baslangic_tarihi: body.baslangic_tarihi ? isoToDate(dateToIso(body.baslangic_tarihi)) : previous.baslangic_tarihi,
        bitis_tarihi: body.bitis_tarihi ? isoToDate(dateToIso(body.bitis_tarihi)) : previous.bitis_tarihi,
        tanzim_tarihi: body.tanzim_tarihi ? isoToDate(dateToIso(body.tanzim_tarihi)) : previous.tanzim_tarihi,
        musavir: body.mustavir?.trim() || previous.musavir,
      }));
      setMessage('Belgeden okunabilen alanlar forma aktarıldı. Kaydetmeden önce kontrol edin.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Belge okunamadı. Dosya forma eklendi; alanları elle doldurabilirsiniz.');
    } finally {
      setReading(false);
    }
  }

  async function scanQr(file: File) {
    setError('');
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
    if (!Detector) {
      setError('Bu tarayıcı QR okumayı desteklemiyor. Poliçe numarasını elle girebilirsiniz.');
      setQrInputKey(value => value + 1);
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Detector({ formats: ['qr_code'] });
      const results = await detector.detect(bitmap);
      bitmap.close();
      const rawValue = results[0]?.rawValue?.trim();
      if (!rawValue) throw new Error('Görüntüde QR kod bulunamadı.');
      const value = qrValue(rawValue);
      update('police_no', value);
      const matched = policies.find(policy => normalizeTr(policy.police_no) === normalizeTr(value));
      if (matched) {
        setForm(previous => ({ ...previous, police_no: matched.police_no, sigorta_sirketi: matched.sigorta_sirketi, musteri_adi: matched.musteri_adi, plaka: matched.plaka || previous.plaka }));
        setMessage('QR kodundaki poliçe numarası mevcut kayıtla eşleştirildi.');
      } else {
        setMessage('QR kodundan poliçe numarası okundu.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'QR kodu okunamadı.');
    } finally {
      setQrInputKey(value => value + 1);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) await readPolicyFile(file);
  }

  async function handleQrChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) await scanQr(file);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!form.sigorta_sirketi.trim() || !form.musteri_adi.trim()) {
      setError('Sigorta Şirketi ve Müşteri Adı / Ünvan alanları boş bırakılamaz. Diğer alanlar okunamadıysa boş bırakılıp yine kaydedilebilir.');
      return;
    }
    if (form.police_no && policies.some(policy => policy.police_no === form.police_no && (policy.record_type || 'uretim') === 'uretim' && form.record_type === 'uretim')) {
      setDuplicate('Bu poliçe numarası daha önce kayıtlı. Aynı poliçeyi ikinci kez kaydetmemek için kontrol edin.');
      return;
    }
    setSaving(true);
    const selectedAccount = bankAccounts.find(account => account.id === form.bank_account_id);
    const payload = stripMissingColumns({
      record_type: form.record_type,
      sigorta_sirketi: form.sigorta_sirketi.trim(),
      musteri_adi: form.musteri_adi.trim(),
      adres: form.adres.trim() || null,
      police_no: form.police_no.trim(),
      plaka: form.plaka.trim().toUpperCase(),
      branch_group: form.branch_group || null,
      sigorta_turu: form.sigorta_turu || '',
      net_prim: parseAmountTr(form.net_prim),
      brut_prim: parseAmountTr(form.brut_prim),
      agency_id: form.agency_id || null,
      uretim_tipi: form.uretim_tipi,
      odeme_durumu: form.odeme_durumu,
      payment_method: form.odeme_durumu === 'verecek' ? 'VERECEK' : 'Nakit',
      bank_account_id: form.bank_account_id || null,
      aciklama: form.aciklama.trim() || null,
      baslangic_tarihi: dateToIso(form.baslangic_tarihi) || null,
      bitis_tarihi: dateToIso(form.bitis_tarihi) || null,
      tanzim_tarihi: dateToIso(form.tanzim_tarihi) || null,
      komisyon: parseAmountTr(form.komisyon),
      durum: form.durum,
      iptal: form.durum === 'iptal' || form.record_type === 'iptal',
      musavir: form.musavir.trim() || null,
      notlar: form.notlar.trim() || null,
    });
    const result = await supabase.from('policies').insert(payload).select('id').maybeSingle();
    if (result.error || !result.data) {
      setSaving(false);
      setError(`Poliçe kaydedilemedi: ${result.error?.message || 'Kayıt oluşturulamadı.'}`);
      return;
    }
    if (attachedFile) {
      const safeName = attachedFile.name.replace(/[^a-zA-Z0-9._-]/g, '-');
      const path = `${result.data.id}/${Date.now()}-${safeName}`;
      const upload = await supabase.storage.from('policy-files').upload(path, attachedFile, { upsert: true });
      if (upload.error) {
        setSaving(false);
        setError('Poliçe kaydedildi ancak dosya saklanamadı. Lütfen dosyayı tekrar ekleyip poliçeyi kontrol edin.');
        return;
      }
      const fileUpdate = await supabase.from('policies').update({ file_url: path, file_name: attachedFile.name }).eq('id', result.data.id);
      if (fileUpdate.error) {
        setSaving(false);
        setError('Poliçe kaydedildi ancak dosya bilgisi kayda bağlanamadı.');
        return;
      }
    }
    setSaving(false);
    setMessage(selectedAccount ? `${selectedAccount.account_name} hesabı seçildi; poliçe kaydedildi.` : 'Poliçe başarıyla kaydedildi.');
    onSaved();
  }

  function cancel() {
    setForm({ ...initialForm });
    setAttachedFile(null);
    setError('');
    setMessage('');
    setDuplicate('');
  }

  const inputClass = 'w-full';

  return <div>
    <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
      <div><h2 className="text-2xl font-bold text-slate-900 tracking-tight">Poliçe Ekle</h2><p className="text-sm text-slate-500 mt-1">Yönetim Paneli / Poliçe Ekle</p></div>
    </div>
    <form onSubmit={submit} className="card overflow-hidden">
      <div className="teal-strip">Poliçe ve Üretim Bilgileri</div>
      <div className="p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        <label className="field md:col-span-2 xl:col-span-3">Kayıt Tipi<select className={inputClass} value={form.record_type} onChange={event => update('record_type', event.target.value)}>{recordTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="md:col-span-2 xl:col-span-3 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary" onClick={() => fileInputRef.current?.click()}><Upload size={16} /> Dosyadan Oku (PDF)</button>
          <input ref={fileInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*" className="hidden" onChange={event => void handleFileChange(event)} />
          <button type="button" className="btn-secondary" onClick={() => qrInputRef.current?.click()}><QrCode size={16} /> QR Oku</button>
          <input key={qrInputKey} ref={qrInputRef} type="file" accept="image/*" className="hidden" onChange={event => void handleQrChange(event)} />
          {reading && <span className="text-sm text-teal-700 inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Belge okunuyor...</span>}
          {attachedFile && !reading && <span className="text-sm text-slate-600 inline-flex items-center gap-2"><FileText size={16} /> {attachedFile.name}</span>}
        </div>
        {error && <div className="md:col-span-2 xl:col-span-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertTriangle size={17} className="shrink-0 mt-0.5" />{error}</div>}
        {message && <div className="md:col-span-2 xl:col-span-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700"><CheckCircle2 size={17} className="shrink-0 mt-0.5" />{message}</div>}
        <label className="field">Sigorta Şirketi<select className={inputClass} value={form.sigorta_sirketi} onChange={event => update('sigorta_sirketi', event.target.value)}><option value="">Şirket seçin</option>{companies.map(company => <option key={company.id} value={company.name}>{company.name}</option>)}{form.sigorta_sirketi && !companies.some(company => company.name === form.sigorta_sirketi) && <option value={form.sigorta_sirketi}>{form.sigorta_sirketi}</option>}</select></label>
        <label className="field">Müşteri Adı / Ünvan<input className={inputClass} value={form.musteri_adi} onChange={event => update('musteri_adi', event.target.value)} /></label>
        <label className="field">Adres<input className={inputClass} value={form.adres} onChange={event => update('adres', event.target.value)} /></label>
        <label className="field">Poliçe No<input className={inputClass} value={form.police_no} onChange={event => update('police_no', event.target.value)} /></label>
        <label className="field">Plaka<input className={inputClass} value={form.plaka} onChange={event => update('plaka', event.target.value.toUpperCase())} placeholder="34 ABC 123" /></label>
        <label className="field">Branş Grubu<select className={inputClass} value={form.branch_group} onChange={event => { update('branch_group', event.target.value); update('sigorta_turu', ''); }}>{<option value="">Seçiniz</option>}{branchGroups.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field">Sigorta Türü<select className={inputClass} value={form.sigorta_turu} onChange={event => update('sigorta_turu', event.target.value)}><option value="">Seçiniz</option>{branchOptions.map(branch => <option key={branch.id} value={branch.name}>{branch.name}</option>)}</select></label>
        <label className="field">Net Prim (₺)<input className={inputClass} inputMode="decimal" value={form.net_prim} onChange={event => update('net_prim', event.target.value)} placeholder="1.234,56" /></label>
        <label className="field">Brüt Prim (₺)<input className={inputClass} inputMode="decimal" value={form.brut_prim} onChange={event => update('brut_prim', event.target.value)} placeholder="1.234,56" /></label>
        <label className="field">Acente<select className={inputClass} value={form.agency_id} onChange={event => update('agency_id', event.target.value)}><option value="">Acente seçin</option>{agencyOptions.map(agency => <option key={agency.id} value={agency.id}>{agency.name}</option>)}</select></label>
        <label className="field">Üretim Tipi<select className={inputClass} value={form.uretim_tipi} onChange={event => { update('uretim_tipi', event.target.value); update('agency_id', ''); }}>{productionTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field">Ödeme Durumu<select className={inputClass} value={form.odeme_durumu} onChange={event => update('odeme_durumu', event.target.value)}>{paymentStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field">Banka Adı<select className={inputClass} value={selectedBankName} onChange={event => { const account = bankAccounts.find(item => item.bank_name === event.target.value); update('bank_account_id', account?.id || ''); }}>{<option value="">Banka seçin</option>}{bankNames.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
        <label className="field">Hesap Adı<select className={inputClass} value={form.bank_account_id} onChange={event => update('bank_account_id', event.target.value)}><option value="">Hesap seçin</option>{bankAccounts.filter(account => !selectedBankName || account.bank_name === selectedBankName).map(account => <option key={account.id} value={account.id}>{account.account_name}</option>)}</select></label>
        <label className="field md:col-span-2">Açıklama<textarea className={inputClass} rows={2} value={form.aciklama} onChange={event => update('aciklama', event.target.value)} /></label>
        <label className="field">Bitiş Tarihi<input className={inputClass} placeholder="GG.AA.YYYY" value={form.bitis_tarihi} onChange={event => update('bitis_tarihi', event.target.value)} /></label>
        <label className="field">Başlangıç Tarihi<input className={inputClass} placeholder="GG.AA.YYYY" value={form.baslangic_tarihi} onChange={event => update('baslangic_tarihi', event.target.value)} /></label>
        <label className="field">Tanzim Tarihi<input className={inputClass} placeholder="GG.AA.YYYY" value={form.tanzim_tarihi} onChange={event => update('tanzim_tarihi', event.target.value)} /></label>
        <label className="field">Komisyon (₺)<input className={inputClass} inputMode="decimal" placeholder="1.234,56" value={form.komisyon} onChange={event => update('komisyon', event.target.value)} /></label>
        <label className="field">Poliçe Durumu<select className={inputClass} value={form.durum} onChange={event => update('durum', event.target.value)}>{policyStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field">Müşavir<select className={inputClass} value={form.musavir} onChange={event => update('musavir', event.target.value)}><option value="">Müşavir seçin</option>{subAgents.map(agent => <option key={agent.id} value={agent.name}>{agent.name}</option>)}</select></label>
        <label className="field md:col-span-2 xl:col-span-3">Not<textarea className={inputClass} rows={3} value={form.notlar} onChange={event => update('notlar', event.target.value)} /></label>
        <div className="field md:col-span-2 xl:col-span-3"><span>Poliçe Dosyası</span><div className="flex flex-wrap items-center gap-3"><button type="button" className="btn-secondary" onClick={() => fileInputRef.current?.click()}><FileText size={16} /> Dosya Seç</button>{attachedFile ? <span className="text-sm text-slate-600">{attachedFile.name}</span> : <span className="text-sm text-slate-400">Dosya seçilmedi</span>}{attachedFile && <button type="button" className="text-slate-400 hover:text-red-600" title="Dosyayı kaldır" onClick={() => setAttachedFile(null)}><X size={17} /></button>}</div><span className="text-xs text-slate-400">Belge okuma için seçtiğiniz dosya otomatik olarak burada tutulur ve Kaydet ile poliçeye bağlanır.</span></div>
        {duplicate && <div className="md:col-span-2 xl:col-span-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{duplicate}</div>}
      </div>
      <div className="px-6 py-4 bg-slate-50 border-t flex justify-end gap-3"><button type="button" className="btn-secondary" onClick={cancel}>Vazgeç</button><button type="submit" disabled={saving || reading} className="btn-primary">{saving ? 'Kaydediliyor...' : 'Kaydet'}</button></div>
    </form>
  </div>;
}
