# Skrip Video Demo PATRA (± 5 menit, semua fitur)

Satu kasus PKL dibawa dari awal sampai akhir: terdeteksi CCTV → ditindak Satpol PP → diminta revisi → dikirim ulang → divalidasi Dinas UMKM → muncul di portal publik.

**Aturan tempo supaya tidak lambat:**
- Narasi pendek, 1–2 kalimat per adegan, dibaca ± 160 kata/menit.
- Fitur pendukung ditampilkan sebagai **montase cepat** (2–3 detik per klip) dengan caption saja, tanpa narasi.
- Rekam pakai kecepatan normal, lalu **percepat 1.5–2×** bagian mengetik, loading, dan isi form di editor.
- Potong semua jeda loading. Kursor bergerak langsung ke tombol, jangan berputar-putar.

---

## 1. Persiapan sebelum rekam

- **URL:** https://portal-patra.vercel.app/ (atau lokal `http://localhost:5173` dengan BE jalan).
- **Kota demo:** kota yang kameranya ramai PKL, misalnya **Kota Bogor** (*Taman Heulang Depan* atau *Simpang Pakuan Padi*). Rekam siang hari dan siapkan 1 kamera cadangan.
- **Login:** tombol **Akses Demo 1-Klik** (Satpol PP dan Suku Dinas). Pastikan `ENABLE_DEMO_LOGIN="true"` di backend.
- **Siapkan 2 foto "after":** satu kurang jelas (untuk adegan revisi), satu bagus (untuk kiriman ulang).
- **Data:** jalankan `npm run prisma:seed` di `BE-Patra` kalau ingin data bersih. Pastikan ada 1 lokasi binaan terdekat yang **penuh**, supaya fitur "lokasi dilewati karena penuh" dan re-plan kapasitas muncul.
- **Rekam layar:** 1920×1080, zoom browser 100–110%, bookmark bar disembunyikan, notifikasi OS dimatikan. Tampilan mobile pakai DevTools device mode, tapi panel DevTools jangan ikut terekam.
- **Rekam per bab**, lalu sambung di editor.

---

## 2. Storyboard

Kolom **Aksi** = apa yang diklik. Kolom **Narasi** = voice-over. Kolom **Teks layar** = caption.

### Bab 0 · Pembuka (0:00–0:10)

| # | Durasi | Layar | Aksi | Narasi | Teks layar |
|---|---|---|---|---|---|
| 0.1 | 7 dtk | B-roll AI (prompt A1) | — | "Menata PKL di trotoar masih bergantung pada patroli manual dan laporan yang sulit dilacak." | — |
| 0.2 | 3 dtk | Logo | — | "Kenalkan, PATRA." | **PATRA** · Pantauan Transparan Ruang Publik |

### Bab 1 · Portal Publik (0:10–0:55)

| # | Durasi | Layar | Aksi | Narasi | Teks layar |
|---|---|---|---|---|---|
| 1.1 | 8 dtk | `/` Beranda | Scroll cepat ke KPI, pilih **Kota Bogor** di pencarian kota | "Portal publik bisa dibuka siapa saja, dengan data per kota." | Portal Publik · filter kota |
| 1.2 | 12 dtk | `/zona-hijau` | Klik 1 **Zona Hijau** (kapasitas, fasilitas), klik **Buka Rute di Google Maps**; sorot 1 **Zona Terlarang** dan 1 **Pelanggaran Aktif** | "Peta menunjukkan lokasi binaan dan sisa kapasitasnya, zona terlarang, dan pelanggaran aktif. Pedagang bisa langsung membuka rute." | Zona Hijau · Zona Terlarang · Rute |
| 1.3 | 10 dtk | `/timeline` | Scroll rekam jejak | "Setiap penindakan tercatat di timeline, tanpa foto dan tanpa identitas pedagang." | Transparan · privasi terjaga |
| 1.4 | 15 dtk | **Montase** (tanpa narasi, 3 dtk per klip) | Tur walkthrough terbuka → `/panduan-pkl` 3 bagian → `/tentang` → beranda versi HP | — | Tur interaktif · Panduan PKL · Tentang · Responsif di HP |

### Bab 2 · Login petugas (0:55–1:05)

