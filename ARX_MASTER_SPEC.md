# ARX — Master Ürün, Mimari ve Otonom İnşa Spesifikasyonu (v1.0)

> **Ürün Adı:** **Arx** *(Latince: kale, hisar, kontrol kulesi)*
> **Kategori:** 360° Otonom Yazılım Kalite, Güvenlik ve Üretim Kontrol Sistemi (Agent Harness & AI CTO Platformu)
> **Motto:** *"Herkes istediği projeyi, bozulmadan ve üretim standartlarında yapabilecek."*
> **Belge Statüsü:** Bu dosya, **Arx** projesinin tek yetkili kaynak dokümanıdır (Single Source of Truth). Projeyi inşa eden her geliştirme ajanı hem **ürünün kendisini** hem de **kendi çalışma disiplinini** bu dokümana göre yürütmek zorundadır.

---

## 0. Ajan Çalışma Anayasası (Meta-Dogfooding: Arx'i Arx Gibi İnşa Et)

> [!IMPORTANT]
> **ALTIN KURAL:** Arx, kaotik "vibe coding"i bitirmek için tasarlanmış bir mühendislik sistemidir. Bu nedenle **Arx'in kendi kaynak kodu da ilk satırdan itibaren Arx'in kendi mühendislik disipliniyle inşa edilmek zorundadır.** Bu projeyi geliştirirken aşağıdakiler öneri değil, değiştirilemez çalışma kurallarıdır.

### 0.1 Zorunlu Geliştirme Döngüsü (`Plan -> İnşa -> Doğrula -> Hafıza -> Rapor`)

1. **Önce Hafıza ve Anayasa, Sonra Kod:** Tek bir satır kaynak kodu yazmadan önce mevcut çalışma dizininde (repo kökünde) Arx'in kendi proje hafızasını kur:
   - `AGENTS.md` (<= 200 satır, tek kaynaklı kural dosyası)
   - `CLAUDE.md` (`@AGENTS.md` ince köprüsü)
   - `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/STATUS.md` (<= 50 satır!)
2. **Önce Planla, Kapsamı Kilitle:** Her sprint/adım öncesinde hangi dosyaların ekleneceğini, hangi kontratların etkileneceğini ve hangi testlerin yazılacağını netleştir; kapsam dışı (Bölüm 13.3) hiçbir özelliğe sapma.
3. **Küçük, Atomik ve Doğrulanmış İlerleme:** Her mantıksal adımı (Adım 1..7) tek seferde şişirmeden tamamla; adım sonunda **deterministik kalite kapısını** fiilen çalıştırıp geçmeden bir sonraki adıma geçme:
   - `pnpm typecheck` (0 hata)
   - `pnpm lint` (0 hata)
   - `pnpm test` (%100 yeşil)
   - `pnpm build` (temiz derleme)
   - `docs/STATUS.md` satır sayısı `<= 50` kontrolü
4. **Sınırlı Otonom Tamir Protokolü (Anti-Loop Kuralı):**
   - Bir tip, lint, test veya build hatası çıktığında körlemesine deneme-yanılma yapma; önce kök nedeni teşhis et.
   - Aynı sorun için **en fazla 3 tamir denemesi** yap.
   - **Aynı hata imzası arka arkaya 2 kez tekrarlanırsa dur:** Kodda tahribat yapma, kök neden analizini, denenen çözümleri ve net karar seçeneklerini kullanıcıya raporla.
5. **Sıfır Slop ve Sıfır Güvenlik Tavizi (Kendi Kodumuzda da Yasaklar):**
   - `any` kaçışı, boş `catch {}` blokları, sessizce yutulan hatalar, yorumlanmış ölü kod blokları ve `// TODO` bırakmak **yasaktır**.
   - Tek bir dosya 400 satırı aşmamalı; iş mantığı saf, test edilebilir küçük modüllere bölünmelidir.
   - Hardcoded secret, test dışı sahte geçişler (`test.skip` ile hata gizleme) ve Windows'u kıran Bash bağımlılıkları (`sh`, `grep`, `sed`, `chmod`) **kesinlikle yasaktır**.
   - Alınan her önemli teknik karar (kütüphane seçimi, şema kararı, ödünleşim) anında `docs/DECISIONS.md` dosyasına ADR formatında eklenir.
6. **Bootstrap Self-Dogfooding:** Dalga 1 tamamlandığında inşa ettiğimiz `arx` CLI'yı doğrudan **kendi repo kökümüzde (`arx check`)** çalıştır. Arx kendi kodunu `0 Blocker` ile **YEŞİL** onaylamadan Dalga 1 tamamlanmış sayılmaz.
7. **Trafik Işığı İlerleme Kartı (İnsan Dilinde Raporlama):** Her büyük adım tamamlandığında kullanıcıya şu standart formatta kısa, net bir durum özeti sun:
   - **Tamamlanan Adım:** (1–2 cümle)
   - **Kalite Kapısı Durumu:** 🟢/🟡/🔴 (`typecheck`, `lint`, `test`, `build`, `STATUS.md` satır sayısı)
   - **Güncellenen Hafıza/ADR:** (Varsa alınan kararlar)
   - **Sıradaki Adım:** (Bir sonraki somut hedef)

---

## 1. Yönetici Özeti ve Vizyon

Yapay zeka ile yazılım geliştirme hızı 10 kat arttı; ancak **yazılımı doğrulama, koruma ve üretim kalitesine getirme disiplini** bu hıza yetişemedi. Mevcut araçlar yalnızca kod üretmeye veya dar tekil kontroller yapmaya odaklanıyor. Sonuç, sektörün en büyük kör noktası olan **"Kod derleniyor ama ürün bozuk"** sendromudur:

- Birim testler geçer ama mobilde arayüz taşar.
- Uygulama açılır ama bir API endpoint'i yetkisiz (auth/RLS eksik) kalır.
- Yeni bir özellik eklenir ama 3 gün önce çalışan ödeme akışı sessizce kırılır.
- Tasarım sistemi bypass edilir, erişilebilirlik kontrastı çöker, bundle boyutu 3 MB şişer, SEO ve gizlilik kuralları unutulur.

**Arx**, yazılım geliştirme yaşam döngüsündeki **tüm metrikleri (kod, mimari, test, güvenlik, tasarım, erişilebilirlik/UX, performans, SEO, operasyonel hazırlık ve ajan verimliliği)** tek bir deterministik motor altında birleştiren, puanlayan, fiziksel kapılarla (hooks/CI) zorunlu kılan ve hataları **sınırlı otonom döngülerle kendi kendine tamir ettiren** uçtan uca bir mühendislik sistemidir.

### İki Fazlı (Üç Aşamalı) Büyüme Stratejisi

1. **Faz 1 — Arx Core & CLI (`CLI + Agent Harness + MCP`):**
   Claude Code, Cursor ve Codex kullanan geliştiriciler, vibe coder'lar ve yazılım ajansları için tek komutla (`npx arx init`) kurulan, sıfır LLM sunucu maliyetli 360° kalite, güvenlik ve regresyon kontrol motoru.
2. **Faz 2A — Köprü Ürün (`Arx Studio Local` — `npx arx ui`):**
   Aynı `@arx/core` motorunun üzerine kurulan, sıfır sunucu maliyetiyle kullanıcının yerel AI aracını yöneten, teknik jargonsuz "Trafik Işığı + 10 Eksenli Sağlık Radarı" masaüstü/yerel web kokpiti.
3. **Faz 2B — Kitlesel Bulut Platformu (`Arx Cloud` — AI CTO SaaS):**
   Kanıtlanmış motor ve arayüzün izole bulut çalışma ortamları, tek tıkla güvenli yayınlama ve dahili LLM yönlendirme ile teknik bilgisi sıfır girişimcilere sunulması.

---

