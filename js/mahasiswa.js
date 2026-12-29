// Modul Mahasiswa (F3 + F2): gerbang token transaksi, konfirmasi pembayaran,
// pengerjaan ujian (navigasi bebas, timer, simpan otomatis), nilai & pembahasan.

const DRAFT_KEY = "cbt_draft";
const REV_KEY = "cbt_rev";
const MHS_SESSION_KEY = "cbt_mhs";

let mSesi = null;
let sesi = null;
let examTimer = null;
let isSubmitting = false;

const gateTries = {};
const examTries = {};

function soalUjian(u) {
  const ids = String(u.soal_ids || "")
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean)
    .map(Number);
  const milik = DB.get("soal").filter((s) => s.id_dosen === u.id_dosen);
  if (!ids.length) return milik;
  return milik.filter((s) => ids.includes(Number(s.id_soal)));
}

function mTampil() {
  const sedangUjian = !!(sesi && sesi.so);
  $("m_gate").classList.toggle("hide", sedangUjian || !!mSesi);
  $("m_awal").classList.toggle("hide", sedangUjian || !mSesi);
  $("m_ujian").classList.toggle("hide", !sedangUjian);
}

async function mKonfirmasi() {
  const nim = $("m_knim").value.trim();
  const kode = $("m_kode").value.trim().toUpperCase();
  if (!validNim(nim)) return toast("NIM harus 10 digit angka.");
  if (!kode) return toast("Kode bukti tidak boleh kosong.");

  if (DB.mode === "csv") {
    const res = await DB.api("/api/mahasiswa/konfirmasi", { nim, kode_bukti: kode });
    if (!res.ok) return toast(res.error || "Gagal mengirim konfirmasi.");
    $("m_kode").value = "";
    return toast("Konfirmasi tercatat. Menunggu verifikasi admin.");
  }

  const bayar = DB.get("bayar");
  const r = bayar.find((x) => x.nim === nim);
  if (!r) return toast("NIM belum terdaftar. Hubungi admin keuangan.");
  if (r.status === "LUNAS" || r.status === "MENUNGGU") {
    return toast("Status Anda saat ini: " + r.status);
  }
  r.kode_bukti = kode;
  r.status = "MENUNGGU";
  r.waktu_konfirmasi = now();
  r.token_transaksi = "";
  DB.set("bayar", bayar);
  $("m_kode").value = "";
  toast("Konfirmasi tercatat. Menunggu verifikasi admin.");
}

async function mMasuk() {
  if (DB.mode === "csv") await DB.sync();
  const nim = $("m_gnim").value.trim();
  const tok = $("m_gtx").value.trim().toUpperCase();
  if (!validNim(nim)) return toast("NIM harus 10 digit angka.");

  const bayar = DB.get("bayar");
  const r = bayar.find((x) => x.nim === nim);
  if (!r) return toast("NIM belum terdaftar. Hubungi admin keuangan.");
  const pesanStatus = {
    BELUM: "Anda belum membayar biaya ujian.",
    MENUNGGU: "Pembayaran Anda sedang diverifikasi admin.",
    DITOLAK: "Bukti ditolak. Silakan kirim ulang bukti.",
  };
  if (r.status !== "LUNAS") return toast(pesanStatus[r.status] || "Tidak diizinkan.");
  if (!tok) return toast("Masukkan token transaksi dari struk admin keuangan.");

  if ((gateTries[nim] || 0) >= 3) {
    $("m_btn_masuk").disabled = true;
    return toast("Token transaksi salah 3 kali. Akses ditolak.");
  }
  const expected = r.token_transaksi || tokenTx(r);
  if (tok !== expected) {
    gateTries[nim] = (gateTries[nim] || 0) + 1;
    if (gateTries[nim] >= 3) {
      $("m_btn_masuk").disabled = true;
      return toast("Token transaksi salah 3 kali. Akses ditolak.");
    }
    return toast("Token transaksi tidak cocok. Sisa percobaan: " + (3 - gateTries[nim]));
  }

  gateTries[nim] = 0;
  mSesi = { nim, nama: r.nama };
  try {
    sessionStorage.setItem(MHS_SESSION_KEY, nim);
  } catch (e) {}

  $("m_unim").value = nim;
  $("m_nnim").value = nim;
  $("m_unim").readOnly = true;
  $("m_nnim").readOnly = true;
  $("m_sapa").textContent = `Halo, ${r.nama} (${nim})`;
  mTampil();
  toast("Pembayaran terverifikasi. Selamat datang!");
}

