import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Upload, FileText, Loader2, AlertTriangle, CheckCircle2, Trash2, Pencil, Eye, X, Search, ShieldAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Policy } from '@/lib/types';

type ReceiptRow = {
  id: string;
  sigortali: string | null;
  sigorta_ettiren: string | null;
  police_no: string | null;
  sigorta_sirketi: string | null;
  odenen_tutar: number | null;
  kart_sahibi: string | null;
  kart_bankasi: string | null;
  kart_tipi: string | null;
  kart_son_hane: string | null;
  tanzim_tarihi: string | null;
  bitis_tarihi: string | null;
  policy_id: string | null;
};

type ReceiptForm = Omit<ReceiptRow, 'id' | 'policy_id'> & { policy_id: string };

const emptyForm: ReceiptForm = {
  sigortali: '', sigorta_ettiren: '', police_no: '', sigorta_sirketi: '',
  odenen_tutar: null, kart_sahibi: '', kart_bankasi: '', kart_tipi: '',
  kart_son_hane: '', tanzim_tarihi: '', bitis_tarihi: '', policy_id: '',
};

type Status = 'idle' | 'reading' | 'ready' | 'saving' | 'saved';

const MAX_FILE_BYTES = 15 * 1024 * 1024;

function trDateToIso(s: string): string {
  const m = s.trim().match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/);
  if (!m) return '';
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

function parseAmountTr(s: string): number | null {
  const normalized = s.trim().replace(/\s/g, '').replace(/TL/gi, '');
  if (!normalized || !/\d/.test(normalized)) return null;
  const lastComma = normalized.lastIndexOf(',');
  const lastDot = normalized.lastIndexOf('.');
  let out: string;
  if (lastComma >= 0 && lastDot >= 0) out = lastComma > lastDot ? normalized.replace(/\./g, '').replace(',', '.') : normalized.replace(/,/g, '');
  else if (lastComma >= 0) out = normalized.replace(',', '.');
  else out = normalized;
  const n = Number(out);
  return isNaN(n) ? null : n;
}

