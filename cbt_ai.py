"""CBT-AI: aplikasi Computer Based Test berbasis konsol (dan inti logika bersama Web).

Fitur:
  F1 - Dosen menyusun soal sendiri (akun dosen, soal PG/esai, bobot, token ujian)
  F2 - Dosen memberi nilai (koreksi esai, nilai akhir, status nilai, statistik)
  F3 - Mahasiswa mengerjakan ujian setelah pembayaran (simulasi) berstatus LUNAS

Hanya memakai pustaka bawaan Python: csv, os, datetime, sys.
Data disimpan dalam berkas CSV. Pembayaran hanya simulasi (data fiktif).
"""

import csv
import os
import sys
import datetime

# ============================================================
# KONSTANTA: nama berkas dan kolom
# ============================================================
BERKAS_AKUN = "akun_dosen.csv"
BERKAS_SOAL = "bank_soal.csv"
BERKAS_UJIAN = "ujian.csv"
BERKAS_BAYAR = "pembayaran.csv"
BERKAS_ESAI = "jawaban_esai.csv"
BERKAS_REKAP = "rekap_nilai.csv"
BERKAS_PIN_ADMIN = "admin_pin.txt"

KOLOM_AKUN = ["id_dosen", "nama", "pin"]
KOLOM_SOAL = ["id_soal", "id_dosen", "jenis", "pertanyaan", "opsi_a", "opsi_b",
              "opsi_c", "opsi_d", "kunci", "bobot"]
KOLOM_UJIAN = ["token", "id_dosen", "nama_ujian", "status", "soal_ids"]
KOLOM_BAYAR = ["nim", "nama", "nominal", "kode_bukti", "status",
               "waktu_konfirmasi", "token_transaksi"]
KOLOM_ESAI = ["token", "nim", "id_soal", "jawaban", "skor", "catatan"]
KOLOM_REKAP = ["token", "nim", "nama", "poin_pg", "poin_esai", "total_bobot",
               "nilai_akhir", "predikat", "status_nilai", "waktu_selesai"]

MAKS_PERCOBAAN = 3
FORMAT_WAKTU = "%Y-%m-%d %H:%M:%S"


# ============================================================
# MODUL UTILITAS: baca/tulis CSV dan validasi input
# ============================================================
def sekarang():
    """Mengembalikan waktu saat ini sebagai teks 'YYYY-MM-DD HH:MM:SS'."""
    return datetime.datetime.now().strftime(FORMAT_WAKTU)


def _ke_base36(angka):
    """Mengonversi bilangan bulat non-negatif menjadi string base-36 huruf besar."""
    karakter = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    if angka == 0:
        return "0"
    hasil = []
    while angka > 0:
        hasil.append(karakter[angka % 36])
        angka //= 36
    return "".join(reversed(hasil))


def hitung_token_transaksi(nim, kode_bukti, nominal):
    """Menghasilkan token transaksi deterministik (FNV-1a 32-bit, format TX-XXXXXXX)."""
    teks = f"{nim}|{kode_bukti}|{nominal}"
    h = 2166136261
    for ch in teks:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return "TX-" + _ke_base36(h).rjust(7, "0")


def baca_csv(nama_berkas):
    """Membaca CSV menjadi list of dictionary.

    Parameter: nama_berkas (str).
    Kembalian: list of dict; list kosong bila berkas belum ada atau rusak.
    """
    try:
        with open(nama_berkas, "r", newline="", encoding="utf-8") as berkas:
            return list(csv.DictReader(berkas))
    except FileNotFoundError:
        print(f"Berkas {nama_berkas} belum ada.")
    except (csv.Error, OSError) as galat:
        print(f"Berkas {nama_berkas} tidak dapat dibaca: {galat}")
    return []


def tulis_csv(nama_berkas, kolom, baris):
    """Menulis ulang seluruh isi CSV (mode 'w') dari list of dictionary.

    Parameter: nama_berkas (str), kolom (list nama kolom), baris (list of dict).
    """
    try:
        with open(nama_berkas, "w", newline="", encoding="utf-8") as berkas:
            penulis = csv.DictWriter(berkas, fieldnames=kolom, extrasaction="ignore",
                                     restval="")
            penulis.writeheader()
            penulis.writerows(baris)
    except OSError as galat:
        print(f"Gagal menyimpan {nama_berkas}: {galat}")


def siapkan_berkas():
    """Membuat berkas yang boleh kosong (header saja) bila belum ada."""
    for nama, kolom in ((BERKAS_UJIAN, KOLOM_UJIAN), (BERKAS_ESAI, KOLOM_ESAI),
                        (BERKAS_REKAP, KOLOM_REKAP), (BERKAS_SOAL, KOLOM_SOAL)):
        if not os.path.exists(nama):
            tulis_csv(nama, kolom, [])


def baca_teks_wajib(prompt):
    """Meminta teks yang tidak boleh kosong. Kembalian: str."""
    while True:
        teks = input(prompt).strip()
        if teks:
            return teks
        print("Isian tidak boleh kosong.")


