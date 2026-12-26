# Project memory

## Product intent & audience

- Vite + React uygulaması; kullanıcı girişi (login), yeni hesap oluşturma ve şifre sıfırlama akışları içeriyor.
- Kimlik doğrulama ve veri katmanı Supabase üzerinden yapılıyor.

## Brand personality & voice

- (Henüz çıkarım yok)

## Visual design & UX direction

- Giriş ekranında "Yeni hesap oluştur" ve "Şifremi unuttum" seçenekleri mevcut; hata mesajları kullanıcıya uygulama içinde gösteriliyor.

## Decisions, constraints & rationale

- Supabase bağlantı bilgileri ortam değişkenlerinden okunuyor. Vite yalnızca `VITE_` önekli değişkenleri tarayıcıya ilettiği için, öneksiz (`SUPABASE_*`) verilmiş bağlantı değişkenleri tarayıcıya ulaşmıyor ve uygulama "supabaseUrl is required" hatasıyla boş sayfa açıyordu. Çözüm: bağlantı değişkenlerine `VITE_` öneki eklendi; önizleme artık açılıyor.
- Uygulama kodu hem `VITE_SUPABASE_*` hem düz `SUPABASE_*` değişkenlerini okuyabiliyor; fakat tarayıcı tarafında yalnızca `VITE_` önekliler kullanılabilir.
- Giriş formunda e-posta alanı otomatik normalize ediliyor (baş/son boşluk temizleme, büyük-küçük harf farkı kaldırma) — küçük yazım hatalarından kaynaklanan giriş hatalarını önlemek için.
- Daha önce yaşanan giriş hatasının nedeni uygulama hatası değil, ilgili e-posta için Supabase'de kullanıcı kaydının bulunmamasıydı; çözüm yeni hesap oluşturmak oldu.
- Şifreler güvenlik nedeniyle hiçbir koşulda görüntülenemez/geri alınamaz; yalnızca sıfırlama/yeniden oluşturma desteklenir. Şifreler, token'lar ve kurtarma kodları asla hafızaya kaydedilmez.
- Tür kontrolü ve derleme temiz durumda tutuluyor.

## Open questions & assumptions

- İlgili e-posta için henüz Supabase hesabı oluşturulmamış varsayılıyor; "Yeni hesap oluştur" akışıyla aynı e-postayla kayıt yapılması bekleniyor.
- "Şifremi unuttum" akışının ancak hesap oluşturulduktan sonra işlevsel olduğu varsayımı doğrulanmalı.
- Supabase tarafında e-posta onayı (confirmed email) gereksiniminin açık olup olmadığı netleşmedi.
- Ortam değişkenlerinin doğru önekle ayarlandığı doğrulanmalı; aksi halde bağlantı hataları tekrarlayabilir.