| # | Durasi | Layar | Aksi | Narasi | Teks layar |
|---|---|---|---|---|---|
| 2.1 | 10 dtk | `/login` → `/login/satpol` | Pilih Satpol PP, sorot **Region-Locked**, klik **Akses Demo 1-Klik (Satpol PP)** | "Ada dua portal petugas. Akun Satpol PP dikunci ke kota dan kecamatan timnya." | Region-Locked · per kecamatan |

### Bab 3 · Satpol PP (1:05–2:45)

| # | Durasi | Layar | Aksi | Narasi | Teks layar |
|---|---|---|---|---|---|
| 3.1 | 8 dtk | `/satpol/cctv` | Ketik di **Cari**, **Filter kecamatan**, **Refresh** | "Petugas melihat semua CCTV publik di kecamatannya. Kamera aktif otomatis di depan." | Katalog CCTV |
| 3.2 | 15 dtk | `/satpol/cctv/:id` | Buka kamera, nyalakan **AI Detection**, tunggu kotak deteksi | "AI berjalan langsung di browser, satu frame per detik, tanpa server GPU. Motor dan mobil yang lewat tidak dihitung." | AI di browser · 1 FPS |
| 3.3 | 12 dtk | Live | **Show ROI Trotoar** → **Atur ROI Trotoar**, geser titik, tambah zona ke-2, **Simpan ROI** (percepat 2×) | "Yang dihitung hanya PKL yang menetap di area trotoar, dan areanya bisa digambar ulang." | ROI trotoar · multi-zona |
| 3.4 | 7 dtk | Live | Klik **Capture & Report** | "Satu klik, tiket laporan langsung jadi." | Tiket · NEED_ACTION |
| 3.5 | 15 dtk | `/satpol/peta` | Buka **Legenda Peta**, matikan/nyalakan lapisan; **Kelola Zona Terlarang**: gambar zona, beri nama, **Simpan Perubahan** (percepat 2×) | "Di peta wilayah, tim mengelola zona terlarang di kecamatannya sendiri." | Peta wilayah · kelola zona |
| 3.6 | 28 dtk | `/satpol/laporan` → `/satpol/laporan/:id` | Klik ikon notifikasi, buka tiket. Isi **Total PKL Aktual**, jenis tindakan, **Catatan Edukasi Lapangan**, **Tambah File** foto *after* yang kurang jelas; geser kartu relokasi, sorot lokasi yang dilewati karena penuh; klik **Lihat Rute ke Lokasi**; kirim (percepat bagian mengisi form) | "Di lapangan, petugas mencatat jumlah pedagang, tindakan, dan edukasi, lalu mengunggah foto sesudah. Sistem merekomendasikan lokasi binaan terdekat yang masih muat, dan melewati yang sudah penuh." | Bukti After · relokasi otomatis |
| 3.7 | 15 dtk | **Montase** (tanpa narasi) | Pencarian & pratinjau foto di daftar laporan → **View on Map** & kamera terdekat → **Panduan Kamera AI** → profil (**Salin ID**, **Edit nomor telepon**) → `/satpol/help` → live CCTV versi HP | — | Kamera terdekat · Panduan · Profil · Bantuan · Siap di HP |

### Bab 4 · Dinas UMKM (2:45–3:55)

| # | Durasi | Layar | Aksi | Narasi | Teks layar |
|---|---|---|---|---|---|
| 4.1 | 5 dtk | `/login/sudin` | Keluar → **Akses Demo 1-Klik (Suku Dinas)** | "Dinas UMKM memegang kendali tingkat kota." | Portal Dinas UMKM |
| 4.2 | 20 dtk | `/dinas/dashboard` | Pan cepat: 4 KPI → tren 30 hari → jam rawan → Top 5 ruas → **Perbesar Peta** → kapasitas lokasi binaan → **Regu & Wilayah Kecamatan**; klik **Dokumen PDF** dan **Spreadsheet CSV** | "Dasbor merangkum kinerja kota: indikator utama, tren, jam rawan, ruas paling rawan, keterisian lokasi binaan, dan kinerja tiap regu. Semuanya bisa diekspor ke PDF atau CSV." | Dasbor analitik · ekspor |
| 4.3 | 25 dtk | `/dinas/validasi` → `/dinas/validasi/:id` | Klik notifikasi, filter status, buka tiket. **Split-View** before-after + **Perbesar**; sorot jumlah AI vs lapangan, **Kepercayaan Model AI**, **Durasi Respons SLA**, riwayat audit | "Bukti sebelum dan sesudah dibandingkan berdampingan, lengkap dengan hitungan AI, hitungan lapangan, kecepatan respons, dan riwayat audit yang tidak bisa diubah." | Validasi Before-After |
| 4.4 | 10 dtk | Validasi | **Tolak / Minta Revisi** → tulis "foto after kurang jelas" → **Kirim Permintaan Revisi** | "Bukti kurang jelas? Kembalikan dengan catatan revisi." | NEEDS_REVISION |
| 4.5 | 10 dtk | Satpol: detail laporan | (Potongan cepat) login Satpol, buka tiket revisi, ganti foto *after*, kirim ulang | "Satpol PP memperbaiki dan mengirim ulang." | Revisi terkirim |

