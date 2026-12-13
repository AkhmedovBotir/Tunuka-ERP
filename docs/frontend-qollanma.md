# Tunika ERP — Frontend qo‘llanma

Bu hujjat admin panel (`admin/`) dagi **har bir sahifa** va undagi elementlarni oddiy tilda tushuntiradi.

- Frontend manzil: http://127.0.0.1:5173  
- Backend API: http://127.0.0.1:8000  
- Birinchi kirish: `admin` / `admin123`

---

## 1. Umumiy tuzilma (barcha sahifalarda)

### 1.1. Sidebar (chap menyu)
- Sahifalar orasida o‘tish uchun.
- Desktopda **ochib/yopish** mumkin (faqat icon qoladi yoki to‘liq yozuv chiqadi).
- Holat brauzerda saqlanadi (keyingi safar shunday ochiladi).
- Mobil qurilmada overlay sifatida ochiladi.

### 1.2. Navbar (yuqori panel)
- Joriy sahifa nomi.
- Sidebar ochish/yopish tugmasi.
- **Onlayn / Oflayn** holat.
- Kim tizimga kirgani (ism + rol).
- **Chiqish** tugmasi.

### 1.3. Modal tizim
Ko‘p qo‘shish/tahrirlash ishlari sahifada emas, **modal oynada** bo‘ladi:
- `Yaratish`, `Tahrirlash`, `Tasdiqlash` kabi formlar.
- `Esc` yoki fonni bosib yopiladi.
- Pastki qismda odatda **Bekor qilish** / **Saqlash** tugmalari.

### 1.4. Rollar (kim nima ko‘radi)

| Rol | Ma’nosi | Asosiy huquq |
|-----|---------|--------------|
| **admin** (Rahbar) | To‘liq boshqaruv | Barcha sahifalar, moliya, xodimlar, sozlamalar |
| **warehouse** (Omborchi) | Ombor ishi | Ombor, buyurtmalar (operatsion), dashboard |
| **brigadier** (Brigadir) | O‘rnatish brigadasi | O‘z brigadasi, o‘z buyurtmalari, dashboard |

Sidebarda faqat shu rolga ruxsat berilgan menyular chiqadi.

---

## 2. Login (`/login`)

**Kim uchun:** hamma (tizimga kirishdan oldin).

**Nima qiladi:**
- Login + parol kiritasiz.
- Muvaffaqiyatli bo‘lsa, token saqlanadi va **Bosh sahifa**ga o‘tasiz.
- Noto‘g‘ri parolda xato xabar chiqadi.

**Eslatma:** Demo hisoblar paneli yo‘q — faqat haqiqiy login.

---

## 3. Bosh sahifa (`/`)

**Kim uchun:** admin, omborchi, brigadir.

**Maqsad:** kunlik tezkor ko‘rinish va tez amallar.

### Ko‘rinadigan bloklar (rolga qarab)

**Rahbar (admin):**
- Bugungi tushum
- Bugungi avanslar
- Umumiy qarz
- Bugungi kesilgan maydon (m²)
- Kam zaxira ogohlantirishlari
- Tezkor tugmalar: yangi buyurtma, ombor harakati, qarz to‘lovi

**Omborchi:**
- Bugungi kesilgan maydon
- Kam zaxira soni
- Tezkor ombor / buyurtma havolalari  
- **Ko‘rinmaydi:** foyda, moliya foizlari, umumiy kassa analitikasi

**Brigadir:**
- Bugungi topshiriqlar soni
- O‘z buyurtmalari / brigada havolalari  
- **Ko‘rinmaydi:** kirim narxi, kompaniya moliyasi, boshqa brigadalar daromadi

### Tezkor havolalar
Pastdagi kartochkalar orqali Ombor, Buyurtmalar, Moliya, Brigadalarga o‘tish.

---

## 4. Ombor va Tunika (`/warehouse`)

**Kim uchun:** admin, omborchi.

**Maqsad:** tovarlar, kirim-chiqim, maydon/otxod hisobi, jurnal.

### Tablar

#### 4.1. Tovarlar va tunika
- Ombor dagi tovarlar jadvali (tunika / aksessuar).
- **Yangi tovar** — modal: nom, kategoriya, birlik, narxlar, qoldiq.
- **Tahrirlash** — mavjud tovarni o‘zgartirish.
- Admin **kirim narxi**ni ko‘radi; brigadir bu sahifaga umuman kirmaydi.

