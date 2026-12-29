// Layer penyimpanan data: otomatis sinkron ke server Python CSV jika tersedia,
// atau fallback ke localStorage saat dibuka langsung sebagai berkas statis.

const SEED = {
  dosen: [
    { id_dosen: "D01", nama: "Bu Rina", pin: "4821" },
    { id_dosen: "D02", nama: "Pak Hadi", pin: "7390" },
  ],
  soal: [
    {
      id_soal: 1,
      id_dosen: "D01",
      jenis: "PG",
      pertanyaan: "Fungsi untuk membaca input?",
      opsi_a: "print()",
      opsi_b: "input()",
      opsi_c: "len()",
      opsi_d: "int()",
      kunci: "B",
      bobot: 10,
    },
    {
      id_soal: 2,
      id_dosen: "D01",
      jenis: "PG",
      pertanyaan: "Tipe data untuk bilangan desimal?",
      opsi_a: "int",
      opsi_b: "str",
      opsi_c: "float",
      opsi_d: "bool",
      kunci: "C",
      bobot: 10,
    },
    {
      id_soal: 3,
      id_dosen: "D01",
      jenis: "PG",
      pertanyaan: "Struktur perulangan dengan syarat?",
      opsi_a: "for",
      opsi_b: "while",
      opsi_c: "def",
      opsi_d: "if",
      kunci: "B",
      bobot: 10,
    },
    {
      id_soal: 4,
      id_dosen: "D01",
      jenis: "ESAI",
      pertanyaan: "Jelaskan beda for dan while!",
      opsi_a: "",
      opsi_b: "",
      opsi_c: "",
      opsi_d: "",
      kunci: "",
      bobot: 20,
    },
    {
      id_soal: 5,
      id_dosen: "D02",
      jenis: "PG",
      pertanyaan: "Fungsi untuk menghitung panjang list?",
      opsi_a: "len()",
      opsi_b: "max()",
      opsi_c: "sum()",
      opsi_d: "abs()",
      kunci: "A",
      bobot: 10,
    },
  ],
  ujian: [
    {
      token: "DPUTS01",
      id_dosen: "D01",
      nama_ujian: "UTS Dasar Pemrograman",
      status: "AKTIF",
      soal_ids: "",
    },
  ],
  bayar: [
    {
      nim: "6725301045",
      nama: "Ani Puspita",
      nominal: "50000",
      kode_bukti: "TRX-0001",
      status: "LUNAS",
      waktu_konfirmasi: "2026-12-01 10:00:00",
      token_transaksi: "",
    },
    {
      nim: "6725301050",
      nama: "Dimas",
      nominal: "50000",
      kode_bukti: "",
      status: "BELUM",
      waktu_konfirmasi: "",
      token_transaksi: "",
    },
  ],
  esai: [],
  rekap: [],
};

// Pastikan token_transaksi seed LUNAS terisi konsisten
SEED.bayar.forEach((b) => {
  if (b.status === "LUNAS" && !b.token_transaksi) {
    b.token_transaksi = tokenTx(b);
  }
});

const memStore = {};
const serverCache = {};

const DB = {
  mode: "local",

  async init() {
    if (window.location.protocol !== "file:") {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1500);
        const res = await fetch("/api/state", { signal: ctrl.signal, cache: "no-store" });
        clearTimeout(timer);
        if (res.ok) {
          const json = await res.json();
          if (json && json.ok && json.data) {
            this.mode = "csv";
            Object.assign(serverCache, json.data);
            return this.mode;
          }
        }
      } catch (e) {
        // Fallback ke localStorage
      }
    }
    this.mode = "local";
    return this.mode;
  },

  async sync() {
    if (this.mode !== "csv") return false;
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) return false;
      const json = await res.json();
      if (json && json.ok && json.data) {
        Object.assign(serverCache, json.data);
        return true;
      }
    } catch (e) {}
    return false;
  },

  async api(endpoint, payload) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    const json = await res.json();
    if (json && json.data) {
      Object.assign(serverCache, json.data);
    }
    return { status: res.status, ...json };
  },

  get(tabel) {
    if (this.mode === "csv" && serverCache[tabel]) {
      return JSON.parse(JSON.stringify(serverCache[tabel]));
    }
    if (memStore[tabel]) {
      return JSON.parse(JSON.stringify(memStore[tabel]));
    }
    try {
      const raw = localStorage.getItem("cbt_" + tabel);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (tabel === "bayar") {
          parsed.forEach((b) => {
            if (b.status === "LUNAS" && !b.token_transaksi) {
              b.token_transaksi = tokenTx(b);
            }
          });
        }
        return parsed;
      }
    } catch (e) {}
    return JSON.parse(JSON.stringify(SEED[tabel] || []));
  },

  set(tabel, rows) {
    memStore[tabel] = JSON.parse(JSON.stringify(rows));
    if (this.mode === "csv") {
      serverCache[tabel] = JSON.parse(JSON.stringify(rows));
    }
    try {
      localStorage.setItem("cbt_" + tabel, JSON.stringify(rows));
    } catch (e) {}
  },
};

function finalisasi(token, nim) {
  const esai = DB.get("esai").filter((j) => j.token === token && j.nim === nim);
  if (esai.some((j) => String(j.skor ?? "").trim() === "")) {
    return false;
  }
  const rekap = DB.get("rekap");
  const r = rekap.find((x) => x.token === token && x.nim === nim);
  if (!r) return false;

  const poinEsai = esai.reduce((acc, j) => acc + Number(j.skor), 0);
  const nilai = nilaiAkhir(Number(r.poin_pg), poinEsai, Number(r.total_bobot));
  r.poin_esai = poinEsai;
  r.nilai_akhir = nilai.toFixed(2);
  r.predikat = predikat(nilai);
  r.status_nilai = "FINAL";
  DB.set("rekap", rekap);
  return true;
}