### Bab 5 · Validasi akhir & lokasi binaan (3:55–4:35)

| # | Durasi | Layar | Aksi | Narasi | Teks layar |
|---|---|---|---|---|---|
| 5.1 | 15 dtk | Dinas: validasi | **Tetapkan Lokasi Relokasi**; kalau lokasi penuh, modal re-plan → **Terapkan Re-Plan & Lanjutkan**; **Setujui (Valid)**; unduh **Berita Acara PDF** | "Dinas bisa mengubah lokasi relokasi, sistem menyusun ulang kapasitasnya, lalu berita acara resmi langsung siap diunduh." | Re-plan kapasitas · Berita Acara |
| 5.2 | 15 dtk | `/dinas/lokasi-binaan` | Sorot **Total Slot Kota** & **Slot Terisi**; **Tambah Lokasi Binaan** → isi → simpan (percepat 2×); sorot tombol edit dan **Hapus / Arsipkan** | "Data lokasi binaan, kapasitas, dan fasilitasnya dikelola langsung oleh Dinas." | Kelola lokasi binaan |
| 5.3 | 10 dtk | **Montase** (tanpa narasi) | **Panduan Kerja Dinas UMKM** → profil dinas → dasbor versi HP | — | Panduan kerja · Profil · Responsif |

### Bab 6 · Di balik layar & penutup (4:35–5:00)

| # | Durasi | Layar | Aksi | Narasi | Teks layar |
|---|---|---|---|---|---|
| 6.1 | 10 dtk | Animasi (prompt A3) | — | "Di belakang layar, worker memantau CCTV 24 jam, AI lapis kedua menyaring alarm palsu, dan deteksi berulang digabung jadi satu tiket." | Worker 24 jam · verifikasi lapis 2 · tiket digabung |
| 6.2 | 8 dtk | `/timeline` publik | Sorot kasus tadi, statusnya tervalidasi | "Hasilnya kembali ke publik, transparan, tanpa mengorbankan privasi." | Dari CCTV ke data publik |
| 6.3 | 7 dtk | B-roll AI (prompt A2) + logo | — | "PATRA. Menata trotoar dengan data, bukan dugaan." | Logo · portal-patra.vercel.app |

---

## 3. Daftar periksa fitur

Centang saat merekam.

**Publik:** ☐ Beranda + KPI ☐ Filter kota ☐ Tur walkthrough ☐ Zona Hijau + kapasitas + rute Google Maps ☐ Zona Terlarang ☐ Pelanggaran Aktif ☐ Panduan PKL ☐ Timeline ☐ Tentang ☐ Mobile

**Login:** ☐ Pilih peran ☐ Region-Locked ☐ Akses Demo 1-Klik (2 peran)

**Satpol PP:** ☐ Cari / filter kecamatan / refresh CCTV ☐ Live stream ☐ AI Detection ☐ Show ROI ☐ Atur ROI multi-zona ☐ Capture & Report ☐ View on Map + kamera terdekat ☐ Panduan Kamera AI ☐ Peta: legenda + lapisan ☐ Kelola Zona Terlarang ☐ Notifikasi ☐ Daftar laporan + cari + pratinjau foto ☐ Form tindak lanjut + unggah foto ☐ Rekomendasi relokasi + lokasi penuh dilewati ☐ Lihat Rute ☐ Kirim ulang revisi ☐ Profil ☐ Bantuan ☐ Mobile

