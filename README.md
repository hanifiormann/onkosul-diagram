# İTÜ Önkoşul Diyagramı

İTÜ ÖBS ([obs.itu.edu.tr](https://obs.itu.edu.tr)) üzerinden ders planlarını ve önkoşul zincirlerini görselleştiren web uygulaması.

## Özellikler

- Fakülte / program / ders planı seçimi (resmi ÖBS verisi)
- Yarıyıl bazlı interaktif diyagram
- Derse tıklayınca önkoşul + bağımlı ders zinciri
- Ders kodu arama, zoom kontrolleri

## Yerelde çalıştırma

```bash
cd onkosul-diagram
pip install -r requirements.txt
python server.py
```

Tarayıcı: http://127.0.0.1:8765

Windows: `calistir.bat`

---

## GitHub + internetten erişim

> **Önemli:** GitHub **Pages** yalnızca statik HTML/CSS/JS barındırır. Bu uygulama OBS'den veri çekmek için **Python backend** kullandığından Pages tek başına yeterli değildir.

**Önerilen yol:** Kodu GitHub'a push et → [Render](https://render.com) ile ücretsiz deploy et.

### 1. GitHub reposu oluştur

```bash
cd onkosul-diagram
git init
git add .
git commit -m "İTÜ önkoşul diyagramı — OBS entegrasyonu"
git branch -M main
git remote add origin https://github.com/KULLANICI_ADIN/onkosul-diagram.git
git push -u origin main
```

`KULLANICI_ADIN` yerine kendi GitHub kullanıcı adını yaz.

### 2. Render'da deploy (ücretsiz)

1. [render.com](https://render.com) → GitHub ile giriş yap
2. **New → Blueprint** veya **New → Web Service**
3. Repoyu seç (`onkosul-diagram`)
4. Render `render.yaml` dosyasını otomatik okur
5. **Deploy** — birkaç dakika sonra URL verilir:  
   `https://itu-onkosul-diagram.onrender.com` (örnek)

İlk plan yüklemesi 30–60 sn sürebilir (OBS'den tüm dersler çekilir).

### 3. Alternatif platformlar

| Platform | Not |
|----------|-----|
| [Railway](https://railway.app) | `gunicorn server:APP` ile çalışır |
| [Fly.io](https://fly.io) | Docker veya Python deploy |
| Kendi VPS'in | `gunicorn server:APP --bind 0.0.0.0:8000` |

---

## Proje yapısı

```
onkosul-diagram/
├── server.py          # Flask API + statik dosya sunucusu
├── obs_client.py      # ÖBS veri çekme / parse
├── static/
│   ├── index.html
│   ├── app.js
│   └── styles.css
├── requirements.txt
├── render.yaml        # Render deploy ayarı
└── calistir.bat       # Windows kısayolu
```

## Veri kaynağı

Tüm ders ve önkoşul bilgileri canlı olarak şu adresten alınır:

- https://obs.itu.edu.tr/public/DersPlan
- https://obs.itu.edu.tr/public/DersBilgi/DersBilgiSearch

Bu proje İTÜ'nün resmi sitesi değildir; veriler OBS'den okunur.

## Lisans

MIT — eğitim amaçlı kullanım.
