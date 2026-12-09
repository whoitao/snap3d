[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | **Bahasa Indonesia** | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

Alat pemodelan 3D dan komposisi adegan yang ringan dan siap pakai. Seret aset dasar, sesuaikan parameter, dan susun model serta adegan 3D dalam hitungan menit, lalu ekspor ke format standar.

## Demo langsung

[https://www.snap3d.top](https://www.snap3d.top)

## Ikhtisar antarmuka

### Jenis proyek

- **Adegan umum** (m): produk, instalasi, konsep
- **Etalase peralatan rumah tangga** (cm): detail produk, gambar utama e-commerce
- **Tata ruang** (m): ruang residensial dan komersial
- **Suku cadang industri** (mm): pengencang, roda gigi, bantalan

Saat membuat proyek, Anda memilih jenis; editor menginisialisasi satuan, kamera default, material dan lingkungan yang tersedia, kategori aset, serta batas adegan (jumlah node, segitiga, lampu bayangan) untuk jenis tersebut.

### Tata letak editor

![Tata letak editor Snap3D](../images/id-ID/editor-layout.png)

Editor adalah ruang kerja satu halaman: bilah proyek dan aksi di atas, perpustakaan aset di kiri, kanvas 3D dengan bilah alat tampilan di tengah, dok hierarki dan inspector di kanan, serta bilah status di bawah. Pemisah antara Hierarki dan Inspector, serta antara kanvas dan dok, dapat diseret.

### Penjelasan area

- **Bilah atas** (atas halaman): nama proyek dan kembali di kiri; status penyimpanan di tengah; undo / redo, riwayat versi, simpan, publikasikan / bagikan, menu ekspor, dan avatar akun di kanan.
- **Perpustakaan aset** (kiri): panel satu kolom dengan tab Geometri, Aset, Material, dan Adegan serta kotak pencarian bersama; klik atau seret untuk menambah objek; default terbuka di Material.
- **Kanvas 3D** (tengah): navigasi, pemilihan, pratinjau titik jatuh, dan tuas transformasi pilihan tunggal / ganda; tombol untuk melipat dok kanan di kanan atas.
- **Bilah alat tampilan** (atas kanvas): pindah / putar / skala, ruang dunia / lokal, snap, grid, fokus pilihan, serta tombol rata, distribusi, dan grup / lepas grup.
- **Dok kanan** (kanan): hierarki di kiri dan inspector di kanan, keduanya dapat dilipat; hierarki mengelola hubungan induk-anak, visibilitas, dan kunci, sedangkan inspector mengedit transformasi, parameter geometri, material, lampu, kamera, dan lingkungan.
- **Bilah status** (bawah halaman): pengguna saat ini di kiri, hak cipta di tengah, jumlah objek / segitiga, rev proyek, dan bantuan pintasan di kanan.

## Pengeditan objek

### Rata

![Contoh perataan](../images/id-ID/align.png)

Pilih dua atau lebih node tingkat atas yang tidak terkunci, lalu gunakan tombol rata di bilah alat tampilan untuk menyelaraskan satu tepi setiap item ke sisi yang sama dari batas pilihan: kiri / kanan pada X, bawah / atas pada Y, belakang / depan pada Z.

### Distribusi

![Contoh distribusi](../images/id-ID/distribute.png)

Dengan tiga item atau lebih terpilih, gunakan «Jarak horizontal» (X) atau «Jarak vertikal» (Y): item diurutkan berdasarkan pusat saat ini, pusat item pertama dan terakhir tetap, dan pusat di antaranya ditempatkan merata.

## Pratinjau proyek

Menerbitkan / membagikan membuat snapshot tak berubah yang dapat dilihat di browser melalui tautan, tanpa login.

- **Sepeda**: [Buka pratinjau](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **Kipas angin**: [Buka pratinjau](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## Memulai

Memerlukan Node.js ≥ 22.23.4 dan pnpm 12.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## Skrip

```bash
pnpm dev           # Jalankan ketiga aplikasi secara paralel
pnpm build         # Bangun seluruh workspace
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # Tes unit
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

Basis data dan Storage:

```bash
pnpm db:bootstrap  # Migrasi + seed + Storage (idempoten)
pnpm db:generate   # Hasilkan migrasi dari skema
pnpm db:migrate    # Jalankan migrasi + RLS / guard
pnpm db:seed       # Peran (termasuk pengguna biasa), super admin, dan data bisnis (3 jenis / 16 material / 5 lingkungan / 36 aset)
pnpm db:storage    # Buat bucket covers / thumbnails / textures dan verifikasi baca/tulis
pnpm db:backup     # Cadangkan dengan pg_dump dan uji pemulihan ke basis data sementara
pnpm db:reset      # Setel ulang skema public / drizzle (hanya pengembangan)
```

## Kontak

- Email: [whoitao@163.com](mailto:whoitao@163.com)
- WeChat: [whoitao](https://weixin.qq.com/whoitao)

## Lisensi

Dirilis di bawah lisensi [GNU AGPL v3](LICENSE).
&copy; [whoitao](https://whoitao.top)