def baca_angka_bulat(prompt, minimum, maksimum):
    """Meminta bilangan bulat dalam rentang minimum..maksimum. Kembalian: int."""
    while True:
        teks = input(prompt).strip()
        if teks.isdigit() and minimum <= int(teks) <= maksimum:
            return int(teks)
        print(f"Masukkan bilangan bulat {minimum}-{maksimum}.")


def valid_nim(nim):
    """True bila NIM terdiri dari tepat 10 digit angka."""
    return nim.isdigit() and nim.isascii() and len(nim) == 10


# ============================================================
# F1 - MODUL AKUN DOSEN
# ============================================================
def muat_akun_dosen():
    """Memuat akun dosen. Kembalian: dict {id_dosen: {id_dosen, nama, pin}}."""
    return {baris["id_dosen"].upper(): baris for baris in baca_csv(BERKAS_AKUN)}


def login_dosen(daftar_dosen, maksimal_percobaan=MAKS_PERCOBAAN):
    """Login dosen dengan ID dan PIN, maksimal 3 percobaan.

    Kembalian: id_dosen bila berhasil, None bila gagal.
    """
    percobaan = 0
    while percobaan < maksimal_percobaan:
        id_dosen = input("ID dosen: ").strip().upper()
        pin = input("PIN: ").strip()
        if id_dosen in daftar_dosen and daftar_dosen[id_dosen]["pin"] == pin:
            print(f"Selamat datang, {daftar_dosen[id_dosen]['nama']}.")
            return id_dosen
        percobaan += 1
        print(f"ID atau PIN salah. Sisa percobaan: {maksimal_percobaan - percobaan}")
    print("Akses ditolak.")
    return None


# ============================================================
# F1 - MODUL BANK SOAL (CRUD, soal milik dosen)
# ============================================================
def muat_bank_soal():
    """Memuat bank soal. Kembalian: list of dict (opsi berupa dict A-D)."""
    bank = []
    for baris in baca_csv(BERKAS_SOAL):
        try:
            jenis = baris["jenis"].strip().upper()
            opsi = {}
            if jenis == "PG":
                opsi = {h: baris["opsi_" + h.lower()] for h in "ABCD"}
            bank.append({
                "id_soal": int(baris["id_soal"]),
                "id_dosen": baris["id_dosen"].strip().upper(),
                "jenis": jenis,
                "pertanyaan": baris["pertanyaan"],
                "opsi": opsi,
                "kunci": baris["kunci"].strip().upper(),
                "bobot": int(baris["bobot"]),
            })
        except (KeyError, ValueError):
            print("Satu baris soal rusak dan dilewati.")
    return bank


def simpan_bank_soal(bank_soal):
    """Menyimpan bank soal (list of dict) ke bank_soal.csv."""
    baris = []
    for soal in bank_soal:
        data = {"id_soal": soal["id_soal"], "id_dosen": soal["id_dosen"],
                "jenis": soal["jenis"], "pertanyaan": soal["pertanyaan"],
                "kunci": soal["kunci"], "bobot": soal["bobot"]}
        for huruf in "ABCD":
            data["opsi_" + huruf.lower()] = soal["opsi"].get(huruf, "")
        baris.append(data)
    tulis_csv(BERKAS_SOAL, KOLOM_SOAL, baris)


def buat_id_soal_baru(bank_soal):
    """Membuat id_soal baru (ID terbesar + 1) yang tidak bentrok."""
    if len(bank_soal) == 0:
        return 1
    return max(soal["id_soal"] for soal in bank_soal) + 1


def soal_milik_dosen(bank_soal, id_dosen):
    """Mengembalikan hanya soal milik dosen tertentu."""
    return [soal for soal in bank_soal if soal["id_dosen"] == id_dosen]


def soal_untuk_ujian(bank_soal, ujian_terpilih):
    """Mengembalikan daftar soal milik dosen sesuai filter soal_ids ujian (jika diisi)."""
    milik = soal_milik_dosen(bank_soal, ujian_terpilih["id_dosen"])
    ids_teks = (ujian_terpilih.get("soal_ids") or "").strip()
    if not ids_teks:
        return milik
    ids_set = set()
    for bagian in ids_teks.split(";"):
        bagian = bagian.strip()
        if bagian.isdigit():
            ids_set.add(int(bagian))
    if not ids_set:
        return milik
    return [soal for soal in milik if soal["id_soal"] in ids_set]


def cari_soal_milik(bank_soal, id_dosen, id_soal):
    """Mencari soal berdasarkan ID, hanya di antara soal milik dosen itu.

    Kembalian: dict soal atau None.
    """
    for soal in soal_milik_dosen(bank_soal, id_dosen):
        if soal["id_soal"] == id_soal:
            return soal
    return None


def baca_bobot(prompt="Bobot soal (1-100): "):
    """Meminta bobot bilangan bulat 1-100. Kembalian: int."""
    return baca_angka_bulat(prompt, 1, 100)


def baca_kunci(prompt="Kunci jawaban (A/B/C/D): "):
    """Meminta kunci A/B/C/D. Kembalian: huruf kapital."""
    while True:
        kunci = input(prompt).strip().upper()
        if kunci in ("A", "B", "C", "D"):
            return kunci
        print("Kunci harus A, B, C, atau D.")