export function MakbuzlarPage({ policies }: { policies: Policy[] }) {
  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [cardWarning, setCardWarning] = useState('');
  const [form, setForm] = useState<ReceiptForm>({ ...emptyForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<ReceiptRow | null>(null);
  const [fileName, setFileName] = useState('');
  const [highlightEmpty, setHighlightEmpty] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void load(); }, []);

  async function load() {
    const { data, error } = await supabase.from('receipts').select('*').order('created_at', { ascending: false });
    if (!error && data) setRows(data as ReceiptRow[]);
  }

  function update<K extends keyof ReceiptForm>(key: K, value: ReceiptForm[K]) {
    setForm(v => ({ ...v, [key]: value }));
  }

  async function handleFile(file: File) {
    setError(''); setCardWarning(''); setHighlightEmpty(false);
    if (file.size > MAX_FILE_BYTES) { setError(`Dosya çok büyük (maks 15MB). Boyut: ${(file.size / 1024 / 1024).toFixed(1)}MB`); return; }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/');
    if (!isPdf && !isImage) { setError('Desteklenmeyen dosya formatı. PDF, JPG veya PNG yükleyin.'); return; }

    setFileName(file.name);
    setStatus('reading');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Dosya okunamadı.'));
        reader.readAsDataURL(file);
      });

      const { data: { session } } = await supabase.auth.getSession();
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? import.meta.env.SUPABASE_URL ?? '';
      const apiUrl = `${supabaseUrl}/functions/v1/read-policy-pdf`;
      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.SUPABASE_ANON_KEY ?? '',
        },
        body: JSON.stringify({ fileBase64: base64, mimeType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'), docType: 'receipt' }),
      });
      const body = await resp.json().catch(() => null);
      if (!resp.ok) throw new Error(body?.error || `Okuma başarısız (${resp.status})`);

      const d = body as Record<string, string>;
      // Never persist sensitive card data: only accept the last-4 field from the reader.
      setForm({
        sigortali: d.sigortali || '',
        sigorta_ettiren: d.sigorta_ettiren || '',
        police_no: d.police_no || '',
        sigorta_sirketi: d.sigorta_sirketi || '',
        odenen_tutar: d.odenen_tutar ? parseAmountTr(d.odenen_tutar) : null,
        kart_sahibi: d.kart_sahibi || '',
        kart_bankasi: d.kart_bankasi || '',
        kart_tipi: ['Visa', 'Mastercard', 'Troy'].find(t => (d.kart_tipi || '').toLowerCase() === t.toLowerCase()) || '',
        kart_son_hane: (d.kart_son_hane || '').replace(/\D/g, '').slice(-4),
        tanzim_tarihi: trDateToIso(d.tanzim_tarihi || ''),
        bitis_tarihi: trDateToIso(d.bitis_tarihi || ''),
        policy_id: '',
      });
      const matched = d.police_no ? policies.find(p => p.police_no === d.police_no) : undefined;
      if (matched) update('policy_id', matched.id);
      setHighlightEmpty(true);
      setStatus('ready');
    } catch (err) {
      setStatus('idle');
      setError(err instanceof Error ? err.message : 'Bilinmeyen hata');
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (status === 'saving') return;
    setStatus('saving'); setError('');
    const payload = { ...form, odenen_tutar: form.odenen_tutar, policy_id: form.policy_id || null };
    const result = editingId
      ? await supabase.from('receipts').update(payload).eq('id', editingId).select('id').single()
      : await supabase.from('receipts').insert(payload).select('id').single();
    if (result.error) { setStatus('ready'); setError('Kayıt yapılamadı: ' + result.error.message); return; }
    setStatus('saved');
    setForm({ ...emptyForm }); setEditingId(null); setFileName(''); setHighlightEmpty(false);
    await load();
  }

  async function remove(id: string) {
    if (!window.confirm('Bu makbuz kaydını silmek istediğinize emin misiniz?')) return;
    const { error } = await supabase.from('receipts').delete().eq('id', id);
    if (error) { setError('Silme başarısız: ' + error.message); return; }
    await load();
  }

  function startEdit(row: ReceiptRow) {
    setEditingId(row.id);
    setForm({ ...row, policy_id: row.policy_id || '' });
    setStatus('ready'); setHighlightEmpty(false); setError(''); setFileName('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const filtered = rows.filter(r => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.sigortali, r.sigorta_ettiren, r.police_no, r.sigorta_sirketi, r.kart_sahibi, r.kart_bankasi]
      .some(v => (v || '').toLowerCase().includes(q));
  });

  const emptyClass = (val: string | null | undefined) => highlightEmpty && !val ? 'bg-amber-50 border-amber-400' : '';

  return <div>
    <div className="flex flex-wrap items-start justify-between gap-4 mb-6"><div><h2 className="text-2xl font-bold text-slate-900 tracking-tight">Makbuzlar</h2><p className="text-sm text-slate-500 mt-1">Ödeme makbuzunu yükleyin, sistem otomatik okusun. Tam kart numarası ve CVV hiçbir yerde saklanmaz.</p></div></div>

    <div className="card p-5 mb-6">
      <div
        onDragOver={e => e.preventDefault()}
        onDragLeave={() => {}}
        onDrop={e => { e.preventDefault(); if (e.dataTransfer.files?.[0]) void handleFile(e.dataTransfer.files[0]); }}
        onClick={() => inputRef.current?.click()}
        className="border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all border-slate-300 bg-slate-50 hover:border-teal-400 hover:bg-teal-50/50"
      >
        <input ref={inputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="hidden"
          onChange={e => { if (e.target.files?.[0]) void handleFile(e.target.files[0]); e.target.value = ''; }} />
        <Upload className="mx-auto mb-3 text-slate-400" size={32} />
        <p className="text-slate-700 font-medium">Makbuzu buraya sürükleyin veya tıklayarak seçin</p>
        <p className="text-sm text-slate-500 mt-1">PDF, JPG, PNG (maks 15MB) — dosya yalnızca okumak için kullanılır, saklanmaz</p>
      </div>

      {status === 'reading' && <div className="flex items-center gap-2 mt-4 text-teal-700 text-sm font-medium"><Loader2 size={16} className="animate-spin" /> Okunuyor...</div>}
      {status === 'saved' && <div className="flex items-center gap-2 mt-4 text-emerald-700 text-sm font-medium"><CheckCircle2 size={16} /> Makbuz kaydedildi.</div>}
      {cardWarning && <div className="flex items-start gap-2 mt-4 text-sm bg-red-50 border border-red-200 rounded-lg p-3 text-red-700"><ShieldAlert size={16} className="shrink-0 mt-0.5" />{cardWarning}</div>}
      {error && <div className="flex items-start gap-2 mt-4 text-sm bg-red-50 border border-red-200 rounded-lg p-3 text-red-700"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{error}</div>}

      {(status === 'ready' || status === 'saving') && (
        <form onSubmit={save} className="mt-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            <label className="field">Sigortalı<input value={form.sigortali || ''} onChange={e => update('sigortali', e.target.value)} className={emptyClass(form.sigortali)} /></label>
            <label className="field">Sigorta Ettiren<input value={form.sigorta_ettiren || ''} onChange={e => update('sigorta_ettiren', e.target.value)} className={emptyClass(form.sigorta_ettiren)} /></label>
            <label className="field">Poliçe No<input value={form.police_no || ''} onChange={e => { update('police_no', e.target.value); const m = policies.find(p => p.police_no === e.target.value); update('policy_id', m?.id || ''); }} className={emptyClass(form.police_no)} /></label>
            <label className="field">Sigorta Şirketi<input value={form.sigorta_sirketi || ''} onChange={e => update('sigorta_sirketi', e.target.value)} className={emptyClass(form.sigorta_sirketi)} /></label>
            <label className="field">Ödenen Tutar<input inputMode="decimal" value={form.odenen_tutar ?? ''} onChange={e => update('odenen_tutar', e.target.value ? parseAmountTr(e.target.value) : null)} className={emptyClass(form.odenen_tutar != null ? String(form.odenen_tutar) : '')} /></label>
            <label className="field">Poliçe Bağlantısı<select value={form.policy_id || ''} onChange={e => update('policy_id', e.target.value)}><option value="">Bağlantısız</option>{policies.map(p => <option key={p.id} value={p.id}>{p.police_no} — {p.musteri_adi}</option>)}</select></label>
            <label className="field">Kart Sahibi<input value={form.kart_sahibi || ''} onChange={e => update('kart_sahibi', e.target.value)} className={emptyClass(form.kart_sahibi)} /></label>
            <label className="field">Kartın Bankası<input value={form.kart_bankasi || ''} onChange={e => update('kart_bankasi', e.target.value)} className={emptyClass(form.kart_bankasi)} /></label>
            <label className="field">Kart Tipi<select value={form.kart_tipi || ''} onChange={e => update('kart_tipi', e.target.value)} className={emptyClass(form.kart_tipi)}><option value="">Seçiniz</option><option value="Visa">Visa</option><option value="Mastercard">Mastercard</option><option value="Troy">Troy</option></select></label>
            <label className="field">Kart Son 4 Hane<input value={form.kart_son_hane || ''} onChange={e => update('kart_son_hane', e.target.value.replace(/\D/g, '').slice(0, 4))} maxLength={4} placeholder="1234" className={emptyClass(form.kart_son_hane)} /><span className="text-[11px] font-normal text-slate-400">Yalnızca son 4 hane saklanır</span></label>
            <label className="field">Tanzim Tarihi<input type="date" value={form.tanzim_tarihi || ''} onChange={e => update('tanzim_tarihi', e.target.value)} className={emptyClass(form.tanzim_tarihi)} /></label>
            <label className="field">Bitiş Tarihi<input type="date" value={form.bitis_tarihi || ''} onChange={e => update('bitis_tarihi', e.target.value)} className={emptyClass(form.bitis_tarihi)} /></label>
          </div>
          <div className="flex justify-end gap-3 mt-5">
            <button type="button" className="btn-secondary" onClick={() => { setForm({ ...emptyForm }); setEditingId(null); setStatus('idle'); setHighlightEmpty(false); setFileName(''); }}>Vazgeç</button>
            <button type="submit" disabled={status === 'saving'} className="btn-primary">{status === 'saving' ? 'Kaydediliyor...' : editingId ? 'Değişiklikleri Kaydet' : 'Kaydet'}</button>
          </div>
        </form>
      )}
    </div>

    <div className="card">
      <div className="p-4 border-b border-slate-100 flex items-center gap-2">
        <Search size={16} className="text-slate-400" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Makbuz ara (sigortalı, poliçe no, şirket, kart sahibi...)" className="flex-1 text-sm outline-none" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-slate-500">
            <th className="px-4 py-3">Sigortalı</th><th className="px-4 py-3">Poliçe No</th><th className="px-4 py-3">Sigorta Şirketi</th>
            <th className="px-4 py-3">Ödenen Tutar</th><th className="px-4 py-3">Kart</th><th className="px-4 py-3">Tanzim</th>
            <th className="px-4 py-3">Bitiş</th><th className="px-4 py-3 text-right">İşlemler</th>
          </tr></thead>
          <tbody>
            {filtered.map(r => (
              <tr key={r.id}>
                <td className="px-4 py-3">{r.sigortali || '—'}</td>
                <td className="px-4 py-3">{r.police_no || '—'}</td>
                <td className="px-4 py-3">{r.sigorta_sirketi || '—'}</td>
                <td className="px-4 py-3">{r.odenen_tutar != null ? new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(r.odenen_tutar) : '—'}</td>
                <td className="px-4 py-3">{[r.kart_bankasi, r.kart_tipi, r.kart_son_hane ? `•••• ${r.kart_son_hane}` : ''].filter(Boolean).join(' ') || '—'}</td>
                <td className="px-4 py-3">{r.tanzim_tarihi || '—'}</td>
                <td className="px-4 py-3">{r.bitis_tarihi || '—'}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button onClick={() => setViewing(r)} className="p-1.5 text-slate-400 hover:text-blue-600" title="Görüntüle"><Eye size={15} /></button>
                  <button onClick={() => startEdit(r)} className="p-1.5 text-slate-400 hover:text-teal-600" title="Düzenle"><Pencil size={15} /></button>
                  <button onClick={() => remove(r.id)} className="p-1.5 text-slate-400 hover:text-red-500" title="Sil"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400"><FileText className="mx-auto mb-2" size={24} />Kayıtlı makbuz yok.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>

    {viewing && (
      <div className="modal-backdrop" onClick={() => setViewing(null)}>
        <div className="modal" onClick={e => e.stopPropagation()}>
          <div className="flex justify-between items-center mb-4"><h3 className="font-bold text-lg">Makbuz Detayı</h3><button onClick={() => setViewing(null)}><X size={18} /></button></div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {([['Sigortalı', viewing.sigortali], ['Sigorta Ettiren', viewing.sigorta_ettiren], ['Poliçe No', viewing.police_no], ['Sigorta Şirketi', viewing.sigorta_sirketi], ['Ödenen Tutar', viewing.odenen_tutar != null ? new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(viewing.odenen_tutar) : ''], ['Kart Sahibi', viewing.kart_sahibi], ['Kartın Bankası', viewing.kart_bankasi], ['Kart Tipi', viewing.kart_tipi], ['Kart Son 4 Hane', viewing.kart_son_hane ? `•••• ${viewing.kart_son_hane}` : ''], ['Tanzim Tarihi', viewing.tanzim_tarihi], ['Bitiş Tarihi', viewing.bitis_tarihi]] as [string, string | null][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs font-semibold text-slate-500 uppercase">{k}</dt><dd className="text-slate-800">{v || '—'}</dd></div>
            ))}
          </dl>
        </div>
      </div>
    )}
  </div>;
}
