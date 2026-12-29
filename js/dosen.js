// Modul Dosen (F1 + F2): login dosen, CRUD bank soal, buat/toggle token ujian,
// koreksi jawaban esai secara anonim, statistik kelas & papan peringkat.

let me = null;
let ed = null;
let dosenGagal = 0;

const DT = [
  ["soal", "Bank soal"],
  ["token", "Ujian & token"],
  ["koreksi", "Koreksi esai"],
  ["stat", "Statistik"],
];

function initDosenTabs() {
  tabs("d_tabs", "d_", DT, "dTab");
}

function dToggleJenis() {
  $("d_pg").classList.toggle("hide", $("d_jenis").value !== "PG");
}

function dPilihSemua(v) {
  document.querySelectorAll(".dp").forEach((c) => (c.checked = v));
}

async function dLogin() {
  const id = $("d_id").value.trim().toUpperCase();
  const pin = $("d_pin").value.trim();

  let akun = null;
  if (DB.mode === "csv") {
    const res = await DB.api("/api/dosen/login", { id_dosen: id, pin });
    if (res.ok) akun = res.dosen;
  } else {
    const found = DB.get("dosen").find((x) => x.id_dosen === id && x.pin === pin);
    if (found) akun = { id_dosen: found.id_dosen, nama: found.nama };
  }

  if (!akun) {
    dosenGagal++;
    if (dosenGagal >= 3) {
      $("d_btn").disabled = true;
      return toast("Akses ditolak. Muat ulang halaman.");
    }
    return toast("ID atau PIN salah. Sisa percobaan: " + (3 - dosenGagal));
  }

  dosenGagal = 0;
  me = akun;
  $("d_id").value = "";
  $("d_pin").value = "";
  $("d_login").classList.add("hide");
  $("d_app").classList.remove("hide");
  $("d_sapa").textContent = "Halo, " + akun.nama;
  dTab("soal");
}

function dLogout() {
  me = null;
  dBatalUbah();
  $("d_app").classList.add("hide");
  $("d_login").classList.remove("hide");
}

async function dTab(t) {
  if (!me) return;
  if (DB.mode === "csv") await DB.sync();
  showTab("d_", DT, t);
  const map = { soal: dSoal, token: dToken, koreksi: dKoreksi, stat: dStat };
  map[t]();
}

function dSoal() {
  const semua = DB.get("soal").filter((s) => s.id_dosen === me.id_dosen);
  const q = ($("d_cari").value || "").trim().toLowerCase();
  const fj = $("d_fjenis").value;
  const milik = semua.filter(
    (s) => (!fj || s.jenis === fj) && (!q || String(s.pertanyaan).toLowerCase().includes(q))
  );
  $("d_daftar").innerHTML = milik.length
    ? milik
        .map(
          (s) =>
            `<div class="card"><span class="tag">#${s.id_soal} · ${esc(s.jenis)} · bobot ${esc(
              s.bobot
            )}</span><div style="margin-top:8px;font-weight:600">${esc(s.pertanyaan)}</div>` +
            (s.jenis === "PG"
              ? `<small class="muted" style="display:block;margin-top:6px">A. ${esc(s.opsi_a)} · B. ${esc(
                  s.opsi_b
                )} · C. ${esc(s.opsi_c)} · D. ${esc(s.opsi_d)} — kunci ${esc(s.kunci)}</small>`
              : "") +
            `<div class="btn-row" style="margin-top:8px;margin-bottom:0"><button class="b g sm" onclick="dUbah(${s.id_soal})">Ubah</button><button class="b r sm" onclick="dHapus(${s.id_soal})">Hapus</button></div></div>`
        )
        .join("")
    : semua.length
    ? `<div class="empty"><b>Tidak ada soal yang cocok</b>Ubah kata kunci atau filter jenis.</div>`
    : `<div class="empty"><b>Belum ada soal</b>Isi formulir di atas untuk menambahkan soal pertama.</div>`;
}

function dBatalUbah() {
  ed = null;
  $("d_form").textContent = "Tambah soal";
  $("d_batal_ubah").classList.add("hide");
  $("d_jenis").value = "PG";
  dToggleJenis();
  ["d_tanya", "d_bobot", "d_oa", "d_ob", "d_oc", "d_od"].forEach((id) => ($(id).value = ""));
  $("d_kunci").value = "A";
}