def tampilkan_soal(soal):
    """Mencetak satu soal beserta opsi (bila PG), kunci, dan bobot."""
    print(f"[{soal['id_soal']}] ({soal['jenis']}, bobot {soal['bobot']}) {soal['pertanyaan']}")
    if soal["jenis"] == "PG":
        for huruf in "ABCD":
            print(f"    {huruf}. {soal['opsi'][huruf]}")
        print(f"    Kunci: {soal['kunci']}")


def tambah_soal(bank_soal, id_dosen):
    """Menambah soal PG atau esai milik dosen yang login, lalu menyimpannya."""
    print("\n--- Tambah Soal ---")
    while True:
        jenis = input("Jenis soal (PG/ESAI): ").strip().upper()
        if jenis in ("PG", "ESAI"):
            break
        print("Jenis harus PG atau ESAI.")
    pertanyaan = baca_teks_wajib("Pertanyaan: ")
    opsi, kunci = {}, ""
    if jenis == "PG":
        for huruf in "ABCD":
            opsi[huruf] = baca_teks_wajib(f"Opsi {huruf}: ")
        kunci = baca_kunci()
    bobot = baca_bobot()
    soal = {"id_soal": buat_id_soal_baru(bank_soal), "id_dosen": id_dosen,
            "jenis": jenis, "pertanyaan": pertanyaan, "opsi": opsi,
            "kunci": kunci, "bobot": bobot}
    bank_soal.append(soal)
    simpan_bank_soal(bank_soal)
    print(f"Soal tersimpan dengan ID {soal['id_soal']}.")


def tampilkan_semua_soal(bank_soal, id_dosen):
    """Menampilkan semua soal milik dosen. Kembalian: jumlah soal."""
    milik = soal_milik_dosen(bank_soal, id_dosen)
    print("\n--- Soal Saya ---")
    if not milik:
        print("Anda belum memiliki soal.")
    for soal in milik:
        tampilkan_soal(soal)
    return len(milik)


def ubah_soal(bank_soal, id_dosen):
    """Mengubah soal milik dosen. Tekan Enter untuk mempertahankan isian lama."""
    print("\n--- Ubah Soal ---")
    id_soal = baca_angka_bulat("ID soal yang diubah: ", 1, 10 ** 9)
    soal = cari_soal_milik(bank_soal, id_dosen, id_soal)
    if soal is None:
        print("Soal tidak ditemukan.")
        return
    tampilkan_soal(soal)
    print("(Tekan Enter untuk tidak mengubah)")
    baru = input("Pertanyaan baru: ").strip()
    if baru:
        soal["pertanyaan"] = baru
    if soal["jenis"] == "PG":
        for huruf in "ABCD":
            baru = input(f"Opsi {huruf} baru: ").strip()
            if baru:
                soal["opsi"][huruf] = baru
        while True:
            baru = input("Kunci baru (A/B/C/D): ").strip().upper()
            if baru == "":
                break
            if baru in ("A", "B", "C", "D"):
                soal["kunci"] = baru
                break
            print("Kunci harus A, B, C, atau D.")
    while True:
        baru = input("Bobot baru (1-100): ").strip()
        if baru == "":
            break
        if baru.isdigit() and 1 <= int(baru) <= 100:
            soal["bobot"] = int(baru)
            break
        print("Bobot harus bilangan bulat 1-100.")
    simpan_bank_soal(bank_soal)
    print("Soal diperbarui.")


def hapus_soal(bank_soal, id_dosen):
    """Menghapus soal milik dosen setelah konfirmasi."""
    print("\n--- Hapus Soal ---")
    id_soal = baca_angka_bulat("ID soal yang dihapus: ", 1, 10 ** 9)
    soal = cari_soal_milik(bank_soal, id_dosen, id_soal)
    if soal is None:
        print("Soal tidak ditemukan.")
        return
    tampilkan_soal(soal)
    if input("Yakin hapus? (y/n): ").strip().lower() == "y":
        bank_soal.remove(soal)
        simpan_bank_soal(bank_soal)
        print("Soal dihapus.")
    else:
        print("Dibatalkan.")


# ============================================================
# F1 - MODUL UJIAN DAN TOKEN
# ============================================================
def muat_ujian():
    """Memuat ujian. Kembalian: dict {TOKEN: baris ujian}."""
    ujian = {}
    for baris in baca_csv(BERKAS_UJIAN):
        baris["token"] = baris["token"].strip().upper()
        baris["id_dosen"] = baris["id_dosen"].strip().upper()
        baris["status"] = baris["status"].strip().upper()
        baris["soal_ids"] = (baris.get("soal_ids") or "").strip()
        ujian[baris["token"]] = baris
    return ujian


def simpan_ujian(ujian):
    """Menyimpan dictionary ujian ke ujian.csv."""
    tulis_csv(BERKAS_UJIAN, KOLOM_UJIAN, list(ujian.values()))


def valid_format_token(token):
    """True bila token hanya huruf/angka ASCII dan panjangnya 6-10 karakter."""
    return token.isascii() and token.isalnum() and 6 <= len(token) <= 10