## 2. Çözdüğü 6 Kök Problem ve Rekabet Konumlandırması

### Çözdüğü Kök Problemler

| # | Problem | Kök Neden | Arx'in Çözümü |
| :--- | :--- | :--- | :--- |
| **1** | **"Kod Derleniyor Ama Ürün Bozuk" Kör Noktası** | Lint/test sadece sözdizimi ve dar mantığı görür; görsel kırılma, performans, güvenlik ve UX ölçülmez. | 10 sütunlu 360° metrik kontrolü (koddan mobil görsel taşmaya, RLS güvenliğinden Core Web Vitals'a kadar). |
| **2** | **Regresyon (Bozulma) Krizi** | Ajan yeni özellik eklerken eski akışları ve mimari sınırları fark etmeden bozar. | Katmanlı kalite kapıları, otomatik E2E duman testleri, mimari sınır kuralları ve checkpoint geri alma. |
| **3** | **Bağlam Çürümesi ve `.md` Yükü** | Kurallar dağılır, dokümanlar eskir, ajan uzun sohbette talimatları unutur. | Tek kaynaklı `AGENTS.md` (<200 satır), `STATUS.md` (<=50 satır zorunlu `doc-lint`), otomatik adaptör senkronizasyonu. |
| **4** | **Vibe-Code Güvenlik Açıkları** | Standart tarayıcılar eksik Auth/RLS, imzasız webhook, açık CORS veya PII log sızıntısını kaçırır. | Framework farkındalıklı özel AST güvenlik motoru + yayın öncesi Hard Gate (veto) mekanizması. |
| **5** | **Araç Parçalanması ve Gürültü** | 12 farklı aracı kurup 800 satırlık log okumak hem insanı hem ajanı boğar. | Meta-orkestratör + Tekil JSON Bulgu Şeması + Proje Profiline göre önceliklendirilmiş Tamir Kuyruğu. |
| **6** | **Sonsuz Tamir Döngüleri** | Ajan aynı hatayı çözmeye çalışırken 20 tur dönüp yüksek kredi yakar ve kodu daha çok bozar. | Hata parmak izli (fingerprint) Sınırlı Tamir Durum Makinesi (`max 3 deneme` + güvenli eskalasyon). |

### 2026 Pazar Karşılaştırması ve Rekabet Hendekleri

| Çözüm Kategorisi | Örnekler | Güçlü Yönü | Eksik Kaldığı Yer | Arx'in Farkı (Moat) |
| :--- | :--- | :--- | :--- | :--- |
| **SDD / Prompt Kitleri** | GitHub Spec Kit, OpenSpec | Planlama ve spec disiplini | Çalıştırılabilir doğrulama, tasarım, performans ve güvenlik motoru yok | Statik `.md` değil, **deterministik ölçüm + fiziksel hook + otomatik tamir** |
| **AI Kodlama Ajanları** | Claude Code, Cursor, Codex | Güçlü kod üretimi | Kendi ürettiği kodu 360° bağımsız denetleyen kalite/güvenlik katmanı yok | Rakip değil; tüm ajanların üzerine takılan **tarafsız denetim ve koruma kalesi** |
| **Klasik Analiz Araçları** | SonarQube, Snyk, Lighthouse, Axe | Tek bir alanda derin analiz | Parçalı, kurumsal/ağır, AI ajan tamir döngüsüne ve vibe-code açıklarına uyumsuz | Hepsini orkestre edip **tek skor + ajan tamir kuyruğu + insan özetine** dönüştürür |
| **Hızlı Prototip Araçları** | Lovable, Bolt, v0 | 5 dakikada ilk demo | Proje büyüdükçe kırılır; güvenlik, mimari ve regresyon disiplini zayıf | Faz 2'de sadece prototip değil, **10 sütunda denetlenmiş üretim yazılımı** üretir |

---

## 3. 360° Metrik Taksonomisi: 10 Sütunlu Tam Metrik Kataloğu

**Arx**, **"sıfırdan yazma, mevcut en iyi motorları orkestre et + AI kör noktaları için özel analizörler yaz"** ilkesiyle yazılım kalitesinin tamamını **10 ana sütunda** toplar.

> **Katman Anahtarı:**
> - **T1 (Anlık / Post-Edit):** < 3 saniye — her ajan değişikliğinde veya commit öncesi.
> - **T2 (Görev / PR Kapısı):** 15–45 saniye — özellik tamamlanırken, `git push` ve CI'da.
> - **T3 (Tam 360° Denetim):** 1–3 dakika — yayın öncesi, gece taraması veya `arx audit --full` komutunda.

### Sütun 1: Kod Kalitesi ve Bakım (`CODE`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `CODE-01` | Statik Tip Güvenliği | `tsc --noEmit` / `pyright` / `go vet` | T1 | 0 hata | Auto / Agent |
| `CODE-02` | Kod Stili ve Statik Lint | Biome / ESLint / Ruff | T1 | 0 hata, <=5 uyarı | Auto |
| `CODE-03` | Format Tutarlılığı | Biome / Prettier | T1 | %100 uyumlu | Auto |
| `CODE-04` | AI Slop Kalıpları | **Özel AST Analizörü** (`any` kaçışı, boş `catch {}`, `// TODO` bırakma, sahte/var olmayan paket importu, ölü yorum blokları) | T1/T2 | 0 kritik slop | Agent |
| `CODE-05` | Ölü Kod & Kullanılmayan Dosya/Export | Knip / Vulture | T2 | 0 kullanılmayan dosya/paket | Auto / Agent |
| `CODE-06` | Bilişsel Karmaşıklık & Dosya Şişmesi | AST complexity analyzer | T2 | Fonksiyon <= 15 karmaşıklık, dosya <= 400 satır | Agent |
| `CODE-07` | Kod Tekrarı (Duplication) | `jscpd` / token tabanlı dedup | T2 | Tekrar oranı < %5 | Agent |

### Sütun 2: Mimari, Kontrat ve Bağlam Uyumu (`ARCH`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `ARCH-01` | Katman ve Modül Sınır Kuralları | Dependency-Cruiser / **Özel Boundary Guard** (ör. UI bileşeni doğrudan DB'ye erişemez) | T1/T2 | 0 sınır ihlali | Agent |
| `ARCH-02` | Döngüsel Bağımlılık (Circular Deps) | Madge / Dependency-Cruiser / **Özel Import Graph** | T2 | 0 döngü | Agent |
| `ARCH-03` | `STATUS.md` Satır & Tazelik Disiplini | **Özel Doc-Lint Motoru** | T1 | <= 50 satır, son doğrulama güncel | Agent |
| `ARCH-04` | `AGENTS.md` Bağlam Bütçesi | **Özel Doc-Lint Motoru** | T1 | Kök dosya <= 200 satır | Agent |
| `ARCH-05` | Doküman–Kod Senkronu (Drift) | **Özel Drift Analizörü** (`ARCHITECTURE.md` içindeki klasör/modül linkleri gerçekte var mı?) | T2 | 0 kırık referans | Agent |
| `ARCH-06` | Karar Kaydı (ADR) Kapsamı | **Özel Diff Kontrolü** (yeni paket/DB değişikliğinde `DECISIONS.md` güncellendi mi?) | T2 | Büyük değişiklikte zorunlu kayıt | Agent |
| `ARCH-07` | API & Veri Şeması Kontrat Uyumu | OpenAPI / Zod / Prisma / Drizzle tip tutarlılığı | T2 | %100 kontrat uyumu | Agent |

### Sütun 3: Fonksiyonel Doğruluk ve Regresyon Direnci (`TEST`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `TEST-01` | Birim & Entegrasyon Testleri | Vitest / Jest / Pytest (diff-aware) | T2 | %100 geçer | Agent |
| `TEST-02` | Değişiklik Kapsama Oranı (Diff Coverage) | V8 / Istanbul coverage raporu | T2 | Yeni/değişen kodda >= %75 (kritik yolda >= %90) | Agent |
| `TEST-03` | Kritik Kullanıcı Akışı E2E Smoke | Playwright headless (Login, CRUD, Ödeme vb.) | T3 | %100 geçer | Agent |
| `TEST-04` | Kararsız (Flaky) Test Tespiti | Tekrarlı koşum geçmişi analizi | T3 | Flaky oranı < %2 | Agent / Human |
| `TEST-05` | Hata Yönetimi ve Kurtarma | **Özel AST Kontrolü** (React Error Boundary, global API error handler, unhandled promise kontrolü) | T2 | Kritik route'larda %100 koruma | Agent |

### Sütun 4: Güvenlik, Yetkilendirme ve Gizlilik (`SEC`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `SEC-01` | Secret & API Anahtarı Sızıntısı | Gitleaks + **Özel Yüksek Entropi Tarayıcı** | T1 | **0 (Hard Gate Blocker)** | Agent / Human |
| `SEC-02` | `.env` ve Hassas Dosya Git Koruması | Git index & `.gitignore` kontrolü | T1 | **0 takip edilen secret dosyası (Blocker)** | Auto / Agent |
| `SEC-03` | Bağımlılık Güvenlik Açıkları (CVE) | `npm/pnpm audit` / OSV-Scanner | T2 | 0 Critical, 0 High (çözülebilir) | Auto / Agent |
| `SEC-04` | Eksik Auth / RBAC / IDOR Tespiti | **Özel Vibe-Code AST Güvenlik Motoru** (korumasız API Route / Server Action tespiti) | T2 | **0 korumasız özel endpoint (Blocker)** | Agent / Human |
| `SEC-05` | Veritabanı RLS (Row Level Security) | **Özel Supabase / Postgres Migration Tarayıcı** | T2 | Hassas tablolarda %100 RLS aktif | Agent / Human |
| `SEC-06` | Giriş Doğrulama & Enjeksiyon Koruması | **Özel AST + Semgrep** (Zod/Valibot eksik body parse, raw SQL, `dangerouslySetInnerHTML`, `eval`, SSRF) | T2 | **0 kritik enjeksiyon riski (Blocker)** | Agent |
| `SEC-07` | Ödeme & Webhook İmza Doğrulaması | **Özel Webhook Analizörü** (Stripe/Polar/Lemon Squeezy imza doğrulama kontrolü) | T2 | %100 doğrulamalı | Agent |
| `SEC-08` | HTTP Güvenlik Başlıkları & CORS | Config + canlı header kontrolü (`CSP`, `HSTS`, `X-Frame-Options`, `CORS: *` engeli) | T2/T3 | Açık wildcard yok, temel başlıklar tam | Auto / Agent |
| `SEC-09` | Rate Limiting & Brute-Force Koruması | Auth/public API route analizörü | T3 | Auth ve maliyetli uçlarda aktif | Agent |
| `SEC-10` | Gizlilik / KVKK / GDPR Sızıntı Kontrolü | **Özel Log & Yanıt Tarayıcı** (`console.log` içinde parola/token/PII sızıntısı, çerez/gizlilik linki) | T2/T3 | 0 PII/secret log sızıntısı | Agent |

### Sütun 5: Tasarım Sistemi ve Görsel Bütünlük (`DESIGN`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `DES-01` | Design Token & Tema Uyumu | **Özel CSS/Tailwind AST Analizörü** (keyfi hardcoded `#hex`, `rgb()`, rastgele `px` spacing/font tespiti) | T2 | Token dışı kaçak < %3 (strict: 0) | Agent |
| `DES-02` | Çoklu Cihaz Responsive & Yatay Taşma | **Playwright Multi-Viewport Tarayıcı** (`375px`, `768px`, `1280px`, `1440px`: `scrollWidth > clientWidth`) | T3 | **0 yatay taşma (overflow)** | Agent |
| `DES-03` | Çakışan / Kesilen (Clipped) Bileşenler | **Playwright DOM Bounding-Box Analizörü** (birbirini örten metin/buton veya taşan kart tespiti) | T3 | 0 kritik görsel çakışma | Agent |
| `DES-04` | Görsel Regresyon (Screenshot Diff) | Playwright Snapshot + Perceptual Pixel Diff | T3 | Onaysız kritik görsel sapma = 0 | Human / Agent |
| `DES-05` | Dark / Light Mod & Tema Tutarlılığı | Her iki temada otomatik render + kontrast kontrolü | T3 | İki temada da okunabilirlik >= AA | Agent |
| `DES-06` | Görsel Oran, Bozuk Asset & Favicon | DOM `naturalWidth === 0`, aspect-ratio bozulması, eksik favicon/app icon | T3 | 0 kırık veya aşırı bozulmuş görsel | Agent |

### Sütun 6: Erişilebilirlik ve Kullanıcı Deneyimi (`UX_A11Y`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `UX-01` | WCAG 2.1 AA Otomatik Denetim | `@axe-core/playwright` (kontrast >= 4.5:1, ARIA, form etiketleri, `alt` metni) | T3 | 0 Critical / Serious A11y ihlali | Agent |
| `UX-02` | Klavye Navigasyonu & Focus Görünürlüğü | Playwright Tab-order & focusable kontrolü | T3 | Tüm etkileşimli öğeler klavyeyle erişilebilir | Agent |
| `UX-03` | Mobil Dokunma Hedefi (Tap Target) | Playwright mobil bounding-box (`< 44x44px` sıkışık buton uyarısı) | T3 | Kritik aksiyonlarda >= 44x44px | Agent |
| `UX-04` | Kırık Link & Ölü Rota (404/5xx) | Dahili tarayıcı (crawler) + Playwright network listener | T3 | 0 kırık dahili link, 0 beklenmeyen 5xx | Agent |
| `UX-05` | Tarayıcı Konsol & Hydration Hataları | Playwright `console.error` ve `pageerror` yakalayıcı | T3 | **0 çalışma zamanı/hydration hatası** | Agent |
| `UX-06` | Temel UX Durumları (State Completeness) | **Özel Bileşen/Sayfa Analizörü** (veri çeken ekranlarda Loading, Empty, Error state + özel 404 sayfası) | T2/T3 | Kritik ekranlarda eksiksiz | Agent |
| `UX-07` | Çoklu Dil / i18n Tutarlılığı *(opsiyonel)* | Çeviri sözlüğü diff + JSX hardcoded metin kontrolü | T2 | 0 eksik çeviri anahtarı | Agent |

### Sütun 7: Performans ve Kaynak Verimliliği (`PERF`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `PERF-01` | Core Web Vitals (LCP, CLS, INP, TTFB) | Lighthouse CI / Playwright Performance API | T3 | LCP <= 2.5s, CLS <= 0.1, INP <= 200ms | Agent |
| `PERF-02` | JS / CSS Bundle Boyut Bütçesi | Build çıktısı / Bundle stats diff | T2 | İlk yükleme JS bütçesi aşılmamalı (ör. <= 250KB gzip) | Agent |
| `PERF-03` | Medya ve Görsel Optimizasyonu | Dosya boyutu, modern format (WebP/AVIF), lazy-load kontrolü | T2/T3 | > 500KB optimize edilmemiş görsel = 0 | Auto / Agent |
| `PERF-04` | Veritabanı & API Performans Riskleri | **Özel AST Analizörü** (döngü içi sorgu / N+1, `limit` olmadan `findMany`, ağır senkron blokaj) | T2 | 0 kritik N+1 veya limitsiz liste sorgusu | Agent |
| `PERF-05` | Bellek & Abonelik Sızıntı Riskleri | **Özel AST Analizörü** (temizlenmeyen `setInterval`, `addEventListener`, WebSocket cleanup eksikliği) | T2 | 0 kritik sızıntı kalıbı | Agent |

### Sütun 8: SEO ve Web Standartları (`SEO`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `SEO-01` | Temel Meta Etiketleri (`title`, `description`) | Lighthouse SEO + DOM tarayıcı | T3 | Her herkese açık sayfada benzersiz ve ideal uzunlukta | Agent |
| `SEO-02` | Sosyal Paylaşım Kartları (OG / Twitter) | DOM meta kontrolü + `og:image` erişilebilirlik | T3 | Ana sayfa ve içerik sayfalarında eksiksiz | Agent |
| `SEO-03` | Semantik HTML & Başlık Hiyerarşisi | DOM analizörü (tek `<h1>`, atlamasız `h1->h2->h3`, `main/nav/footer`) | T3 | %100 uyumlu | Agent |
| `SEO-04` | Taranabilirlik (`robots.txt`, `sitemap.xml`, Canonical) | Route & XML doğrulayıcı | T3 | Geçerli sitemap + kırık olmayan canonical | Auto / Agent |

### Sütun 9: Yayın ve Operasyonel Hazırlık (`OPS`)

| ID | Metrik | Ölçüm Yöntemi (Motor / Özel) | Katman | Hedef Eşik (Prod) | Tamir Tipi |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `OPS-01` | Temiz Production Build & Süre Bütçesi | Sıfır önbellekle build koşumu | T2 | **%100 başarılı (Hard Gate Blocker)** | Agent |
| `OPS-02` | Ortam Değişkeni Tamlığı (`.env.example`) | Kodda referans verilen tüm `process.env.*` anahtarları `.env.example` ve şemada tanımlı mı? | T1/T2 | 0 tanımsız/eksik env anahtarı | Auto / Agent |
| `OPS-03` | Sağlık Kontrolü (Healthcheck) & Graceful Shutdown | `/api/health` endpoint varlığı ve yanıt kontrolü | T3 | 200 OK + bağımlılık kontrolü | Agent |
| `OPS-04` | Lokal == CI Eşitliği | `.github/workflows/ci.yml` doğrulayıcı | T2 | Lokal `arx check` ile CI kapısı birebir aynı | Auto |
| `OPS-05` | Bağımlılık Lisans Uyumluluğu | License checker (`package.json` / lockfile) | T3 | Onaysız kısıtlayıcı lisans (AGPL vb.) = 0 | Human |
| `OPS-06` | Veritabanı Migration Güvenliği | Migration SQL analizörü (onaysız `DROP TABLE/COLUMN`, veri kaybı riski) | T2 | Yıkıcı migration'da zorunlu insan onayı | Human |

### Sütun 10: Ajan Verimliliği ve Süreç Telemetrisi (`TELEMETRY`)

| ID | Metrik | Ölçüm Yöntemi | Katman | Kullanım Amacı |
| :--- | :--- | :--- | :---: | :--- |
| `TEL-01` | Üretim Hazırlık İndeksi (PRI) Trendi | `.arx/history.jsonl` zaman serisi | T2/T3 | Proje büyüdükçe kalite artıyor mu düşüyor mu? |
| `TEL-02` | Regresyon Oranı | Önceki yeşil metrikleri bozan commit yüzdesi | T2 | Regresyon eğilimli kırılgan modülleri erken tespit |
| `TEL-03` | Otomatik Tamir Başarı Oranı | 1./2./3. denemede çözülen vs eskalasyon oranı | T1/T2 | Hangi kural/tamir ipucu daha iyi çalışıyor? |
| `TEL-04` | Değişiklik Etki Yarıçapı (Blast Radius) | Bir görevde değişen dosya/modül sayısı vs planlanan kapsam | T2 | Ajanın görev dışı alakasız dosyaları bozmasını (scope creep) önler |

---

## 4. Puanlama Algoritması, Hard Gate ve Proje Profilleri

### 4.1 Matematiksel Skorlama Modeli (Gürültüye Dayanıklı)

50 küçük stil uyarısının 1 kritik güvenlik açığından daha fazla puan kırmasını engellemek için **Sütun İçi Azalan Marjinal Ceza (Capped Severity Penalty)** uygulanır:

- Her sütun $p \in \{1 \dots 10\}$ başlangıçta $100$ puandır.
- Her ciddiyet seviyesi için tekil ceza $c_s$ ve o seviyenin sütun başına kırabileceği maksimum tavan ceza $M_s$ tanımlıdır:
  - `blocker`: $c = 40,\ M = 100$ (+ **Otomatik Yayın Veto / Hard Gate**)
  - `critical`: $c = 20,\ M = 60$
  - `high`: $c = 10,\ M = 40$
  - `medium`: $c = 4,\ M = 20$
  - `low`: $c = 1,\ M = 10$

Bir sütunun puanı:

$$S_p = \max\!\left(0,\; 100 - \sum_{s \in \text{severities}} \min\!\left(M_s,\; n_{p,s} \cdot c_s\right)\right)$$

Proje profiline göre aktif sütunların ağırlıkları $w_p$ ($\sum w_p = 1$) olmak üzere **Genel Üretim Hazırlık İndeksi (PRI — Production Readiness Index)**:

$$\text{PRI} = \sum_{p \in \text{active}} w_p \cdot S_p$$

> [!IMPORTANT]
> **Hard Gate (Veto) Kuralı:**
> Genel PRI puanı `95/100` olsa bile herhangi bir sütunda `blocker` seviyesinde bulgu varsa (ör. açıkta kalmış API anahtarı, auth'suz özel endpoint, kırık build) Arx durumu **KIRMIZI (`BLOCKED`)** olarak kilitler ve yayın/merge kapısı açılmaz.

### 4.2 Trafik Işığı Eşlemesi (Arx Studio ve Raporlar İçin)

| Durum | Koşul | İnsan Dilinde Anlamı |
| :---: | :--- | :--- |
| 🟢 **YEŞİL (Hazır)** | `0 Blocker`, `0 Critical`, `PRI >= 85` (veya aktif mod eşiği) | Sistem sağlıklı, güvenlik ve regresyon testleri geçti, yayına hazır. |
| 🟡 **SARI (Dikkat)** | `0 Blocker`, `PRI 65–84` veya `Critical > 0` | Çalışıyor ancak canlıya çıkmadan önce çözülmesi önerilen kalite/tasarım/hız borçları var. |
| 🔴 **KIRMIZI (Engelli)** | `Blocker >= 1` veya `PRI < 65` | Kritik güvenlik, build veya regresyon riski var; sistem otomatik tamir veya onay bekliyor. |

### 4.3 Proje Profilleri ve Ağırlık Dağılımı

| Sütun | `saas-web` | `landing` | `backend-api` | `mobile` | `cli` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `CODE` | %12 | %8 | %18 | %15 | %25 |
| `ARCH` | %10 | %5 | %15 | %12 | %20 |
| `TEST` | %15 | %8 | %22 | %15 | %25 |
| `SEC` | %20 | %10 | %25 | %18 | %15 |
| `DESIGN` | %12 | %20 | — | %15 | — |
| `UX_A11Y` | %10 | %18 | — | %12 | — |
| `PERF` | %10 | %15 | %10 | %8 | %5 |
| `SEO` | %4 | %12 | — | — | — |
| `OPS` | %7 | %4 | %10 | %5 | %10 |

*(Not: `TELEMETRY` puan kırıcı değil, trend ve süreç sağlığı göstergesi olarak tüm profillerde raporlanır. Bazı sütunların henüz pasif/skipped olduğu durumlarda aktif sütunların ağırlıkları otomatik olarak toplamı 1 olacak şekilde normalize edilir.)*

### 4.4 Olgunluk Modları (Aşamaya Göre Sıkılık)

1. **`prototype` (Hızlı Keşif Modu):** Sadece T1 + kritik T2 (`SEC-01/02/04`, `OPS-01`, `CODE-01`). Hızı kesmez, felaketleri önler. Geçiş eşiği: `0 Blocker`, `PRI >= 60`.
2. **`production` (Standart Yayın Modu — Varsayılan):** Profildeki tüm sütunlar dengeli eşiklerle çalışır. Geçiş eşiği: `0 Blocker`, `PRI >= 80`.
3. **`strict` (Kurumsal / Ajans Sertifikası Modu):** Sıkı coverage, sıfır token kaçağı, WCAG AA, sıkı performans ve lisans kontrolü. Geçiş eşiği: `0 Blocker`, `0 Critical`, `PRI >= 90`.

---

## 5. Teknik Mimari ve Mühendislik Blueprint'i

### 5.1 Yüksek Seviye Sistem Mimarisi

```mermaid
flowchart TD
    subgraph Interfaces["Arayüz ve Entegrasyon Katmanı"]
        CLI["@arx/cli (npx arx init/check/audit/report/ui)"]
        MCP["@arx/mcp (Ajanlar için Yapısal Stdio MCP Sunucusu)"]
        GHACT["@arx/github-action (PR Kalite Kapısı ve Rozet)"]
        STUDIO["apps/studio (Arx Studio: Faz 2A Local -> Faz 2B Bulut)"]
    end

    subgraph Core["@arx/core (Saf TypeScript Çekirdek Motoru)"]
        CFG["Profil & Olgunluk Yöneticisi (arx.config.ts)"]
        CACHE["Diff-Aware & Content-Hash Önbellek"]
        ORCH["3 Katmanlı Orkestratör (Tier 1 / Tier 2 / Tier 3)"]
        SCORE["Skorlama, Hard Gate & Tamir Kuyruğu Motoru"]
        REPAIR["Sınırlı Tamir Durum Makinesi (Max 3 + Fingerprint)"]
        MEM["Hafıza & Güvenli Güncelleyici (SHA-256 Manifest)"]
    end

    subgraph Collectors["Tak-Çıkar Metrik Toplayıcılar"]
        C_CODE["@arx/collectors-core (CODE, ARCH, TEST, SEC-Free, OPS)"]
        C_UI["@arx/collectors-browser (DESIGN, UX_A11Y, PERF, SEO)"]
        C_PRO["@arx/collectors-pro (Auth/RLS/Webhook AST & Sertifika)"]
    end

    subgraph Adapters["@arx/adapters (Araç Bağlayıcıları)"]
        AD_AG["AGENTS.md (Tek Kaynaklı Anayasa)"]
        AD_CL[".claude/ (CLAUDE.md + settings.json Hooks + Commands)"]
        AD_CU[".cursor/ (.cursor/rules/arx-*.mdc Glob Kuralları)"]
        AD_CX[".codex/ (.codex/config.toml)"]
        AD_CI["Git Hooks + .github/workflows/ci.yml"]
    end

    CLI --> Core
    MCP --> Core
    GHACT --> Core
    STUDIO --> Core

    Core --> Collectors
    Core --> Adapters
```

### 5.2 Monorepo Dizin Yapısı ve Paket İsimlendirmesi

Teknoloji yığını: **Node.js `>= 20 LTS`**, **TypeScript (`strict: true`, ESM)**, **pnpm workspaces**, **Zod** (tüm veri sözleşmeleri), **Vitest**, **tsup**, **Biome**, **Playwright** (yalnızca `@arx/collectors-browser` içinde opsiyonel kurulum; çekirdek CLI hafif kalır).

```text
<repo-root>/                      # Yerel ARX çalışma dizini
├── ARX_MASTER_SPEC.md            # Bu ana referans dokümanı
├── AGENTS.md                     # Arx'in kendi ajan anayasası (<= 200 satır)
├── CLAUDE.md                     # @AGENTS.md köprüsü
├── docs/
│   ├── PROJECT.md                # Arx proje kapsamı ve hedefleri
│   ├── ARCHITECTURE.md           # Arx modül sınırları ve akış haritası
│   ├── DECISIONS.md              # Mimari Karar Kayıtları (ADR)
│   └── STATUS.md                 # Canlı durum özeti (KESİNLİKLE <= 50 satır)
├── packages/
│   ├── contracts/                # @arx/contracts — Paylaşılan Zod şemaları ve kontratlar
│   ├── core/                     # @arx/core — Orkestratör, skorlama, hard gate, repair tracker, upgrader
│   ├── collectors-core/          # @arx/collectors-core — T1/T2 toplayıcılar (CODE, ARCH, TEST, SEC-Free, OPS)
│   ├── collectors-browser/       # @arx/collectors-browser — (Dalga 2) DESIGN, UX_A11Y, PERF, SEO
│   ├── collectors-pro/           # @arx/collectors-pro — (Dalga 3) Derin AST güvenlik & PDF sertifika
│   ├── adapters/                 # @arx/adapters — AGENTS.md, Claude hooks/commands, Cursor .mdc, Codex, CI
│   ├── cli/                      # @arx/cli (bin: arx) — İnce terminal arayüzü (< 150ms açılış)
│   ├── mcp/                      # @arx/mcp — (Dalga 2) Ajanlar için yerel stdio MCP sunucusu
│   └── github-action/            # @arx/github-action — (Dalga 3) PR kalite kapısı ve rozet
├── apps/
│   └── studio/                   # (Dalga 4–5) Arx Studio — Sıfır jargonlu Trafik Işığı Kokpiti
├── tests/
│   └── fixtures/                 # Greenfield (temiz) & Brownfield (kasıtlı hatalı) test projeleri
├── package.json
├── pnpm-workspace.yaml
├── biome.json
└── tsconfig.base.json
```

*(Not: Kamusal npm yayını öncesinde `arx` ve `@arx/*` adlarının müsaitliği doğrulanır; gerekirse yalnızca yayın scope'u `@arx-hq/*` olarak ayarlanır, CLI binary adı `arx` ve `.arx/` standartları değişmez.)*

### 5.3 Temel Veri Kontratları (`@arx/contracts` — TypeScript / Zod)

```ts
export type Pillar =
  | "CODE" | "ARCH" | "TEST" | "SEC"
  | "DESIGN" | "UX_A11Y" | "PERF" | "SEO" | "OPS" | "TELEMETRY";

export type Tier = "T1" | "T2" | "T3";
export type Severity = "blocker" | "critical" | "high" | "medium" | "low" | "info";
export type Profile = "saas-web" | "landing" | "backend-api" | "mobile" | "cli";
export type MaturityMode = "prototype" | "production" | "strict";

export interface MetricFinding {
  id: string;                   // Örn: "SEC-04", "DES-02", "ARCH-03"
  fingerprint: string;          // Aynı hatayı takip etmek için deterministik SHA-256 imza
  pillar: Pillar;
  tier: Tier;
  severity: Severity;
  title: string;                // Kısa teknik başlık
  plainSummary: string;         // Arx Studio için sıfır jargonlu insan açıklaması
  evidence: {
    file?: string;
    line?: number;
    column?: number;
    url?: string;
    viewport?: string;          // Örn: "375x812"
    snippet?: string;
    screenshotPath?: string;
  };
  autoFixable: boolean;
  repairHint: string;           // Ajan için token-minimal kesin tamir talimatı
  collector: string;            // Örn: "arx-doc-lint" veya "vibe-auth-ast"
}

export interface PillarSummary {
  score: number;                // 0 - 100
  weight: number;               // Normalize edilmiş aktif ağırlık (0 - 1)
  status: "green" | "yellow" | "red" | "skipped";
  counts: Record<Severity, number>;
}

export interface ScorecardSnapshot {
  schemaVersion: "1.0.0";
  arxVersion: string;
  timestamp: string;            // ISO-8601
  gitCommit?: string;
  profile: Profile;
  mode: MaturityMode;
  status: "green" | "yellow" | "red";
  blocked: boolean;
  overallScore: number;         // 0 - 100 (PRI)
  pillarScores: Record<Pillar, PillarSummary>;
  findings: MetricFinding[];
  repairQueue: MetricFinding[]; // Öncelik sıralı: Blocker -> Critical -> High -> AutoFixable
  durationMs: number;
}
```

### 5.4 Collector Plugin Arayüzü

```ts
export interface CollectorPlugin {
  name: string;
  pillar: Pillar;
  tier: Tier;
  supportedStacks: string[];    // ["ts-node", "nextjs", "python", "*"]
  detect(ctx: ProjectContext): Promise<boolean>;
  run(ctx: ExecutionContext): Promise<MetricFinding[]>;
  autoFix?(ctx: ExecutionContext, findings: MetricFinding[]): Promise<FixResult>;
}
```

### 5.5 Kullanıcı Yapılandırma Dosyası (`arx.config.ts`)

```ts
import { defineArxConfig } from "@arx/contracts";

export default defineArxConfig({
  profile: "saas-web",
  mode: "production",
  appUrl: "http://localhost:3000",          // T3 tarayıcı denetimleri için
  viewports: [
    { name: "mobile", width: 375, height: 812 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "desktop", width: 1440, height: 900 }
  ],
  budgets: {
    statusMaxLines: 50,
    agentsMaxLines: 200,
    initialJsKb: 250,
    lcpMs: 2500,
    cls: 0.1
  },
  repair: {
    maxAttempts: 3,
    stopOnRepeatedFingerprint: true,
    createCheckpointBranch: true
  },
  ignorePaths: ["dist/**", ".next/**", "coverage/**", ".arx/**"]
});
```

---

## 6. Sınırlı Otonom Tamir Döngüsü (Bounded Self-Healing)

```mermaid
stateDiagram-v2
    [*] --> PlanAndCheckpoint: Gorev baslar ve git checkpoint alinir
    PlanAndCheckpoint --> Build: Ajan kodu uretir veya degistirir
    Build --> RunTierGate: PostToolUse / Stop Hook arx check calistirir
    RunTierGate --> GreenSuccess: 0 Blocker ve Esik Gecildi
    RunTierGate --> AnalyzeFailure: Hata veya Blocker Bulundu

    AnalyzeFailure --> FingerprintCheck: Hata parmak izleri onceki turla karsilastirilir
    FingerprintCheck --> EscalateToHuman: Ayni hata 2 kez tekrarladi veya Deneme > 3
    FingerprintCheck --> TargetedRepair: Yeni hata ve Deneme <= 3

    TargetedRepair --> Build: Sadece oncelikli Repair Queue ajana verilir
    EscalateToHuman --> SafeRollbackOption: Checkpoint korunur ve sade ozet sunulur
    GreenSuccess --> UpdateMemory: STATUS.md ve .arx/scorecard.json guncellenir
    UpdateMemory --> [*]
```

---

## 7. Ajan Entegrasyonu, Hafıza ve Güvenli Güncelleme Protokolü

### 7.1 Dosya Sahiplik Modeli (Veri Kaybı Sıfır)

| Dosya / Klasör | Sahiplik | `arx update` Davranışı |
| :--- | :--- | :--- |
| `docs/PROJECT.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `STATUS.md` | **Kullanıcı (`user-owned`)** | **Asla dokunulmaz.** Yalnızca `doc-lint` ile doğrulanır. |
| `arx.config.ts` | **Kullanıcı (`user-owned`)** | Asla ezilmez; şema göçü gerekirse öneri sunar. |
| `.arx/manifest.json`, `.arx/scorecard.json`, `.arx/last-check.json`, `.arx/history.jsonl` | **Sistem (`managed-state`)** | Arx tarafından otomatik yönetilir (`.arx/cache/` gitignore edilir). |
| `.arx/workflows/*`, `.cursor/rules/arx-*.mdc`, `.claude/commands/arx-*` | **Sistem (`managed`)** | SHA-256 hash karşılaştırılır; kullanıcı elle değiştirmediyse sessizce güncellenir, değiştirdiyse `.diff` uyarısı verilir. |
| `AGENTS.md`, `CLAUDE.md`, `.claude/settings.json`, `.github/workflows/ci.yml` | **Birleştirilmiş (`merged`)** | Yalnızca `<!-- ARX:START --> ... <!-- ARX:END -->` işaretli bloklar güncellenir; kullanıcının kendi kurallarına dokunulmaz. |

### 7.2 Çoklu Ajan Adaptörleri ve MCP Sunucusu

- **`AGENTS.md`:** Tüm ajanlar için ortak anayasa (<= 200 satır). Proje haritası, kritik komutlar (`npx arx check`), hafıza kuralları ve değiştirilemez sınırlar yer alır.
- **Claude Code:** `CLAUDE.md` (`@AGENTS.md` köprüsü) + `.claude/settings.json` içinde `PostToolUse` (T1 hızlı kapı) ve `Stop` (T2 görev kapısı) hook'ları + `/arx-plan`, `/arx-build`, `/arx-check`, `/arx-audit`, `/arx-report` komutları.
- **Cursor:** `.cursor/rules/` altında glob tabanlı modüler `arx-*.mdc` dosyaları (`src/app/api/**` -> güvenlik kuralları, `src/components/**` -> tasarım token & erişilebilirlik kuralları).
- **OpenAI Codex:** `AGENTS.md` + `.codex/config.toml` uyumu.
- **Yerel MCP Sunucusu (`@arx/mcp`):** `arx_run_gate`, `arx_get_memory`, `arx_record_decision`, `arx_scorecard_summary`.

---

## 8. CLI Komut Sözleşmesi (`arx`)

Tüm komutlar `--json`, `--ci`, `--profile`, `--mode` ve `--quiet` bayraklarını destekler. Deterministik çıkış kodları: `0` (Yeşil), `1` (Sarı/Eşik Altı), `2` (Kırmızı/Blocker), `3` (Yapılandırma Hatası).

| Komut | Görevi | Örnek Kullanım |
| :--- | :--- | :--- |
| `arx init` | Stack/araç algılar, `docs/`, adaptörler, hook'lar ve CI kurar (`--dry-run` destekli) | `npx arx init --profile saas-web` |
| `arx check` | Katmanlı kalite kapısını çalıştırır (varsayılan T1+T2) ve tamir kuyruğu üretir | `npx arx check --tier T1` |
| `arx audit` | Derin güvenlik, tasarım, erişilebilirlik, performans ve SEO taraması (T3 dahil) | `npx arx audit --full --url http://localhost:3000` |
| `arx fix` | Güvenli otomatik düzeltmeleri (format, lint, env sync, basit a11y/SEO) uygular | `npx arx fix --safe` |
| `arx report` | Yönetici özeti, 10 sütunlu skor kartı ve paylaşılabilir HTML/PDF/Markdown rapor | `npx arx report --format html --out arx-report.html` |
| `arx doctor` | Bozuk hook, eksik araç, şişmiş `AGENTS.md` ve ortam sorunlarını teşhis eder | `npx arx doctor` |
| `arx update` | Hash korumalı sistem ve kural güncellemesi (`docs/` asla bozulmaz) | `npx arx update` |
| `arx mcp` | *(Dalga 2)* Ajanlar için yerel stdio MCP sunucusunu başlatır | `npx arx mcp` |
| `arx ui` | *(Dalga 4)* Arx Studio yerel Trafik Işığı Kokpitini ve Mülakat Sihirbazını açar | `npx arx ui` |

---

## 9. Faz 2: Arx Studio & Arx Cloud (Sıfır Jargonlu AI CTO Platformu)

`@arx/core` motorunun ürettiği `ScorecardSnapshot` ve `plainSummary` alanları, Faz 2 arayüzünün doğrudan veri kaynağıdır; tek satır iş mantığı yeniden yazılmaz.

1. **Mülakatla Başlangıç:** 5–6 sade soruyla arka planda `PROJECT.md`, `ARCHITECTURE.md`, profil ve tasarım token'larını otomatik üretir.
2. **Sohbet + Çoklu Cihaz Canlı Önizleme:** Günlük dille komut verilir; mobil ve masaüstü önizleme anlık güncellenir.
3. **Trafik Işığı ve 10 Eksenli Sağlık Radarı:** Terminal logları yerine 4 ana gösterge (**İlerleme**, **Sistem Sağlığı**, **Güvenlik**, **Tasarım & Hız**) + 10 sütunlu radar grafiği.
4. **Sessiz Tamir ve İnsan Dilinde Özet:** Hataları arka planda sınırlı döngüyle düzeltip kullanıcıya sade Türkçe/İngilizce özet kartı döner.
5. **Güvenli Yayınlama Kapısı & Sertifika:** `0 Blocker` sağlanmadan canlıya çıkışı engeller; başarılı yayında paylaşılabilir **"Arx Üretim Kalite & Güvenlik Sertifikası"** üretir.

- **Faz 2A (`Arx Studio Local` — `npx arx ui` / Tauri):** Kullanıcının yerel AI aracını yöneten sıfır sunucu maliyetli köprü ürün.
- **Faz 2B (`Arx Cloud` — AI CTO SaaS):** İzole bulut sandbox, tek tıkla güvenli deploy, dahili LLM yönlendirme ve sürekli izleme.

---

## 10. Dalga Bazlı Uygulama Yol Haritası ve Go/No-Go Kapıları

| Faz / Dalga | Süre | Kapsam ve Teslimatlar | Go / No-Go Çıkış Kriteri |
| :--- | :---: | :--- | :--- |
| **Faz 0: Kontrat & İskelet** | Gün 1–5 | Kendi `AGENTS.md` + `docs/` hafızası, monorepo kurulumu, `@arx/contracts` (Zod), `CollectorPlugin` API, skorlama + Hard Gate motoru, 3 OS CI matrisi | Şemalar ve CLI sözleşmesi dondurulmuş; çekirdek birim testleri 3 OS'ta yeşil. |
| **Dalga 1 (Faz 1A): Çekirdek + İlk 4 Sütun** | Hafta 1–4 | `@arx/core`, `@arx/collectors-core` (**CODE + ARCH + TEST + SEC-Free + temel OPS**), `@arx/adapters`, `@arx/cli` (`init`, `check`, `audit`, `report`, `update`, `doctor`) + 2 gerçek proje dogfooding | `npx arx init` < 30 sn; 3 OS'ta sıfır Bash; `arx update` `docs/` koruması %100; self-dogfooding yeşil. |
| **Dalga 2 (Faz 1B): OSS Lansman + Görsel/UX Farklılaşma** | Hafta 5–8 | Açık kaynak lansmanı (MIT + npm), `@arx/mcp`, `@arx/collectors-browser` (**DESIGN + UX_A11Y + PERF + SEO**: Playwright overflow, Axe, Lighthouse, Design Token AST) | 500+ Star veya 200+ haftalık aktif kurulum; >= 10 organik düzenli kullanıcı. |
| **Dalga 3 (Faz 1C): Pro Motor, Ajans Raporu & Gelir** | Ay 3–4 | `@arx/collectors-pro` (**Auth/RLS/Webhook AST**, KVKK log taraması), **OPS + TELEMETRY**, HTML/PDF müşteri sertifikası, `@arx/github-action`, Python/Expo eklentileri, **Polar.sh** | 100+ ödeme yapan müşteri veya **\$2.500+ MRR**; iade oranı < %5. |
| **Dalga 4 (Faz 2A): Arx Studio Local** | Ay 5–7 | `npx arx ui` / Tauri masaüstü: mülakat, sohbet + canlı önizleme, Trafik Işığı + radar, sessiz tamir kartları | 50+ düşük/orta teknik kullanıcının terminal açmadan çalışan ürün üretmesi; W4 retention > %30. |
| **Dalga 5 (Faz 2B): Arx Cloud** | Ay 8–12 | İzole bulut sandbox, tek tıkla güvenli deploy, dahili LLM yönlendirme, haftalık AI CTO raporu, SaaS abonelik | Brüt kâr marjı >= %65, LTV/CAC > 3, ölçeklenen MRR. |

---

## 11. Gelir Modeli, Paketleme ve Büyüme (GTM) Motoru

| Paket | Hedef Kitle | Fiyat | Dahil Olan Değer |
| :--- | :--- | :---: | :--- |
| **Arx Core (MIT)** | Tüm geliştiriciler, vibe coder'lar | **Ücretsiz** | `init`, `update`, `doctor`, adaptörler, MCP sunucusu, T1/T2 temel kapılar. |
| **Arx Pro Kit** | Solo SaaS kurucuları, indie hacker'lar | **\$49–\$79 tek seferlik** veya **\$19/ay** | Derin Vibe-Code AST Güvenlik (Auth/RLS/Webhook/KVKK), T3 tam 360° denetim, Stack Blueprint'leri. |
| **Arx Agency & Team** | Küçük yazılım ajansları, freelance üreticiler | **\$49–\$99/ay** | Müşteriye sunulabilir marka/PDF **"Arx Üretim Kalite & Güvenlik Sertifikası"**, GitHub PR Kapısı, özel şirket kuralları. |
| **Arx Cloud (Faz 2B)** | Teknik bilgisi olmayan girişimciler, KOBİ'ler | **\$29–\$99/ay** | Bulut geliştirme ortamı, dahili AI kredisi, sıfır jargon arayüz, tek tıkla güvenlik onaylı yayınlama. |

*Ödeme ve global vergi altyapısı:* **Polar.sh (Merchant of Record)**.
*Organik büyüme motoru:* `![Verified by Arx](96/100)` README rozeti + GitHub PR Trafik Işığı yorumu + Ajans Müşteri Sertifikası + 60 saniyelik "Vibe-Code Otopsisi" demo videoları.

---

## 12. Mühendislik İlkeleri ve Risk Yönetimi

1. **%100 Local-First ve Gizlilik:** Kod Faz 1 ve Faz 2A'da asla harici sunucuya gönderilmez; telemetri varsayılan olarak kapalıdır.
2. **Sıfır Bash Bağımlılığı:** Windows, macOS ve Linux uyumu için tüm çekirdek kod saf Node.js API'leri (`node:path`, `node:fs/promises`, `execa`) ile yazılır.
3. **Hafif Çekirdek, Modüler Ağır Motor:** `init` ve T1/T2 hızlı ve hafif kalır; Playwright/Lighthouse yalnızca opsiyonel `@arx/collectors-browser` paketinde yaşar.
4. **Determinizm Önce Gelir:** Skorlama, Hard Gate ve güvenlik kararları %100 deterministiktir; LLM yalnızca planlama, tamir ve insan özetinde kullanılır.

---

## 13. Faz 0 -> Dalga 1 Kesin İnşa Planı (Agent Execution Protocol)

### 13.1 Değiştirilemez Adlandırma Sözleşmesi

| Öğe | Kesin Değer |
| :--- | :--- |
| **Proje / Marka Adı** | `Arx` |
| **Çalışma Dizini (Repo Kökü)** | Mevcut çalışma dizini (`.`) |
| **Monorepo Paket Scope'u** | `@arx/*` (`@arx/contracts`, `@arx/core`, `@arx/collectors-core`, `@arx/adapters`, `@arx/cli`) |
| **CLI Binary Adı** | `arx` |
| **Proje İçi Sistem Klasörü** | `.arx/` (`manifest.json`, `scorecard.json`, `last-check.json`, `history.jsonl`, `workflows/`, `cache/`) |
| **Kullanıcı Konfigürasyonu** | `arx.config.ts` |
| **Merged Blok İşaretleyicisi** | `<!-- ARX:START -->` ve `<!-- ARX:END -->` |
| **Kod İçi İstisna Yorumu** | `// arx-ignore <METRIC-ID> --reason "<gerekçe>"` |
| **MCP Araç Öneki** | `arx_*` |
| **İlk Hedef Stack (Vertical Wedge)** | `TypeScript + Node.js` (Next.js / Vite, `pnpm`/`npm`/`yarn`/`bun`, Git, GitHub Actions) |

### 13.2 Sıralı Adımlar ve Her Adımın Kalite Kapısı (v0.1.0-alpha)

1. **Adım 0 — Arx'in Kendi Hafızasını ve Anayasasını Kur (Meta-Dogfooding Başlangıcı):**
   - Repo kökünde `AGENTS.md` (<= 200 satır), `CLAUDE.md` (`@AGENTS.md`), `docs/PROJECT.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` (ADR-001 ile) ve `docs/STATUS.md` (<= 50 satır) dosyalarını oluştur.
   - *Kapı:* Tüm 6 doküman mevcut ve `STATUS.md <= 50 satır`, `AGENTS.md <= 200 satır`.
2. **Adım 1 — Monorepo & Cross-Platform CI İskeleti:**
   - `pnpm-workspace.yaml`, `tsconfig.base.json` (`strict: true`, ESM), `biome.json`, `vitest`, `tsup`, `.gitignore` ve 5 paketi (`contracts`, `core`, `collectors-core`, `adapters`, `cli`) kur.
   - `.github/workflows/ci.yml` içine `ubuntu-latest`, `macos-latest`, `windows-latest` matrisini ekle.
   - *Kapı:* `pnpm typecheck && pnpm lint && pnpm test && pnpm build` yeşil.
3. **Adım 2 — `@arx/contracts` (Zod Şemaları):**
   - `MetricFindingSchema`, `ScorecardSnapshotSchema`, `ArxConfigSchema`, `ManifestSchema`, `CollectorPlugin` arayüzü, `defineArxConfig()` + geçerli/geçersiz veri birim testleri.
   - *Kapı:* Kontrat testleri %100 yeşil, `STATUS.md` güncellendi.
4. **Adım 3 — `@arx/core` (Çekirdek Motor):**
   - **Scoring & Hard Gate Engine:** Bölüm 4.1 azalan ceza formülü, ağırlık normalizasyonu, `blocker` veto, öncelikli `repairQueue`.
   - **Bounded Repair Tracker:** `.arx/repair-state.json` ile `maxAttempts = 3` ve tekrarlı `fingerprint` durdurma mantığı.
   - **Manifest Upgrader:** SHA-256 hash tabanlı dosya sahipliği (`user-owned`, `managed`, `merged`) motoru.
   - **Orchestrator:** `T1`/`T2`/`T3` filtreli collector koşucusu ve `.arx/scorecard.json`, `.arx/last-check.json`, `.arx/history.jsonl` yazıcısı.
   - *Kapı:* Tüm kenar durumları (50 low vs 1 blocker, 3 deneme limiti, tekrarlı fingerprint, `docs/` koruma) birim testleriyle kanıtlanmış.
5. **Adım 4 — `@arx/collectors-core` (Dalga 1 Toplayıcıları):**
   - `CODE`: `tsc --noEmit` (`CODE-01`), Biome/ESLint (`CODE-02`), AI slop AST tarayıcı (`CODE-04`: boş `catch`, kontrolsüz `any`, `// TODO`), ölü kod (`CODE-05`).
   - `ARCH`: `arx-doc-lint` (`ARCH-03` `STATUS.md <= 50`, `ARCH-04` `AGENTS.md <= 200`, `ARCH-05` `ARCHITECTURE.md` kırık dosya linkleri) + döngüsel bağımlılık (`ARCH-02`).
   - `TEST`: Test koşucu & yapısal hata ayrıştırıcı (`TEST-01`).
   - `SEC` (Free): Regex + yüksek entropi secret tarayıcı (`SEC-01`), `.env` git tracking (`SEC-02`), bağımlılık audit özeti (`SEC-03`), temel güvensiz kalıp (`eval`, `dangerouslySetInnerHTML`, `CORS: *`).
   - `OPS` (Temel): Temiz build doğrulayıcı (`OPS-01`), `.env.example` <-> `process.env.*` eşleşmesi (`OPS-02`).
   - *Kapı:* Her collector için hem temiz hem hatalı test vakaları yeşil.
6. **Adım 5 — `@arx/adapters`:**
   - Stack, paket yöneticisi ve AI aracı algılayıcısı.
   - Şablon derleyicileri: `AGENTS.md`, `CLAUDE.md`, `.claude/settings.json` hook'ları, `.claude/commands/arx-*.md`, `.cursor/rules/arx-*.mdc`, `.codex/config.toml`, `docs/` şablonları, `.github/workflows/ci.yml`.
   - *Kapı:* Üretilen dosyalar idempotent, geçerli JSON/YAML/Markdown ve `<!-- ARX:START/END -->` korumalı.
7. **Adım 6 — `@arx/cli` (`arx`):**
   - `init` (`--dry-run`, `--profile`, `--mode`), `check` (`--tier`, `--pillar`, `--json`, `--ci`), `audit`, `report` (`--format md|json|html`), `doctor`, `update`.
   - Deterministik çıkış kodları (`0`, `1`, `2`, `3`) ve sade Trafik Işığı terminal çıktısı.
8. **Adım 7 — Fikstür Entegrasyonu & Bootstrap Self-Dogfooding:**
   - `tests/fixtures/clean-ts-app`: `arx check` -> 🟢 YEŞİL (`exit 0`).
   - `tests/fixtures/broken-vibe-app` (sahte API key, 65 satır `STATUS.md`, tip hatası, kırık test, boş `catch`): `arx check` -> 🔴 `BLOCKED` (`exit 2`) ve eksiksiz `repairQueue`.
   - `arx update` entegrasyon testi: `docs/PROJECT.md` bayt bayt korunur, kullanıcı düzenlemiş `managed` dosyada `.diff` uyarısı verilir.
   - **Self-Dogfooding:** Derlenen `arx` CLI kendi repo kökümüzde çalıştırılır ve `0 Blocker` ile 🟢 **YEŞİL** geçer!

### 13.3 Dalga 1 Kapsam Dışı (Şimdilik YAPILMAYACAKLAR)

Odak bütünlüğü için Dalga 1 bitmeden aşağıdakilere **kesinlikle başlanmaz**:
- ❌ `@arx/collectors-browser` (Playwright / Lighthouse / Axe — Dalga 2)
- ❌ `@arx/mcp` (Dalga 2)
- ❌ `@arx/collectors-pro`, Polar.sh lisanslama ve PDF sertifika (Dalga 3)
- ❌ `apps/studio` / Tauri / Bulut sandbox (Dalga 4–5)
- ❌ Python / Go / Flutter collector implementasyonları (yalnızca `CollectorPlugin` arayüzü hazır olur — Dalga 3)

### 13.4 Dalga 1 Tamamlanma (Definition of Done)

- [ ] `pnpm typecheck` -> 0 hata
- [ ] `pnpm lint` -> 0 hata
- [ ] `pnpm test` -> Tüm birim + fikstür entegrasyon testleri %100 yeşil
- [ ] `pnpm build` -> Tüm paketler temiz derlenir (`dist/`)
- [ ] `docs/STATUS.md` <= 50 satır ve güncel; `docs/DECISIONS.md` alınan tüm mimari kararları içerir
- [ ] **Self-Dogfooding:** `arx check` kendi repo kökümüzde `0 Blocker` ile 🟢 **YEŞİL** döner