#### 4.2. Kirim va ko‘chaga sotuv
- Zavoddan kirim yoki ko‘cha/usta sotuvi.
- **Yangi harakat** modalida:
  - harakat turi (`in_factory`, `out_direct_sale`, …)
  - tovar, miqdor, narx, to‘lov
- Saqlangach **Nakladnoy** (chop etish oynasi) ochilishi mumkin.

#### 4.3. Kvadrat va otxod kalkulyatori
- Uzunlik × en / to‘g‘ridan maydon.
- Bukilish / kesish chiqindisi (`otxod`) foizi.
- Natija: `xom maydon`, `otxod`, `ombordan yechiladigan jami m²`.
- Kerak bo‘lsa shu hisob bilan ombordan yechish jarayoniga ulanadi.

#### 4.4. Kunlik harakat jurnali
- Bugungi (va tarixiy) kirim-chiqimlar ro‘yxati.
- Miqdor, otxod, summa, nakladnoy raqami ko‘rinadi.

#### 4.5. Offline holati
- Internet bormi yo‘qmi.
- Navbatda turgan oflayn yozuvlar soni.
- **Sinxronlash** tugmasi (online bo‘lganda).

---

## 5. Buyurtmalar va Mijozlar (`/orders`)

**Kim uchun:**
- admin — hammasi
- omborchi — buyurtmalar + qarz daftari (moliyaviy foizsiz)
- brigadir — faqat **o‘z brigadasiga** biriktirilgan buyurtmalar

### Tablar

#### 5.1. Buyurtmalar
- Holat bo‘yicha filtr:
  - Yangi / O‘lchov
  - Avans olingan
  - Omborda kesilmoqda
  - O‘rnatishda
  - Yakunlangan
  - Qarz bor
- Qidiruv: mijoz, telefon, buyurtma raqami.
- **+ Yangi buyurtma** modal: mijoz, summa, avans, muddat, brigada, izoh.
- Qatorni bosib **batafsil modal**:
  - holatni o‘zgartirish
  - brigadani almashtirish (sabab bilan)
  - Oldingi/Keyingi holat rasmlari (Before / After)
  - summa / qarz ma’lumotlari

#### 5.2. Mijozlar va qarz daftari
- Mijozlar qarzi (`Qarz daftari`).
- **Qarz to‘lovi** modal orqali qisman/to‘liq to‘lash.
- Brigadirga bu tab ko‘rinmasligi mumkin (huquq bo‘yicha).

---

## 6. Brigadalar (`/brigades`)

**Kim uchun:** admin (hammasi), brigadir (faqat o‘z brigadasi).

**Nima bor:**
- Brigadalar jadvali / kartochkalari.
- **Yangi brigada** (admin) — modal.
- **Batafsil** modal:
  - KPI: yakunlangan buyurtmalar, maydon (m²)
  - Admin uchun brigada daromadi
  - Xodimlar (brigada a’zolari: Usta, Yordamchi…)
  - Yangi a’zo qo‘shish

**Farq:**  
- `Brigadalar` — o‘rnatish jamoasi va ish KPI.  
- `Xodimlar` — tizimga login oladigan foydalanuvchilar (omborchi, brigadir, admin).

---

## 7. Xodimlar (`/staff`)

**Kim uchun:** faqat **admin**.

**Maqsad:** rollar bo‘yicha xodim **yollash** (ishga olish) va boshqarish.

### Yuqoridagi rol kartochkalari
- Omborchi / Brigadir / Rahbar
- Har birining vazifasi qisqacha yozilgan
- Faol xodimlar soni

### + Xodim yollash (3 qadamli modal)
1. **Rol tanlash** — Omborchi, Brigadir yoki Rahbar  
2. **Shaxsiy ma’lumot** — F.I.Sh., telefon; brigadir bo‘lsa **brigada majburiy**  
3. **Login/parol** — tizimga kirish uchun; yakunlash

### Ro‘yxat
- Filtr: Barchasi / Omborchi / Brigadir / Rahbar
- Tahrirlash modal (ism, telefon, rol, brigada, parol)
- To‘xtatish / Faollashtirish (tasdiqlash oynasi bilan)

