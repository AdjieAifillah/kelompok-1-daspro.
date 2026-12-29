"""Server web lokal CBT-AI berbasis pustaka bawaan Python (http.server).

Menyajikan berkas statis (html/, css/, js/) serta API JSON yang langsung
membaca dan menulis berkas CSV menggunakan logika inti dari cbt_ai.py.
Dengan demikian, versi konsol (cbt_ai.py) dan versi web berbagi data CSV yang sama.

Jalankan:
    python server.py
atau:
    python cbt_ai.py --web
"""

import json
import mimetypes
import os
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import cbt_ai

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CSV_LOCK = threading.Lock()


def _pastikan_direktori_kerja():
    """Memastikan direktori kerja berada di folder CBT_AI dan berkas siap."""
    os.chdir(BASE_DIR)
    cbt_ai.siapkan_berkas()


def _soal_ke_dict_web(soal):
    """Mengubah struktur internal soal cbt_ai ke format datar setara kolom CSV."""
    opsi = soal.get("opsi") or {}
    return {
        "id_soal": int(soal["id_soal"]),
        "id_dosen": soal["id_dosen"],
        "jenis": soal["jenis"],
        "pertanyaan": soal["pertanyaan"],
        "opsi_a": opsi.get("A", ""),
        "opsi_b": opsi.get("B", ""),
        "opsi_c": opsi.get("C", ""),
        "opsi_d": opsi.get("D", ""),
        "kunci": soal.get("kunci", ""),
        "bobot": int(soal["bobot"]),
    }


def _muat_semua_state():
    """Membaca seluruh tabel CSV menjadi struktur JSON untuk frontend."""
    dosen_dict = cbt_ai.muat_akun_dosen()
    dosen = [
        {"id_dosen": d["id_dosen"], "nama": d["nama"]}
        for d in dosen_dict.values()
    ]
    soal = [_soal_ke_dict_web(s) for s in cbt_ai.muat_bank_soal()]
    ujian = list(cbt_ai.muat_ujian().values())
    bayar = list(cbt_ai.muat_pembayaran().values())
    esai = cbt_ai.baca_csv(cbt_ai.BERKAS_ESAI)
    rekap = cbt_ai.baca_csv(cbt_ai.BERKAS_REKAP)
    return {
        "dosen": dosen,
        "soal": soal,
        "ujian": ujian,
        "bayar": bayar,
        "esai": esai,
        "rekap": rekap,
    }


