/*
 * BERLINER – Lojistik Meslekleri Projesi Ön Başvuru Formu
 * ------------------------------------------------------
 * PDF'deki ("Berliner_Lojistik_On_Basvuru_Formu") bütün alanların TEK kaynağı.
 * Bu dosya hem tarayıcıda (form + admin paneli) hem de sunucuda (doğrulama)
 * kullanılır. Bir alanı değiştirmek / eklemek için yalnızca bu dosyayı düzenleyin.
 *
 * Alan türleri:
 *   text | textarea | date | tel | email | number | radio | checkbox
 *   services (fiyatlı çoklu seçim) | payment (ödeme modeli tablosu)
 *   consent (onay kutusu) | files (belge / video yükleme) | notice (yalnızca bilgi kutusu, veri tutmaz)
 *
 * showIf: { field: 'anahtar', equals: 'deger' } | { field, includes: 'deger' } | { field: 'tarih', withinYears: 1 }
 *   Koşul sağlanmazsa alan gizlenir ve sunucu değeri yok sayar.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FORM_SCHEMA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EVET_HAYIR = [
    { value: 'evet', label: 'Evet' },
    { value: 'hayir', label: 'Hayır' }
  ];

  var KVKK_VERSION = '2026-12-v2';

  var schema = {
    version: '1.0.0',
    kvkkVersion: KVKK_VERSION,
    title: 'Ön Başvuru Formu',
    project: 'Lojistik Meslekleri Projesi',
    tagline: 'A’dan Z’ye Güvenli Almanya Yolu • Ağır Vasıta Şoförlüğü',
    contact: {
      company: 'BERLINER Tercüme & Danışmanlık',
      email: 'proje@berliner.com.tr',
      phone: '+90 312 418 70 70',
      web: 'www.berliner.com.tr'
    },

    steps: [
      /* ---------------------------------------------------------------- 1 */
      {
        id: 'kisisel',
        title: 'Kişisel Bilgiler',
        subtitle: 'Kimlik ve iletişim bilgileriniz',
        icon: 'user',
        fields: [
          { key: 'ad_soyad', code: 'A1', label: 'Adı Soyadı', type: 'text', required: true, col: 'full', icon: 'user', max: 120, autocomplete: 'name', summary: true },
          { key: 'dogum_tarihi', code: 'A2', label: 'Doğum Tarihi', hint: 'GG.AA.YYYY', type: 'date', required: true, col: 'half', icon: 'calendar', past: true, autocomplete: 'bday' },
          { key: 'dogum_yeri', code: 'A2', label: 'Doğum Yeri', type: 'text', col: 'half', icon: 'pin', max: 80 },
          { key: 'medeni_hal', code: 'A3', label: 'Medeni Hâli', type: 'radio', col: 'half', options: [
            { value: 'bekar', label: 'Bekâr' }, { value: 'evli', label: 'Evli' },
            { value: 'bosanmis', label: 'Boşanmış' }, { value: 'dul', label: 'Dul' }
          ] },
          { key: 'cocuk_sayisi', code: 'A4', label: 'Çocuk Sayısı', type: 'radio', col: 'half', options: [
            { value: '0', label: '0' }, { value: '1', label: '1' }, { value: '2', label: '2' },
            { value: '3', label: '3' }, { value: '4+', label: '4+' }
          ] },
          { key: 'adres', code: 'A5', label: 'Adres', type: 'textarea', col: 'full', rows: 2, max: 400, autocomplete: 'street-address' },
          { key: 'pasaport_gecerlilik', code: 'A6', label: 'Pasaport Geçerlilik Tarihi', type: 'date', col: 'third', icon: 'passport' },
          { key: 'telefon', code: 'A7', label: 'Telefon', type: 'tel', required: true, col: 'third', icon: 'phone', autocomplete: 'tel', summary: true },
          { key: 'eposta', code: 'A8', label: 'E-posta', type: 'email', required: true, col: 'third', icon: 'mail', autocomplete: 'email', max: 160, summary: true },
          { key: 'adli_sicil', code: 'A9', label: 'Adli sicil kaydınız var mı?', type: 'radio', required: true, col: 'full', options: EVET_HAYIR }
        ]
      },

      /* ---------------------------------------------------------------- 2 */
      {
        id: 'mesleki',
        title: 'Mesleki Tecrübe',
        subtitle: 'Ehliyet, belgeler ve iş geçmişiniz',
        icon: 'briefcase',
        fields: [
          { key: 'meslek', code: 'B1', label: 'İcra Ettiğiniz Meslek', type: 'text', col: 'half', icon: 'briefcase', max: 120 },
          { key: 'calisma_tercihi', code: 'B7', label: 'Tercih Ettiğiniz Çalışma', type: 'radio', col: 'half', options: [
            { value: 'yakin', label: 'Yakın Mesafe' }, { value: 'uzun', label: 'Uzun Yol' }, { value: 'farketmez', label: 'Fark Etmez' }
          ] },
          { key: 'ehliyet_siniflari', code: 'B4', label: 'Sürücü Belgesi Sınıfları', type: 'checkbox', required: true, col: 'half', options: [
            { value: 'C', label: 'C' }, { value: 'CE', label: 'CE' }, { value: 'D', label: 'D' },
            { value: 'DE', label: 'DE' }, { value: 'diger', label: 'Diğer' }
          ] },
          // Ehliyet kartındaki 4a alanı. 1 yıldan yeniyse aday "tecrübesiz olabilir" olarak işaretlenir (bkz. experienceCheck).
          { key: 'ehliyet_verilis_tarihi', code: '4a', label: 'Sürücü Belgesi Veriliş Tarihi', hint: 'Ehliyetinizin ön yüzündeki 4a alanı', type: 'date', required: true, col: 'half', icon: 'calendar', notFuture: true },
          { key: 'tecrube_uyari', type: 'notice', col: 'full', tone: 'warning', showIf: { field: 'ehliyet_verilis_tarihi', withinYears: 1 },
            title: 'Ehliyetiniz 1 yıldan yeni görünüyor',
            text: 'Sürüş tecrübenizi gösteren kısa bir video (ör. ağır vasıta kullanırken çekilmiş) talep edeceğiz. Videoyu aşağıdan şimdi yükleyebilir veya başvurudan sonra WhatsApp üzerinden gönderebilirsiniz.' },
          { key: 'tecrube_videosu', code: '', label: 'Sürüş tecrübesi videosu (isteğe bağlı)', hint: 'MP4, MOV, WEBM veya 3GP • en fazla 1 video, 100 MB', type: 'files', col: 'full', maxFiles: 1, kind: 'video',
            showIf: { field: 'ehliyet_verilis_tarihi', withinYears: 1 } },
          { key: 'mesleki_belgeler', code: 'B5', label: 'Mesleki Belgeler', type: 'checkbox', col: 'half', options: [
            { value: 'takograf', label: 'Takograf' }, { value: 'kod95', label: 'Kod 95 / SRC' }, { value: 'adr', label: 'ADR' }
          ] },
          // PDF'de B4 "Diğer" için ayrı yazı alanı yok; B8/B10'daki düzenle tutarlı olsun diye eklendi.
          { key: 'ehliyet_diger', code: 'B4', label: 'Diğer ise belirtiniz', type: 'text', col: 'half', max: 120, showIf: { field: 'ehliyet_siniflari', includes: 'diger' } },
          { key: 'surucu_tecrubesi', code: 'B6', label: 'Sürücü Olarak Tecrübeniz', type: 'radio', required: true, col: 'full', options: [
            { value: '6ay-1yil', label: '6 ay – 1 yıl' }, { value: '1-3', label: '1 – 3 yıl' }, { value: '3-5', label: '3 – 5 yıl' },
            { value: '5-10', label: '5 – 10 yıl' }, { value: '10+', label: '10 yıl +' }
          ] },
          { key: 'onceki_calismalar', code: 'B2', label: 'Daha Önceki Çalışmalarınız', hint: 'Firma, görev ve yıl aralığı', type: 'textarea', col: 'full', rows: 3, max: 2000 },
          { key: 'diger_araclar', code: 'B8', label: 'Kullanabildiğiniz Diğer Araçlar', type: 'checkbox', col: 'half', options: [
            { value: 'forklift', label: 'Forklift' }, { value: 'vinc', label: 'Vinç' }, { value: 'diger', label: 'Diğer' }
          ] },
          { key: 'diger_araclar_aciklama', code: 'B8', label: 'Diğer ise belirtiniz', type: 'text', col: 'half', icon: 'forklift', max: 200, showIf: { field: 'diger_araclar', includes: 'diger' } },
          { key: 'ozel_beceriler', code: 'B3', label: 'Özel Becerileriniz', type: 'textarea', col: 'half', rows: 3, max: 1000 },
          { key: 'diger_beceriler', code: 'B9', label: 'Şoförlük Haricindeki Becerileriniz', type: 'textarea', col: 'half', rows: 3, max: 1000 }
        ]
      },

      /* ---------------------------------------------------------------- 3 */
      {
        id: 'arac',
        title: 'Araç Deneyimi',
        subtitle: 'Kullandığınız araç ve dorse tiplerini işaretleyin (birden fazla seçilebilir)',
        icon: 'truck',
        fields: [
          { key: 'arac_tipleri', code: 'B10', label: 'Hangi araçları kullandınız?', type: 'checkbox', col: 'full', layout: 'grid', options: [
            { value: 'tenteli', label: 'Tenteli Dorse' }, { value: 'frigorifik', label: 'Frigorifik Dorse' }, { value: 'tanker', label: 'Tanker Dorse' },
            { value: 'konteyner', label: 'Konteyner Dorse' }, { value: 'cift', label: 'Çift Dorse' }, { value: 'seytan', label: 'Şeytan Dorse' },
            { value: 'silobas', label: 'Silobas Dorse' }, { value: 'hafriyat', label: 'Hafriyat Kamyonu' }, { value: 'yuk', label: 'Yük Kamyonu' },
            { value: 'beton', label: 'Beton Mikser Kamyonu' }, { value: 'otobus', label: 'Otobüs / Midibüs' }, { value: 'diger', label: 'Diğer' }
          ] },
          { key: 'arac_diger', code: 'B10', label: 'Diğer ise belirtiniz', type: 'text', col: 'full', icon: 'truck', max: 200, showIf: { field: 'arac_tipleri', includes: 'diger' } }
        ]
      },

      /* ---------------------------------------------------------------- 4 */
      {
        id: 'almanya',
        title: 'Neden Almanya?',
        subtitle: 'Motivasyonunuz, beklentileriniz ve geçmiş seyahatleriniz',
        icon: 'globe',
        fields: [
          { key: 'neden_almanya', code: 'C1', label: 'Almanya’da neden çalışmak istiyorsunuz?', type: 'textarea', col: 'full', rows: 3, max: 2000 },
          { key: 'akraba_var_mi', code: 'C2', label: 'Almanya’da akrabanız / arkadaşınız var mı?', type: 'radio', col: 'half', options: EVET_HAYIR },
          { key: 'akraba_nerede', code: 'C2', label: 'Varsa nerede?', type: 'text', col: 'half', icon: 'map', max: 200, showIf: { field: 'akraba_var_mi', equals: 'evet' } },
          { key: 'yasam_yeri', code: 'C3', label: 'Almanya’da nerede yaşamak istersiniz ve neden?', hint: 'NRW, Hamburg, Aşağı Saksonya, Hessen, Baden-Württemberg, Berlin', type: 'textarea', col: 'full', rows: 2, max: 1000 },
          { key: 'schengen', code: 'C4', label: 'Almanya / Schengen’e gittiniz mi?', type: 'radio', col: 'full', options: EVET_HAYIR },
          { key: 'yabancilar_dairesi', code: 'C7', label: 'Yabancılar Dairesi ile sorun yaşadınız mı?', type: 'radio', col: 'half', options: EVET_HAYIR },
          { key: 'yabancilar_aciklama', code: 'C7', label: 'Evet ise açıklayınız', type: 'text', col: 'half', icon: 'info', max: 500, showIf: { field: 'yabancilar_dairesi', equals: 'evet' } },
          { key: 'hazirlik', code: 'C8', label: 'Almanya’daki yaşam için kendinizi nasıl hazırladınız?', hint: 'Almanca seviyeniz, araştırmalarınız vb.', type: 'textarea', col: 'full', rows: 3, max: 2000 },
          { key: 'beklenen_maas', code: 'C9', label: 'Ne kadar kazanmak istersiniz?', hint: 'Aylık brüt, Euro', type: 'number', col: 'full', icon: 'euro', min: 0, maxValue: 100000 }
        ]
      },

      /* ---------------------------------------------------------------- 5 */
      {
        id: 'ek_hizmetler',
        title: 'Ek Hizmetler',
        subtitle: 'İhtiyaç duyabileceğiniz opsiyonel hizmetler',
        icon: 'cart',
        fields: [
          { key: 'ek_hizmetler', code: '', label: 'Opsiyonel hizmetler', hint: 'İlgilendiklerinizi işaretleyin (sonradan da talep edilebilir)', type: 'services', col: 'full', options: [
            { value: 'almanca_kursu', label: '40 haftalık online Almanca kursu (A1–B1)', price: 1500 },
            { value: 'es_81a', label: 'Eş için 81a vize ön onay başvurusu', price: 1000 },
            { value: 'cocuk_81a', label: 'Çocuk başına 81a vize ön onay (16 yaş altı)', price: 500, perUnit: true },
            { value: 'okul_kres', label: 'Çocukların okul / kreş kayıt işlemleri', price: 250 },
            { value: 'daire', label: 'Aileye uygun kiralık daire bulma', price: 500 },
            { value: 'yas_45', label: '45 yaş üstü başvuru farkı (en fazla 47 yaş)', price: 1000 },
            { value: 'is_degisikligi', label: 'Almanya’da iş yeri değişikliği işlemi', price: 1000 },
            { value: 'litvanya_kod95', label: 'Litvanya üzerinden Kod 95 (full paket)', price: 1500 }
          ] }
        ]
      },

      /* ---------------------------------------------------------------- 6 */
      {
        id: 'odeme',
        title: 'Ödeme Modeli',
        subtitle: 'Temel hizmet bedeli için size uygun ödeme planını seçin',
        icon: 'payment',
        fields: [
          { key: 'odeme_modeli', code: '', label: 'Ödeme modeli', type: 'payment', required: true, col: 'full',
            intro: 'Tabloda her modelde hangi aşamada ne kadar ödeyeceğiniz gösterilir. Size uygun modeli seçin.',
            stages: [
              { no: 1, title: 'Sözleşme imzalanınca', sub: 'Dosya açılışı' },
              { no: 2, title: 'Vize ön onayı çıkınca', sub: '81a ön onay' },
              { no: 3, title: 'Vize çıkınca', sub: 'Pasaporta işlendiğinde' },
              { no: 4, title: 'Almanya’da', sub: 'İlk maaştan itibaren, aylık' }
            ],
            options: [
              { value: 'model1', label: '1. Model', sub: 'Tamamı Türkiye’de', badge: 'En düşük toplam', amounts: [1000, 1000, 1500, 0], turkey: 3500, germanyNote: 'Almanya’da ödeme yok', total: 3500 },
              { value: 'model2', label: '2. Model', sub: 'Yarısı Almanya’da', badge: 'Dengeli', amounts: [1000, 1000, 0, 2000], turkey: 2000, germanyNote: '4 taksit × 500 €', total: 4000 },
              { value: 'model3', label: '3. Model', sub: 'Çoğu Almanya’da', badge: 'Türkiye’de en az', amounts: [1000, 500, 0, 3000], turkey: 1500, germanyNote: '6 taksit × 500 €', total: 4500 }
            ],
            notes: [
              'Almanya’daki taksitler, ilk maaşınızı aldığınız gün itibarıyla aylık 500 € eşit taksitlerle ödenir.',
              'Vize ön onayı çıktıktan sonra ilgili Alman kurumuna ayrıca 411 € havale edilir (BERLINER hizmet bedelinden ayrıdır).',
              'Opsiyonel hizmet ücretleri temel hizmet bedeline dâhil değildir.'
            ]
          }
        ]
      },

      /* ---------------------------------------------------------------- 7 */
      {
        id: 'onay',
        title: 'Onay',
        subtitle: 'Beyanları onaylayın ve başvurunuzu tamamlayın',
        icon: 'shield',
        fields: [
          { key: 'kvkk_acik_riza', code: '', type: 'consent', required: true, col: 'full', tone: 'highlight', link: 'kvkk',
            label: 'KVKK Açık Rıza Beyanı: 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında, kişisel verilerimin ve iletişim bilgilerimin BERLINER ve paydaşları tarafından yasadaki esaslar çerçevesinde toplanmasına, kaydedilmesine, işlenmesine, saklanmasına ve Almanya’daki şirketler ve paydaşlar ile ticari amaçla paylaşılmasına peşinen izin verdiğimi kabul, beyan ve taahhüt ederim.',
            requiredMessage: 'Başvurunuzun işlenebilmesi için KVKK açık rıza beyanını onaylamanız gerekir.' },
          { key: 'dogruluk_beyani', code: '', type: 'consent', required: true, col: 'full',
            label: 'Bu formda verdiğim bilgilerin doğru ve eksiksiz olduğunu, Bilgilendirme Kitapçığı’nı okuduğumu ve proje koşullarını anladığımı beyan ederim.',
            requiredMessage: 'Devam etmek için bu beyanı onaylamanız gerekir.' },
          { key: 'sozlesme_ornegi', code: '', type: 'consent', col: 'full',
            label: 'Yaptığım tercihler ve verdiğim bilgiler dikkate alınarak tarafıma sözleşme örneği göndermenizi rica ederim.' },
          // PDF'de belge yükleme alanı yoktur. İsteğe bağlı olarak eklendi; kaldırmak için bu satırı silin.
          { key: 'belgeler', code: '', label: 'Belgeleriniz (isteğe bağlı)', hint: 'Pasaport, sürücü belgesi, SRC / Kod 95 vb. JPG, PNG, WEBP, HEIC veya PDF • en fazla 5 dosya, dosya başı 10 MB', type: 'files', col: 'full', maxFiles: 5 }
        ]
      }
    ],

    // Ehliyet sınıfına göre tahmini meslek (B4). Admin panelinde sütun ve filtre olarak kullanılır.
    professions: [
      { value: 'tir', label: 'TIR Şoförü', de: 'Berufskraftfahrer CE', licenses: ['CE'] },
      { value: 'kamyon', label: 'Kamyon Şoförü', de: 'Lkw-Fahrer C', licenses: ['C'] },
      { value: 'otobus', label: 'Otobüs Şoförü', de: 'Busfahrer D', licenses: ['D', 'DE'] }
    ],

    statuses: [
      { value: 'yeni', label: 'Yeni Başvuru', color: 'blue' },
      { value: 'beklemede', label: 'Beklemede', color: 'amber' },
      { value: 'eksik_bilgi', label: 'Eksik Bilgi', color: 'orange' },
      { value: 'litvanya', label: 'Litvanya Programına Alındı', color: 'purple' },
      { value: 'onaylandi', label: 'Onaylandı', color: 'green' },
      { value: 'reddedildi', label: 'Reddedildi', color: 'red' }
    ],

    // İşlem kaydı (audit trail) olayları: formda, admin panelinde ve PDF'te aynı adlarla gösterilir.
    auditEvents: {
      form_acildi: 'Başvuru formu açıldı',
      taslak_geri_yuklendi: 'Kaydedilmiş taslak geri yüklendi',
      adim_tamamlandi: 'Adım tamamlandı',
      onay_verildi: 'Onay verildi',
      onay_geri_alindi: 'Onay geri alındı',
      belge_yuklendi: 'Belge yüklendi',
      belge_kaldirildi: 'Belge kaldırıldı',
      son_kontrol: 'Son kontrol ekranı görüntülendi',
      gonder_tiklandi: 'Başvuruyu Gönder butonuna basıldı',
      sunucu_alindi: 'Başvuru sunucuya ulaştı ve kaydedildi',
      pdf_olusturuldu: 'Başvuru PDF belgesi oluşturuldu'
    },

    upload: {
      maxBytes: 10 * 1024 * 1024,
      accept: '.jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf',
      acceptImages: '.jpg,.jpeg,.png,.webp,.heic,.heif,image/*',
      videoMaxBytes: 100 * 1024 * 1024,
      acceptVideo: '.mp4,.mov,.m4v,.webm,.3gp,video/mp4,video/quicktime,video/webm,video/3gpp,video/*'
    },

    // Tecrübe kuralı: ehliyet bu kadar yıldan yeniyse kanıt (video) istenir
    experienceMinYears: 1
  };

  /* ---------- yardımcılar (tarayıcı + sunucu) ---------- */
  schema.allFields = function () {
    var out = [];
    schema.steps.forEach(function (s) { s.fields.forEach(function (f) { out.push(f); }); });
    return out;
  };
  schema.field = function (key) {
    var all = schema.allFields();
    for (var i = 0; i < all.length; i++) if (all[i].key === key) return all[i];
    return null;
  };
  schema.isVisible = function (field, data) {
    if (!field.showIf) return true;
    var v = data[field.showIf.field];
    if (field.showIf.equals !== undefined) return v === field.showIf.equals;
    if (field.showIf.includes !== undefined) return Array.isArray(v) && v.indexOf(field.showIf.includes) !== -1;
    if (field.showIf.withinYears !== undefined) return schema.isWithinYears(v, field.showIf.withinYears);
    return true;
  };
  schema.optionLabel = function (field, value) {
    if (!field.options) return value;
    for (var i = 0; i < field.options.length; i++) if (field.options[i].value === value) return field.options[i].label;
    return value;
  };
  /** Seçilen ehliyet sınıflarından tahmini meslek(ler)i döndürür: ['tir', 'kamyon', ...] */
  schema.estimateProfessions = function (licenses) {
    var l = Array.isArray(licenses) ? licenses : [];
    return schema.professions.filter(function (p) {
      return p.licenses.some(function (x) { return l.indexOf(x) !== -1; });
    }).map(function (p) { return p.value; });
  };
  schema.professionLabel = function (v) {
    for (var i = 0; i < schema.professions.length; i++) if (schema.professions[i].value === v) return schema.professions[i].label;
    return v;
  };
  /** Tarih (YYYY-AA-GG) bugünden geriye `years` yıl içinde mi? */
  schema.isWithinYears = function (iso, years, now) {
    var d = schema.parseDate(iso);
    if (!d) return false;
    now = now || new Date();
    var limit = new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate()));
    return d > limit && d <= now;
  };
  var CLAIMED_MIN_YEARS = { '6ay-1yil': 0.5, '1-3': 1, '3-5': 3, '5-10': 5, '10+': 10 };
  /**
   * Ehliyet tarihine göre tecrübe kontrolü.
   * needsProof: ehliyet experienceMinYears'tan yeni → video kanıtı gerekli
   * mismatch: beyan edilen tecrübe ehliyetin yaşından fazla
   */
  schema.experienceCheck = function (data, now) {
    now = now || new Date();
    var d = schema.parseDate(data && data.ehliyet_verilis_tarihi);
    if (!d) return { needsProof: false, mismatch: false, licenseYears: null };
    var years = (now - d) / (365.25 * 24 * 3600 * 1000);
    var claimed = CLAIMED_MIN_YEARS[data.surucu_tecrubesi];
    return {
      needsProof: schema.isWithinYears(data.ehliyet_verilis_tarihi, schema.experienceMinYears, now),
      mismatch: claimed !== undefined && claimed > years + 0.01,
      licenseYears: Math.max(0, Math.round(years * 10) / 10)
    };
  };
  schema.statusLabel = function (v) {
    for (var i = 0; i < schema.statuses.length; i++) if (schema.statuses[i].value === v) return schema.statuses[i].label;
    return v;
  };

  /* Ortak doğrulama kuralları: tek bir alan için hata mesajı döndürür (yoksa null). */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  schema.normalizePhone = function (v) {
    var d = String(v || '').replace(/[^\d+]/g, '');
    return d;
  };
  schema.parseDate = function (v) {
    // ISO (YYYY-MM-DD) bekler
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return d;
  };
  schema.formatDateTR = function (iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? m[3] + '.' + m[2] + '.' + m[1] : (iso || '');
  };

  schema.validateField = function (field, value, data) {
    var empty = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
    if (field.type === 'consent') {
      if (field.required && value !== true) return field.requiredMessage || 'Bu onay zorunludur.';
      return null;
    }
    if (empty) {
      if (!field.required) return null;
      if (field.type === 'radio' || field.type === 'payment') return 'Lütfen bir seçim yapın.';
      if (field.type === 'checkbox') return 'Lütfen en az bir seçenek işaretleyin.';
      if (field.type === 'signature') return 'Lütfen imzanızı atın veya ıslak imzanızın fotoğrafını yükleyin.';
      return 'Bu alan zorunludur.';
    }
    switch (field.type) {
      case 'text':
      case 'textarea': {
        var s = String(value).trim();
        if (field.required && !s) return 'Bu alan zorunludur.';
        if (field.max && s.length > field.max) return 'En fazla ' + field.max + ' karakter girebilirsiniz.';
        if (field.key === 'ad_soyad' && s.split(/\s+/).filter(Boolean).length < 2) return 'Lütfen adınızı ve soyadınızı birlikte yazın.';
        if (field.mustMatch && data) {
          var other = String(data[field.mustMatch] || '').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
          if (other && s.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ') !== other) return 'İmza bölümündeki ad soyad, 1. adımdaki ile aynı olmalıdır.';
        }
        return null;
      }
      case 'email':
        if (String(value).length > (field.max || 160) || !EMAIL_RE.test(String(value).trim())) return 'Geçerli bir e-posta adresi girin (ör. ad@ornek.com).';
        return null;
      case 'tel': {
        var digits = String(value).replace(/\D/g, '');
        if (digits.length < 10 || digits.length > 15) return 'Geçerli bir telefon numarası girin (ör. 0532 123 45 67).';
        return null;
      }
      case 'date': {
        var d = schema.parseDate(value);
        if (!d) return 'Geçerli bir tarih girin (GG.AA.YYYY).';
        var now = new Date();
        if (field.past) {
          if (d >= now) return 'Doğum tarihi bugünden önce olmalıdır.';
          if (now.getUTCFullYear() - d.getUTCFullYear() > 100) return 'Lütfen doğum tarihinizi kontrol edin.';
          if (now.getUTCFullYear() - d.getUTCFullYear() < 16) return 'Lütfen doğum tarihinizi kontrol edin.';
        }
        if (field.notFuture) {
          if (d > now) return 'Tarih bugünden sonra olamaz.';
          if (d.getUTCFullYear() < 1950) return 'Lütfen tarihi kontrol edin.';
        }
        if (d.getUTCFullYear() < 1900 || d.getUTCFullYear() > now.getUTCFullYear() + 30) return 'Lütfen tarihi kontrol edin.';
        return null;
      }
      case 'number': {
        var n = Number(String(value).replace(/\./g, '').replace(',', '.'));
        if (!isFinite(n) || n < (field.min || 0)) return 'Lütfen geçerli bir tutar girin.';
        if (field.maxValue && n > field.maxValue) return 'Lütfen tutarı kontrol edin.';
        return null;
      }
      case 'radio':
      case 'payment': {
        var ok = field.options.some(function (o) { return o.value === value; });
        return ok ? null : 'Geçersiz seçim.';
      }
      case 'checkbox':
      case 'services': {
        if (!Array.isArray(value)) return 'Geçersiz seçim.';
        var allowed = field.options.map(function (o) { return o.value; });
        for (var i = 0; i < value.length; i++) if (allowed.indexOf(value[i]) === -1) return 'Geçersiz seçim.';
        return null;
      }
      default:
        return null;
    }
  };

  /* ------------------------------------------------ başvuru kaynağı (nereden geldi) */
  schema.sources = [
    { value: 'instagram', label: 'Instagram', color: '#d6249f' },
    { value: 'facebook', label: 'Facebook', color: '#1877f2' },
    { value: 'tiktok', label: 'TikTok', color: '#111827' },
    { value: 'youtube', label: 'YouTube', color: '#ff0000' },
    { value: 'whatsapp', label: 'WhatsApp', color: '#1fa855' },
    { value: 'google', label: 'Google', color: '#4285f4' },
    { value: 'web', label: 'berliner.com.tr', color: '#e30613' },
    { value: 'linkedin', label: 'LinkedIn', color: '#0a66c2' },
    { value: 'telegram', label: 'Telegram', color: '#229ed9' },
    { value: 'eposta', label: 'E-posta', color: '#64748b' },
    { value: 'sms', label: 'SMS', color: '#0ea5e9' },
    { value: 'qr', label: 'QR / Broşür', color: '#f59e0b' },
    { value: 'arama', label: 'Diğer arama motoru', color: '#6366f1' },
    { value: 'diger_site', label: 'Başka bir site', color: '#94a3b8' },
    { value: 'direkt', label: 'Direkt / bilinmiyor', color: '#cbd5e1' }
  ];
  var SOURCE_ALIASES = { ig: 'instagram', insta: 'instagram', fb: 'facebook', meta: 'facebook', tt: 'tiktok', yt: 'youtube',
    wa: 'whatsapp', wp: 'whatsapp', site: 'web', website: 'web', berliner: 'web', mail: 'eposta', email: 'eposta', 'e-posta': 'eposta',
    li: 'linkedin', tg: 'telegram', brosur: 'qr', afis: 'qr', el_ilani: 'qr', direct: 'direkt' };
  function slug(v, max) {
    var map = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u' };
    return String(v == null ? '' : v).toLocaleLowerCase('tr-TR').replace(/[çğıiöşü]/g, function (c) { return map[c] || c; })
      .replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, max || 40);
  }
  schema.slug = slug;
  /** ?kaynak=IG → 'instagram'; bilinmeyen değerler kısa bir etiket olarak korunur */
  schema.normalizeSource = function (raw) {
    var s = slug(raw, 40);
    if (!s) return null;
    return SOURCE_ALIASES[s] || s;
  };
  /** Yönlendiren sitenin adresine veya uygulama içi tarayıcıya göre kaynak tahmini */
  schema.sourceFromReferrer = function (host, userAgent) {
    var h = String(host || '').toLowerCase().replace(/^www\./, '');
    var ua = String(userAgent || '');
    if (h) {
      if (/(^|\.)instagram\.com$/.test(h)) return 'instagram';
      if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(h)) return 'facebook';
      if (/(^|\.)tiktok\.com$/.test(h)) return 'tiktok';
      if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return 'youtube';
      if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(h)) return 'whatsapp';
      if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(h)) return 'linkedin';
      if (/(^|\.)(t\.me|telegram\.org)$/.test(h)) return 'telegram';
      if (/(^|\.)google\.[a-z.]+$/.test(h)) return 'google';
      if (/(^|\.)(bing\.com|yandex\.[a-z.]+|duckduckgo\.com|yahoo\.com)$/.test(h)) return 'arama';
      if (/(^|\.)berliner\.com\.tr$/.test(h)) return 'web';
      return 'diger_site';
    }
    if (/Instagram/.test(ua)) return 'instagram';
    if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'facebook';
    if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'tiktok';
    if (/LinkedInApp/.test(ua)) return 'linkedin';
    return 'direkt';
  };
  schema.sourceLabel = function (v) {
    if (!v) return 'Bilinmiyor (eski kayıt)';
    var s = schema.sources.find(function (x) { return x.value === v; });
    return s ? s.label : v.charAt(0).toLocaleUpperCase('tr-TR') + v.slice(1).replace(/_/g, ' ');
  };
  schema.sourceColor = function (v) {
    var s = schema.sources.find(function (x) { return x.value === v; });
    return s ? s.color : '#94a3b8';
  };

  return schema;
});
