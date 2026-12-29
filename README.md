# CBT-AI

Aplikasi ujian sederhana untuk proyek akhir Dasar Pemrograman.

## Siapa saja yang memakai

- **Dosen:** membuat soal, membuat token ujian, dan menilai esai.
- **Mahasiswa:** membayar, ikut ujian, dan melihat nilai.
- **Admin:** mendaftarkan mahasiswa dan memeriksa pembayaran.

Pembayaran hanya pura-pura, semua datanya contoh.

## Kontribusi pembuatan

| Nama | NIM | Bagian |
|---|---|---|
| Lidya Amelia | 6726600029 | F3 (pembayaran dan sesi ujian), K1 |
| M. Raesya Nizar Ali | 6726600039 | F1 (soal dan token), UI/UX, K2 |
| Adjie Alifillah | 6726600038 | F2 (penilaian), K3, K4 |

## Cara menjalankan

Buka terminal di folder `CBT_AI`, lalu ketik:

```bash
py cbt_ai.py
```

Kalau mau tampilan web:

```bash
py cbt_ai.py --web
```

## Alurnya

1. Dosen membuat soal dan token ujian.
2. Admin mendaftarkan mahasiswa.
3. Mahasiswa mengirim bukti bayar.
4. Admin menyetujui pembayaran.
5. Mahasiswa mengerjakan ujian pakai token.
6. Dosen menilai jawaban esai.
7. Mahasiswa melihat nilai.

Di versi web, mahasiswa masuk dulu pakai NIM dan token transaksi dari admin.

## Akun untuk mencoba

- Dosen: `D01`, PIN `4821`
- Admin: PIN `9999`
- Mahasiswa: NIM `6725301045`, token transaksi `TX-1AT5MDB`
- Token ujian: `DPUTS01`