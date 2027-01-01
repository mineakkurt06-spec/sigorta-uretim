const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

type ReadType = 'policy' | 'receipt';

function policyPrompt(): string {
  return `Bu bir sigorta poliçesi belgesidir (metin tabanlı veya taranmış PDF olabilir). Aşağıdaki alanları belgeden çıkar ve SADECE şu anahtarlarla JSON döndür:
- sigorta_sirketi: Poliçeyi düzenleyen ASIL sigorta şirketi. Logodan, antetten veya imza bloğundan al. Geçmiş/TRAMER bölümündeki önceki sigorta şirketiyle karıştırma.
- musteri_adi: Sigortalı / sigorta ettiren adı soyadı veya ünvanı. "Sigortalı", "Sigorta Ettiren", "Müşteri", "Ad Soyad", "Ünvan" etiketlerinin yanında bulunur.
- adres: Müşterinin/sigorta ettirenin poliçede yazan açık adresi. Belgede yoksa boş string.
- police_no: Ana poliçe numarası (zeyil/yenileme ek numarası değil). En az 5 karakterli alfanümerik koddur.
- plaka: Araç plakası.
- branch_group: Branş grubu. Trafik/Kasko/İMM/Ferdi Kaza/Yeşil Kart ise "OTO", Konut/DASK/İş Yeri ise "KONUT", Hayat ise "HAYAT", değilse "DIGER".
- sigorta_turu: Poliçenin branşı/türü (örn "TRAFİK SİGORTASI", "KASKO", "DASK").
- net_prim: Net prim tutarı. Türkçe sayı biçimini olduğu gibi yaz ("12.345,67" gibi).
- brut_prim: Brüt prim / ödenecek toplam tutar. Türkçe sayı biçimini olduğu gibi yaz.
- acente: Acente/broker adı ve varsa kodu.
- uretim_tipi: İç üretim ise "ic", dış üretim ise "dis". Belgede belli değilse boş string.
- baslangic_tarihi: Poliçe başlangıç (geçerlilik başlangıç) tarihi. GG.AA.YYYY formatında döndür.
- bitis_tarihi: Poliçe bitiş (vade sonu) tarihi. GG.AA.YYYY formatında döndür.
- tanzim_tarihi: Tanzim (düzenlenme) tarihi. GG.AA.YYYY formatında döndür.
- mustavir: Poliçede müşavir/danışman olarak belirtilen kişinin adı. Belgede yoksa boş string.

Önemli kurallar: Bir alan belgede yoksa veya emin değilsen boş string döndür, ASLA tahmin uydurma. Alan belgede varsa mutlaka doldur. Sadece JSON döndür, başka açıklama yazma.`;
}

function receiptPrompt(): string {
  return `Bu bir sigorta ödeme makbuzu / kart tahsilat belgesidir (metin tabanlı veya taranmış PDF/görsel olabilir). Aşağıdaki alanları belgeden çıkar ve SADECE şu anahtarlarla JSON döndür:
- sigortali: Sigortalının adı soyadı veya ünvanı.
- sigorta_ettiren: Sigorta ettirenin adı soyadı veya ünvanı.
- police_no: Ödemenin yapıldığı poliçe numarası. En az 5 karakterli alfanümerik koddur.
- sigorta_sirketi: Poliçeyi düzenleyen sigorta şirketi.
- odenen_tutar: Ödenen toplam tutar. Türkçe sayı biçimini olduğu gibi yaz ("1.234,56" gibi).
- kart_sahibi: Ödemede kullanılan kartın sahibinin adı soyadı.
- kart_bankasi: Kartın ait olduğu banka adı.
- kart_tipi: Kart tipi: "Visa", "Mastercard" veya "Troy". Belirsizse boş string.
- kart_son_hane: Kart numarasının SADECE SON 4 RAKAMI. Tam kart numarasını, son kullanma tarihini veya CVV'yi ASLA yazma — sadece son 4 rakamı döndür.
- tanzim_tarihi: Makbuz/poliçe tanzim tarihi. GG.AA.YYYY formatında döndür.
- bitis_tarihi: Poliçe bitiş tarihi. GG.AA.YYYY formatında döndür.

Önemli kurallar: Bir alan belgede yoksa veya emin değilsen boş string döndür, ASLA tahmin uydurma. Tam kart numarası, CVV veya son kullanma tarihi ASLA çıktıya dahil edilmez. Sadece JSON döndür, başka açıklama yazma.`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Sadece POST istekleri kabul edilir." }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { fileBase64, mimeType, docType } = await req.json() as { fileBase64?: string; mimeType?: string; docType?: ReadType };
    if (!fileBase64 || typeof fileBase64 !== "string" || fileBase64.length < 32) {
      return new Response(JSON.stringify({ error: "Dosya alınamadı. Lütfen dosyayı yeniden yükleyin." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "GEMINI_API_KEY secret tanımlı değil. Proje ayarlarından bu secret'ı ekleyin." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const prompt = docType === 'receipt' ? receiptPrompt() : policyPrompt();

    const aiResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType: mimeType || "application/pdf", data: fileBase64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );

    if (!aiResp.ok) {
      const rawDetail = await aiResp.text();
      let detail = rawDetail.slice(0, 1000);
      try {
        const parsedDetail = JSON.parse(rawDetail) as { error?: { message?: string; status?: string } };
        detail = parsedDetail.error?.message || parsedDetail.error?.status || detail;
      } catch {
        // Keep the original response when the upstream service does not return JSON.
      }
      console.error("[read-doc] Gemini error:", aiResp.status, detail);
      return new Response(JSON.stringify({ error: `Yapay zekâ servisi hata döndürdü (${aiResp.status}): ${detail}` }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiData = await aiResp.json();
    const text: string = aiData?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
    if (!text.trim()) {
      return new Response(JSON.stringify({ error: "Yapay zekâ boş yanıt döndürdü. Belge okunabilir görünmüyor." }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return new Response(JSON.stringify({ error: `Yanıt çözümlenemedi: ${text.slice(0, 200)}` }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("[read-doc] Unexpected error:", err);
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Bilinmeyen sunucu hatası" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
