// Utilitas bersama: validasi, perhitungan nilai, hash token, UI feedback, ekspor CSV

const K = {
  dosen: ["id_dosen", "nama", "pin"],
  soal: ["id_soal", "id_dosen", "jenis", "pertanyaan", "opsi_a", "opsi_b", "opsi_c", "opsi_d", "kunci", "bobot"],
  ujian: ["token", "id_dosen", "nama_ujian", "status", "soal_ids"],
  bayar: ["nim", "nama", "nominal", "kode_bukti", "status", "waktu_konfirmasi", "token_transaksi"],
  esai: ["token", "nim", "id_soal", "jawaban", "skor", "catatan"],
  rekap: ["token", "nim", "nama", "poin_pg", "poin_esai", "total_bobot", "nilai_akhir", "predikat", "status_nilai", "waktu_selesai"],
};

const NAMA = {
  dosen: "akun_dosen",
  soal: "bank_soal",
  ujian: "ujian",
  bayar: "pembayaran",
  esai: "jawaban_esai",
  rekap: "rekap_nilai",
};

const $ = (id) => document.getElementById(id);

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

function now() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

const validNim = (nim) => /^\d{10}$/.test(nim);
const validToken = (token) => /^[A-Z0-9]{6,10}$/.test(token);

function predikat(n) {
  if (n >= 85) return "Sangat Baik";
  if (n >= 70) return "Baik";
  if (n >= 60) return "Cukup";
  return "Perlu Perbaikan";
}

function nilaiAkhir(poinPg, poinEsai, totalBobot) {
  return totalBobot > 0 ? ((poinPg + poinEsai) / totalBobot) * 100 : 0;
}

function hashFnv1a(s) {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().padStart(7, "0");
}

function tokenTx(r) {
  return "TX-" + hashFnv1a(`${r.nim}|${r.kode_bukti || ""}|${r.nominal || ""}`);
}

let toastTimer = null;
function toast(msg, type) {
  const el = $("toast");
  // Jenis otomatis: pesan keberhasilan hijau, pesan penolakan/kesalahan oranye
  const t =
    type ||
    (/gagal|salah|tidak|harus|wajib|belum|ditolak|sudah ada|habis|minimal|ditemukan/i.test(msg) &&
    !/tercatat|tersimpan|berhasil|selesai!/i.test(msg)
      ? "err"
      : "ok");
  el.className = "on " + t;
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 3800);
}

// Tandai tombol sedang memproses agar tidak terklik dua kali
async function busy(btn, fn) {
  if (btn) btn.setAttribute("aria-busy", "true");
  try {
    return await fn();
  } finally {
    if (btn) btn.removeAttribute("aria-busy");
  }
}

const rupiah = (n) => "Rp" + Number(n || 0).toLocaleString("id-ID");

let modalOpener = null;
function tutupModal() {
  $("modal").classList.add("hide");
  document.removeEventListener("keydown", modalKey);
  if (modalOpener && document.contains(modalOpener)) modalOpener.focus();
  modalOpener = null;
}
function modalKey(e) {
  if (e.key === "Escape") return tutupModal();
  if (e.key !== "Tab") return;
  const f = [...$("modal").querySelectorAll("button")];
  const first = f[0];
  const last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function ask(htmlMsg, fn, okLabel) {
  modalOpener = document.activeElement;
  $("modal").classList.remove("hide");
  $("mdMsg").innerHTML = htmlMsg;
  $("mdOk").textContent = okLabel || "Ya";
  $("mdOk").onclick = () => {
    const cb = fn;
    tutupModal();
    if (cb) cb();
  };
  $("mdNo").onclick = tutupModal;
  document.addEventListener("keydown", modalKey);
  $("mdOk").focus();
}

function tema() {
  const r = document.documentElement;
  const isDark =
    r.dataset.theme === "dark" ||
    (!r.dataset.theme && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const next = isDark ? "light" : "dark";
  r.dataset.theme = next;
  try {
    localStorage.setItem("cbt_theme", next);
  } catch (e) {}
}

function initTema() {
  try {
    const saved = localStorage.getItem("cbt_theme");
    if (saved === "light" || saved === "dark") {
      document.documentElement.dataset.theme = saved;
    }
  } catch (e) {}
}

function simpanFile(nama, data) {
  try {
    const blob = new Blob([data], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nama;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) {
    toast("Penyimpanan file tidak tersedia di tampilan ini.");
  }
}

function unduh(tabel) {
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const rows = DB.get(tabel);
  const csv = [K[tabel].join(",")]
    .concat(rows.map((r) => K[tabel].map((col) => q(r[col])).join(",")))
    .join("\n");
  simpanFile(NAMA[tabel] + ".csv", csv);
}

function tabs(boxId, prefix, list, fnName) {
  $(boxId).innerHTML = list
    .map((l) => `<button id="${prefix}b_${l[0]}" role="tab" onclick="${fnName}('${l[0]}')">${l[1]}</button>`)
    .join("");
}

function showTab(prefix, list, name) {
  list.forEach((l) => {
    $(prefix + "p_" + l[0]).classList.toggle("hide", l[0] !== name);
    $(prefix + "b_" + l[0]).classList.toggle("on", l[0] === name);
    $(prefix + "b_" + l[0]).setAttribute("aria-selected", String(l[0] === name));
  });
}