async function dSimpan() {
  const j = $("d_jenis").value;
  const p = $("d_tanya").value.trim();
  const b = $("d_bobot").value.trim();
  const o = ["a", "b", "c", "d"].map((h) => $("d_o" + h).value.trim());

  if (!p) return toast("Pertanyaan wajib diisi.");
  if (!/^\d+$/.test(b) || +b < 1 || +b > 100) {
    return toast("Bobot harus bilangan bulat 1–100.");
  }
  if (j === "PG" && o.some((x) => !x)) {
    return toast("Keempat opsi PG wajib diisi.");
  }

  const pg = j === "PG";
  if (DB.mode === "csv") {
    const res = await DB.api("/api/dosen/soal/save", {
      id_dosen: me.id_dosen,
      id_soal: ed,
      jenis: j,
      pertanyaan: p,
      opsi_a: pg ? o[0] : "",
      opsi_b: pg ? o[1] : "",
      opsi_c: pg ? o[2] : "",
      opsi_d: pg ? o[3] : "",
      kunci: pg ? $("d_kunci").value : "",
      bobot: Number(b),
    });
    if (!res.ok) return toast(res.error || "Gagal menyimpan soal.");
  } else {
    const bank = DB.get("soal");
    const row = {
      id_soal: ed ?? (bank.length ? Math.max(...bank.map((s) => Number(s.id_soal))) + 1 : 1),
      id_dosen: me.id_dosen,
      jenis: j,
      pertanyaan: p,
      opsi_a: pg ? o[0] : "",
      opsi_b: pg ? o[1] : "",
      opsi_c: pg ? o[2] : "",
      opsi_d: pg ? o[3] : "",
      kunci: pg ? $("d_kunci").value : "",
      bobot: Number(b),
    };
    const idx = bank.findIndex((s) => Number(s.id_soal) === ed && s.id_dosen === me.id_dosen);
    if (ed !== null && idx >= 0) bank[idx] = row;
    else bank.push(row);
    DB.set("soal", bank);
  }

  dBatalUbah();
  toast("Soal tersimpan.");
  dSoal();
}

function dUbah(id) {
  const s = DB.get("soal").find((x) => Number(x.id_soal) === id && x.id_dosen === me.id_dosen);
  if (!s) return toast("Soal tidak ditemukan.");
  ed = id;
  $("d_form").textContent = "Ubah soal ID " + id;
  $("d_batal_ubah").classList.remove("hide");
  $("d_jenis").value = s.jenis;
  dToggleJenis();
  $("d_tanya").value = s.pertanyaan;
  $("d_bobot").value = s.bobot;
  ["a", "b", "c", "d"].forEach((h) => ($("d_o" + h).value = s["opsi_" + h] || ""));
  $("d_kunci").value = s.kunci || "A";
  scrollTo(0, 0);
  $("d_tanya").focus();
}

function dHapus(id) {
  ask(
    "Hapus soal ID " + id + "?",
    async () => {
      if (DB.mode === "csv") {
        const res = await DB.api("/api/dosen/soal/delete", {
          id_dosen: me.id_dosen,
          id_soal: id,
        });
        if (!res.ok) return toast(res.error || "Gagal menghapus soal.");
      } else {
        DB.set(
          "soal",
          DB.get("soal").filter((s) => !(Number(s.id_soal) === id && s.id_dosen === me.id_dosen))
        );
      }
      if (ed === id) dBatalUbah();
      toast("Soal dihapus.");
      dSoal();
    },
    "Hapus"
  );
}

