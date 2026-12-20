# Project memory

## Product intent & audience

- Vite + React uygulaması; kullanıcı girişi (login) ve şifre sıfırlama akışları içeriyor.
- Kimlik doğrulama Supabase üzerinden yapılıyor.

## Brand personality & voice

- (Henüz çıkarım yok)

## Visual design & UX direction

- `.bolt/prompt` içindeki tasarım talimatları geçerli (Tailwind, lucide-react, `@/` alias); burada tekrarlanmaz.
- Giriş ekranında "Yeni hesap oluştur" ve "Şifremi unuttum" seçenekleri mevcut; hata mesajları kullanıcıya uygulama içinde gösteriliyor.

## Decisions, constraints & rationale

- Giriş formunda e-posta alanı artık otomatik normalize ediliyor: baş/son boşluklar temizleniyor ve büyük-küçük harf farkı kaldırılıyor — kullanıcının küçük yazım hatalarından kaynaklanan giriş hatalarını önlemek için.
- Oturum açma hatalarının kaynağı uygulama hatası değil, ilgili e-posta için Supabase'de kullanıcı kaydının bulunmamasıydı; çözüm yeni hesap oluşturmak oldu.
- Üç mevcut TypeScript tip hatası düzeltildi; derleme temiz durumda.
- Mevcut şifreler güvenlik nedeniyle hiçbir koşulda görüntülenemez/geri alınamaz; sadece sıfırlama/yeniden oluşturma desteklenir. Şifreler, token'lar ve kurtarma kodları asla hafızaya kaydedilmez.

## Open questions & assumptions

- Kullanıcının söz konusu e-postası için henüz Supabase hesabı oluşturulmadı varsayılıyor; "Yeni hesap oluştur" akışıyla aynı e-posta kullanılarak kayıt yapılması bekleniyor.
- "Şifremi unuttum" akışının ancak hesap oluşturulduktan sonra işlevsel olduğu varsayımı doğrulanmalı.
- Supabase tarafında e-posta onayı gereksiniminin (confirmed email) açık olup olmadığı netleşmedi.