def buat_token_ujian(ujian, id_dosen):
    """Membuat token ujian baru milik dosen (status AKTIF), lalu menyimpannya."""
    print("\n--- Buat Token Ujian ---")
    while True:
        token = input("Token (huruf/angka, 6-10 karakter): ").strip().upper()
        if not valid_format_token(token):
            print("Format token tidak valid.")
        elif token in ujian:
            print("Token sudah ada. Pilih token lain.")
        else:
            break
    nama = baca_teks_wajib("Nama ujian: ")
    ujian[token] = {"token": token, "id_dosen": id_dosen, "nama_ujian": nama,
                    "status": "AKTIF", "soal_ids": ""}
    simpan_ujian(ujian)
    print(f"Token {token} dibuat dan AKTIF.")


def ubah_status_ujian(ujian, id_dosen):
    """Mengaktifkan atau menonaktifkan ujian milik dosen."""
    print("\n--- Aktifkan/Nonaktifkan Ujian ---")
    milik = [u for u in ujian.values() if u["id_dosen"] == id_dosen]
    if not milik:
        print("Anda belum memiliki token ujian.")
        return
    for u in milik:
        print(f"{u['token']}  {u['nama_ujian']}  [{u['status']}]")
    token = input("Token yang diubah: ").strip().upper()
    if token not in ujian or ujian[token]["id_dosen"] != id_dosen:
        print("Token tidak ditemukan.")
        return
    if ujian[token]["status"] == "AKTIF":
        ujian[token]["status"] = "NONAKTIF"
    else:
        ujian[token]["status"] = "AKTIF"
    simpan_ujian(ujian)
    print(f"Status ujian {token} sekarang {ujian[token]['status']}.")


def proses_login(ujian, maksimal_percobaan=MAKS_PERCOBAAN):
    """Meminta token ujian (maks 3 kali). Token harus ada dan berstatus AKTIF.

    Kembalian: dict ujian bila valid, None bila gagal.
    """
    percobaan = 0
    while percobaan < maksimal_percobaan:
        token = input("Masukkan token ujian: ").strip().upper()
        if token in ujian and ujian[token]["status"] == "AKTIF":
            return ujian[token]
        percobaan += 1
        if token in ujian:
            print("Ujian ini sudah ditutup (NONAKTIF).")
        else:
            print("Token tidak valid.")
        print(f"Sisa percobaan: {maksimal_percobaan - percobaan}")
    print("Akses ditolak.")
    return None


# ============================================================
# F3 - MODUL PEMBAYARAN (simulasi)
# ============================================================
def muat_pembayaran(nama_berkas=BERKAS_BAYAR):
    """Memuat data pembayaran menjadi dictionary dengan kunci NIM."""
    data_bayar = {}
    try:
        with open(nama_berkas, "r", newline="", encoding="utf-8") as berkas:
            for baris in csv.DictReader(berkas):
                baris.setdefault("token_transaksi", "")
                if baris.get("status", "").strip().upper() == "LUNAS" and not baris["token_transaksi"]:
                    baris["token_transaksi"] = hitung_token_transaksi(
                        baris["nim"], baris.get("kode_bukti", ""), baris.get("nominal", "")
                    )
                data_bayar[baris["nim"]] = baris
    except FileNotFoundError:
        print("Berkas pembayaran belum ada. Hubungi admin keuangan.")
    except (csv.Error, KeyError, OSError):
        print("Berkas pembayaran rusak. Hubungi admin keuangan.")
    return data_bayar


def simpan_pembayaran(data_bayar):
    """Menyimpan dictionary pembayaran ke pembayaran.csv."""
    tulis_csv(BERKAS_BAYAR, KOLOM_BAYAR, list(data_bayar.values()))


def daftarkan_peserta(data_bayar):
    """Admin mendaftarkan mahasiswa peserta (status awal BELUM)."""
    print("\n--- Daftarkan Peserta ---")
    nim = input("NIM (10 digit): ").strip()
    if not valid_nim(nim):
        print("NIM harus 10 digit angka.")
        return
    if nim in data_bayar:
        print("NIM sudah terdaftar.")
        return
    nama = baca_teks_wajib("Nama: ")
    nominal = baca_angka_bulat("Nominal (angka, simulasi): ", 1, 10 ** 9)
    data_bayar[nim] = {"nim": nim, "nama": nama, "nominal": nominal,
                       "kode_bukti": "", "status": "BELUM",
                       "waktu_konfirmasi": "", "token_transaksi": ""}
    simpan_pembayaran(data_bayar)
    print("Peserta terdaftar dengan status BELUM.")