**Dinas UMKM:** ☐ 4 KPI ☐ Tren 30 hari ☐ Jam rawan ☐ Top 5 ruas ☐ Peta penataan ☐ Kapasitas lokasi binaan ☐ Kinerja regu ☐ Ekspor PDF + CSV ☐ Notifikasi ☐ Antrean validasi + filter ☐ Split-view before-after ☐ AI vs lapangan, SLA, audit log ☐ Minta revisi ☐ Tetapkan lokasi relokasi ☐ Re-plan kapasitas ☐ Setujui ☐ Berita Acara PDF ☐ Lokasi binaan: tambah / ubah / arsipkan ☐ Panduan kerja ☐ Profil ☐ Mobile

**Di balik layar:** ☐ Worker 24 jam ☐ Verifikasi AI lapis 2 ☐ Penggabungan tiket ☐ Audit log permanen ☐ Privasi publik

---

## 4. Versi pendek

- **± 2 menit:** 0.1, 0.2, 1.2, 2.1, 3.2, 3.6, 4.3, 5.1, 6.2, 6.3.
- **45 detik (media sosial):** 0.1, 3.2, 3.6, 4.3, 6.3. Narasi satu kalimat per adegan.

---

## 5. Prompt siap pakai

### A. Video B-roll (Veo / Sora / Kling / Runway)

**A1 — Intro (6–8 detik)**
```
Fast-paced cinematic aerial shot of a busy Indonesian city street at golden hour, sidewalks crowded with street vendor carts (gerobak) with colorful umbrellas, motorcycles passing, quick drone push-in toward a CCTV camera mounted on a pole. Realistic, warm tones, 16:9, no text, no logos, no visible faces.
```

**A2 — Outro (5–7 detik)**
```
Clean, orderly Indonesian city sidewalk in the morning, pedestrians walking freely, a neat official street-vendor market area nearby, soft sunlight, smooth dolly-out shot, optimistic mood, realistic, 16:9, no text, no visible faces.
```

**A3 — Di balik layar (8–10 detik)**
```
Fast, minimal 3D motion graphic on a dark navy background: small CCTV camera icons across a stylized map of Indonesia send glowing teal data lines into a central server node, which passes them through two translucent filter layers (an eye icon, then a shield icon) and outputs neat ticket cards that stack up. Snappy camera moves, clean modern UI style, teal and amber accents, 16:9, no readable text.
```

**A4 — Transisi "AI melihat" (opsional, 3 detik)**
```
High-angle CCTV footage style of an Indonesian street, thin bounding boxes snapping onto street vendor carts on the sidewalk, scanline grid, teal and amber HUD accents, realistic, 16:9, no text.
```

### B. Voice-over (ElevenLabs / TTS lain)

Instruksi gaya:
```
Bahasa Indonesia baku tapi santai dan energik, suara dewasa netral, tempo cepat (± 160 kata per menit), nada percaya diri seperti video peluncuran produk. Jeda antarkalimat singkat. Ucapkan "PATRA" sebagai "pa-tra", "CCTV" sebagai "si-si-ti-vi", "PKL" sebagai "pe-ka-el", "ROI" sebagai "er-o-i".
```
Teks narasi: kolom **Narasi** di tabel, satu file audio per bab.

### C. Musik latar
```
Upbeat modern tech background music, punchy light drums, plucky synths and soft bass, energetic but not aggressive, civic and optimistic mood, 120 BPM, no vocals, 5 minutes, short builds at each section change.
```

### D. Thumbnail
```
Split composition 16:9: left side a crowded Indonesian sidewalk with street vendor carts seen from a high-angle CCTV view with thin teal bounding boxes; right side the same sidewalk clean and orderly. Empty space at the top for a bold title overlay. Realistic, high contrast, no faces.
```
Teks thumbnail: **PATRA — Dari CCTV ke Trotoar Tertata**

---

## 6. Catatan teknis saat rekam

- Deteksi AI butuh stream hidup. Kalau kamera gelap atau putus, klik **Coba Hubungkan Ulang** atau pindah ke kamera cadangan, lalu potong bagian itu di editor.
- Uji sekali sebelum rekam final: apakah tiket di 3.4 dibuat lewat **Capture & Report** atau otomatis dari deteksi, dan apakah modal re-plan di 5.1 muncul (hanya kalau lokasi tujuan penuh).
- Jangan tampilkan `.env`, token, atau isi DevTools di layar.
- Hindari zoom ke wajah orang di frame CCTV.
