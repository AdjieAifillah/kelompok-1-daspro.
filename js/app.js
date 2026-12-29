// Inisialisasi aplikasi CBT-AI, navigasi antar peran, dan pemulihan sesi

const VIEWS = [
  ["home", "Beranda", "i-home"],
  ["mhs", "Mahasiswa", "i-mhs"],
  ["dsn", "Dosen", "i-dsn"],
  ["adm", "Admin Keuangan", "i-adm"],
];

function renderNav() {
  $("nav").innerHTML = VIEWS.map(
    (v) => `<button id="n-${v[0]}" onclick="go('${v[0]}')"><svg class="i"><use href="#${v[2]}"/></svg>${v[1]}</button>`
  ).join("");
}

function menu(force) {
  const nav = $("nav");
  const open = force === undefined ? !nav.classList.contains("open") : force;
  nav.classList.toggle("open", open);
  $("bd").classList.toggle("on", open);
  $("btn_burger").setAttribute("aria-expanded", String(open));
  $("btn_burger").setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
}

async function go(view) {
  VIEWS.forEach((x) => {
    $("v-" + x[0]).classList.toggle("hide", x[0] !== view);
    $("n-" + x[0]).classList.toggle("on", x[0] === view);
  });
  $("main").classList.toggle("hide", view === "home");
  if (view === "home") isiStatistik();
  menu(false);
  scrollTo(0, 0);
  const cur = $("n-" + view);
  if (cur) cur.setAttribute("aria-current", "page");
  VIEWS.forEach((x) => x[0] !== view && $("n-" + x[0]).removeAttribute("aria-current"));
  document.title = (view === "home" ? "" : VIEWS.find((x) => x[0] === view)[1] + " · ") + "CBT-AI";
  if (location.hash !== "#" + view) history.replaceState(null, "", "#" + view);

  if (DB.mode === "csv") {
    if (view === "adm" && !$("a_app").classList.contains("hide")) {
      await aTampil(true);
    } else if (view === "dsn" && me) {
      await DB.sync();
    }
  }
}

function updateModeInfo() {
  const badge = $("mode_badge");
  if (badge) {
    badge.textContent = DB.mode === "csv" ? "CSV Server" : "Browser Local";
    badge.classList.toggle("csv", DB.mode === "csv");
    badge.classList.toggle("local", DB.mode !== "csv");
    badge.title =
      DB.mode === "csv"
        ? "Terhubung ke server Python & berkas CSV bersama versi konsol"
        : "Mode statis menggunakan penyimpanan browser (localStorage)";
  }

  isiStatistik();

  const demoBayar = DB.get("bayar").find((b) => b.nim === "6725301045");
  const demoTxEl = $("demo_tx");
  if (demoTxEl && demoBayar) {
    demoTxEl.textContent = demoBayar.token_transaksi || tokenTx(demoBayar);
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  initTema();
  renderNav();
  initDosenTabs();
  const h = location.hash.slice(1);
  await go(VIEWS.some((v) => v[0] === h) ? h : "home");

  await DB.init();
  updateModeInfo();
  await restoreMahasiswaState();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") menu(false);
});

window.addEventListener("beforeunload", (e) => {
  if (typeof sesi !== "undefined" && sesi && sesi.so) {
    e.preventDefault();
    e.returnValue = "";
  }
});

window.addEventListener("error", () => toast("Terjadi kesalahan tak terduga. Muat ulang halaman jika masalah berlanjut.", "err"));

document.addEventListener("input", (e) => e.target.classList && e.target.classList.remove("invalid"));

// ---------- Landing page: statistik nyata, hitung naik, reveal, header ----------
function scrollToId(id) {
  const el = $(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function isiStatistik() {
  const nilai = {
    st_soal: DB.get("soal").length,
    st_ujian: DB.get("ujian").filter((u) => u.status === "AKTIF").length,
    st_peserta: DB.get("bayar").length,
    st_final: DB.get("rekap").filter((r) => r.status_nilai === "FINAL").length,
  };
  Object.entries(nilai).forEach(([id, n]) => {
    const el = $(id);
    if (!el) return;
    el.dataset.count = n;
    if (el.dataset.done) el.textContent = n;
  });
  hitungNaik();
}

const kurangiGerak = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function hitungNaik() {
  document.querySelectorAll("[data-count]").forEach((el) => {
    const target = Number(el.dataset.count) || 0;
    if (el.dataset.done || kurangiGerak || !("IntersectionObserver" in window)) {
      el.textContent = target;
      if (target || kurangiGerak) el.dataset.done = "1";
      return;
    }
    if (el.dataset.obs) return;
    el.dataset.obs = "1";
    new IntersectionObserver((es, ob) => {
      if (!es[0].isIntersecting) return;
      ob.disconnect();
      const t = Number(el.dataset.count) || 0;
      const t0 = performance.now();
      const step = (t1) => {
        const p = Math.min(1, (t1 - t0) / 900);
        el.textContent = Math.round(t * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(step);
        else el.dataset.done = "1";
      };
      requestAnimationFrame(step);
    }).observe(el);
  });
}

function initReveal() {
  const els = document.querySelectorAll(".rv");
  if (!("IntersectionObserver" in window) || kurangiGerak) {
    els.forEach((e) => e.classList.add("in"));
    return;
  }
  const io = new IntersectionObserver(
    (list) =>
      list.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      }),
    { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
  );
  els.forEach((e) => io.observe(e));
}

function isiDemo(peran) {
  go(peran);
  if (peran === "dsn") {
    $("d_id").value = "D01";
    $("d_pin").value = "4821";
    $("d_btn").focus();
  } else if (peran === "adm") {
    $("a_pin").value = "9999";
    $("a_btn").focus();
  } else {
    const r = DB.get("bayar").find((b) => b.nim === "6725301045");
    $("m_gnim").value = "6725301045";
    $("m_gtx").value = r ? r.token_transaksi || tokenTx(r) : "";
    $("m_btn_masuk").focus();
  }
  toast("Kolom terisi. Tekan Masuk untuk melanjutkan.", "ok");
}

window.addEventListener(
  "scroll",
  () => $("hdr").classList.toggle("scrolled", window.scrollY > 8),
  { passive: true }
);
document.addEventListener("DOMContentLoaded", initReveal);