function dToken() {
  const so = DB.get("soal").filter((s) => s.id_dosen === me.id_dosen);
  $("d_pilih").innerHTML = so.length
    ? '<div class="lbl" style="margin-top:12px">Pilih soal untuk ujian ini</div>' +
      so
        .map(
          (s) =>
            `<label class="opt"><input type="checkbox" class="dp" value="${s.id_soal}" checked><span class="bubble">#</span><span>${esc(
              s.pertanyaan
            )} <span class="tag">${esc(s.jenis)} · ${esc(s.bobot)}</span></span></label>`
        )
        .join("")
    : '<div class="empty"><b>Belum ada soal</b>Buat soal dulu di tab Bank soal.</div>';

  const listUjian = DB.get("ujian").filter((u) => u.id_dosen === me.id_dosen);
  $("d_utab").innerHTML =
    "<thead><tr><th>Token</th><th>Ujian</th><th>Soal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>" +
    (listUjian.length
      ? listUjian
          .map(
            (u) =>
              `<tr><td data-l="Token" class="num"><b>${esc(u.token)}</b></td><td data-l="Ujian">${esc(u.nama_ujian)}</td><td data-l="Soal">${
                soalUjian(u).length
              }</td><td data-l="Status"><span class="tag ${esc(u.status)}">${esc(
                u.status
              )}</span></td><td><button class="b g sm" onclick="dToggle('${esc(
                u.token
              )}')">${u.status === "AKTIF" ? "Nonaktifkan" : "Aktifkan"}</button></td></tr>`
          )
          .join("")
      : `<tr><td colspan="5" class="muted">Belum ada ujian. Buat ujian pertama di atas.</td></tr>`) +
    "</tbody>";
}

async function dBuatToken() {
  const t = $("d_tk").value.trim().toUpperCase();
  const n = $("d_tn").value.trim();
  const ids = [...document.querySelectorAll(".dp:checked")].map((x) => x.value);

  if (!validToken(t)) return toast("Token hanya huruf/angka, 6–10 karakter.");
  if (!n) return toast("Nama ujian wajib diisi.");
  if (!ids.length) return toast("Pilih minimal satu soal untuk ujian ini.");

  if (DB.mode === "csv") {
    const res = await DB.api("/api/dosen/ujian/create", {
      id_dosen: me.id_dosen,
      token: t,
      nama_ujian: n,
      soal_ids: ids,
    });
    if (!res.ok) return toast(res.error || "Gagal membuat ujian.");
  } else {
    const u = DB.get("ujian");
    if (u.some((x) => x.token === t)) return toast("Token sudah ada.");
    u.push({
      token: t,
      id_dosen: me.id_dosen,
      nama_ujian: n,
      status: "AKTIF",
      soal_ids: ids.join(";"),
    });
    DB.set("ujian", u);
  }

  $("d_tk").value = "";
  $("d_tn").value = "";
  toast("Ujian dibuat dengan " + ids.length + " soal.");
  dToken();
}

async function dToggle(t) {
  if (DB.mode === "csv") {
    const res = await DB.api("/api/dosen/ujian/toggle", { id_dosen: me.id_dosen, token: t });
    if (!res.ok) return toast(res.error || "Gagal mengubah status.");
  } else {
    const u = DB.get("ujian");
    const x = u.find((y) => y.token === t && y.id_dosen === me.id_dosen);
    if (x) {
      x.status = x.status === "AKTIF" ? "NONAKTIF" : "AKTIF";
      DB.set("ujian", u);
    }
  }
  dToken();
}

function dKoreksi() {
  const tk = DB.get("ujian")
    .filter((u) => u.id_dosen === me.id_dosen)
    .map((u) => u.token);
  const so = DB.get("soal");
  const pending = DB.get("esai").filter(
    (j) => tk.includes(j.token) && String(j.skor ?? "").trim() === ""
  );

  $("d_kor").innerHTML = pending.length
    ? pending
        .map((j, i) => {
          const s = so.find((x) => String(x.id_soal) === String(j.id_soal));
          if (!s) return "";
          return `<div class="card"><span class="tag">Jawaban anonim #${
            i + 1
          } · ${esc(j.token)}</span><div style="margin-top:8px;font-weight:600">${esc(s.pertanyaan)}</div><p style="white-space:pre-wrap;overflow-wrap:anywhere;background:var(--bg);padding:12px;border-radius:10px">${esc(
            j.jawaban
          )}</p><div class="form-row"><div class="field" style="flex:0 1 140px"><label for="ks${i}">Skor (0–${s.bobot})</label><input type="number" id="ks${i}" min="0" max="${
            s.bobot
          }" inputmode="numeric"></div><div class="field"><label for="kc${i}">Catatan (opsional)</label><input id="kc${i}"></div><button class="b" data-idx="${i}" data-token="${esc(
            j.token
          )}" data-nim="${esc(j.nim)}" data-soal="${esc(j.id_soal)}" data-max="${
            s.bobot
          }" onclick="dNilaiBtn(this)">Simpan</button></div></div>`;
        })
        .join("")
    : `<div class="empty"><b>Semua esai sudah dinilai</b>Jawaban baru akan muncul di sini setelah mahasiswa mengumpulkan ujian.</div>`;
}

