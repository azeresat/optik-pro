const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'optikpro.db');

// Railway Volume gibi mount edilmiş dizinler ilk kurulumda mevcut olmayabilir.
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

function getDb() {
  return new Database(DB_PATH);
}

function initDb() {
  const db = getDb();

  db.exec(`
    PRAGMA journal_mode=WAL;

    CREATE TABLE IF NOT EXISTS subeler (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ad TEXT NOT NULL,
      sehir TEXT NOT NULL,
      adres TEXT,
      telefon TEXT,
      acilis_tarihi TEXT,
      durum TEXT DEFAULT 'Aktif',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS kullanicilar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ad_soyad TEXT NOT NULL,
      kullanici_adi TEXT UNIQUE NOT NULL,
      sifre_hash TEXT NOT NULL,
      rol TEXT NOT NULL CHECK(rol IN ('admin','optisyen')),
      sube_id INTEGER REFERENCES subeler(id),
      telefon TEXT,
      durum TEXT DEFAULT 'Aktif',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS musteriler (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ad_soyad TEXT NOT NULL,
      tc_no TEXT,
      telefon TEXT,
      email TEXT,
      dogum_tarihi TEXT,
      adres TEXT,
      sag_sph REAL, sag_cyl REAL, sag_aks INTEGER,
      sol_sph REAL, sol_cyl REAL, sol_aks INTEGER,
      sag_add REAL, sol_add REAL,
      notlar TEXT,
      sube_id INTEGER REFERENCES subeler(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS urunler (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ad TEXT NOT NULL,
      barkod TEXT UNIQUE,
      kategori TEXT NOT NULL CHECK(kategori IN ('Çerçeve','Cam','Lens','Aksesuar')),
      marka TEXT,
      stok INTEGER DEFAULT 0,
      min_stok INTEGER DEFAULT 5,
      alis_fiyati REAL,
      satis_fiyati REAL,
      sube_id INTEGER REFERENCES subeler(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS satislar (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      musteri_id INTEGER REFERENCES musteriler(id),
      kullanici_id INTEGER REFERENCES kullanicilar(id),
      sube_id INTEGER REFERENCES subeler(id),
      toplam_tutar REAL NOT NULL,
      indirim_yuzde REAL DEFAULT 0,
      indirim_tutar REAL DEFAULT 0,
      net_tutar REAL NOT NULL,
      odeme_yontemi TEXT DEFAULT 'Nakit',
      durum TEXT DEFAULT 'Tamamlandı',
      notlar TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS satis_kalemleri (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      satis_id INTEGER REFERENCES satislar(id),
      urun_id INTEGER REFERENCES urunler(id),
      adet INTEGER DEFAULT 1,
      birim_fiyat REAL,
      toplam REAL
    );

    CREATE TABLE IF NOT EXISTS randevular (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      musteri_id INTEGER REFERENCES musteriler(id),
      kullanici_id INTEGER REFERENCES kullanicilar(id),
      sube_id INTEGER REFERENCES subeler(id),
      tarih TEXT NOT NULL,
      saat TEXT NOT NULL,
      tur TEXT DEFAULT 'Göz Ölçümü',
      durum TEXT DEFAULT 'Bekliyor',
      notlar TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Seed data - only if empty
  const subeCount = db.prepare('SELECT COUNT(*) as c FROM subeler').get().c;
  if (subeCount === 0) {
    const insertSube = db.prepare(`INSERT INTO subeler (ad, sehir, adres, telefon, acilis_tarihi) VALUES (?, ?, ?, ?, ?)`);
    insertSube.run('Bağcılar Şubesi', 'İstanbul', 'Bağcılar Merkez Mah. No:12', '0212 111 11 11', '2019-03-15');
    insertSube.run('Kadıköy Şubesi', 'İstanbul', 'Kadıköy Bahariye Cad. No:45', '0216 222 22 22', '2021-06-01');
    insertSube.run('Çankaya Şubesi', 'Ankara', 'Çankaya Tunalı Hilmi Cad. No:88', '0312 333 33 33', '2020-09-10');
    insertSube.run('Konak Şubesi', 'İzmir', 'Konak Anafartalar Cad. No:33', '0232 444 44 44', '2022-01-20');

    const adminHash = bcrypt.hashSync('admin123', 10);
    const optHash = bcrypt.hashSync('optisyen123', 10);

    const insertUser = db.prepare(`INSERT INTO kullanicilar (ad_soyad, kullanici_adi, sifre_hash, rol, sube_id, telefon) VALUES (?, ?, ?, ?, ?, ?)`);
    insertUser.run('Sistem Yöneticisi', 'admin', adminHash, 'admin', 1, '0532 000 00 01');
    insertUser.run('Ayşe Hanım', 'ayse', optHash, 'optisyen', 1, '0532 123 45 67');
    insertUser.run('Kemal Bey', 'kemal', optHash, 'optisyen', 1, '0533 234 56 78');
    insertUser.run('Selin Hanım', 'selin', optHash, 'optisyen', 2, '0541 345 67 89');
    insertUser.run('Elif Hanım', 'elif', optHash, 'optisyen', 3, '0542 456 78 90');

    const insertUrun = db.prepare(`INSERT INTO urunler (ad, barkod, kategori, marka, stok, min_stok, alis_fiyati, satis_fiyati, sube_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertUrun.run('Ray-Ban RB3025 Aviator', 'RB-3025-GLD', 'Çerçeve', 'Ray-Ban', 12, 5, 1400, 2850, 1);
    insertUrun.run('Prada PR 09WV', 'PD-09WV-BLK', 'Çerçeve', 'Prada', 5, 3, 2100, 4200, 1);
    insertUrun.run('Silhouette 1593', 'SL-1593-TIT', 'Çerçeve', 'Silhouette', 2, 5, 1800, 3600, 1);
    insertUrun.run('Tommy Hilfiger TH1804', 'TH-1804-BLU', 'Çerçeve', 'Tommy Hilfiger', 0, 3, 900, 1950, 1);
    insertUrun.run('Essilor Varilux X', 'ES-VARX-165', 'Cam', 'Essilor', 0, 10, 850, 1900, 1);
    insertUrun.run('Hoya MiYOSMART', 'HY-MIYO-145', 'Cam', 'Hoya', 18, 10, 620, 1400, 1);
    insertUrun.run('Acuvue Oasys 1-Day', 'AC-OAS1-85', 'Lens', 'J&J', 3, 20, 120, 280, 1);
    insertUrun.run('Gücci GG0811O', 'GC-GG0811', 'Çerçeve', 'Gücci', 8, 4, 2800, 5600, 3);
    insertUrun.run('Zeiss PhotoFusion', 'ZS-PHOTO-X', 'Cam', 'Zeiss', 14, 8, 900, 2000, 3);

    const insertMusteri = db.prepare(`INSERT INTO musteriler (ad_soyad, tc_no, telefon, sag_sph, sag_cyl, sag_aks, sol_sph, sol_cyl, sol_aks, sube_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insertMusteri.run('Ahmet Yılmaz', '12345678901', '0532 111 22 33', -2.5, -0.75, 180, -2.0, 0, 0, 1);
    insertMusteri.run('Fatma Kaya', '23456789012', '0545 222 33 44', 1.5, 0, 0, 2.0, 0, 0, 1);
    insertMusteri.run('Mehmet Demir', '34567890123', '0533 333 44 55', -1.0, 0, 0, -0.75, 0, 0, 1);
    insertMusteri.run('Zeynep Şahin', '45678901234', '0541 444 55 66', -3.5, -1.25, 90, -4.0, -1.0, 85, 1);

    console.log('✅ Veritabanı ve örnek veriler oluşturuldu.');
  }

  db.close();
}

module.exports = { getDb, initDb };
