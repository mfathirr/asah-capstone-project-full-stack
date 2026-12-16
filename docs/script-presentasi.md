# Skrip Presentasi & Demo Langsung — Usaha Gurame (Tim A26-CS181)

> **Target Durasi Total:** **9 menit 00 detik** (aman di bawah batas 10 menit, menyisakan buffer ~1 menit)
>
> - **Sesi 1 — Paparan Slide (01–11):** `00:00 – 05:15` (5 menit 15 detik)
> - **Sesi 2 — Demo Aplikasi Langsung:** `05:15 – 09:00` (3 menit 45 detik)

---

## Pembagian 6 Pembicara

| Kode Pembicara  | Peran / Bidang                         | Fokus Materi & Fitur                                                                                    | Estimasi Durasi   |
| :-------------- | :------------------------------------- | :------------------------------------------------------------------------------------------------------ | :---------------- |
| **Pembicara 1** | **Tim FS** _(AI Full-Stack Developer)_ | Slide 01–02 (Pembuka & Tim) + **Demo Etalase Pelanggan (`kanvaz.web.id`)**                              | ~1 menit 35 detik |
| **Pembicara 2** | **Tim FS** _(AI Full-Stack Developer)_ | Slide 03–05 (Profil UMKM, Masalah, Solusi & Manfaat) + **Demo Panel Admin UMKM**                        | ~2 menit 15 detik |
| **Pembicara 3** | **Tim AE** _(Next-Gen AI Engineer)_    | Slide 07 (Sorotan Chatbot) + **Demo Fitur Chatbot Pelanggan**                                           | ~1 menit 10 detik |
| **Pembicara 4** | **Tim DS** _(Data Science Specialist)_ | Slide 09 (Dashboard Analitik) + **Demo Dashboard Streamlit (`dasbor-gurami-mang-ujang.streamlit.app`)** | ~1 menit 15 detik |
| **Pembicara 5** | **Tim DS** _(Data Science Specialist)_ | Slide 06 Pilar 4 (Analitik) & **Demo Prediksi Kebutuhan Stok (`Random Forest`)**                        | ~1 menit 00 detik |
| **Pembicara 6** | **Tim AE / FS**                        | Slide 06 (Pilar 1–3), Slide 08, Slide 10–11 (Pengujian, Kesimpulan & Penutup)                           | ~1 menit 45 detik |

> **Catatan Persiapan Demo sebelum Mulai:**
> Buka 4 tab browser siap pakai agar tidak ada waktu terbuang saat pindah layar:
>
> 1. **Tab 1:** Deck Slide (`01`–`11`) dalam mode presentasi
> 2. **Tab 2:** Etalase Pelanggan (`https://kanvaz.web.id`) — pastikan widget **Asisten Chatbot Pelanggan** dari Tim AE sudah aktif/terpasang di lingkungan demo sebelum mulai
> 3. **Tab 3:** Panel Admin UMKM (`/dashboard`, sudah login)
> 4. **Tab 4:** Dashboard Analitik Data Science (`https://dasbor-gurami-mang-ujang.streamlit.app`)

---

## Sesi 1 — Paparan Slide (`00:00 – 05:15`)

### Slide 01 & 02 — Pembuka & Perkenalan Tim (`00:00 – 00:45` • 45 detik)

**Pembicara 1:**

> _(Slide 01 — Cover)_
> "Selamat pagi/siang Bapak dan Ibu penguji serta rekan-rekan sekalian. Kami dari Tim Capstone **A26-CS181** akan mempresentasikan proyek kami berjudul **Usaha Gurame**, platform digital untuk pemesanan ikan gurame pelanggan serta pengelolaan panen, stok, dan transaksi bagi mitra UMKM kami, **Gurami Konsumsi Mang Ujang**."
>
> _(Pindah ke Slide 02 — Perkenalan Tim)_
> "Tim kami beranggotakan 6 orang dari tiga bidang keahlian: dua orang di bidang _AI Full-Stack Developer_ (**Muhammad Fathir** dan **Seka Wira**), dua orang di bidang _Next-Gen AI Engineer_ (**Muhammad Annora Ega** dan **Muhammad Enzi**), serta dua orang di bidang _Data Science Specialist_ (**Arbaz Ferdiansah** dan **Emilio Sinji**). Untuk profil mitra dan masalah di lapangan, akan dilanjutkan oleh Pembicara 2."

---

### Slide 03 & 04 — Profil UMKM, Latar Belakang & Masalah (`00:45 – 01:45` • 60 detik)

**Pembicara 2:**

