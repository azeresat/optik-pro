const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const { getDb, initDb } = require('./db/init');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'optikpro-secret-key-2025';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Init DB on startup
initDb();

// ─── AUTH MIDDLEWARE ───────────────────────────────────────────────────────────
function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Token gerekli' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Geçersiz token' });
  }
}

function adminOnly(req, res, next) {
  if (req.user.rol !== 'admin') return res.status(403).json({ error: 'Yönetici yetkisi gerekli' });
  next();
}

// ─── AUTH ──────────────────────────────────────────────────────────────────────
app.post('/api/login', (req, res) => {
  const { kullanici_adi, sifre } = req.body;
  const db = getDb();
  const user = db.prepare(`
    SELECT k.*, s.ad as sube_adi, s.sehir as sube_sehir 
    FROM kullanicilar k LEFT JOIN subeler s ON k.sube_id = s.id
    WHERE k.kullanici_adi = ? AND k.durum = 'Aktif'
  `).get(kullanici_adi);
  db.close();

  if (!user || !bcrypt.compareSync(sifre, user.sifre_hash)) {
    return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı' });
  }

  const token = jwt.sign(
    { id: user.id, rol: user.rol, ad_soyad: user.ad_soyad, sube_id: user.sube_id },
    JWT_SECRET,
    { expiresIn: '8h' }
  );

  res.json({
    token,
    user: {
      id: user.id,
      ad_soyad: user.ad_soyad,
      rol: user.rol,
      sube_id: user.sube_id,
      sube_adi: user.sube_adi,
      sube_sehir: user.sube_sehir
    }
  });
});

