# deni-workspace

Aplikasi penjadwalan PIC jaga menggunakan React, Netlify Functions, dan Turso/libSQL.
Database utama tetap berada di Turso dan seluruh perubahan dikirim melalui API Netlify. Browser menyimpan cache lokal dari data yang pernah dibaca. Jika Turso tidak dapat diakses, pengguna yang sebelumnya sudah login dan sesinya masih berlaku dapat melihat data cache dalam mode baca saja; cache mungkin kedaluwarsa atau belum mencakup semua data. Perubahan data dan login baru tidak tersedia sampai koneksi pulih.

## Konfigurasi Netlify

Tambahkan environment variables berikut di **Site configuration → Environment variables**:

| Variable | Isi |
| --- | --- |
| `TURSO_DATABASE_URL` | `libsql://jjagadii-denisyarif1997.aws-ap-northeast-1.turso.io` |
| `TURSO_AUTH_TOKEN` | Auth token dari database Turso |
| `ADMIN_USERNAME` | Email login admin |
| `ADMIN_PASSWORD` | Password admin yang kuat |
| `SESSION_SECRET` | Secret acak minimal 32 karakter untuk menandatangani sesi |

Jangan masukkan auth token atau password ke source code, file frontend, atau chat. Setelah environment variables disimpan, deploy ulang situs. Tabel Turso dibuat otomatis saat API pertama kali dipakai; database kosong akan diisi data contoh seperti versi aplikasi sebelumnya.

Login admin awal tetap memakai `ADMIN_USERNAME` dan `ADMIN_PASSWORD`. Setelah masuk, buka menu **Manajemen User** untuk membuat akun login tambahan serta mengelola master jabatan. Semua akun aktif memiliki akses penuh ke aplikasi. Password akun disimpan sebagai hash scrypt, bukan teks biasa. Menu **User Support** mengelola daftar petugas tanpa pembagian role. Pada Kocok Jaga V2, setiap nama dapat dipilih sebagai Dispatcher atau Resolver, tetapi tidak dapat dipilih untuk keduanya sekaligus.

Menu **Kocok Jaga V2** membuat pasangan Dispatcher dan Resolver secara terpisah untuk setiap rumah sakit, dibatasi oleh wilayah petugas. Jadwal V2 disimpan terpisah dari jadwal lama dan dapat disalin ke WhatsApp. Penggantian jadwal V2 pada tanggal yang sama tidak mengubah jadwal versi lama. Setelah jadwal Kocok Jaga V1 atau V2 disimpan, pengguna dapat membuat tautan publik baca-saja untuk membagikan nama petugas, nama rumah sakit, IPRS, dan shift; tautan berlaku sampai pukul 23.59 WIB pada tanggal jadwal. Jadwal dan tautan disimpan terpisah berdasarkan versi, tanggal, dan shift; tautan baru hanya mencabut tautan untuk kombinasi yang sama. Dashboard menampilkan tautan yang masih aktif, dikelompokkan berdasarkan wilayah rumah sakit. Token tautan disimpan terenkripsi dan hanya ditampilkan kepada pengguna yang sudah login. Cookie sesi bersifat HttpOnly, Secure, dan SameSite.

Menu **Laporan Dispatcher–Resolver** merangkum jadwal Kocok V2 berdasarkan bulan, wilayah, dan shift, termasuk pembagian beban per peran, pasangan kerja berulang, cakupan wilayah, dan perbandingan jumlah jadwal dengan bulan sebelumnya.

Menu **Kendala RS** menyimpan catatan operasional per rumah sakit, termasuk nomor ticket, prioritas (Backlog, Proses, atau Complete), status, tanggal tindak lanjut, nama pembuat, dan nama pengguna yang terakhir memperbarui catatan. Catatan dibagikan di database bersama dan ikut dalam file backup.

## Memindahkan data dari versi lama

Data versi lama tersimpan di browser yang menggunakannya. Setelah deploy versi Turso:

1. Login di browser lama yang menyimpan data tersebut.
2. Buka **Backup & Pemulihan**.
3. Pilih **Pindahkan data lokal browser** untuk mengirim database lokal ke Turso, atau import file `.sqlite` yang diekspor dari versi lama.
4. Import mengganti seluruh data yang sudah ada di Turso. Unduh backup terlebih dahulu jika database sudah berisi data penting.

Sesudah migrasi, semua perangkat yang login akan memakai database Turso bersama.

## Pengembangan lokal

Salin `.env.example` menjadi `.env`, lalu isi URL, auth token Turso, email/password admin, dan session secret. File `.env` diabaikan Git dan jangan dibagikan.

```sh
npm run dev
```

Perintah ini menjalankan Vite melalui Netlify CLI agar route function `/api` tersedia. Alamat lokalnya `http://localhost:8888`. Jangan jalankan `npm run dev:vite` untuk menguji database; perintah itu hanya menjalankan Vite tanpa Netlify Functions.

## Pemeriksaan

```sh
npm test
npm run lint
npm run build
```