function dNilaiBtn(btn) {
  dNilai(
    btn.dataset.token,
    btn.dataset.nim,
    btn.dataset.soal,
    Number(btn.dataset.idx),
    Number(btn.dataset.max)
  );
}

async function dNilai(t, n, id, i, max) {
  const v = $("ks" + i).value.trim();
  if (!/^\d+$/.test(v) || +v > max) {
    $("ks" + i).classList.add("invalid");
    $("ks" + i).focus();
    return toast("Skor harus bilangan bulat 0–" + max);
  }
  const cat = $("kc" + i).value.trim();

  if (DB.mode === "csv") {
    const res = await DB.api("/api/dosen/koreksi", {
      id_dosen: me.id_dosen,
      token: t,
      nim: n,
      id_soal: id,
      skor: Number(v),
      catatan: cat,
    });
    if (!res.ok) return toast(res.error || "Gagal menyimpan skor.");
    toast(
      res.finalized
        ? "Semua esai dinilai. Nilai akhir FINAL dihitung."
        : "Skor tersimpan."
    );
  } else {
    const e = DB.get("esai");
    const j = e.find(
      (x) => x.token === t && x.nim === n && String(x.id_soal) === String(id)
    );
    if (!j) return toast("Data jawaban esai tidak ditemukan.");
    j.skor = Number(v);
    j.catatan = cat;
    DB.set("esai", e);
    toast(
      finalisasi(t, n)
        ? "Semua esai dinilai. Nilai akhir FINAL dihitung."
        : "Skor tersimpan."
    );
  }
  dKoreksi();
}

function dStat() {
  const tk = DB.get("ujian")
    .filter((u) => u.id_dosen === me.id_dosen)
    .map((u) => u.token);
  const r = DB.get("rekap").filter((x) => tk.includes(x.token));
  const f = r
    .filter((x) => x.status_nilai === "FINAL")
    .sort((a, b) => Number(b.nilai_akhir) - Number(a.nilai_akhir));
  const nilai = f.map((x) => Number(x.nilai_akhir));

  const box = (val, label) => `<div class="card stat"><b>${val}</b><span class="lbl">${label}</span></div>`;
  const avg = nilai.length ? (nilai.reduce((a, b) => a + b, 0) / nilai.length).toFixed(2) : "–";
  const maks = nilai.length ? Math.max(...nilai).toFixed(2) : "–";
  const mins = nilai.length ? Math.min(...nilai).toFixed(2) : "–";

  const sebaran = {};
  f.forEach((x) => {
    sebaran[x.predikat] = (sebaran[x.predikat] || 0) + 1;
  });
  const sebaranHtml = Object.keys(sebaran).length
    ? `<div class="card"><h3>Sebaran predikat</h3>${Object.entries(sebaran)
        .map(
          ([k, v]) =>
            `<div class="dist"><span>${esc(k)}</span><div class="track"><i style="width:${
              (v / f.length) * 100
            }%"></i></div><b>${v}</b></div>`
        )
        .join("")}</div>`
    : "";

  const rankHtml = f.length
    ? `<div class="card"><h3>Papan peringkat</h3>${f
        .slice(0, 3)
        .map((x, i) => {
          const masked = x.nama ? esc(x.nama[0]) + "***" : "***";
          return `<div class="rank"><span class="pos">${i + 1}</span><span>${masked}</span><b style="margin-left:auto">${esc(
            x.nilai_akhir
          )}</b><span class="muted">${esc(x.predikat)}</span></div>`;
        })
        .join("")}</div>`
    : `<div class="empty"><b>Belum ada nilai FINAL</b>Statistik dan peringkat muncul setelah ada hasil ujian.</div>`;

  $("d_stat").innerHTML =
    `<div class="grid">${box(f.length, "Sudah FINAL")}${box(
      r.length - f.length,
      "Menunggu koreksi"
    )}${box(avg, "Rata-rata")}${box(maks, "Tertinggi")}${box(mins, "Terendah")}</div><br>` +
    sebaranHtml +
    rankHtml;
}