def konfirmasi_pembayaran(nim, data_bayar):
    """Mahasiswa memasukkan kode bukti fiktif; status menjadi MENUNGGU."""
    print("\n--- Konfirmasi Pembayaran (simulasi) ---")
    if nim not in data_bayar:
        print("NIM belum terdaftar. Hubungi admin keuangan.")
        return
    status = data_bayar[nim]["status"].strip().upper()
    if status == "LUNAS":
        print("Pembayaran Anda sudah LUNAS.")
        return
    if status == "MENUNGGU":
        print("Konfirmasi Anda sedang diverifikasi admin.")
        return
    print("Jangan memasukkan data rekening/kartu asli. Gunakan kode fiktif, mis. TRX-0001.")
    kode = baca_teks_wajib("Kode bukti bayar: ").upper()
    data_bayar[nim]["kode_bukti"] = kode
    data_bayar[nim]["status"] = "MENUNGGU"
    data_bayar[nim]["waktu_konfirmasi"] = sekarang()
    data_bayar[nim]["token_transaksi"] = ""
    simpan_pembayaran(data_bayar)
    print("Konfirmasi tercatat. Status: MENUNGGU verifikasi admin.")


def lihat_data_pembayaran(data_bayar):
    """Admin: menampilkan seluruh data pembayaran."""
    print("\n--- Data Pembayaran ---")
    if not data_bayar:
        print("Belum ada data.")
    for b in data_bayar.values():
        print(f"{b['nim']}  {b['nama']:<15} {b['nominal']:>8}  "
              f"{b['kode_bukti'] or '-':<10} {b['status']}")


def verifikasi_pembayaran(data_bayar):
    """Admin: memilih LUNAS atau DITOLAK untuk pembayaran berstatus MENUNGGU."""
    print("\n--- Verifikasi Pembayaran ---")
    menunggu = [b for b in data_bayar.values() if b["status"].strip().upper() == "MENUNGGU"]
    if not menunggu:
        print("Tidak ada pembayaran yang menunggu verifikasi.")
        return
    for b in menunggu:
        print(f"{b['nim']}  {b['nama']}  bukti: {b['kode_bukti']}  ({b['waktu_konfirmasi']})")
    nim = input("NIM yang diverifikasi: ").strip()
    if nim not in data_bayar or data_bayar[nim]["status"].strip().upper() != "MENUNGGU":
        print("NIM tidak ada dalam daftar menunggu.")
        return
    pilihan = baca_angka_bulat("1. LUNAS  2. DITOLAK  -> ", 1, 2)
    if pilihan == 1:
        data_bayar[nim]["status"] = "LUNAS"
        data_bayar[nim]["token_transaksi"] = hitung_token_transaksi(
            nim, data_bayar[nim].get("kode_bukti", ""), data_bayar[nim].get("nominal", "")
        )
    else:
        data_bayar[nim]["status"] = "DITOLAK"
        data_bayar[nim]["token_transaksi"] = ""
    simpan_pembayaran(data_bayar)
    print(f"Status {nim} menjadi {data_bayar[nim]['status']}.")
    if pilihan == 1:
        print(f"Token transaksi: {data_bayar[nim]['token_transaksi']}")


def cek_izin_ujian(nim, data_bayar):
    """Mengembalikan (boleh, pesan). Hanya status LUNAS yang boleh ujian."""
    if nim not in data_bayar:
        return False, "NIM belum terdaftar. Hubungi admin keuangan."
    status = data_bayar[nim]["status"].strip().upper()
    if status == "LUNAS":
        return True, "Pembayaran terverifikasi. Silakan lanjut ke token ujian."
    elif status == "MENUNGGU":
        return False, "Konfirmasi pembayaran Anda sedang diverifikasi admin."
    elif status == "DITOLAK":
        return False, "Bukti pembayaran ditolak. Silakan konfirmasi ulang."
    else:
        return False, "Anda belum membayar biaya ujian."


# ============================================================
# F2 - MODUL PENILAIAN
# ============================================================
def tentukan_predikat(nilai):
    """Menentukan predikat dari nilai 0-100."""
    if nilai >= 85:
        return "Sangat Baik"
    elif nilai >= 70:
        return "Baik"
    elif nilai >= 60:
        return "Cukup"
    return "Perlu Perbaikan"


def hitung_poin_pg(daftar_soal, jawaban):
    """Menjumlahkan bobot soal PG yang dijawab benar.

    Parameter: daftar_soal (list soal), jawaban (dict {id_soal: huruf}).
    """
    poin = 0
    for soal in daftar_soal:
        if soal["jenis"] == "PG" and jawaban.get(soal["id_soal"]) == soal["kunci"]:
            poin += soal["bobot"]
    return poin


def hitung_nilai_akhir(poin_pg, poin_esai, total_bobot):
    """Menggabungkan poin PG dan esai menjadi nilai 0-100."""
    return (poin_pg + poin_esai) / total_bobot * 100 if total_bobot > 0 else 0


def baca_skor_esai(bobot):
    """Meminta skor esai bilangan bulat 0 sampai bobot soal."""
    while True:
        teks = input(f"Skor (0-{bobot}): ").strip()
        if teks.isdigit() and 0 <= int(teks) <= bobot:
            return int(teks)
        print(f"Skor harus bilangan bulat dari 0 sampai {bobot}.")