> _(Slide 03 — Profil UMKM & Use Case)_
> "Terima kasih. Mitra kami, **Gurami Konsumsi Mang Ujang** di Jombang, menjual ikan gurame segar konsumsi per kilogram dengan layanan ambil di lokasi, COD, dan pengantaran langsung. Dalam proyek ini, kami menggabungkan tiga pilar: **Website Terpadu**, **Data Analytics**, dan **Generative AI**."
>
> _(Pindah ke Slide 04 — Latar Belakang & Masalah)_
> "Di lapangan, seluruh pencatatan panen hingga penjualan sebelumnya dilakukan secara manual di buku tulis. Dari sana muncul tiga masalah utama:
>
> 1. **Panen tidak sama dengan stok siap jual** — penyusutan bobot saat sortir dan ikan mati sering membuat catatan selisih.
> 2. **Hitung harga dan rekap manual** — kalkulasi berat kg, perkiraan ekor, dan rekap omzet di buku rawan salah hitung serta sulit diaudit.
> 3. **Pembeli tidak tahu stok dan harga terkini** — calon pembeli harus chat dulu hanya untuk menanyakan stok, harga per kg, atau estimasi total."

---

### Slide 05 — Solusi & Manfaat bagi UMKM (`01:45 – 02:20` • 35 detik)

**Pembicara 2:**

> _(Slide 05 — Solusi & Manfaat)_
> "Untuk menjawab masalah tersebut, kami merancang alur terintegrasi dari kolam ke pelanggan:
>
> - **Pelanggan** cukup membuka etalase web untuk cek stok, hitung estimasi, bertanya ke asisten chatbot, lalu lanjut pesan satu klik ke WhatsApp tanpa perlu membuat akun.
> - **Pengelola UMKM** mencatat panen terpisah dari stok jual—dengan satuan ganda **kilogram dan ekor**—serta merekam transaksi yang langsung mengurangi stok dan menyediakan struk WhatsApp siap salin. Jika ada salah input, transaksi dapat dibatalkan dengan aman dan stok otomatis kembali."

---

### Slide 06 — Empat Pilar Fitur Utama (`02:20 – 02:55` • 35 detik)

**Pembicara 6:**

> _(Slide 06 — Fitur Utama Aplikasi)_
> "Secara ringkas, aplikasi Usaha Gurame berdiri di atas empat pilar fitur utama:
>
> 1. **Etalase, Kalkulator & Chatbot Pelanggan** untuk membantu pembeli sebelum memesan via WhatsApp.
> 2. **Catatan Panen Terpisah & Kontrol Stok Ganda** agar stok siap jual selalu akurat dalam satuan kg dan ekor.
> 3. **Pencatatan Transaksi & Struk WhatsApp** yang memotong stok secara atomik serta mendukung pembatalan aman."

**Pembicara 5 _(Tim DS — Data Science Specialist)_:**

> "Dan pilar keempat adalah **Ringkasan Kinerja, Laporan & Dashboard Analitik**. Selain laporan pembukuan CSV yang siap diunduh dari web utama, tim Data Science juga menyiapkan dashboard analitik terpisah beserta model prediksi kebutuhan stok untuk mendukung keputusan bisnis UMKM."

---

### Slide 07 — Preview Pengalaman Pelanggan (`02:55 – 03:20` • 25 detik)

**Pembicara 3 _(Tim AE — Next-Gen AI Engineer)_:**

> _(Slide 07 — Demo Pelanggan)_
> "Ini adalah tampilan etalase pelanggan di **`kanvaz.web.id`** untuk desktop dan ponsel. Pelanggan dapat melihat stok live, menghitung estimasi harga lewat kalkulator berat, dan langsung bertanya ke **Asisten Chatbot Pelanggan** mengenai harga saat ini, harga sebelumnya, hingga perkiraan jumlah ikan per kilogram sebelum mengirim pesanan lewat WhatsApp."

---

### Slide 08 — Preview Pengelola UMKM (`03:20 – 03:45` • 25 detik)

**Pembicara 6:**

> _(Slide 08 — Demo Admin)_
> "Sementara ini adalah **Panel Pengelola UMKM**, yang dirancang dengan _Pond-Side UX_: tombol dan kolom input berukuran besar agar nyaman dipakai satu tangan di tepi kolam, dilengkapi mode terang dan gelap untuk kondisi siang maupun malam, serta ekspor data laporan ke CSV kapan saja."

---

### Slide 09 — Preview Dashboard Analitik Data Usaha (`03:45 – 04:15` • 30 detik)

**Pembicara 4 _(Tim DS — Data Science Specialist)_:**