// ─── ŞUBELER ──────────────────────────────────────────────────────────────────
app.get('/api/subeler', authMiddleware, (req, res) => {
  const db = getDb();
  const subeler = db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM kullanicilar WHERE sube_id = s.id AND durum='Aktif') as personel_sayisi,
      (SELECT COUNT(*) FROM musteriler WHERE sube_id = s.id) as musteri_sayisi,
      (SELECT COALESCE(SUM(net_tutar),0) FROM satislar WHERE sube_id = s.id AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')) as bu_ay_ciro,
      (SELECT COUNT(*) FROM satislar WHERE sube_id = s.id AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')) as bu_ay_satis
    FROM subeler s ORDER BY s.id
  `).all();
  db.close();
  res.json(subeler);
});

app.post('/api/subeler', authMiddleware, adminOnly, (req, res) => {
  const { ad, sehir, adres, telefon, acilis_tarihi } = req.body;
  const db = getDb();
  const result = db.prepare('INSERT INTO subeler (ad, sehir, adres, telefon, acilis_tarihi) VALUES (?,?,?,?,?)').run(ad, sehir, adres, telefon, acilis_tarihi);
  db.close();
  res.json({ id: result.lastInsertRowid, mesaj: 'Şube eklendi' });
});

app.put('/api/subeler/:id', authMiddleware, adminOnly, (req, res) => {
  const { ad, sehir, adres, telefon, durum } = req.body;
  const db = getDb();
  db.prepare('UPDATE subeler SET ad=?, sehir=?, adres=?, telefon=?, durum=? WHERE id=?').run(ad, sehir, adres, telefon, durum, req.params.id);
  db.close();
  res.json({ mesaj: 'Şube güncellendi' });
});

// ─── MÜŞTERİLER ───────────────────────────────────────────────────────────────
app.get('/api/musteriler', authMiddleware, (req, res) => {
  const db = getDb();
  const { ara, sube_id } = req.query;
  let query = `SELECT m.*, s.ad as sube_adi,
    (SELECT COALESCE(SUM(net_tutar),0) FROM satislar WHERE musteri_id = m.id) as toplam_harcama,
    (SELECT created_at FROM satislar WHERE musteri_id = m.id ORDER BY created_at DESC LIMIT 1) as son_ziyaret,
    (SELECT COUNT(*) FROM satislar WHERE musteri_id = m.id) as satis_sayisi
    FROM musteriler m LEFT JOIN subeler s ON m.sube_id = s.id WHERE 1=1`;
  const params = [];
  if (ara) { query += ` AND (m.ad_soyad LIKE ? OR m.telefon LIKE ? OR m.tc_no LIKE ?)`; params.push(`%${ara}%`, `%${ara}%`, `%${ara}%`); }
  if (sube_id) { query += ` AND m.sube_id = ?`; params.push(sube_id); }
  query += ' ORDER BY m.ad_soyad';
  const musteriler = db.prepare(query).all(...params);
  db.close();
  res.json(musteriler);
});

app.get('/api/musteriler/:id', authMiddleware, (req, res) => {
  const db = getDb();
  const musteri = db.prepare('SELECT * FROM musteriler WHERE id=?').get(req.params.id);
  const satislar = db.prepare(`SELECT s.*, GROUP_CONCAT(u.ad, ', ') as urunler FROM satislar s LEFT JOIN satis_kalemleri sk ON sk.satis_id=s.id LEFT JOIN urunler u ON u.id=sk.urun_id WHERE s.musteri_id=? GROUP BY s.id ORDER BY s.created_at DESC LIMIT 10`).all(req.params.id);
  db.close();
  if (!musteri) return res.status(404).json({ error: 'Müşteri bulunamadı' });
  res.json({ ...musteri, satislar });
});

app.post('/api/musteriler', authMiddleware, (req, res) => {
  const { ad_soyad, tc_no, telefon, email, dogum_tarihi, adres, sag_sph, sag_cyl, sag_aks, sol_sph, sol_cyl, sol_aks, sag_add, sol_add, notlar, sube_id } = req.body;
  const db = getDb();
  const result = db.prepare(`INSERT INTO musteriler (ad_soyad,tc_no,telefon,email,dogum_tarihi,adres,sag_sph,sag_cyl,sag_aks,sol_sph,sol_cyl,sol_aks,sag_add,sol_add,notlar,sube_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ad_soyad,tc_no,telefon,email,dogum_tarihi,adres,sag_sph,sag_cyl,sag_aks,sol_sph,sol_cyl,sol_aks,sag_add,sol_add,notlar,sube_id||req.user.sube_id);
  db.close();
  res.json({ id: result.lastInsertRowid, mesaj: 'Müşteri eklendi' });
});

app.put('/api/musteriler/:id', authMiddleware, (req, res) => {
  const { ad_soyad, tc_no, telefon, email, dogum_tarihi, adres, sag_sph, sag_cyl, sag_aks, sol_sph, sol_cyl, sol_aks, sag_add, sol_add, notlar } = req.body;
  const db = getDb();
  db.prepare(`UPDATE musteriler SET ad_soyad=?,tc_no=?,telefon=?,email=?,dogum_tarihi=?,adres=?,sag_sph=?,sag_cyl=?,sag_aks=?,sol_sph=?,sol_cyl=?,sol_aks=?,sag_add=?,sol_add=?,notlar=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(ad_soyad,tc_no,telefon,email,dogum_tarihi,adres,sag_sph,sag_cyl,sag_aks,sol_sph,sol_cyl,sol_aks,sag_add,sol_add,notlar,req.params.id);
  db.close();
  res.json({ mesaj: 'Müşteri güncellendi' });
});

// ─── ÜRÜNLER / STOK ───────────────────────────────────────────────────────────
app.get('/api/urunler', authMiddleware, (req, res) => {
  const db = getDb();
  const { ara, kategori, sube_id } = req.query;
  let query = `SELECT u.*, s.ad as sube_adi FROM urunler u LEFT JOIN subeler s ON u.sube_id = s.id WHERE 1=1`;
  const params = [];
  if (ara) { query += ` AND (u.ad LIKE ? OR u.barkod LIKE ? OR u.marka LIKE ?)`; params.push(`%${ara}%`,`%${ara}%`,`%${ara}%`); }
  if (kategori) { query += ` AND u.kategori = ?`; params.push(kategori); }
  if (sube_id) { query += ` AND u.sube_id = ?`; params.push(sube_id); }
  query += ' ORDER BY u.ad';
  const urunler = db.prepare(query).all(...params);
  db.close();
  res.json(urunler);
});

app.post('/api/urunler', authMiddleware, adminOnly, (req, res) => {
  const { ad, barkod, kategori, marka, stok, min_stok, alis_fiyati, satis_fiyati, sube_id } = req.body;
  const db = getDb();
  const result = db.prepare('INSERT INTO urunler (ad,barkod,kategori,marka,stok,min_stok,alis_fiyati,satis_fiyati,sube_id) VALUES (?,?,?,?,?,?,?,?,?)').run(ad,barkod,kategori,marka,stok||0,min_stok||5,alis_fiyati,satis_fiyati,sube_id||req.user.sube_id);
  db.close();
  res.json({ id: result.lastInsertRowid, mesaj: 'Ürün eklendi' });
});

app.put('/api/urunler/:id', authMiddleware, adminOnly, (req, res) => {
  const { ad, barkod, kategori, marka, stok, min_stok, alis_fiyati, satis_fiyati } = req.body;
  const db = getDb();
  db.prepare('UPDATE urunler SET ad=?,barkod=?,kategori=?,marka=?,stok=?,min_stok=?,alis_fiyati=?,satis_fiyati=? WHERE id=?').run(ad,barkod,kategori,marka,stok,min_stok,alis_fiyati,satis_fiyati,req.params.id);
  db.close();
  res.json({ mesaj: 'Ürün güncellendi' });
});

// ─── SATIŞLAR ─────────────────────────────────────────────────────────────────
app.get('/api/satislar', authMiddleware, (req, res) => {
  const db = getDb();
  const { sube_id, baslangic, bitis } = req.query;
  let query = `SELECT s.*, m.ad_soyad as musteri_adi, k.ad_soyad as optisyen_adi, sb.ad as sube_adi,
    (SELECT GROUP_CONCAT(u.ad, ' + ') FROM satis_kalemleri sk JOIN urunler u ON u.id=sk.urun_id WHERE sk.satis_id=s.id) as urunler
    FROM satislar s LEFT JOIN musteriler m ON m.id=s.musteri_id LEFT JOIN kullanicilar k ON k.id=s.kullanici_id LEFT JOIN subeler sb ON sb.id=s.sube_id WHERE 1=1`;
  const params = [];
  if (sube_id) { query += ` AND s.sube_id=?`; params.push(sube_id); }
  if (baslangic) { query += ` AND date(s.created_at)>=?`; params.push(baslangic); }
  if (bitis) { query += ` AND date(s.created_at)<=?`; params.push(bitis); }
  query += ' ORDER BY s.created_at DESC LIMIT 100';
  const satislar = db.prepare(query).all(...params);
  db.close();
  res.json(satislar);
});

app.post('/api/satislar', authMiddleware, (req, res) => {
  const { musteri_id, kalemler, odeme_yontemi, indirim_yuzde, notlar } = req.body;
  if (!kalemler || !kalemler.length) return res.status(400).json({ error: 'Sepet boş' });

  const db = getDb();
  const toplam = kalemler.reduce((s, k) => s + k.birim_fiyat * k.adet, 0);
  const indirim = Math.round(toplam * (indirim_yuzde || 0) / 100 * 100) / 100;
  const net = Math.round((toplam - indirim) * 100) / 100;

  const satis = db.prepare(`INSERT INTO satislar (musteri_id,kullanici_id,sube_id,toplam_tutar,indirim_yuzde,indirim_tutar,net_tutar,odeme_yontemi,notlar) VALUES (?,?,?,?,?,?,?,?,?)`).run(musteri_id||null, req.user.id, req.user.sube_id, toplam, indirim_yuzde||0, indirim, net, odeme_yontemi||'Nakit', notlar||'');

  const insertKalem = db.prepare('INSERT INTO satis_kalemleri (satis_id,urun_id,adet,birim_fiyat,toplam) VALUES (?,?,?,?,?)');
  const updateStok = db.prepare('UPDATE urunler SET stok = MAX(0, stok - ?) WHERE id = ?');

  for (const k of kalemler) {
    insertKalem.run(satis.lastInsertRowid, k.urun_id, k.adet, k.birim_fiyat, k.birim_fiyat * k.adet);
    updateStok.run(k.adet, k.urun_id);
  }

  db.close();
  res.json({ id: satis.lastInsertRowid, net_tutar: net, mesaj: 'Satış tamamlandı' });
});

// ─── RAPORLAR ─────────────────────────────────────────────────────────────────
app.get('/api/raporlar/ozet', authMiddleware, (req, res) => {
  const db = getDb();
  const { sube_id } = req.query;
  const subeFilter = sube_id ? 'AND sube_id = ' + parseInt(sube_id) : '';

  const buAy = db.prepare(`SELECT COALESCE(SUM(net_tutar),0) as ciro, COUNT(*) as satis_adedi, COALESCE(AVG(net_tutar),0) as ort_sepet FROM satislar WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now') ${subeFilter}`).get();
  const gAy = db.prepare(`SELECT COALESCE(SUM(net_tutar),0) as ciro FROM satislar WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', date('now','-1 month')) ${subeFilter}`).get();
  const yillikAy = db.prepare(`SELECT strftime('%m', created_at) as ay, COALESCE(SUM(net_tutar),0) as ciro, COUNT(*) as satis FROM satislar WHERE strftime('%Y', created_at) = strftime('%Y', 'now') ${subeFilter} GROUP BY ay ORDER BY ay`).all();
  const kategori = db.prepare(`SELECT u.kategori, COALESCE(SUM(sk.toplam),0) as toplam FROM satis_kalemleri sk JOIN urunler u ON u.id=sk.urun_id JOIN satislar s ON s.id=sk.satis_id WHERE strftime('%Y-%m', s.created_at) = strftime('%Y-%m', 'now') ${subeFilter.replace('sube_id','s.sube_id')} GROUP BY u.kategori`).all();

  db.close();
  res.json({ buAy, gAy, yillikAy, kategori });
});

// ─── RANDEVULAR ───────────────────────────────────────────────────────────────
app.get('/api/randevular', authMiddleware, (req, res) => {
  const db = getDb();
  const { tarih, sube_id } = req.query;
  let query = `SELECT r.*, m.ad_soyad as musteri_adi, m.telefon as musteri_telefon, k.ad_soyad as optisyen_adi, s.ad as sube_adi FROM randevular r LEFT JOIN musteriler m ON m.id=r.musteri_id LEFT JOIN kullanicilar k ON k.id=r.kullanici_id LEFT JOIN subeler s ON s.id=r.sube_id WHERE 1=1`;
  const params = [];
  if (tarih) { query += ` AND r.tarih=?`; params.push(tarih); }
  if (sube_id) { query += ` AND r.sube_id=?`; params.push(sube_id); }
  query += ' ORDER BY r.tarih, r.saat';
  res.json(db.prepare(query).all(...params));
  db.close();
});

app.post('/api/randevular', authMiddleware, (req, res) => {
  const { musteri_id, kullanici_id, tarih, saat, tur, notlar } = req.body;
  const db = getDb();
  const result = db.prepare('INSERT INTO randevular (musteri_id,kullanici_id,sube_id,tarih,saat,tur,notlar) VALUES (?,?,?,?,?,?,?)').run(musteri_id, kullanici_id||req.user.id, req.user.sube_id, tarih, saat, tur||'Göz Ölçümü', notlar||'');
  db.close();
  res.json({ id: result.lastInsertRowid, mesaj: 'Randevu oluşturuldu' });
});

app.put('/api/randevular/:id/durum', authMiddleware, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE randevular SET durum=? WHERE id=?').run(req.body.durum, req.params.id);
  db.close();
  res.json({ mesaj: 'Randevu güncellendi' });
});

// ─── KULLANICILAR ─────────────────────────────────────────────────────────────
app.get('/api/kullanicilar', authMiddleware, adminOnly, (req, res) => {
  const db = getDb();
  const users = db.prepare(`SELECT k.id, k.ad_soyad, k.kullanici_adi, k.rol, k.sube_id, k.telefon, k.durum, s.ad as sube_adi FROM kullanicilar k LEFT JOIN subeler s ON s.id=k.sube_id ORDER BY k.ad_soyad`).all();
  db.close();
  res.json(users);
});

app.post('/api/kullanicilar', authMiddleware, adminOnly, (req, res) => {
  const { ad_soyad, kullanici_adi, sifre, rol, sube_id, telefon } = req.body;
  const db = getDb();
  const hash = bcrypt.hashSync(sifre, 10);
  try {
    const result = db.prepare('INSERT INTO kullanicilar (ad_soyad,kullanici_adi,sifre_hash,rol,sube_id,telefon) VALUES (?,?,?,?,?,?)').run(ad_soyad, kullanici_adi, hash, rol, sube_id, telefon);
    db.close();
    res.json({ id: result.lastInsertRowid, mesaj: 'Kullanıcı eklendi' });
  } catch (e) {
    db.close();
    res.status(400).json({ error: 'Kullanıcı adı zaten kullanımda' });
  }
});

app.put('/api/kullanicilar/:id/sifre', authMiddleware, adminOnly, (req, res) => {
  const hash = bcrypt.hashSync(req.body.sifre, 10);
  const db = getDb();
  db.prepare('UPDATE kullanicilar SET sifre_hash=? WHERE id=?').run(hash, req.params.id);
  db.close();
  res.json({ mesaj: 'Şifre güncellendi' });
});

// ─── SPA FALLBACK ─────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => console.log(`✅ OptikPro ${PORT} portunda çalışıyor`));