def simpan_jawaban_esai(token, nim, daftar_jawaban):
    """Menambahkan jawaban esai (skor kosong) ke jawaban_esai.csv.

    Parameter: daftar_jawaban = list of (id_soal, teks_jawaban).
    """
    semua = baca_csv(BERKAS_ESAI)
    for id_soal, teks in daftar_jawaban:
        semua.append({"token": token, "nim": nim, "id_soal": id_soal,
                      "jawaban": teks, "skor": "", "catatan": ""})
    tulis_csv(BERKAS_ESAI, KOLOM_ESAI, semua)


def simpan_rekap_nilai(baris_baru):
    """Menambahkan satu baris rekap (dibaca semua dulu, lalu ditulis ulang)."""
    semua = baca_csv(BERKAS_REKAP)
    semua.append(baris_baru)
    tulis_csv(BERKAS_REKAP, KOLOM_REKAP, semua)


def daftar_esai_belum_dinilai(id_dosen, ujian):
    """Jawaban esai belum bernilai dari token ujian milik dosen tertentu.

    Kembalian: list of dict baris jawaban_esai.
    """
    hasil = []
    for baris in baca_csv(BERKAS_ESAI):
        token = baris["token"].strip().upper()
        if baris["skor"].strip() == "" and token in ujian \
                and ujian[token]["id_dosen"] == id_dosen:
            hasil.append(baris)
    return hasil


def perbarui_rekap(token, nim):
    """Bila semua esai (token, nim) sudah dinilai, hitung nilai akhir -> FINAL.

    Kembalian: True bila rekap diubah menjadi FINAL.
    """
    esai = [b for b in baca_csv(BERKAS_ESAI) if b["token"] == token and b["nim"] == nim]
    if any(b["skor"].strip() == "" for b in esai):
        return False
    poin_esai = sum(int(b["skor"]) for b in esai)
    rekap = baca_csv(BERKAS_REKAP)
    berubah = False
    for baris in rekap:
        if baris["token"] == token and baris["nim"] == nim:
            nilai = hitung_nilai_akhir(int(baris["poin_pg"]), poin_esai,
                                       int(baris["total_bobot"]))
            baris["poin_esai"] = poin_esai
            baris["nilai_akhir"] = f"{nilai:.2f}"
            baris["predikat"] = tentukan_predikat(nilai)
            baris["status_nilai"] = "FINAL"
            berubah = True
    if berubah:
        tulis_csv(BERKAS_REKAP, KOLOM_REKAP, rekap)
    return berubah


def beri_nilai_esai(id_dosen, ujian, bank_soal):
    """Menu koreksi esai: identitas mahasiswa disembunyikan, skor divalidasi."""
    print("\n--- Koreksi Esai ---")
    antrean = daftar_esai_belum_dinilai(id_dosen, ujian)
    if not antrean:
        print("Tidak ada jawaban esai yang perlu dinilai.")
        return
    print(f"{len(antrean)} jawaban menunggu. Identitas mahasiswa disembunyikan.")
    for urutan, item in enumerate(antrean, start=1):
        soal = cari_soal_milik(bank_soal, id_dosen, int(item["id_soal"]))
        if soal is None:
            print(f"Soal ID {item['id_soal']} tidak ditemukan, dilewati.")
            continue
        print(f"\nJawaban #{urutan} dari {len(antrean)}  (bobot {soal['bobot']})")
        print(f"Pertanyaan: {soal['pertanyaan']}")
        print(f"Jawaban   : {item['jawaban']}")
        if input("Enter = beri nilai, q = berhenti: ").strip().lower() == "q":
            break
        skor = baca_skor_esai(soal["bobot"])
        catatan = input("Catatan singkat: ").strip()
        semua = baca_csv(BERKAS_ESAI)
        for baris in semua:
            if (baris["token"], baris["nim"], baris["id_soal"]) == \
                    (item["token"], item["nim"], item["id_soal"]):
                baris["skor"], baris["catatan"] = skor, catatan
        tulis_csv(BERKAS_ESAI, KOLOM_ESAI, semua)
        if perbarui_rekap(item["token"], item["nim"]):
            print("Semua esai mahasiswa ini sudah dinilai: nilai akhir FINAL dihitung.")


def lihat_nilai_mahasiswa(nim):
    """Menampilkan nilai FINAL, atau pesan menunggu koreksi."""
    print("\n--- Nilai Saya ---")
    milik = [b for b in baca_csv(BERKAS_REKAP) if b["nim"] == nim]
    if not milik:
        print("Belum ada hasil ujian untuk NIM ini.")
        return
    esai = baca_csv(BERKAS_ESAI)
    for baris in milik:
        print(f"Ujian token {baris['token']} (selesai {baris['waktu_selesai']})")
        if baris["status_nilai"] == "FINAL":
            print(f"  Nilai akhir: {baris['nilai_akhir']}  Predikat: {baris['predikat']}")
            for e in esai:
                if e["token"] == baris["token"] and e["nim"] == nim and e["catatan"]:
                    print(f"  Catatan dosen (soal {e['id_soal']}): {e['catatan']}")
        else:
            print(f"  Skor PG sementara: {baris['poin_pg']} poin")
            print("  Nilai esai sedang dikoreksi dosen.")


