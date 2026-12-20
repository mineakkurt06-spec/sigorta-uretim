import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, FileText, Trash2, Loader2, Save, X, AlertTriangle, Info, CheckCircle2, UserPlus, Link2, FileScan, ArrowRight, RotateCcw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { extractPolicyData, getErrorMessage, type ExtractedPolicyData } from '@/lib/ocr/extractPolicyData';
import { PolicyFormFields, emptyPolicyFormState, parseAmount, normalizeTr, sigortaTuruToBranchGroup, type PolicyFormState, type Agency } from '@/components/PolicyFormFields';
import type { Policy, InsuranceCompany, InsuranceBranch, BankAccount, Customer } from '@/lib/types';

type OcrCard = {
  id: string;
  file: File;
  status: 'pending' | 'reading' | 'ready' | 'saving' | 'saved' | 'error';
  error?: { title: string; detail: string };
  form: PolicyFormState;
  missingFields: string[];
  customerMatch: Customer | null;
  customerPromptShown: boolean;
  createNewCustomer: boolean;
  dupStatus: 'none' | 'found';
  dupAction: 'add' | 'update' | 'cancel';
  existingDup?: Policy;
  previewUrl?: string;
  savedPolicyId?: string;
};

type DosyadanOkuPageProps = {
  companies: InsuranceCompany[];
  branches: InsuranceBranch[];
  bankAccounts: BankAccount[];
  agencyList: Agency[];
  policies: Policy[];
  customers: Customer[];
  onSaved: () => void;
  onGoManual: () => void;
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

function fileId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function validateFile(file: File): string | null {
  const name = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  const isImage = /\.(jpg|jpeg|png)$/.test(name) || file.type === 'image/jpeg' || file.type === 'image/png';
  if (!isPdf && !isImage) return 'Desteklenmeyen dosya formatı. PDF, JPG veya PNG yükleyin.';
  if (file.size > MAX_FILE_SIZE) return `Dosya çok büyük (maks 10MB). Dosya boyutu: ${(file.size / 1024 / 1024).toFixed(1)}MB`;
  if (file.size === 0) return 'Dosya boş görünüyor.';
  return null;
}

function findCustomerMatch(name: string, customers: Customer[]): Customer | null {
  if (!name) return null;
  const norm = normalizeTr(name);
  if (!norm) return null;
  let match = customers.find(c => normalizeTr(c.ad_soyad_unvan) === norm);
  if (match) return match;
  match = customers.find(c => normalizeTr(c.ad_soyad_unvan).includes(norm) || norm.includes(normalizeTr(c.ad_soyad_unvan)));
  return match ?? null;
}

function findDuplicate(form: PolicyFormState, policies: Policy[]): Policy | undefined {
  if (!form.police_no || !form.sigorta_sirketi) return undefined;
  return policies.find(p =>
    p.police_no === form.police_no &&
    normalizeTr(p.sigorta_sirketi) === normalizeTr(form.sigorta_sirketi)
  );
}

async function uploadPolicyFile(file: File, userId: string): Promise<{ path: string; url: string } | null> {
  try {
    const ext = file.name.split('.').pop() || 'pdf';
    const fileName = `${userId}/${fileId()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from('policy-files').upload(fileName, file);
    if (uploadError) {
      console.error('[DosyadanOku] Upload error:', uploadError);
      return null;
    }
    const { data: urlData } = supabase.storage.from('policy-files').getPublicUrl(fileName);
    return { path: fileName, url: urlData.publicUrl };
  } catch (err) {
    console.error('[DosyadanOku] Upload failed:', err);
    return null;
  }
}

function applyOcrToForm(data: ExtractedPolicyData, form: PolicyFormState, branches: InsuranceBranch[]): PolicyFormState {
  const branchGroup = data.sigortaTuru ? sigortaTuruToBranchGroup(data.sigortaTuru) : form.branch_group;
  const matchedBranch = branchGroup ? branches.find(b => b.branch_group === branchGroup && normalizeTr(b.name) === normalizeTr(data.sigortaTuru || '')) : null;
  const partialBranch = !matchedBranch && branchGroup ? branches.find(b => b.branch_group === branchGroup && (normalizeTr(b.name).includes(normalizeTr(data.sigortaTuru || '')) || normalizeTr(data.sigortaTuru || '').includes(normalizeTr(b.name)))) : null;
  return {
    ...form,
    sigorta_sirketi: data.sigortaSirketi || form.sigorta_sirketi,
    musteri_adi: data.musteriAdi || form.musteri_adi,
    police_no: data.policeNo || form.police_no,
    plaka: data.plaka || form.plaka,
    sigorta_turu: matchedBranch?.name || partialBranch?.name || data.sigortaTuru || form.sigorta_turu,
    branch_group: data.sigortaTuru ? branchGroup : form.branch_group,
    bitis_tarihi: data.bitisTarihi || form.bitis_tarihi,
    net_prim: data.netPrim || form.net_prim,
    brut_prim: data.brutPrim || form.brut_prim,
    odeme_durumu: 'verecek',
    payment_method: 'Nakit',
  };
}

function normalizePlate(s: string): string {
  return s.replace(/\s+/g, '').toUpperCase().replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G').replace(/Ç/g, 'C').replace(/Ü/g, 'U').replace(/Ö/g, 'O');
}

function normalizeName(s: string): string {
  if (!s) return s;
  const trimmed = s.trim().replace(/\s+/g, ' ');
  return trimmed.charAt(0).toLocaleUpperCase('tr-TR') + trimmed.slice(1).toLocaleLowerCase('tr-TR');
}

export function DosyadanOkuPage({ companies, branches, bankAccounts, agencyList, policies, customers, onSaved, onGoManual }: DosyadanOkuPageProps) {
  const [cards, setCards] = useState<OcrCard[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = useCallback((files: FileList | File[]) => {
    const arr = Array.from(files);
    const newCards: OcrCard[] = [];
    for (const file of arr) {
      const validationError = validateFile(file);
      if (validationError) {
        newCards.push({
          id: fileId(),
          file,
          status: 'error',
          error: { title: validationError, detail: '' },
          form: { ...emptyPolicyFormState },
          missingFields: [],
          customerMatch: null,
          customerPromptShown: false,
          createNewCustomer: false,
          dupStatus: 'none',
          dupAction: 'cancel',
        });
      } else {
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
        newCards.push({
          id: fileId(),
          file,
          status: 'pending',
          form: { ...emptyPolicyFormState },
          missingFields: [],
          customerMatch: null,
          customerPromptShown: false,
          createNewCustomer: false,
          dupStatus: 'none',
          dupAction: 'cancel',
          previewUrl,
        });
      }
    }
    setCards(prev => [...prev, ...newCards]);
  }, []);

  // Auto-read pending cards one at a time (sequential to avoid API rate limits)
  useEffect(() => {
    const pending = cards.find(c => c.status === 'pending');
    if (pending) { void readCard(pending.id); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards]);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
  }

  function removeCard(id: string) {
    setCards(prev => {
      const card = prev.find(c => c.id === id);
      if (card?.previewUrl) URL.revokeObjectURL(card.previewUrl);
      return prev.filter(c => c.id !== id);
    });
  }

  async function readCard(id: string) {
    setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'reading', error: undefined } : c));
    // Use a ref-like lookup via setCards callback to get the latest card data
    let cardFile: File | null = null;
    setCards(prev => { const c = prev.find(x => x.id === id); cardFile = c?.file ?? null; return prev; });
    if (!cardFile) return;
    try {
      const data = await extractPolicyData(cardFile);
      const baseForm = applyOcrToForm(data, { ...emptyPolicyFormState }, branches);
      // Normalize plate
      if (baseForm.plaka) baseForm.plaka = normalizePlate(baseForm.plaka);
      // Normalize customer name
      if (baseForm.musteri_adi) baseForm.musteri_adi = normalizeName(baseForm.musteri_adi);
      // Compute missing fields
      const missingLabels: Record<string, string> = {
        sigorta_sirketi: 'Sigorta Şirketi',
        musteri_adi: 'Müşteri Adı',
        police_no: 'Poliçe No',
        plaka: 'Plaka',
        sigorta_turu: 'Sigorta Türü',
        net_prim: 'Net Prim',
        brut_prim: 'Brüt Prim',
        bitis_tarihi: 'Bitiş Tarihi',
        tanzim_tarihi: 'Tanzim Tarihi',
        agency_id: 'Acente',
      };
      const missing = (Object.keys(missingLabels) as (keyof PolicyFormState)[]).filter(key => {
        if (key === 'sigorta_turu') return !baseForm.sigorta_turu;
        if (key === 'sigorta_sirketi') return !baseForm.sigorta_sirketi;
        if (key === 'agency_id') return !baseForm.agency_id;
        const val = baseForm[key] as string;
        return !val || val.trim() === '';
      }).map(key => missingLabels[key]);

      // Customer match
      const cMatch = findCustomerMatch(baseForm.musteri_adi, customers);

      // Duplicate check
      const dup = findDuplicate(baseForm, policies);

      setCards(prev => prev.map(c => c.id === id ? {
        ...c,
        status: 'ready',
        form: baseForm,
        missingFields: missing,
        customerMatch: cMatch,
        customerPromptShown: !cMatch && !!baseForm.musteri_adi,
        dupStatus: dup ? 'found' : 'none',
        existingDup: dup,
      } : c));
    } catch (err) {
      const msg = getErrorMessage(err);
      setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'error', error: msg } : c));
    }
  }

  async function readAll() {
    const pending = cards.filter(c => c.status === 'pending' || c.status === 'error');
    for (const card of pending) {
      await readCard(card.id);
    }
  }

  function updateFormField(cardId: string, key: string, value: string) {
    setCards(prev => prev.map(c => {
      if (c.id !== cardId) return c;
      const newForm = { ...c.form, [key]: value };
      // Recompute customer match on name change
      let cMatch = c.customerMatch;
      let promptShown = c.customerPromptShown;
      if (key === 'musteri_adi') {
        cMatch = findCustomerMatch(value, customers);
        promptShown = !cMatch && !!value.trim();
      }
      // Recompute dup check on relevant fields
      let dupStatus = c.dupStatus;
      let existingDup = c.existingDup;
      if (key === 'police_no' || key === 'sigorta_sirketi') {
        const dup = findDuplicate(newForm, policies);
        dupStatus = dup ? 'found' : 'none';
        existingDup = dup;
      }
      return { ...c, form: newForm, customerMatch: cMatch, customerPromptShown: promptShown, dupStatus, existingDup };
    }));
  }

  async function saveCard(id: string) {
    const card = cards.find(c => c.id === id);
    if (!card || card.status === 'saving' || card.status === 'saved') return;
    const f = card.form;
    // Validate required fields
    if (!f.musteri_adi.trim() || !f.sigorta_sirketi.trim() || !f.police_no.trim()) {
      setCards(prev => prev.map(c => c.id === id ? { ...c, error: { title: 'Zorunlu alanlar eksik', detail: 'Müşteri Adı, Poliçe No ve Sigorta Şirketi zorunludur.' } } : c));
      return;
    }
    // If duplicate found and action not chosen, block
    if (card.dupStatus === 'found' && card.dupAction === 'cancel') {
      setCards(prev => prev.map(c => c.id === id ? { ...c, error: { title: 'Poliçe tekrarı', detail: 'Bu poliçe daha önce eklenmiş. "Yine de ekle" veya "Mevcut kaydı güncelle" seçin.' } } : c));
      return;
    }
    setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'saving', error: undefined } : c));

    try {
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;
      if (!userId) throw new Error('Oturum bulunamadı');

      // Upload file
      const uploaded = await uploadPolicyFile(card.file, userId);

      const baslangic = f.bitis_tarihi ? new Date(`${f.bitis_tarihi}T00:00:00`) : null;
      if (baslangic) baslangic.setDate(baslangic.getDate() - 365);
      const baslangicTarihi = baslangic ? baslangic.toISOString().slice(0, 10) : null;

      const policyData: Record<string, unknown> = {
        sigorta_sirketi: f.sigorta_sirketi,
        musteri_adi: f.musteri_adi,
        police_no: f.police_no,
        plaka: f.plaka || null,
        net_prim: parseAmount(f.net_prim),
        brut_prim: parseAmount(f.brut_prim),
        sigorta_turu: f.sigorta_turu || null,
        branch_group: f.branch_group || null,
        agency_id: f.agency_id || null,
        uretim_tipi: f.uretim_tipi || 'ic',
        odeme_durumu: f.odeme_durumu || 'verecek',
        payment_method: f.payment_method || 'Nakit',
        aciklama: f.aciklama || null,
        bank_account_id: f.bank_account_id || null,
        issuing_agency_id: f.issuing_agency_id || null,
        record_type: f.record_type || 'uretim',
        baslangic_tarihi: baslangicTarihi,
        bitis_tarihi: f.bitis_tarihi || null,
        tanzim_tarihi: f.tanzim_tarihi || new Date().toISOString().slice(0, 10),
        file_url: uploaded?.url || null,
        file_name: card.file.name,
        user_id: userId,
      };

      // Create customer if needed
      if (!card.customerMatch && card.createNewCustomer && f.musteri_adi.trim()) {
        const { data: newCustomer, error: custErr } = await supabase
          .from('customers')
          .insert({ ad_soyad_unvan: f.musteri_adi, user_id: userId })
          .select('id')
          .single();
        if (!custErr && newCustomer) {
          policyData.customer_id = newCustomer.id;
        }
      } else if (card.customerMatch) {
        policyData.customer_id = card.customerMatch.id;
      }

      if (card.dupStatus === 'found' && card.dupAction === 'update' && card.existingDup) {
        const { error: updateErr } = await supabase
          .from('policies')
          .update(policyData)
          .eq('id', card.existingDup.id);
        if (updateErr) throw updateErr;
        setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'saved', savedPolicyId: card.existingDup!.id } : c));
      } else {
        const { data: newPolicy, error: insertErr } = await supabase
          .from('policies')
          .insert(policyData)
          .select('id')
          .single();
        if (insertErr) throw insertErr;
        setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'saved', savedPolicyId: newPolicy?.id } : c));
      }
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bilinmeyen hata';
      console.error('[DosyadanOku] Save failed:', err);
      setCards(prev => prev.map(c => c.id === id ? { ...c, status: 'error', error: { title: 'Kayıt başarısız', detail: msg } } : c));
    }
  }

  async function saveAll() {
    const readyToSave = cards.filter(c => c.status === 'ready');
    for (const card of readyToSave) {
      await saveCard(card.id);
    }
  }

  const allRead = cards.length > 0 && cards.every(c => c.status === 'ready' || c.status === 'saved' || c.status === 'saving');
  const hasReady = cards.some(c => c.status === 'ready');
  const hasUnread = cards.some(c => c.status === 'pending');

  return (
    <div className="space-y-5">
      <PageTitle title="Dosyadan Oku" subtitle="Poliçe dosyasını yükleyin, sistem otomatik okusun. Birden fazla dosya yükleyebilirsiniz." />

      {/* Drag & drop area */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all ${dragOver ? 'border-teal-500 bg-teal-50' : 'border-slate-300 bg-slate-50 hover:border-teal-400 hover:bg-teal-50/50'}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files?.length) addFiles(e.target.files); e.target.value = ''; }}
        />
        <Upload className={`mx-auto mb-3 ${dragOver ? 'text-teal-600' : 'text-slate-400'}`} size={36} />
        <p className="text-slate-700 font-medium">Dosyaları buraya sürükleyin veya tıklayarak seçin</p>
        <p className="text-sm text-slate-500 mt-1">PDF, JPG, PNG — her dosya ayrı poliçe olarak işlenir (maks 10MB)</p>
      </div>

      {/* Action buttons */}
      {cards.length > 0 && (
        <div className="flex items-center gap-3 flex-wrap">
          {hasUnread && (
            <button type="button" onClick={readAll} className="btn-primary flex items-center gap-2">
              <FileScan size={16} /> Tümünü Oku
            </button>
          )}
          {hasReady && (
            <button type="button" onClick={saveAll} className="btn-primary flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700">
              <Save size={16} /> Tümünü Kaydet
            </button>
          )}
          <button type="button" onClick={() => { cards.forEach(c => c.previewUrl && URL.revokeObjectURL(c.previewUrl)); setCards([]); }} className="btn-secondary flex items-center gap-2">
            <X size={16} /> Tümünü Temizle
          </button>
        </div>
      )}

      {/* Cards */}
      <div className="space-y-4">
        {cards.map(card => (
          <OcrCardItem
            key={card.id}
            card={card}
            companies={companies}
            branches={branches}
            bankAccounts={bankAccounts}
            agencyList={agencyList}
            onRead={() => readCard(card.id)}
            onRemove={() => removeCard(card.id)}
            onSave={() => saveCard(card.id)}
            onUpdate={(key, val) => updateFormField(card.id, key, val)}
            onDupAction={(action) => setCards(prev => prev.map(c => c.id === card.id ? { ...c, dupAction: action } : c))}
            onCreateNewCustomer={(val) => setCards(prev => prev.map(c => c.id === card.id ? { ...c, createNewCustomer: val } : c))}
          />
        ))}
      </div>

      {cards.length === 0 && (
        <div className="text-center py-8">
          <p className="text-slate-400 text-sm">Henüz dosya yüklemediniz.</p>
          <button type="button" onClick={onGoManual} className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium flex items-center gap-1.5 mx-auto">
            Manuel poliçe eklemek için tıklayın <ArrowRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function OcrCardItem({
  card,
  companies,
  branches,
  bankAccounts,
  agencyList,
  onRead,
  onRemove,
  onSave,
  onUpdate,
  onDupAction,
  onCreateNewCustomer,
}: {
  card: OcrCard;
  companies: InsuranceCompany[];
  branches: InsuranceBranch[];
  bankAccounts: BankAccount[];
  agencyList: Agency[];
  onRead: () => void;
  onRemove: () => void;
  onSave: () => void;
  onUpdate: (key: string, val: string) => void;
  onDupAction: (action: 'add' | 'update' | 'cancel') => void;
  onCreateNewCustomer: (val: boolean) => void;
}) {
  const f = card.form;
  const isSaved = card.status === 'saved';
  const isReading = card.status === 'reading';
  const isSaving = card.status === 'saving';
  const isError = card.status === 'error';
  const isReady = card.status === 'ready';
  const showErrorForm = isError && card.form.musteri_adi;

  const requiredMissing = !f.musteri_adi.trim() || !f.sigorta_sirketi.trim() || !f.police_no.trim();

  return (
    <div className={`rounded-2xl border-2 overflow-hidden transition-all ${isSaved ? 'border-emerald-300 bg-emerald-50/30' : isError && !showErrorForm ? 'border-red-200 bg-red-50/30' : isError ? 'border-red-200 bg-white' : 'border-slate-200 bg-white'}`}>
      {/* Header bar */}
      <div className="flex items-center gap-3 p-4 border-b border-slate-100 bg-slate-50/50">
        <div className="shrink-0">
          {card.previewUrl ? (
            <img src={card.previewUrl} alt={card.file.name} className="w-12 h-12 object-cover rounded-lg border border-slate-200" />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center border border-slate-200">
              <FileText className="text-slate-400" size={20} />
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-800 truncate">{card.file.name}</p>
          <p className="text-xs text-slate-500">{(card.file.size / 1024).toFixed(0)} KB</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isReading && <Loader2 size={18} className="animate-spin text-teal-600" />}
          {isSaving && <Loader2 size={18} className="animate-spin text-emerald-600" />}
          {isSaved && <CheckCircle2 size={18} className="text-emerald-600" />}
          {isError && <AlertTriangle size={18} className="text-red-500" />}
          {!isSaved && (
            <button type="button" onClick={onRemove} className="text-slate-400 hover:text-red-500 transition p-1">
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Error state (pre-read, no form data) */}
      {isError && card.error && !showErrorForm && (
        <div className="p-4 space-y-3">
          <div className="flex items-start gap-3 text-sm bg-red-50 border border-red-200 rounded-lg p-3">
            <AlertTriangle size={18} className="shrink-0 text-red-600 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold text-red-700">{card.error.title}</p>
              {card.error.detail && <p className="text-red-600 mt-0.5 text-xs">{card.error.detail}</p>}
            </div>
          </div>
          {/* Retry button for read errors (no form data yet) */}
          {!card.form.musteri_adi && (
            <button type="button" onClick={onRead} className="btn-secondary flex items-center gap-2 text-sm">
              <RotateCcw size={15} /> Tekrar Oku
            </button>
          )}
        </div>
      )}

      {/* Reading state */}
      {isReading && (
        <div className="p-8 text-center">
          <Loader2 size={28} className="animate-spin text-teal-600 mx-auto mb-2" />
          <p className="text-sm text-slate-600">Poliçe okunuyor... Bu işlem birkaç saniye sürebilir.</p>
        </div>
      )}

      {/* Ready state — editable form */}
      {(isReady || showErrorForm) && (
        <div className="p-4 space-y-4">
          {/* Missing fields warning */}
          {card.missingFields.length > 0 && (
            <div className="flex items-start gap-2 text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">
              <Info size={16} className="shrink-0 text-amber-600 mt-0.5" />
              <span className="text-amber-800">Okunamayan alanlar: <strong>{card.missingFields.join(', ')}</strong>. Lütfen kontrol edip doldurun.</span>
            </div>
          )}

          {/* Error after read/save */}
          {card.error && (
            <div className="flex items-start gap-3 text-sm bg-red-50 border border-red-200 rounded-lg p-3">
              <AlertTriangle size={18} className="shrink-0 text-red-600 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold text-red-700">{card.error.title}</p>
                {card.error.detail && <p className="text-red-600 mt-0.5 text-xs">{card.error.detail}</p>}
              </div>
            </div>
          )}

          {/* Customer match */}
          {card.customerMatch ? (
            <div className="flex items-center gap-2 text-sm bg-blue-50 border border-blue-200 rounded-lg p-3">
              <Link2 size={16} className="text-blue-600 shrink-0" />
              <span className="text-blue-800">Mevcut müşteriyle eşleşti: <strong>{card.customerMatch.ad_soyad_unvan}</strong></span>
            </div>
          ) : card.customerPromptShown && (
            <div className="flex items-center gap-2 text-sm bg-slate-50 border border-slate-200 rounded-lg p-3">
              <UserPlus size={16} className="text-slate-500 shrink-0" />
              <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                <input type="checkbox" checked={card.createNewCustomer} onChange={(e) => onCreateNewCustomer(e.target.checked)} className="rounded border-slate-300" />
                Yeni müşteri olarak oluştur
              </label>
            </div>
          )}

          {/* Duplicate warning */}
          {card.dupStatus === 'found' && (
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 space-y-2">
              <div className="flex items-start gap-2 text-sm">
                <AlertTriangle size={16} className="shrink-0 text-orange-600 mt-0.5" />
                <span className="text-orange-800">Bu poliçe daha önce eklenmiş (Poliçe No: {card.existingDup?.police_no}, {card.existingDup?.sigorta_sirketi}).</span>
              </div>
              <div className="flex items-center gap-2 ml-6">
                <button type="button" onClick={() => onDupAction('add')} className={`text-xs font-semibold px-3 py-1.5 rounded-md border transition ${card.dupAction === 'add' ? 'bg-orange-600 text-white border-orange-600' : 'bg-white text-orange-700 border-orange-300 hover:bg-orange-50'}`}>Yine de ekle</button>
                <button type="button" onClick={() => onDupAction('update')} className={`text-xs font-semibold px-3 py-1.5 rounded-md border transition ${card.dupAction === 'update' ? 'bg-orange-600 text-white border-orange-600' : 'bg-white text-orange-700 border-orange-300 hover:bg-orange-50'}`}>Mevcut kaydı güncelle</button>
                <button type="button" onClick={() => onDupAction('cancel')} className={`text-xs font-semibold px-3 py-1.5 rounded-md border transition ${card.dupAction === 'cancel' ? 'bg-slate-600 text-white border-slate-600' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}`}>İptal</button>
              </div>
            </div>
          )}

          {/* Editable form */}
          <div className="rounded-xl border border-slate-100 overflow-hidden">
            <PolicyFormFields
              form={f}
              update={onUpdate}
              companies={companies}
              branches={branches}
              bankAccounts={bankAccounts}
              agencyList={agencyList}
              readOnly={false}
              showRecordType={false}
              showOcr={false}
              onOcrExtracted={undefined}
            />
          </div>

          {/* Save buttons */}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onSave}
              disabled={requiredMissing || isSaving}
              className="btn-primary flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {isSaving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
            {requiredMissing && (
              <span className="text-xs text-red-500">Müşteri Adı, Poliçe No ve Sigorta Şirketi zorunludur.</span>
            )}
          </div>
        </div>
      )}

      {/* Saved state */}
      {isSaved && (
        <div className="p-4">
          <div className="flex items-center gap-2 text-sm bg-emerald-50 border border-emerald-200 rounded-lg p-3">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span className="text-emerald-800">Poliçe başarıyla kaydedildi.</span>
          </div>
        </div>
      )}

      {/* Pending state */}
      {card.status === 'pending' && (
        <div className="p-4">
          <button type="button" onClick={onRead} className="btn-primary flex items-center gap-2">
            <FileScan size={16} /> Poliçeyi Oku
          </button>
        </div>
      )}
    </div>
  );
}

function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
      {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
    </div>
  );
}