**Muhim:** Omborchi yollansa, u login bilan kirib faqat o‘z huquqidagi sahifalarni ko‘radi.

---

## 8. Moliya va Hisobotlar (`/finance`)

**Kim uchun:** faqat **admin**.

### Tablar

#### 8.1. Foiz taqsimoti
- Masalan: Tunika %, Ustanovka %, Foyda %, Marketing % (jami 100%).
- Jadvalda joriy qoidalar.
- **Tahrirlash** modalida foizlarni o‘zgartirish.
- **Oldindan hisoblash** — istalgan summani foizlarga bo‘lib ko‘rish.

#### 8.2. Kirim / chiqim
- Pul harakatlari jurnali.
- **Yangi yozuv** modal: kirim yoki chiqim, kategoriya, summa, izoh.

#### 8.3. Hisobotlar
- Davr bo‘yicha qisqa xulosalar (tushum, chiqim, qarz va hokazo).

Omborchi va brigadir bu sahifani **ko‘rmaydi**.

---

## 9. Sozlamalar (`/settings`)

**Kim uchun:** faqat **admin**.

### Tablar

#### 9.1. Nakladnoy sozlamalari
- Kompaniya nomi, manzil, telefon.
- Chek/nakladnoy prefiksi va pastki yozuv.
- Modal orqali tahrirlash.

#### 9.2. Offline sinxronlash
- Tarmoq holati.
- Navbatdagi so‘rovlar.
- Qo‘lda sinxronlash.

**Eslatma:** Xodim yaratish endi shu yerda emas — **Xodimlar** sahifasida.

---

## 10. Offline va Nakladnoy (umumiy)

### Offline
- Internet yo‘qolganda ba’zi amallar navbatga tushadi.
- Navbar / Ombor / Sozlamalarda holat ko‘rinadi.
- Internet qaytgach sinxronlanadi (`/api/v1/sync/batch`).

### Nakladnoy
- Ombor harakati yoki sotuvdan keyin ochiladigan chop etish oynasi.
- Kompaniya ma’lumoti, raqam, mijoz, miqdor, summa, **Topshirdi / Qabul qildi** qatorlari.
- Brauzer **Chop etish** (`window.print`).

---

## 11. Qisqa “qayerga boraman?” xaritasi

| Men qilmoqchiman… | Qayerga | Kim |
|-------------------|---------|-----|
| Tizimga kirish | `/login` | Hamma |
| Bugungi holatni ko‘rish | Bosh sahifa | Hamma |
| Tunika qo‘shish / sotish | Ombor va Tunika | Admin, Omborchi |
| Maydon + otxod hisoblash | Ombor → Kalkulyator | Admin, Omborchi |
| Yangi buyurtma | Buyurtmalar | Admin, Omborchi |
| Brigadaga ish biriktirish | Buyurtmalar (batafsil) | Admin |
| Qarz yozish/to‘lash | Buyurtmalar → Qarz daftari | Admin (va ruxsatli omborchi) |
| Brigada KPI | Brigadalar | Admin, Brigadir |
| Omborchi yollash | Xodimlar | Admin |
| Foiz qoidalari | Moliya | Admin |
| Nakladnoy sarlavhasi | Sozlamalar | Admin |

---

## 12. Frontend papkalar (dasturchi uchun qisqa)

```
admin/src/
  pages/          → sahifalar (Dashboard, Warehouse, Orders, …)
  components/     → Sidebar, Navbar, Modal, jadval, tugmalar
  api/            → backend so‘rovlari (/api/v1/...)
  auth/           → login holati
  offline/        → oflayn navbat (IndexedDB)
  utils/roles.ts  → rol huquqlari va menyu
  types/          → TypeScript tiplar
```

Kod va fayl nomlari **inglizcha**, ekrandagi matnlar **o‘zbekcha (lotin)**.

---

## 13. Ishga tushirish (eslatma)

```powershell
# Backend (faqat app/ kuzatiladi, toza konsol)
cd backend
.\.venv\Scripts\python run.py

# Frontend
cd admin
npx vite --host 127.0.0.1 --port 5173
```

Brauzer: http://127.0.0.1:5173  

Agar biror sahifa bo‘sh yoki xato bersa — avval backend (`:8000`) ishlayotganini tekshiring.