def tampilkan_statistik_kelas(id_dosen, ujian):
    """Statistik nilai berstatus FINAL pada ujian milik dosen."""
    print("\n--- Statistik Kelas (FINAL saja) ---")
    token_milik = {t for t, u in ujian.items() if u["id_dosen"] == id_dosen}
    nilai = []
    sebaran = {}
    for b in baca_csv(BERKAS_REKAP):
        if b["token"] in token_milik and b["status_nilai"] == "FINAL":
            nilai.append(float(b["nilai_akhir"]))
            sebaran[b["predikat"]] = sebaran.get(b["predikat"], 0) + 1
    if not nilai:
        print("Belum ada nilai FINAL.")
        return
    print(f"Jumlah mahasiswa : {len(nilai)}")
    print(f"Rata-rata        : {sum(nilai) / len(nilai):.2f}")
    print(f"Tertinggi        : {max(nilai):.2f}")
    print(f"Terendah         : {min(nilai):.2f}")
    for predikat, jumlah in sebaran.items():
        print(f"  {predikat}: {jumlah}")


# ============================================================
# MODUL PENGERJAAN UJIAN (PG dan esai)
# ============================================================
def kerjakan_soal(soal, nomor, total):
    """Menampilkan satu soal PG dan meminta jawaban A-D. Kembalian: huruf."""
    print(f"\nSoal {nomor}/{total} (bobot {soal['bobot']})")
    print(soal["pertanyaan"])
    for huruf in "ABCD":
        print(f"  {huruf}. {soal['opsi'][huruf]}")
    while True:
        jawab = input("Jawaban (A/B/C/D): ").strip().upper()
        if jawab in ("A", "B", "C", "D"):
            return jawab
        print("Jawaban harus A, B, C, atau D.")


def kerjakan_soal_esai(soal, nomor, total):
    """Menampilkan satu soal esai dan meminta jawaban tidak kosong."""
    print(f"\nSoal {nomor}/{total} - ESAI (bobot {soal['bobot']})")
    print(soal["pertanyaan"])
    return baca_teks_wajib("Jawaban Anda: ")


def sudah_mengerjakan(token, nim):
    """True bila NIM sudah punya rekap untuk token tersebut."""
    return any(b["token"] == token and b["nim"] == nim for b in baca_csv(BERKAS_REKAP))


def jalankan_sesi_ujian(nim, data_bayar, ujian_terpilih, bank_soal):
    """Menjalankan sesi ujian PG dan esai, lalu menyimpan jawaban dan rekap."""
    token = ujian_terpilih["token"]
    daftar_soal = soal_untuk_ujian(bank_soal, ujian_terpilih)
    if not daftar_soal:
        print("Ujian ini belum memiliki soal. Hubungi dosen.")
        return
    if sudah_mengerjakan(token, nim):
        print("Anda sudah mengerjakan ujian ini.")
        return
    print(f"\n=== {ujian_terpilih['nama_ujian']} ({len(daftar_soal)} soal) ===")
    jawaban_pg, jawaban_esai = {}, []
    for nomor, soal in enumerate(daftar_soal, start=1):
        if soal["jenis"] == "PG":
            jawaban_pg[soal["id_soal"]] = kerjakan_soal(soal, nomor, len(daftar_soal))
        else:
            teks = kerjakan_soal_esai(soal, nomor, len(daftar_soal))
            jawaban_esai.append((soal["id_soal"], teks))
    poin_pg = hitung_poin_pg(daftar_soal, jawaban_pg)
    total_bobot = sum(s["bobot"] for s in daftar_soal)
    rekap = {"token": token, "nim": nim, "nama": data_bayar[nim]["nama"],
             "poin_pg": poin_pg, "total_bobot": total_bobot,
             "waktu_selesai": sekarang()}
    if jawaban_esai:
        simpan_jawaban_esai(token, nim, jawaban_esai)
        rekap.update({"poin_esai": "", "nilai_akhir": "", "predikat": "",
                      "status_nilai": "MENUNGGU KOREKSI"})
        simpan_rekap_nilai(rekap)
        print(f"\nUjian selesai. Skor PG sementara: {poin_pg} poin.")
        print("Nilai esai sedang dikoreksi dosen.")
    else:
        nilai = hitung_nilai_akhir(poin_pg, 0, total_bobot)
        rekap.update({"poin_esai": 0, "nilai_akhir": f"{nilai:.2f}",
                      "predikat": tentukan_predikat(nilai), "status_nilai": "FINAL"})
        simpan_rekap_nilai(rekap)
        print(f"\nUjian selesai. Nilai akhir: {nilai:.2f} ({tentukan_predikat(nilai)})")


