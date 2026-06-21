# OptikPro — Optik Mağaza Zinciri Yönetim Sistemi

Tam çalışan, gerçek veritabanlı (SQLite) satış/stok/müşteri/randevu yönetim sistemi.
Backend: Node.js + Express + better-sqlite3
Frontend: Tek sayfa, sade ve "Apple tarzı" tasarım — backend API'sine canlı bağlı.

---

## 1) Bu sistemde ne var?

- **Giriş ekranı** — Yönetici ve Optisyen rolleri, JWT ile oturum
- **Satış Ekranı** — Müşteri arama, ürün sepete ekleme, indirim, ödeme yöntemi, gerçek satış kaydı
- **Stok Yönetimi** — Ürün ekleme/düzenleme, kritik stok uyarısı, kategori filtresi
- **Müşteri Takibi** — Müşteri kartı, göz reçetesi (Sph/Cyl/Aks/Add), geçmiş satışlar
- **Satış Raporları** — Aylık ciro grafiği, kategori dağılımı, satış listesi
- **Randevular** — Günlük randevu takibi, durum güncelleme
- **Mağazalar** (sadece Yönetici) — Tüm şubelerin ciro/satış karşılaştırması
- **Personel** (sadece Yönetici) — Kullanıcı ekleme, şifre sıfırlama
- **Ayarlar** (sadece Yönetici) — Şube ekleme/düzenleme

Veriler gerçek bir SQLite veritabanında saklanır — sayfa yenilense, tarayıcı değişse,
farklı bilgisayardan girilse bile aynı veriler görünür.

**Demo hesaplar (ilk kurulumda otomatik oluşur):**
| Kullanıcı Adı | Şifre | Rol |
|---|---|---|
| admin | admin123 | Yönetici |
| ayse | optisyen123 | Optisyen |
| kemal | optisyen123 | Optisyen |
| selin | optisyen123 | Optisyen |
| elif | optisyen123 | Optisyen |

⚠️ Canlıya aldıktan sonra bu şifreleri **Personel** ekranından değiştirin.

---

## 2) Railway'e Deploy — Adım Adım (Terminal Kullanmadan)

### Adım 1 — Dosyaları GitHub'a yükleyin

Railway, kodu bir GitHub deposundan çeker. Bu yüzden önce dosyaları GitHub'a koymanız gerekiyor:

1. [github.com](https://github.com) üzerinden ücretsiz bir hesap açın (yoksa).
2. Sağ üstteki **+** simgesine basıp **New repository** seçin.
3. İsim verin (örn. `optikpro`), **Private** seçin, **Create repository** deyin.
4. Açılan sayfada **"uploading an existing file"** linkine tıklayın.
5. Bu konuşmadan indirdiğiniz tüm `optikpro` klasörünün içeriğini (server.js, package.json, public/ klasörü, db/ klasörü, railway.json, Procfile, .gitignore) o sayfaya sürükleyip bırakın.
6. Altta **Commit changes** butonuna basın.

> Not: `node_modules` klasörü olmamalı — zaten paylaşmadım, Railway kendisi kuracak.

### Adım 2 — Railway'de proje oluşturun

1. [railway.app](https://railway.app) adresine gidin, **Login with GitHub** ile giriş yapın.
2. **New Project** → **Deploy from GitHub repo** seçin.
3. Az önce oluşturduğunuz `optikpro` deposunu seçin.
4. Railway otomatik olarak `package.json`'ı görüp Node.js projesi olarak tanıyacak ve build'i başlatacak.

### Adım 3 — Kalıcı veritabanı için Volume ekleyin (ÖNEMLİ)

SQLite veritabanı bir dosyadır. Railway'in konteyneri yeniden başladığında bu dosyanın
silinmemesi için bir **Volume** (kalıcı disk alanı) eklemeniz gerekir:

1. Railway projenizde servisin üzerine tıklayın.
2. **Settings** sekmesine gidin.
3. **Volumes** bölümünden **+ New Volume** tıklayın.
4. Mount path olarak şunu yazın: `/data`
5. Kaydedin.

### Adım 4 — Ortam değişkenlerini ayarlayın

Aynı servisin **Variables** sekmesine girin ve şu iki değişkeni ekleyin:

| Değişken | Değer |
|---|---|
| `DB_PATH` | `/data/optikpro.db` |
| `JWT_SECRET` | (kendi belirleyeceğiniz uzun, rastgele bir metin — örn. `kj3h9f8s7d6f5g4h3j2k1l0qwerty`) |

`PORT` değişkenini Railway otomatik atar, eklemenize gerek yok.

Değişkenleri kaydettikten sonra Railway servisi otomatik olarak yeniden başlatır.

### Adım 5 — Genel (public) adres oluşturun

1. **Settings** sekmesinde **Networking** bölümüne gidin.
2. **Generate Domain** butonuna basın.
3. Railway size şuna benzer bir adres verecek: `optikpro-production.up.railway.app`

Artık bu adrese **herhangi bir bilgisayardan, internet üzerinden** girilebilir.
Adresi tarayıcıya yazan herkes giriş ekranını görür.

### Adım 6 — Test edin

1. Verilen adresi açın.
2. `admin` / `admin123` ile giriş yapın.
3. Bir ürün, bir müşteri ekleyip satış yapın.
4. Farklı bir cihazdan (telefon, başka bilgisayar) aynı adrese girip verilerin orada da göründüğünü doğrulayın.

---

## 3) Sistemi güncellemek istediğinizde

Kodda değişiklik yapmamı istediğinizde (yeni özellik, tasarım değişikliği vb.) ben
dosyaları güncelleyip size tekrar vereceğim. Siz de:

1. Güncellenen dosyaları aynı şekilde GitHub deponuza yükleyin (üzerine yazarak).
2. Railway, GitHub'daki değişikliği otomatik algılayıp yeniden deploy eder (genellikle 1-2 dakika sürer).

Veritabanı Volume'da tutulduğu için, kod güncellense bile **müşteri, satış, stok
verileriniz silinmez.**

---

## 4) Sık Sorulan Sorular

**Birden fazla şube aynı anda kullanabilir mi?**
Evet. Her optisyen kendi şubesine atanır ve sadece o şubenin verilerini görür/satış
yapar. Yönetici tüm şubeleri görebilir ve şubeler arasında geçiş yapabilir.

**Kaç kişi aynı anda kullanabilir?**
Railway'in ücretsiz/başlangıç planı küçük-orta ölçekli bir zincir için (birkaç şube,
günde yüzlerce işlem) yeterlidir. Kullanım artarsa Railway'de plan yükseltmeniz yeterli.

**Veriler yedekleniyor mu?**
Railway Volume'lar kalıcıdır ama düzenli dışa aktarım (export) henüz bu sürümde yok.
İsterseniz bunu sonradan ekleyebilirim (örn. günlük yedek dosyası indirme).

**Mobil cihazdan kullanılabilir mi?**
Evet, tarayıcı üzerinden responsive olarak açılır. Native bir uygulama değildir.

---

## 5) Bir şey çalışmazsa

Railway projenizde **Deployments** sekmesinden build/runtime loglarını görebilirsiniz.
Hata mesajını bana iletirseniz (kopyala-yapıştır), sorunu çözmenize yardımcı olurum.
