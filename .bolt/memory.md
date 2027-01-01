# Project memory

## Product intent & audience

- Türkçe kullanılan bir sigorta acentesi yönetim uygulaması: poliçe üretim/iptal/zeyil kayıtları, müşteri ve acente yönetimi.
- Kimlik doğrulama Supabase üzerinden; bağlantı bilgileri çalışma anında enjekte edilir (`.bolt/prompt` içindeki genel talimatlara ek olarak).
- Ana modüller: Poliçeler listesi (`/policeler`, tüm kayıtları tablo halinde gösterir) ve "Poliçe Ekle" (`/policeler/yeni`) formu.

## Brand personality & voice

- Türkçe etiketler ve iş akışı dili; tarih biçimi gün.ay.yıl, tutarlar Türk formatı (1.234,56) ile gösterilir.
- Form ve tablo odaklı, iş uygulaması netliğinde sade iletişim.

## Visual design & UX direction

- "Poliçe Ekle" formu alan sırası: Kayıt Tipi (geniş seçim kutusu: Üretim, İptal, Ek Prim Zeyili, İadeden Zeyil, Primsiz Zeyil) → PDF okuma + QR → Şirket/Müşteri/Adres/Poliçe No/Plaka → Branş Grubu (Oto, Konut, İMM, Ferdi Kaza, Hayat) ve Sigorta Türü → Net/Brüt Prim, Acente → Üretim Tipi, Ödeme Durumu, Banka → Hesap Adı, Açıklama → Bitiş/Başlangıç/Tanzim Tarihi → Komisyon, Poliçe Durumu (varsayılan Aktif), Müşavir → Not → Poliçe Dosyası → Vazgeç/Kaydet.
- Kayıt sonrası `/policeler` listesine dönülür; `/policeler` doğrudan listeyi açar.
- Poliçe listesi tablosu yeni alanları gösterir: Adres, Komisyon, Müşavir, Not sütunları; boş alanlar `--` görünür, uzun notlar taşma yapmadan kırpılır.
- Mevcut uygulama tasarım dili ve bileşenleri korunur; değişiklikler yalnızca ilgili sayfayla sınırlı tutulur.
- PDF/görsel okunca alanlar otomatik dolar; okunamayan alan boş bırakılır ve elle doldurulabilir; kısmi veriyle kayıt yapılabilir.
- Dosya yüklendiğinde otomatik olarak "Poliçe Dosyası" alanına eklenir, ikinci kez seçtirilmez.

## Decisions, constraints & rationale

- PDF okuma: dosya yüklenir, sonra LLM'e `file_urls` + `response_json_schema` ile gönderilir; taranmış PDF'ler de desteklenir. Bu akış için `GEMINI_API_KEY` secret'ı gereklidir; anahtar değeri asla bellekte veya kodda saklanmaz.
- Türk tutar formatı (1.234,56) sayıya çevrilir; seçim kutularında okunan değer listedeki karşılığıyla eşleştirilir.
- LLM'den veri uydurma yasak: PDF'de olmayan alan boş bırakılır.
- Yeni alanlar (adres, komisyon, müşavir, not vb.) veritabanı tablolarına, mevcut kayıtlar silinmeden eklendi; tüm form alanları veritabanına kaydedilir ve liste tablosunda da görünür.
- Yalnızca `police-ekle` ekranı yeni formu ve `/policeler` listesi yeni sütunları kullanır; menü ve diğer sayfalar bozulmadan tutulur.
- Type-check ve üretim derlemesi temiz tutulur (kalıcı kural).
- Supabase bağlantı hatalarında tam ekran bilgilendirme gösterilir, uygulama çökmez; kimlik bilgileri yalnızca güvenli ayarlar üzerinden verilir.

## Open questions & assumptions

- `GEMINI_API_KEY` henüz tanımlı değil; PDF okuma için veritabanı ayarları → Secrets bölümüne eklenmesi bekleniyor (değer asla paylaşılmaz).
- QR okuma akışının gerçek cihazlarda doğrulanması gerekebilir.
- Zeyil türlerinin (ek prim, iadeden, primsız) veri modelinde ayrı alan mı yoksa kayıt tipi alanı mı olduğu tam netleşmedi.
- Liste tablosunda yeni sütunların gerçek kayıtlarla görünümünün kullanıcı tarafından doğrulanması bekleniyor.