class CBTRequestHandler(BaseHTTPRequestHandler):
    """Handler HTTP untuk berkas statis dan API JSON CBT-AI."""

    def log_message(self, format, *args):
        """Log ringkas agar terminal tetap bersih."""
        print(f"[WEB] {self.address_string()} - {format % args}")

    def _kirim_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _baca_json(self):
        panjang = int(self.headers.get("Content-Length", "0") or 0)
        if panjang <= 0:
            return {}
        raw = self.rfile.read(panjang).decode("utf-8")
        return json.loads(raw)

    def _kirim_berkas(self, rel_path):
        rel_path = rel_path.lstrip("/")
        target = os.path.abspath(os.path.join(BASE_DIR, rel_path))
        if not target.startswith(BASE_DIR + os.sep) or not os.path.isfile(target):
            self.send_error(404, "Berkas tidak ditemukan")
            return
        mime, _ = mimetypes.guess_type(target)
        if target.endswith(".js"):
            mime = "application/javascript"
        elif target.endswith(".css"):
            mime = "text/css"
        elif target.endswith(".html"):
            mime = "text/html"
        mime = mime or "application/octet-stream"
        if mime.startswith("text/") or mime == "application/javascript":
            mime += "; charset=utf-8"
        with open(target, "rb") as f:
            isi = f.read()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(isi)))
        self.end_headers()
        self.wfile.write(isi)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/html/index.html")
            self.end_headers()
            return

        if path == "/api/state":
            with CSV_LOCK:
                _pastikan_direktori_kerja()
                data = _muat_semua_state()
            self._kirim_json(200, {"ok": True, "mode": "csv", "data": data})
            return

        if path.startswith(("/html/", "/css/", "/js/")):
            self._kirim_berkas(path)
            return

        self.send_error(404, "Halaman tidak ditemukan")

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            payload = self._baca_json()
        except (ValueError, UnicodeDecodeError):
            self._kirim_json(400, {"ok": False, "error": "Format JSON tidak valid."})
            return

        with CSV_LOCK:
            _pastikan_direktori_kerja()
            try:
                status, hasil = self._proses_api(path, payload)
            except Exception as exc:  # pragma: no cover - jaring pengaman server
                status, hasil = 500, {"ok": False, "error": f"Kesalahan server: {exc}"}

        self._kirim_json(status, hasil)

    def _proses_api(self, path, p):
        # --- Login Dosen ---
        if path == "/api/dosen/login":
            id_dosen = str(p.get("id_dosen", "")).strip().upper()
            pin = str(p.get("pin", "")).strip()
            daftar = cbt_ai.muat_akun_dosen()
            if id_dosen in daftar and daftar[id_dosen]["pin"] == pin:
                return 200, {
                    "ok": True,
                    "dosen": {"id_dosen": id_dosen, "nama": daftar[id_dosen]["nama"]},
                }
            return 401, {"ok": False, "error": "ID atau PIN salah."}

        # --- Simpan / Ubah Soal ---
        if path == "/api/dosen/soal/save":
            id_dosen = str(p.get("id_dosen", "")).strip().upper()
            jenis = str(p.get("jenis", "")).strip().upper()
            pertanyaan = str(p.get("pertanyaan", "")).strip()
            bobot_raw = str(p.get("bobot", "")).strip()
            if jenis not in ("PG", "ESAI"):
                return 400, {"ok": False, "error": "Jenis soal harus PG atau ESAI."}
            if not pertanyaan:
                return 400, {"ok": False, "error": "Pertanyaan wajib diisi."}
            if not bobot_raw.isdigit() or not (1 <= int(bobot_raw) <= 100):
                return 400, {"ok": False, "error": "Bobot harus bilangan bulat 1–100."}
            bobot = int(bobot_raw)

            opsi = {}
            kunci = ""
            if jenis == "PG":
                for h in "ABCD":
                    val = str(p.get("opsi_" + h.lower(), "")).strip()
                    if not val:
                        return 400, {"ok": False, "error": "Keempat opsi PG wajib diisi."}
                    opsi[h] = val
                kunci = str(p.get("kunci", "")).strip().upper()
                if kunci not in ("A", "B", "C", "D"):
                    return 400, {"ok": False, "error": "Kunci jawaban harus A, B, C, atau D."}

            bank = cbt_ai.muat_bank_soal()
            id_soal = p.get("id_soal")
            if id_soal is not None and str(id_soal).strip() != "":
                target = cbt_ai.cari_soal_milik(bank, id_dosen, int(id_soal))
                if target is None:
                    return 404, {"ok": False, "error": "Soal tidak ditemukan."}
                target["jenis"] = jenis
                target["pertanyaan"] = pertanyaan
                target["opsi"] = opsi
                target["kunci"] = kunci
                target["bobot"] = bobot
            else:
                baru = {
                    "id_soal": cbt_ai.buat_id_soal_baru(bank),
                    "id_dosen": id_dosen,
                    "jenis": jenis,
                    "pertanyaan": pertanyaan,
                    "opsi": opsi,
                    "kunci": kunci,
                    "bobot": bobot,
                }
                bank.append(baru)
            cbt_ai.simpan_bank_soal(bank)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Hapus Soal ---
        if path == "/api/dosen/soal/delete":
            id_dosen = str(p.get("id_dosen", "")).strip().upper()
            id_soal = int(p.get("id_soal", 0))
            bank = cbt_ai.muat_bank_soal()
            target = cbt_ai.cari_soal_milik(bank, id_dosen, id_soal)
            if target is None:
                return 404, {"ok": False, "error": "Soal tidak ditemukan."}
            bank.remove(target)
            cbt_ai.simpan_bank_soal(bank)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Buat Token Ujian ---
        if path == "/api/dosen/ujian/create":
            id_dosen = str(p.get("id_dosen", "")).strip().upper()
            token = str(p.get("token", "")).strip().upper()
            nama = str(p.get("nama_ujian", "")).strip()
            soal_ids = [str(x).strip() for x in (p.get("soal_ids") or []) if str(x).strip().isdigit()]
            if not cbt_ai.valid_format_token(token):
                return 400, {"ok": False, "error": "Token hanya huruf/angka, 6–10 karakter."}
            if not nama:
                return 400, {"ok": False, "error": "Nama ujian wajib diisi."}
            if not soal_ids:
                return 400, {"ok": False, "error": "Pilih minimal satu soal untuk ujian ini."}
            ujian = cbt_ai.muat_ujian()
            if token in ujian:
                return 409, {"ok": False, "error": "Token sudah ada."}
            ujian[token] = {
                "token": token,
                "id_dosen": id_dosen,
                "nama_ujian": nama,
                "status": "AKTIF",
                "soal_ids": ";".join(soal_ids),
            }
            cbt_ai.simpan_ujian(ujian)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Aktif/Nonaktif Ujian ---
        if path == "/api/dosen/ujian/toggle":
            id_dosen = str(p.get("id_dosen", "")).strip().upper()
            token = str(p.get("token", "")).strip().upper()
            ujian = cbt_ai.muat_ujian()
            if token not in ujian or ujian[token]["id_dosen"] != id_dosen:
                return 404, {"ok": False, "error": "Ujian tidak ditemukan."}
            ujian[token]["status"] = "NONAKTIF" if ujian[token]["status"] == "AKTIF" else "AKTIF"
            cbt_ai.simpan_ujian(ujian)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Koreksi Esai ---
        if path == "/api/dosen/koreksi":
            id_dosen = str(p.get("id_dosen", "")).strip().upper()
            token = str(p.get("token", "")).strip().upper()
            nim = str(p.get("nim", "")).strip()
            id_soal = str(p.get("id_soal", "")).strip()
            skor_raw = str(p.get("skor", "")).strip()
            catatan = str(p.get("catatan", "")).strip()

            bank = cbt_ai.muat_bank_soal()
            soal = cbt_ai.cari_soal_milik(bank, id_dosen, int(id_soal)) if id_soal.isdigit() else None
            if soal is None:
                return 404, {"ok": False, "error": "Soal tidak ditemukan."}
            if not skor_raw.isdigit() or not (0 <= int(skor_raw) <= soal["bobot"]):
                return 400, {"ok": False, "error": f"Skor harus bilangan bulat 0–{soal['bobot']}."}

            semua = cbt_ai.baca_csv(cbt_ai.BERKAS_ESAI)
            ketemu = False
            for baris in semua:
                if (baris["token"], baris["nim"], str(baris["id_soal"])) == (token, nim, id_soal):
                    baris["skor"] = int(skor_raw)
                    baris["catatan"] = catatan
                    ketemu = True
                    break
            if not ketemu:
                return 404, {"ok": False, "error": "Jawaban esai tidak ditemukan."}
            cbt_ai.tulis_csv(cbt_ai.BERKAS_ESAI, cbt_ai.KOLOM_ESAI, semua)
            finalized = cbt_ai.perbarui_rekap(token, nim)
            return 200, {"ok": True, "finalized": finalized, "data": _muat_semua_state()}

        # --- Login Admin ---
        if path == "/api/admin/login":
            pin = str(p.get("pin", "")).strip()
            try:
                with open(cbt_ai.BERKAS_PIN_ADMIN, "r", encoding="utf-8") as f:
                    pin_benar = f.read().strip()
            except FileNotFoundError:
                return 500, {"ok": False, "error": "Berkas admin_pin.txt tidak ditemukan."}
            if pin == pin_benar:
                return 200, {"ok": True}
            return 401, {"ok": False, "error": "PIN admin salah."}

        # --- Daftarkan Peserta ---
        if path == "/api/admin/peserta/register":
            nim = str(p.get("nim", "")).strip()
            nama = str(p.get("nama", "")).strip()
            nominal_raw = str(p.get("nominal", "")).strip()
            if not cbt_ai.valid_nim(nim):
                return 400, {"ok": False, "error": "NIM harus 10 digit angka."}
            if not nama:
                return 400, {"ok": False, "error": "Nama wajib diisi."}
            if not nominal_raw.isdigit() or int(nominal_raw) <= 0:
                return 400, {"ok": False, "error": "Nominal harus angka lebih dari 0."}
            bayar = cbt_ai.muat_pembayaran()
            if nim in bayar:
                return 409, {"ok": False, "error": "NIM sudah terdaftar."}
            bayar[nim] = {
                "nim": nim,
                "nama": nama,
                "nominal": nominal_raw,
                "kode_bukti": "",
                "status": "BELUM",
                "waktu_konfirmasi": "",
                "token_transaksi": "",
            }
            cbt_ai.simpan_pembayaran(bayar)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Verifikasi Pembayaran ---
        if path == "/api/admin/pembayaran/verify":
            nim = str(p.get("nim", "")).strip()
            status = str(p.get("status", "")).strip().upper()
            if status not in ("LUNAS", "DITOLAK"):
                return 400, {"ok": False, "error": "Status verifikasi tidak valid."}
            bayar = cbt_ai.muat_pembayaran()
            if nim not in bayar or bayar[nim]["status"].strip().upper() != "MENUNGGU":
                return 400, {"ok": False, "error": "Peserta tidak dalam antrean MENUNGGU."}
            bayar[nim]["status"] = status
            if status == "LUNAS":
                bayar[nim]["token_transaksi"] = cbt_ai.hitung_token_transaksi(
                    nim, bayar[nim].get("kode_bukti", ""), bayar[nim].get("nominal", "")
                )
            else:
                bayar[nim]["token_transaksi"] = ""
            cbt_ai.simpan_pembayaran(bayar)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Izinkan Ulang ---
        if path == "/api/admin/peserta/reset":
            nim = str(p.get("nim", "")).strip()
            rekap = [r for r in cbt_ai.baca_csv(cbt_ai.BERKAS_REKAP) if r["nim"] != nim]
            esai = [e for e in cbt_ai.baca_csv(cbt_ai.BERKAS_ESAI) if e["nim"] != nim]
            cbt_ai.tulis_csv(cbt_ai.BERKAS_REKAP, cbt_ai.KOLOM_REKAP, rekap)
            cbt_ai.tulis_csv(cbt_ai.BERKAS_ESAI, cbt_ai.KOLOM_ESAI, esai)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Mahasiswa Konfirmasi Pembayaran ---
        if path == "/api/mahasiswa/konfirmasi":
            nim = str(p.get("nim", "")).strip()
            kode = str(p.get("kode_bukti", "")).strip().upper()
            if not cbt_ai.valid_nim(nim):
                return 400, {"ok": False, "error": "NIM harus 10 digit angka."}
            if not os.path.exists(cbt_ai.BERKAS_BAYAR):
                return 404, {"ok": False, "error": "Berkas pembayaran belum ada. Hubungi admin keuangan."}
            bayar = cbt_ai.muat_pembayaran()
            if nim not in bayar:
                return 404, {"ok": False, "error": "NIM belum terdaftar. Hubungi admin keuangan."}
            status = bayar[nim]["status"].strip().upper()
            if status in ("LUNAS", "MENUNGGU"):
                return 400, {"ok": False, "error": f"Status Anda saat ini: {status}"}
            if not kode:
                return 400, {"ok": False, "error": "Kode bukti tidak boleh kosong."}
            bayar[nim]["kode_bukti"] = kode
            bayar[nim]["status"] = "MENUNGGU"
            bayar[nim]["waktu_konfirmasi"] = cbt_ai.sekarang()
            bayar[nim]["token_transaksi"] = ""
            cbt_ai.simpan_pembayaran(bayar)
            return 200, {"ok": True, "data": _muat_semua_state()}

        # --- Mahasiswa Submit Ujian ---
        if path == "/api/mahasiswa/submit":
            nim = str(p.get("nim", "")).strip()
            token = str(p.get("token", "")).strip().upper()
            jawaban = p.get("jawaban") or {}

            bayar = cbt_ai.muat_pembayaran()
            boleh, pesan = cbt_ai.cek_izin_ujian(nim, bayar)
            if not boleh:
                return 403, {"ok": False, "error": pesan}

            ujian = cbt_ai.muat_ujian()
            if token not in ujian:
                return 400, {"ok": False, "error": "Token tidak valid."}
            if ujian[token]["status"] != "AKTIF":
                return 400, {"ok": False, "error": "Ujian ini sudah ditutup (NONAKTIF)."}
            if cbt_ai.sudah_mengerjakan(token, nim):
                return 409, {"ok": False, "error": "Anda sudah mengerjakan ujian ini."}

            daftar_soal = cbt_ai.soal_untuk_ujian(cbt_ai.muat_bank_soal(), ujian[token])
            if not daftar_soal:
                return 400, {"ok": False, "error": "Ujian ini belum punya soal."}

            jawaban_pg = {}
            jawaban_esai = []
            for s in daftar_soal:
                val = str(jawaban.get(str(s["id_soal"]), "") or "")
                if s["jenis"] == "PG":
                    jawaban_pg[s["id_soal"]] = val.strip().upper()
                else:
                    jawaban_esai.append((s["id_soal"], val.strip() or "(kosong)"))

            poin_pg = cbt_ai.hitung_poin_pg(daftar_soal, jawaban_pg)
            total_bobot = sum(s["bobot"] for s in daftar_soal)
            rekap_baru = {
                "token": token,
                "nim": nim,
                "nama": bayar[nim]["nama"],
                "poin_pg": poin_pg,
                "total_bobot": total_bobot,
                "waktu_selesai": cbt_ai.sekarang(),
            }
            if jawaban_esai:
                cbt_ai.simpan_jawaban_esai(token, nim, jawaban_esai)
                rekap_baru.update({
                    "poin_esai": "",
                    "nilai_akhir": "",
                    "predikat": "",
                    "status_nilai": "MENUNGGU KOREKSI",
                })
            else:
                nilai = cbt_ai.hitung_nilai_akhir(poin_pg, 0, total_bobot)
                rekap_baru.update({
                    "poin_esai": 0,
                    "nilai_akhir": f"{nilai:.2f}",
                    "predikat": cbt_ai.tentukan_predikat(nilai),
                    "status_nilai": "FINAL",
                })
            cbt_ai.simpan_rekap_nilai(rekap_baru)
            return 200, {"ok": True, "rekap": rekap_baru, "data": _muat_semua_state()}

        return 404, {"ok": False, "error": "Endpoint API tidak dikenal."}


def jalankan_server(port=8000, buka_browser=True):
    """Menjalankan server web CBT-AI (mendukung env PORT/HOST untuk deploy)."""
    _pastikan_direktori_kerja()
    env_port = os.environ.get("PORT")
    port = int(env_port) if env_port else port
    host = os.environ.get("HOST", "0.0.0.0" if env_port else "127.0.0.1")
    server = ThreadingHTTPServer((host, port), CBTRequestHandler)
    url = f"http://{ '127.0.0.1' if host == '0.0.0.0' else host }:{port}/html/index.html"
    print(f"Server CBT-AI berjalan di {url} (bind {host}:{port})")
    print("Tekan Ctrl+C untuk berhenti.")
    if buka_browser and not env_port:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
    finally:
        server.server_close()


if __name__ == "__main__":
    jalankan_server()