> _(Slide 09 — Demo Dashboard Analitik)_
> "Selanjutnya pada Slide 09 adalah **Dashboard Analitik Data Usaha** di **`dasbor-gurami-mang-ujang.streamlit.app`**. Dashboard ini sengaja dipisahkan dari web operasional agar pemilik usaha dan tim analitik dapat memantau tren harga, pola penjualan dari buku catatan UMKM, serta mengevaluasi keseimbangan panen dan stok tanpa mengganggu transaksi harian."

---

### Slide 10 & 11 — Pengujian, Keterbatasan & Penutup Paparan (`04:15 – 05:15` • 60 detik)

**Pembicara 6:**

> _(Slide 10 — Hasil Pengujian & Keterbatasan)_
> "Dari sisi pengujian fungsional, **100% alur utama** untuk dua peran—Pelanggan dan Pengelola UMKM—berjalan baik pada tampilan desktop maupun ponsel. Hak akses admin terlindungi, saldo stok kg dan ekor terjaga agar tidak pernah minus, dan pembatalan transaksi terbukti memulihkan stok secara tepat.
> Untuk keterbatasan versi awal: aplikasi saat ini baru melayani satu produk utama (_Ikan Gurame Segar_) dengan arsitektur siap diperluas ke variasi ukuran ikan, dan pembayaran belum diproses langsung di web karena kesepakatan timbangan akhir tetap melalui WhatsApp."
>
> _(Pindah ke Slide 11 — Kesimpulan & Penutup)_
> "Sebagai kesimpulan, Usaha Gurame berhasil menjembatani pencatatan manual UMKM ke sistem digital yang praktis, aman, dan didukung analitik data. Selanjutnya, kami masuk ke **sesi demo aplikasi langsung**."

---

## Sesi 2 — Demo Aplikasi Langsung (`05:15 – 09:00`)

### Demo A — Etalase Pelanggan & Order WhatsApp (`05:15 – 06:05` • 50 detik)

**Pembicara 1 _(Tim FS — AI Full-Stack Developer)_:**

> `[Aksi Layar: Pindah ke Tab 2 — https://kanvaz.web.id]`
> "Sekarang kita lihat langsung sisi pelanggan di **`kanvaz.web.id`**. Di bagian atas langsung terlihat harga per kilogram dan stok siap jual saat ini secara _live_."
>
> `[Aksi Layar: Pilih/ketik berat 3 kg pada kalkulator, pilih metode COD]`
> "Misalnya pelanggan ingin membeli **3 kg**. Kalkulator otomatis menghitung estimasi total harga beserta perkiraan jumlah ekor berdasarkan rata-rata ukuran ikan. Pelanggan tinggal memilih metode pengambilan—misalnya **COD**—lalu klik **Pesan Sekarang via WhatsApp**."
>
> `[Aksi Layar: Tunjukkan preview pesan WhatsApp yang terisi otomatis]`
> "Pesan WhatsApp langsung terformat rapi dengan berat, estimasi harga, dan metode pengambilan, tanpa membuat stok berkurang sebelum penimbangan fisik selesai."

---

### Demo B — Asisten Chatbot Pelanggan (`06:05 – 06:50` • 45 detik)

**Pembicara 3 _(Tim AE — Next-Gen AI Engineer)_:**

> `[Aksi Layar: Buka widget Asisten Chatbot di halaman kanvaz.web.id]`
> "Jika pelanggan ingin bertanya lebih cepat sebelum memesan, kami sediakan **Asisten Chatbot Pelanggan** di pojok layar."
>
> `[Aksi Layar: Ketik contoh pertanyaan: "Harga gurame sekarang berapa ya, kalau dibanding harga sebelumnya dan 1 kg dapat berapa ekor?"]`
> "Kita coba tanyakan harga saat ini, perbandingan dengan harga sebelumnya, serta perkiraan jumlah ikan per kilogram."
>
> `[Aksi Layar: Tunggu respons chatbot muncul dan sorot poin jawabannya]`
> "Chatbot langsung menjawab secara kontekstual berdasarkan data produk terkini—menyebutkan harga aktif per kg, informasi harga sebelumnya, serta estimasi jumlah ekor per kilogram—sehingga pemilik UMKM tidak perlu menjawab pertanyaan berulang di WhatsApp."

---

### Demo C — Panel Pengelola UMKM: Panen, Stok, Transaksi & Prediksi (`06:50 – 08:05` • 75 detik)

**Pembicara 2 _(Tim FS — AI Full-Stack Developer)_:**