function mKeluar() {
  mSesi = null;
  try {
    sessionStorage.removeItem(MHS_SESSION_KEY);
  } catch (e) {}
  $("m_gtx").value = "";
  $("m_tok").value = "";
  $("m_hasil").innerHTML = "";
  $("m_rev").innerHTML = "";
  mTampil();
}

function ambilJawaban() {
  const hasil = {};
  if (!sesi || !sesi.so) return hasil;
  sesi.so.forEach((s) => {
    if (s.jenis === "PG") {
      const checked = document.querySelector(`input[name="q${s.id_soal}"]:checked`);
      hasil[s.id_soal] = checked ? checked.value : "";
    } else {
      const ta = $("q" + s.id_soal);
      hasil[s.id_soal] = ta ? ta.value : "";
    }
  });
  return hasil;
}

function dijawab(s) {
  if (s.jenis === "PG") {
    return !!document.querySelector(`input[name="q${s.id_soal}"]:checked`);
  }
  const ta = $("q" + s.id_soal);
  return !!(ta && ta.value.trim());
}

function dSave() {
  if (!sesi || !sesi.so) return;
  try {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        nim: sesi.nim,
        nama: sesi.nama,
        token: sesi.u.token,
        end: sesi.end,
        cur: sesi.cur,
        f: sesi.flag || [],
        a: ambilJawaban(),
      })
    );
  } catch (e) {}
}

function prog() {
  if (!sesi || !sesi.so) return;
  const terjawab = sesi.so.filter(dijawab).length;
  $("m_bar").style.width = (terjawab / sesi.so.length) * 100 + "%";
  $("m_cnt").textContent = `${terjawab}/${sesi.so.length} terjawab · tersimpan otomatis`;
  sesi.so.forEach((s, i) => {
    const btn = $("qn" + i);
    if (btn) {
      btn.classList.toggle("done", dijawab(s));
      btn.classList.toggle("flag", (sesi.flag || []).includes(i));
      btn.setAttribute(
        "aria-label",
        `Soal ${i + 1}${dijawab(s) ? ", sudah dijawab" : ", belum dijawab"}${
          (sesi.flag || []).includes(i) ? ", ragu-ragu" : ""
        }`
      );
    }
  });
  dSave();
}

function goQ(i) {
  if (!sesi || !sesi.so || !sesi.so.length) return;
  const clamped = Math.max(0, Math.min(i, sesi.so.length - 1));
  sesi.cur = clamped;
  sesi.so.forEach((s, j) => {
    const card = $("c" + j);
    const navBtn = $("qn" + j);
    if (card) card.classList.toggle("hide", j !== clamped);
    if (navBtn) navBtn.classList.toggle("now", j === clamped);
  });
  $("m_prev").disabled = clamped === 0;
  $("m_next").disabled = clamped === sesi.so.length - 1;
  const fl = (sesi.flag || []).includes(clamped);
  $("m_flag").setAttribute("aria-pressed", String(fl));
  $("m_flag").textContent = fl ? "Batal ragu-ragu" : "Tandai ragu-ragu";
  prog();
  if (!isRestoring) scrollTo({ top: 0 });
}

let isRestoring = false;

function toggleFlag() {
  if (!sesi || !sesi.so) return;
  sesi.flag = sesi.flag || [];
  const i = sesi.cur;
  const at = sesi.flag.indexOf(i);
  if (at >= 0) sesi.flag.splice(at, 1);
  else sesi.flag.push(i);
  goQ(i);
}

