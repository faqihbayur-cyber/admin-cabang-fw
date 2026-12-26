# Progres Kantor AI — adminCabang

Diperbarui: 26 Desember 2026

## Tujuan
Kantor AI jadi pusat seluruh usaha: bisa tanya, catat, dan nyuruh apa saja. UI simpel seperti kantor sungguhan. Tanpa Cloud Function, pakai role adminCabang.

## Sedang dikerjakan
- Rombak tampilan (UI dulu, AI menyusul).
- Tes satu-satu halaman lama di dalam sidebar (terutama Chat dan Laporan). Sudah digelapkan otomatis, perlu dicek per halaman.

## Sudah (belum semuanya dites di HP)
- Kota 3D: warga, aktivitas pabrik, lalu lintas, sorot karakter dengan balon hologram.
- Halaman Kantor hanya kota, layar penuh. Chat konten dan kalender disembunyikan (blok "MODE KOTA SAJA" di views/kantor/kantor.css).
- Kantor AI jadi halaman awal.
- Panel hologram tembus pandang tanpa blur; semua halaman dibuka di dalam sidebar.
- Tombol floating Konten (panel chat konten dan kalender).
- Animasi kota dijeda saat panel terbuka.
- Ikon PWA dan mode fullscreen.
- Rules Firestore: celah koleksi investor ditutup, sudah dipasang di Console.

## Belum
- Aktifkan AI Logic (Get started), App Check, dan token debug.
- Pasang Meja Kantor AI (Direktur + Finance: tanya closing, catat pengeluaran). Kodenya ada di kantor_ai.zip, belum masuk ke app ini.
- Divisi lain: Gudang, Distribusi, CS, HRD, Marketing.
- Laporan otomatis dan ringkasan harian lengkap dari Direktur.
- Tombol floating tambahan lainnya (menyusul).
- Perbaiki atap pabrik yang pecah (butuh screenshot dan assets/kantor/pabrik.webp).
- Cek koleksi investor, hapus dokumen yang bukan investor.
- Hapus halaman Home (nanti, jangan dulu).
