# BERLINER – Online Ön Başvuru Sistemi

Lojistik Meslekleri Projesi (Ağır Vasıta Şoförlüğü) için PDF ön başvuru formunun web sürümü ve başvuruların yönetildiği admin paneli.

- **Başvuru formu:** `/basvuru` – 7 adım + son kontrol, anlık doğrulama, taslak saklama, dosya yükleme, işlem kaydı, başvuru PDF'i
- **Admin paneli:** `/admin` – Online Başvurular: liste, arama, durum / tarih / tahmini meslek / işveren filtresi, detay, belgeler, durum yönetimi, iç notlar, geçmiş
- **İşverenler:** `/admin#/isverenler` – firma kayıtları; durumu *Onaylandı* olan adaylar işverene atanır (onay kalkarsa atama da kalkar, geçmişe yazılır)
- **Tahmini meslek:** seçilen ehliyete göre (CE → TIR şoförü, C → Kamyon şoförü, D/DE → Otobüs şoförü); eşleşme `shared/form-schema.js` içindeki `professions` listesinden değiştirilebilir
- **KVKK aydınlatma metni:** `/kvkk`

## Teknolojiler

Node.js 22.13+ · Express 5 · SQLite (Node.js'in yerleşik `node:sqlite` modülü; yoksa better-sqlite3) · Derleme adımı olmayan HTML/CSS/JavaScript. Ek bir veritabanı sunucusu gerekmez.

## Kurulum

```bash
npm install
cp .env.example .env          # Windows: copy .env.example .env
npm run create-admin          # ilk admin kullanıcısını oluşturur (e-posta, ad, şifre sorar)
npm start                     # http://localhost:3000/basvuru
```

Geliştirme için `npm run dev` dosyalar değiştikçe sunucuyu yeniden başlatır. Yerelde HTTP ile denerken `.env` içinde `NODE_ENV=development` kullanın; aksi hâlde admin çerezi yalnızca HTTPS'te çalışır.

### Admin kullanıcıları

```bash
npm run create-admin                                              # etkileşimli
npm run create-admin -- --email ad@berliner.com.tr --name "Ad Soyad" --password "EnAz10Karakter"
npm run create-admin -- --email ad@berliner.com.tr                # mevcut kullanıcının şifresini değiştirir
npm run create-admin -- --email ad@berliner.com.tr --deactivate   # erişimi kapatır
```

Komut satırına erişilemeyen ortamlarda (Vercel, Render ücretsiz plan) `ADMIN_EMAIL`, `ADMIN_PASSWORD` (en az 10 karakter) ve isteğe bağlı `ADMIN_NAME` ortam değişkenlerini girin. Uygulama her açılışta bu hesabı oluşturur, şifre değiştiyse günceller.

### Test

```bash
npm test
```

Uçtan uca API testleri geçici bir veritabanıyla çalışır: dosya güvenliği, doğrulama, mükerrer gönderim, admin yetkisi, durum/not/belge işlemleri.

## cPanel hostingde kurulum (ör. Atak Domain, SSH gerekmez)

1. cPanel → **Subdomains** (Alt Alan Adları): `basvuru.berliner.com.tr` oluşturun.
2. cPanel → **Setup Node.js App** (Node.js Application Manager) → **Create Application**:
   - Node.js version: **22** (22.13 veya üstü) ya da 24
   - Application mode: Production
   - Application root: `berliner-basvuru`
   - Application URL: `basvuru.berliner.com.tr`
   - Application startup file: `app.js`
3. Ortam değişkenlerini aynı ekranda ekleyin: `NODE_ENV=production`, `TRUST_PROXY=1`, `PUBLIC_URL=https://basvuru.berliner.com.tr`, `HOME_URL=https://www.berliner.com.tr`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`.
4. cPanel → **File Manager**: GitHub'dan indirdiğiniz ZIP'i (Code → Download ZIP) `berliner-basvuru` klasörüne yükleyip açın. `package.json` doğrudan bu klasörde olmalı.
5. Setup Node.js App ekranında **Run NPM Install**, ardından **Restart**.
6. cPanel → **SSL/TLS Status** (veya Let's Encrypt): `basvuru.berliner.com.tr` için sertifika alın.
7. `https://basvuru.berliner.com.tr` → form, `/admin` → admin paneli.

Güncelleme: yeni dosyaları aynı klasöre yükleyip **Restart** edin (package.json değiştiyse önce Run NPM Install). Veriler `data/` ve `storage/` klasörlerindedir; bu klasörleri silmeyin ve düzenli yedekleyin.

`berliner.com.tr` alan adının DNS'i başka bir firmadaysa, oradaki DNS yönetiminden `basvuru` için bir **A kaydı** ekleyip hostingin IP adresini yazın (ana site etkilenmez).

## Vercel'de çalıştırma

`vercel.json` ve `api/index.js` sayesinde proje Vercel'de de çalışır. **Uyarı:** Vercel'in diski geçicidir. Başvurular ve belgeler `/tmp` klasöründe tutulur ve sunucu yeniden başladığında silinebilir. Ayrıca istekler farklı sunucu örneklerine düşerse admin paneli bir başvuruyu göremeyebilir. Başvuran kişi her durumda PDF'ini indirir. Kalıcı kullanım için kalıcı diski olan bir sunucu kullanın veya harici bir veritabanına geçin. Başvuru alımını kapatmak için `APPLICATIONS_OPEN=0` ayarlayın.

## Yayına alma

1. Sunucuda Node.js 20+ kurulu olmalı. `npm ci --omit=dev`, ardından `.env` dosyasını oluşturun (`NODE_ENV=production`, `PUBLIC_URL`, `HOME_URL`).
2. Uygulamayı kalıcı çalıştırın, örneğin `pm2 start server/index.js --name berliner-basvuru`.
3. Önüne HTTPS'li bir nginx koyun ve `.env` içinde `TRUST_PROXY=1` yapın. nginx'te `client_max_body_size 12m;` ayarlayın.
4. **Yedekleme:** `data/` (veritabanı) ve `storage/` (belgeler) klasörlerini düzenli yedekleyin. Bu klasörler kişisel veri içerir, GitHub'a yüklenmez (`.gitignore`).
5. Mevcut web sitesinden bağlantı: ana sitedeki "Online Başvuru" butonunu `https://<alan-adı>/basvuru` adresine yönlendirin.

## Proje yapısı

```
shared/form-schema.js     PDF'deki tüm alanların TEK kaynağı (form, sunucu doğrulaması ve admin paneli bunu kullanır)
server/
  index.js                Express uygulaması, güvenlik başlıkları, statik sayfalar, bakım işleri
  config.js               .env ayarları
  db.js                   SQLite şeması ve sürüm geçişleri
  routes/public.js        /api/uploads, /api/applications, /api/config
  routes/admin.js         /api/admin/* (giriş, liste, detay, durum, not, belge)
  lib/                    doğrulama, oturum/yetki, dosya güvenliği
public/
  basvuru/                başvuru formu
  admin/                  admin paneli
  kvkk/                   aydınlatma metni
  assets/                 logo, yazı tipi, ortak CSS/JS
scripts/create-admin.js   admin kullanıcı yönetimi
tests/api.test.js         uçtan uca testler
data/  storage/           veritabanı ve yüklenen belgeler (git dışı)
```

### Veritabanı tabloları

| Tablo | İçerik |
|---|---|
| `applications` | Başvuru: numara (`BRL-YYYY-NNNNN`), durum, listeleme alanları, tüm form verisi (JSON), fiyat anlık görüntüsü, KVKK onay zamanı/sürümü, IP |
| `application_files` | Başvuruya bağlı belgeler |
| `application_notes` | Personelin iç notları |
| `application_history` | Oluşturma, durum değişiklikleri, notlar, belge görüntüleme/indirme kayıtları |
| `upload_tokens` | Gönderimden önce yüklenen geçici dosyalar (24 saat sonra silinir) |
| `employers` | İşverenler (firma, şehir, yetkili, iletişim, aranan pozisyonlar, notlar); `applications.employer_id` ile adaylara bağlanır |
| `admin_users`, `admin_sessions` | Admin hesapları ve oturumları |

Form alanı eklemek veya değiştirmek için yalnızca `shared/form-schema.js` dosyasını düzenleyin. Veriler JSON olarak saklandığı için veritabanı değişikliği gerekmez.

## Başvuru PDF'i ve işlem kaydı

Gönderim kaydedildikten sonra sunucu, başvurunun PDF'ini üretir (`server/lib/pdf.js`). Başvuran kişi bu PDF'i başarı ekranından indirir; admin paneli de aynı PDF'i istediği zaman yeniden üretebilir (`/api/admin/applications/:id/pdf`). PDF şunları içerir:

- Formdaki bütün alanlar, seçilen hizmetler ve ödeme modeli
- Onay kutuları ve her onayın verildiği zaman
- **İşlem kaydı:** formun açılması, her adımın tamamlanması, onaylar, belge yükleme ve gönderim; sunucu kayıt zamanı, IP, tarayıcı bilgisi ve belge özeti (SHA-256)

Cihazdan gelen zamanlar başvuranın cihaz saatine göredir; esas alınan zaman, sunucunun kayıt zamanıdır.

## Güvenlik

- Yüklenen dosyaların türü uzantıya göre değil, içeriğe (magic bytes) bakılarak kontrol edilir. JPG, PNG, WEBP, HEIC ve PDF kabul edilir; JavaScript içeren PDF'ler reddedilir. Sınır dosya başına 10 MB'tır.
- Belgeler web kökünün dışında saklanır ve rastgele adlar alır. Yalnızca oturum açmış admin kullanıcıları API üzerinden açabilir; her görüntüleme ve indirme geçmişe kaydedilir.
- Şifreler bcrypt ile saklanır. Oturum çerezi httpOnly ve SameSite=strict'tir, production'da yalnızca HTTPS ile gönderilir. Durum değiştiren isteklerde ek CSRF kontrolü yapılır ve giriş denemeleri hız sınırına tabidir.
- Sunucu her alanı şemaya göre yeniden doğrular. Şemada olmayan alanlar atılır, gizli koşullu alanlar temizlenir.
- Bot koruması: görünmez tuzak alan, en kısa doldurma süresi, IP başına hız sınırı ve isteğe bağlı Cloudflare Turnstile.
- Mükerrer kayıt önleme: her taslağın tek bir gönderim anahtarı vardır, aynı başvuru iki kez kaydedilmez. Aynı e-posta veya telefonla 10 dakika içinde ikinci başvuru da engellenir.
- Başarı ekranı ancak başvuru veritabanına kaydedildikten sonra gösterilir. Gönderim başarısız olursa bilgiler cihazda kalır ve kullanıcıya açıklayıcı bir mesaj gösterilir.
- Helmet güvenlik başlıkları (CSP vb.) kullanılır. Admin sayfaları arama motorlarına kapalıdır ve önbelleğe alınmaz.

## PDF'e göre bilinçli farklar

- **İmza:** PDF'teki imza bölümü (ad soyad, tarih, imza) kaldırıldı; başvuru, beyanlar onaylanarak online gönderilir ve gönderim zamanı kaydedilir.
- **C5 / C6:** Schengen sorusunda "Evet" seçildiğinde açılan vize türü ve süre/yer alanları kaldırıldı.
- **Belge yükleme (isteğe bağlı):** PDF'de bulunmuyor. Onay adımına eklendi; kaldırmak için şemadaki `belgeler` satırını silmeniz yeterli.
- **B4 "Diğer ise belirtiniz":** PDF'de bu alan yok; B8 ve B10'daki düzene uyulsun diye eklendi.
- **Zorunlu alanlar:** PDF'de işaretli değil. Şu alanlar zorunlu yapıldı: A1, A2 (doğum tarihi), A7, A8, A9, B4, B6, ödeme modeli, KVKK ve doğruluk beyanı.
- **Gönderim:** PDF'deki "kaydedip e-posta ile gönderin" adımının yerini online gönderim aldı.
- **KVKK aydınlatma metni** (`public/kvkk/index.html`) taslak olarak hazırlandı. **Yayından önce hukuk danışmanınızın gözden geçirmesi önerilir.** Formdaki açık rıza metni PDF'deki ile birebir aynıdır.

## Tecrübe kontrolü ve durumlar (v3)

- **Durumlar:** Yeni Başvuru, Beklemede, Eksik Bilgi, Litvanya Programına Alındı, Onaylandı, Reddedildi. Eski "İnceleniyor" kayıtları otomatik olarak "Beklemede"ye taşınır (veritabanı göçü v3).
- **Ehliyet veriliş tarihi (4a):** Zorunlu alan. Tarih başvuru gününden 1 yıl içindeyse formda uyarı ve isteğe bağlı video yükleme alanı (MP4/MOV/WEBM/3GP, en fazla 100 MB) açılır; başvuru "Kanıt gerekli" olarak işaretlenir.
- **Admin:** listede "Kanıt gerekli / Tecrübe doğrulandı" etiketi ve filtresi, üstte uyarı şeridi; detayda "Tecrübe kontrolü" paneli (video oynatıcı, beyan–ehliyet tarihi uyuşmazlığı uyarısı, "tecrübe doğrulandı" butonu, geçmişe kayıt).

## Otomatik yayın (GitHub Actions → cPanel FTP)

`main` dalına her push'ta `.github/workflows/deploy.yml` çalışır: testler geçerse dosyalar FTP ile `berliner-basvuru` klasörüne yüklenir ve `tmp/restart.txt` ile uygulama yeniden başlatılır. `data/` ve `storage/` hiçbir zaman yüklenmez/silinmez.

Kurulum (bir kez): cPanel → FTP Accounts → dizini `berliner-basvuru` olan bir hesap oluşturun; GitHub → Settings → Secrets and variables → Actions'a `FTP_SERVER` (lserver5.atakhosting.com), `FTP_USERNAME`, `FTP_PASSWORD` ekleyin. `package.json` değişirse cPanel'de bir kez "Run NPM Install" + "Restart" gerekir.

## WhatsApp

Başvuru detayında hazır şablonlu (başvuru alındı, tecrübe videosu, eksik belge, beklemede, Litvanya, onay, form linki) WhatsApp mesajı paneli vardır; mesaj düzenlenip `wa.me` ile açılır, gönderim personel tarafından WhatsApp'ta yapılır ve geçmişe kaydedilir.

## Kaynak takibi (başvurular nereden geliyor?)

- Her kanal için ayrı link paylaşın: `https://basvuru.berliner.com.tr/?kaynak=instagram&kampanya=ocak_reklami`. Admin panelindeki **Takip linki oluştur** butonu bu linki hazırlar.
- Linkte etiket yoksa kaynak, yönlendiren siteden (Instagram, Facebook, Google, berliner.com.tr…) veya uygulama içi tarayıcıdan tahmin edilir; hiçbiri yoksa "Direkt" yazılır. Kaynak 30 gün hatırlanır.
- Form açılışları kişisel veri içermeyen günlük sayaçlarla tutulur (`source_visits`), böylece kaynak başına dönüşüm oranı görülür.
- Panelde kaynak tablosu (açılış / başvuru / dönüşüm / kabul), kampanya listesi, kaynak filtresi ve her başvuruda kaynak etiketi vardır.