function tick() {
  if (!sesi) return;
  const sisa = Math.max(0, Math.round((sesi.end - Date.now()) / 1000));
  $("m_sisa").textContent = Math.floor(sisa / 60) + ":" + String(sisa % 60).padStart(2, "0");
  $("m_timerbox").classList.toggle("low", sisa <= 60 && sisa > 0);
  if (sisa === 300 || sisa === 60) {
    toast(sisa === 300 ? "Sisa waktu 5 menit." : "Sisa waktu 1 menit. Segera kumpulkan jawaban.", "err");
  }
  if (sisa <= 0) {
    clearInterval(examTimer);
    toast("Waktu habis. Jawaban dikumpulkan otomatis.");
    mSelesai();
  }
}

function mBuka(draftAnswers) {
  const so = sesi.so;
  sesi.flag = sesi.flag || [];
  isRestoring = true;
  mTampil();
  $("m_judul").textContent = sesi.u.nama_ujian;
  $("m_nav").innerHTML = so
    .map((s, i) => `<button class="qn" id="qn${i}" onclick="goQ(${i})">${i + 1}</button>`)
    .join("");
  $("m_soal").innerHTML = so
    .map((s, i) => {
      const isi =
        s.jenis === "PG"
          ? ["A", "B", "C", "D"]
              .map(
                (h) =>
                  `<label class="opt"><input type="radio" name="q${s.id_soal}" value="${h}" ${
                    draftAnswers[s.id_soal] === h ? "checked" : ""
                  } onchange="prog()"><span class="bubble">${h}</span><span>${esc(
                    s["opsi_" + h.toLowerCase()]
                  )}</span></label>`
              )
              .join("")
          : `<textarea id="q${s.id_soal}" oninput="prog()" placeholder="Tulis jawaban Anda…">${esc(
              draftAnswers[s.id_soal] || ""
            )}</textarea>`;
      return `<div class="card qcard" id="c${i}"><div class="qhead"><span class="qnum">${i + 1}</span><div><div class="qtext">${esc(
        s.pertanyaan
      )}</div><span class="tag">${s.jenis === "PG" ? "Pilihan ganda" : "Esai"} · bobot ${s.bobot}</span></div></div>${isi}</div>`;
    })
    .join("");

  clearInterval(examTimer);
  examTimer = setInterval(tick, 1000);
  tick();
  goQ(sesi.cur || 0);
  isRestoring = false;
}

async function mMulai() {
  if (!mSesi) return toast("Masuk dulu dengan token transaksi.");
  if (DB.mode === "csv") await DB.sync();

  const nim = mSesi.nim;
  const tok = $("m_tok").value.trim().toUpperCase();
  const r = DB.get("bayar").find((x) => x.nim === nim);
  if (!r || r.status !== "LUNAS") return toast("Pembayaran Anda tidak berstatus LUNAS.");
  if (!tok) return toast("Masukkan token ujian dari dosen.");
  if ((examTries[nim] || 0) >= 3) {
    $("m_btn_mulai").disabled = true;
    return toast("Token salah 3 kali. Akses ditolak, sesi ujian tidak dimulai.");
  }

  const uFound = DB.get("ujian").find((x) => x.token === tok);
  if (!uFound || uFound.status !== "AKTIF") {
    examTries[nim] = (examTries[nim] || 0) + 1;
    const alasan = uFound
      ? "Ujian ini sudah ditutup (NONAKTIF)."
      : "Token ujian tidak valid.";
    if (examTries[nim] >= 3) {
      $("m_btn_mulai").disabled = true;
      return toast(alasan + " Akses ditolak, sesi ujian tidak dimulai.");
    }
    return toast(alasan + " Sisa percobaan: " + (3 - examTries[nim]));
  }
  const u = uFound;
  if (DB.get("rekap").some((x) => x.token === tok && x.nim === nim)) {
    return toast("Anda sudah mengerjakan ujian ini. Minta admin memberi izin mengulang.");
  }

  const so = soalUjian(u);
  if (!so.length) return toast("Ujian ini belum punya soal.");

  examTries[nim] = 0;
  sesi = {
    nim,
    nama: r.nama,
    u,
    so,
    end: Date.now() + so.length * 90000,
    cur: 0,
  };
  mBuka({});
  dSave();
}