# ============================================================
# MODUL MENU
# ============================================================
def menu_mahasiswa():
    """Menu mahasiswa: konfirmasi pembayaran, mulai ujian, lihat nilai."""
    nim = input("Masukkan NIM: ").strip()
    if not valid_nim(nim):
        print("NIM harus 10 digit angka.")
        return
    pilihan = ""
    while pilihan != "4":
        print(f"\n=== Menu Mahasiswa ({nim}) ===")
        print("1. Konfirmasi pembayaran")
        print("2. Mulai ujian")
        print("3. Lihat nilai")
        print("4. Kembali")
        pilihan = input("Pilih: ").strip()
        if pilihan == "1":
            konfirmasi_pembayaran(nim, muat_pembayaran())
        elif pilihan == "2":
            data_bayar = muat_pembayaran()
            boleh, pesan = cek_izin_ujian(nim, data_bayar)
            print(pesan)
            if not boleh:
                continue  # token tidak diminta
            ujian_terpilih = proses_login(muat_ujian())
            if ujian_terpilih is not None:
                jalankan_sesi_ujian(nim, data_bayar, ujian_terpilih, muat_bank_soal())
        elif pilihan == "3":
            lihat_nilai_mahasiswa(nim)
        elif pilihan != "4":
            print("Pilihan tidak valid.")


def menu_dosen():
    """Menu dosen (setelah login): soal, token, koreksi esai, statistik."""
    id_dosen = login_dosen(muat_akun_dosen())
    if id_dosen is None:
        return
    nama = muat_akun_dosen()[id_dosen]["nama"]
    bank_soal = muat_bank_soal()
    ujian = muat_ujian()
    pilihan = ""
    while pilihan != "9":
        print(f"\n=== Menu Dosen ({nama}) ===")
        print("1. Tambah soal")
        print("2. Lihat soal saya")
        print("3. Ubah soal")
        print("4. Hapus soal")
        print("5. Buat token ujian")
        print("6. Aktifkan/nonaktifkan ujian")
        print("7. Koreksi jawaban esai")
        print("8. Statistik kelas")
        print("9. Simpan dan keluar")
        pilihan = input("Pilih: ").strip()
        if pilihan == "1":
            tambah_soal(bank_soal, id_dosen)
        elif pilihan == "2":
            tampilkan_semua_soal(bank_soal, id_dosen)
        elif pilihan == "3":
            ubah_soal(bank_soal, id_dosen)
        elif pilihan == "4":
            hapus_soal(bank_soal, id_dosen)
        elif pilihan == "5":
            buat_token_ujian(ujian, id_dosen)
        elif pilihan == "6":
            ubah_status_ujian(ujian, id_dosen)
        elif pilihan == "7":
            beri_nilai_esai(id_dosen, ujian, bank_soal)
        elif pilihan == "8":
            tampilkan_statistik_kelas(id_dosen, ujian)
        elif pilihan != "9":
            print("Pilihan tidak valid.")
    simpan_bank_soal(bank_soal)
    simpan_ujian(ujian)
    print("Data tersimpan. Sampai jumpa.")


def login_admin():
    """Login admin dengan PIN dari admin_pin.txt (maks 3 kali). Kembalian: bool."""
    try:
        with open(BERKAS_PIN_ADMIN, "r", encoding="utf-8") as berkas:
            pin_benar = berkas.read().strip()
    except FileNotFoundError:
        print("Berkas admin_pin.txt belum ada. Admin tidak dapat login.")
        return False
    for sisa in range(MAKS_PERCOBAAN - 1, -1, -1):
        if input("PIN admin: ").strip() == pin_benar:
            return True
        print(f"PIN salah. Sisa percobaan: {sisa}")
    print("Akses ditolak.")
    return False


def menu_admin():
    """Menu admin keuangan: daftar peserta, lihat data, verifikasi."""
    if not login_admin():
        return
    pilihan = ""
    while pilihan != "4":
        print("\n=== Menu Admin Keuangan ===")
        print("1. Daftarkan peserta")
        print("2. Lihat data pembayaran")
        print("3. Verifikasi pembayaran")
        print("4. Kembali")
        pilihan = input("Pilih: ").strip()
        if pilihan == "1":
            daftarkan_peserta(muat_pembayaran())
        elif pilihan == "2":
            lihat_data_pembayaran(muat_pembayaran())
        elif pilihan == "3":
            verifikasi_pembayaran(muat_pembayaran())
        elif pilihan != "4":
            print("Pilihan tidak valid.")


def menu_utama():
    """Menu utama CBT-AI: mengarahkan pengguna ke menu sesuai perannya."""
    siapkan_berkas()
    pilihan = ""
    while pilihan != "4":
        print("\n=== CBT-AI ===")
        print("1. Mahasiswa")
        print("2. Dosen")
        print("3. Admin Keuangan")
        print("4. Keluar")
        pilihan = input("Pilih peran: ").strip()
        if pilihan == "1":
            menu_mahasiswa()
        elif pilihan == "2":
            menu_dosen()
        elif pilihan == "3":
            menu_admin()
        elif pilihan != "4":
            print("Pilihan tidak valid.")
    print("Terima kasih.")


if __name__ == "__main__":
    if not os.path.exists(BERKAS_AKUN):
        _direktori_skrip = os.path.dirname(os.path.abspath(__file__))
        if os.path.exists(os.path.join(_direktori_skrip, BERKAS_AKUN)):
            os.chdir(_direktori_skrip)
    if "--web" in sys.argv:
        import server
        server.jalankan_server()
    else:
        try:
            menu_utama()
        except (KeyboardInterrupt, EOFError):
            print("\nProgram dihentikan.")