> `[Aksi Layar: Pindah ke Tab 3 — Panel Admin (/dashboard/harvests)]`
> "Sekarang kita masuk ke Panel Admin. Pertama di halaman **Catatan Panen**, ketika pengelola mencatat hasil panen kolam—misalnya panen `Kolam A1`—perhatikan indikator stok jual di atas **tidak langsung bertambah**, karena ikan panen harus disortir dulu sebelum siap dijual."
>
> `[Aksi Layar: Klik "Buka Form Stok Jual" / masuk ke /dashboard/inventory dan tunjukkan form Tambah Stok Jual atau ringkasan stok kg & ekor]`
> "Setelah disortir, pengelola cukup menekan **Buka Form Stok Jual** untuk memindahkan jumlah kg dan ekor yang benar-benar siap jual ke saldo stok."
>
> `[Aksi Layar: Pindah ke /dashboard/transactions, tunjukkan input transaksi cepat & tombol "Salin Struk WA"]`
> "Saat pesanan WhatsApp disepakati dan ikan ditimbang, admin mencatatnya di **Transaksi Penjualan**. Total kas masuk dihitung otomatis di server, stok kg dan ekor langsung terpotong aman, dan admin tinggal klik **Salin Struk WA** untuk mengirim struk rapi ke pembeli."

**Pembicara 5 _(Tim DS — Data Science Specialist)_:**

> `[Aksi Layar: Pindah ke /dashboard (Ringkasan Usaha), scroll ke KPI + kartu "Analisis & perkiraan stok" + menu Unduh CSV]`
> "Di halaman **Ringkasan Usaha**, pemilik langsung melihat total kas masuk, estimasi kerugian dari kematian ikan, dan tombol **Unduh CSV** untuk pembukuan. Di bawahnya juga terintegrasi kartu **Analisis & perkiraan stok** berbasis model **Random Forest** 28 hari yang memberi peringatan kapan stok diperkirakan menipis atau habis agar panen bisa disiapkan lebih awal."

---

### Demo D — Dashboard Analitik Data Science (`08:05 – 08:50` • 45 detik)

**Pembicara 4 _(Tim DS — Data Science Specialist)_:**

> `[Aksi Layar: Pindah ke Tab 4 — https://dasbor-gurami-mang-ujang.streamlit.app]`
> "Terakhir, untuk analisis mendalam, kita buka dashboard terpisah kami di **`dasbor-gurami-mang-ujang.streamlit.app`**. Data asli dari buku penjualan UMKM dan data contoh kami beri label terpisah agar transparan."
>
> `[Aksi Layar: Klik filter periode "Juni 2026" vs "Keduanya", lalu tunjukkan tab "Pantau stok dan penjualan" & "Perkiraan kebutuhan"]`
> "Di tab **Buku penjualan 2026**, pemilik dapat membandingkan performa antar-bulan—misalnya pada Juni 2026 tercatat uang masuk Rp 3.927.000 dari 42 transaksi dengan total 76,6 kg atau 334 ekor terjual, lengkap dengan ringkasan temuan utama. Selanjutnya di tab **Pantau stok dan penjualan** serta **Perkiraan kebutuhan**, pemilik bisa melihat grafik tren dan proyeksi kebutuhan stok mingguan untuk perencanaan panen berikutnya."

---

### Penutup Demo & Tanya Jawab (`08:50 – 09:00` • 10 detik)

**Pembicara 6:**

> `[Aksi Layar: Kembali ke Slide 11 — Terima Kasih]`
> "Demikian presentasi dan demo langsung platform **Usaha Gurame** dari Tim A26-CS181. Terima kasih atas perhatian Bapak dan Ibu, kami persilakan apabila ada pertanyaan atau masukan."

---

## Ringkasan Kontrol Waktu (Timekeeper Cheat Sheet)

| Checkpoint                                     | Menit Target | Penanda                                           |
| :--------------------------------------------- | :----------: | :------------------------------------------------ |
| Selesai Pembuka & Tim (Slide 01–02)            |   `00:45`    | Pembicara 1 serahkan ke Pembicara 2               |
| Selesai Masalah, Solusi & Pilar (Slide 03–06)  |   `02:55`    | Pembicara 5 selesai jelaskan Pilar 4              |
| Selesai Preview Demo & Pengujian (Slide 07–11) |   `05:15`    | Pembicara 6 buka sesi Demo Langsung               |
| Selesai Demo Pelanggan & Chatbot (Demo A–B)    |   `06:50`    | Pembicara 3 selesai tunjukkan jawaban Chatbot     |
| Selesai Demo Admin & Prediksi Stok (Demo C)    |   `08:05`    | Pembicara 5 selesai tunjukkan kartu Prediksi Stok |
| Selesai Demo Dashboard DS & Penutup (Demo D)   |   `09:00`    | Pembicara 6 buka sesi Tanya Jawab                 |