function mKumpul() {
  if (!sesi || !sesi.so) return;
  const kosong = sesi.so.filter((s) => !dijawab(s)).length;
  ask(
    kosong
      ? `Masih ada <b>${kosong}</b> soal belum dijawab. Kumpulkan sekarang?`
      : "Semua soal sudah dijawab. Kumpulkan sekarang?",
    mSelesai,
    "Kumpulkan"
  );
}

function revGet() {
  try {
    return JSON.parse(localStorage.getItem(REV_KEY) || "[]");
  } catch (e) {
    return [];
  }
}

async function mSelesai() {
  if (!sesi || !sesi.so || isSubmitting) return;
  isSubmitting = true;
  clearInterval(examTimer);

  const a = ambilJawaban();
  const nim = sesi.nim;
  const tk = sesi.u.token;
  const items = [];
  let pg = 0;
  let tot = 0;
  const es = [];

  sesi.so.forEach((s) => {
    tot += Number(s.bobot);
    const v = a[s.id_soal] || "";
    if (s.jenis === "PG") {
      if (v === s.kunci) pg += Number(s.bobot);
      items.push({
        jenis: "PG",
        q: s.pertanyaan,
        o: { A: s.opsi_a, B: s.opsi_b, C: s.opsi_c, D: s.opsi_d },
        k: s.kunci,
        a: v,
      });
    } else {
      es.push({
        token: tk,
        nim,
        id_soal: s.id_soal,
        jawaban: v.trim() || "(kosong)",
        skor: "",
        catatan: "",
      });
      items.push({ jenis: "ESAI", q: s.pertanyaan, a: v });
    }
  });

  let rekapBaru = null;
  if (DB.mode === "csv") {
    const res = await DB.api("/api/mahasiswa/submit", { nim, token: tk, jawaban: a });
    if (!res.ok) {
      isSubmitting = false;
      return toast(res.error || "Gagal menyimpan jawaban.");
    }
    rekapBaru = res.rekap;
  } else {
    rekapBaru = {
      token: tk,
      nim,
      nama: sesi.nama,
      poin_pg: pg,
      poin_esai: es.length ? "" : 0,
      total_bobot: tot,
      nilai_akhir: "",
      predikat: "",
      status_nilai: es.length ? "MENUNGGU KOREKSI" : "FINAL",
      waktu_selesai: now(),
    };
    if (!es.length) {
      const n = nilaiAkhir(pg, 0, tot);
      rekapBaru.nilai_akhir = n.toFixed(2);
      rekapBaru.predikat = predikat(n);
    }
    DB.set("esai", DB.get("esai").concat(es));
    DB.set("rekap", DB.get("rekap").concat([rekapBaru]));
  }

  try {
    localStorage.removeItem(DRAFT_KEY);
    const updatedRev = revGet()
      .filter((x) => !(x.nim === nim && x.token === tk))
      .concat([{ token: tk, nim, items }]);
    localStorage.setItem(REV_KEY, JSON.stringify(updatedRev));
  } catch (e) {}

  sesi = null;
  isSubmitting = false;
  $("m_nnim").value = nim;
  mTampil();

  toast(
    es.length
      ? "Ujian selesai! Nilai esai sedang dikoreksi dosen."
      : "Ujian selesai! Nilai akhir: " + rekapBaru.nilai_akhir
  );
  await mNilai();
  mRev(nim, tk);
  $("m_hasil").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function mNilai() {
  if (DB.mode === "csv") await DB.sync();
  const nim = $("m_nnim").value.trim();
  const rk = DB.get("rekap").filter((r) => r.nim === nim);
  const es = DB.get("esai");

  $("m_hasil").innerHTML = rk.length
    ? rk
        .map((r) =>
          r.status_nilai === "FINAL"
            ? `<div class="result-row"><div class="ring" style="--p:${r.nilai_akhir}"><span>${Math.round(
                r.nilai_akhir
              )}</span></div><div><b>${esc(r.token)}</b> <span class="tag FINAL">FINAL</span><h3 style="margin:6px 0">${esc(
                r.predikat
              )}</h3><div class="muted">Nilai akhir: <b>${esc(r.nilai_akhir)}</b></div>${es
                .filter((j) => j.token === r.token && j.nim === nim && j.catatan)
                .map((j) => `<div class="muted">Catatan dosen, soal ${esc(j.id_soal)}: ${esc(j.catatan)}</div>`)
                .join("")}</div></div>`
            : `<p><b>${esc(
                r.token
              )}</b> <span class="tag MENUNGGU-KOREKSI">MENUNGGU KOREKSI</span><br>Skor PG sementara ${esc(
                r.poin_pg
              )}/${esc(r.total_bobot)}. Nilai esai sedang dikoreksi dosen.</p>`
        )
        .join("")
    : `<div class="empty"><b>Belum ada hasil</b>Hasil muncul setelah Anda menyelesaikan ujian.</div>`;
}

function mRev(nimParam, tokenParam) {
  const nim = nimParam || $("m_nnim").value.trim();
  const list = revGet().filter((r) => r.nim === nim && (!tokenParam || r.token === tokenParam));
  $("m_rev").innerHTML = list.length
    ? list
        .map(
          (r) =>
            `<h3>Pembahasan ujian ${esc(r.token)}</h3>` +
            r.items
              .map((x, i) => {
                if (x.jenis === "ESAI") {
                  return `<div class="card"><span class="qnum">${i + 1}</span><b>${esc(
                    x.q
                  )}</b><p>${esc(x.a || "(kosong)")}</p><span class="tag MENUNGGU">Esai dinilai dosen</span></div>`;
                }
                const ok = x.a === x.k;
                return (
                  `<div class="card"><span class="qnum">${i + 1}</span><b>${esc(
                    x.q
                  )}</b> <span class="tag ${ok ? "LUNAS" : "DITOLAK"}">${
                    ok ? "Benar" : x.a ? "Salah" : "Tidak dijawab"
                  }</span>` +
                  ["A", "B", "C", "D"]
                    .map((h) => {
                      const cls =
                        h === x.k ? "opt opt-correct" : h === x.a ? "opt opt-wrong" : "opt";
                      return `<div class="${cls}"><span class="bubble">${h}</span><span>${esc(x.o[h])}${
                        h === x.k ? " <b>(jawaban benar)</b>" : ""
                      }${h === x.a && !ok ? " <b>(jawaban Anda)</b>" : ""}</span></div>`;
                    })
                    .join("") +
                  `</div>`
                );
              })
              .join("")
        )
        .join("")
    : `<div class="empty"><b>Belum ada pembahasan</b>Pembahasan tersimpan di browser tempat Anda mengerjakan ujian.</div>`;
}

async function restoreMahasiswaState() {
  try {
    const savedNim = sessionStorage.getItem(MHS_SESSION_KEY);
    const r = savedNim && DB.get("bayar").find((x) => x.nim === savedNim && x.status === "LUNAS");
    if (r) {
      mSesi = { nim: savedNim, nama: r.nama };
      $("m_unim").value = savedNim;
      $("m_nnim").value = savedNim;
      $("m_unim").readOnly = true;
      $("m_nnim").readOnly = true;
      $("m_sapa").textContent = `Halo, ${r.nama} (${savedNim})`;
    }
  } catch (e) {}

  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (d) {
      const u = DB.get("ujian").find((x) => x.token === d.token);
      const so = u ? soalUjian(u) : [];
      const sudah = DB.get("rekap").some((r) => r.token === d.token && r.nim === d.nim);
      if (!u || !so.length || sudah) {
        localStorage.removeItem(DRAFT_KEY);
      } else {
        mSesi = { nim: d.nim, nama: d.nama };
        $("m_unim").value = d.nim;
        $("m_nnim").value = d.nim;
        $("m_unim").readOnly = true;
        $("m_nnim").readOnly = true;
        $("m_sapa").textContent = `Halo, ${d.nama} (${d.nim})`;
        sesi = { nim: d.nim, nama: d.nama, u, so, end: d.end, cur: d.cur || 0, flag: d.f || [] };
        go("mhs");
        mBuka(d.a || {});
        if (d.end <= Date.now()) {
          toast("Waktu ujian telah habis. Mengumpulkan jawaban tersimpan...");
          await mSelesai();
        } else {
          toast("Jawaban Anda dipulihkan dari simpan otomatis.");
        }
        return;
      }
    }
  } catch (e) {}

  mTampil();
}
