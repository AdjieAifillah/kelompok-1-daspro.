// Modul Admin Keuangan (F3): login PIN admin, pendaftaran peserta,
// verifikasi pembayaran, cetak/simpan struk & token transaksi, izin mengulang, ekspor CSV.

let adminGagal = 0;

async function aLogin() {
  const pin = $("a_pin").value.trim();
  let ok = false;

  if (DB.mode === "csv") {
    const res = await DB.api("/api/admin/login", { pin });
    ok = !!res.ok;
  } else {
    ok = pin === "9999";
  }

  if (ok) {
    adminGagal = 0;
    $("a_pin").value = "";
    $("a_login").classList.add("hide");
    $("a_app").classList.remove("hide");
    await aTampil(true);
    return;
  }

  adminGagal++;
  if (adminGagal >= 3) {
    $("a_btn").disabled = true;
    return toast("Akses ditolak. Muat ulang halaman.");
  }
  toast("PIN salah. Sisa percobaan: " + (3 - adminGagal));
}

function aLogout() {
  $("a_app").classList.add("hide");
  $("a_login").classList.remove("hide");
}

async function aDaftar() {
  const nim = $("a_nim").value.trim();
  const nama = $("a_nama").value.trim();
  const nom = $("a_nom").value.trim();

  if (!validNim(nim)) return toast("NIM harus 10 digit angka.");
  if (!nama) return toast("Nama wajib diisi.");
  if (!/^\d+$/.test(nom) || +nom <= 0) return toast("Nominal harus angka lebih dari 0.");

  if (DB.mode === "csv") {
    const res = await DB.api("/api/admin/peserta/register", { nim, nama, nominal: nom });
    if (!res.ok) return toast(res.error || "Gagal mendaftarkan peserta.");
  } else {
    const b = DB.get("bayar");
    if (b.some((x) => x.nim === nim)) return toast("NIM sudah terdaftar.");
    b.push({
      nim,
      nama,
      nominal: nom,
      kode_bukti: "",
      status: "BELUM",
      waktu_konfirmasi: "",
      token_transaksi: "",
    });
    DB.set("bayar", b);
  }

  ["a_nim", "a_nama", "a_nom"].forEach((id) => ($(id).value = ""));
  toast("Peserta terdaftar (BELUM).");
  await aTampil();
}

async function aVerif(nim, statusBaru) {
  if (DB.mode === "csv") {
    const res = await DB.api("/api/admin/pembayaran/verify", { nim, status: statusBaru });
    if (!res.ok) return toast(res.error || "Gagal memverifikasi.");
    toast("Status " + nim + ": " + statusBaru);
  } else {
    const b = DB.get("bayar");
    const r = b.find((x) => x.nim === nim);
    if (r && r.status === "MENUNGGU") {
      r.status = statusBaru;
      r.token_transaksi = statusBaru === "LUNAS" ? tokenTx(r) : "";
      DB.set("bayar", b);
      toast("Status " + nim + ": " + statusBaru);
    }
  }

  await aTampil();
  if (statusBaru === "LUNAS") {
    aStruk(nim);
  }
}

function aStruk(nim) {
  const b = DB.get("bayar");
  const r = b.find((x) => x.nim === nim);
  if (!r || r.status !== "LUNAS") return toast("Struk hanya untuk pembayaran LUNAS.");

  if (!r.token_transaksi) {
    r.token_transaksi = tokenTx(r);
    if (DB.mode !== "csv") DB.set("bayar", b);
  }

  const rows = [
    ["NIM", r.nim],
    ["Nama", r.nama],
    ["Nominal", "Rp" + Number(r.nominal).toLocaleString("id-ID")],
    ["Kode bukti", r.kode_bukti || "-"],
    ["Waktu konfirmasi", r.waktu_konfirmasi || "-"],
    ["Status", "LUNAS"],
  ];

  const txt = [
    "CBT-AI - BUKTI TRANSAKSI (SIMULASI)",
    "Token transaksi: " + r.token_transaksi,
  ]
    .concat(rows.map((x) => x[0] + ": " + x[1]))
    .join("\n");

  ask(
    `<div style="text-align:center"><b>CBT-AI</b><br><small class="muted">Bukti transaksi (simulasi)</small></div>` +
      `<hr><table>${rows
        .map((x) => `<tr><td>${x[0]}</td><td><b>${esc(x[1])}</b></td></tr>`)
        .join("")}</table>` +
      `<div style="text-align:center;margin-top:12px">Token transaksi<br>` +
      `<b style="font-size:1.6rem;letter-spacing:2px">${esc(r.token_transaksi)}</b></div>` +
      `<small class="muted noprint" style="display:block;margin-top:8px">Cetak: Ctrl+P / menu cetak browser, atau klik Simpan struk.</small>`,
    () => simpanFile("struk_" + nim + ".txt", txt),
    "Simpan struk"
  );
}

function aUlang(nim) {
  ask(
    "Izinkan NIM " + nim + " mengerjakan ulang? Hasil lamanya dihapus.",
    async () => {
      if (DB.mode === "csv") {
        const res = await DB.api("/api/admin/peserta/reset", { nim });
        if (!res.ok) return toast(res.error || "Gagal mereset ujian peserta.");
      } else {
        DB.set("rekap", DB.get("rekap").filter((r) => r.nim !== nim));
        DB.set("esai", DB.get("esai").filter((j) => j.nim !== nim));
      }
      try {
        localStorage.setItem(
          REV_KEY,
          JSON.stringify(revGet().filter((x) => x.nim !== nim))
        );
      } catch (e) {}
      toast("NIM " + nim + " boleh mengerjakan ulang.");
      await aTampil();
    },
    "Izinkan"
  );
}

async function aTampil(syncFirst = false) {
  if (syncFirst && DB.mode === "csv") await DB.sync();
  const b = DB.get("bayar");
  const menunggu = b.filter((x) => x.status === "MENUNGGU");
  const rk = DB.get("rekap");

  const cari = ($("a_cari").value || "").trim().toLowerCase();
  const fs = $("a_fstat").value;
  const tampil = b.filter(
    (x) =>
      (!fs || x.status === fs) &&
      (!cari || x.nim.includes(cari) || String(x.nama).toLowerCase().includes(cari))
  );

  $("a_sum").innerHTML = ["BELUM", "MENUNGGU", "LUNAS", "DITOLAK"]
    .map(
      (s) =>
        `<div class="card stat"><b>${
          b.filter((x) => x.status === s).length
        }</b><span class="tag ${s}">${s}</span></div>`
    )
    .join("");

  $("a_wait").innerHTML = menunggu.length
    ? menunggu
        .map(
          (x) =>
            `<div class="card"><b>${esc(x.nama)}</b> <span class="muted mono">${esc(x.nim)}</span><br>${rupiah(
              x.nominal
            )} · bukti <span class="mono">${esc(
              x.kode_bukti
            )}</span><div class="btn-row" style="margin-top:10px;margin-bottom:0"><button class="b" onclick="aVerif('${esc(
              x.nim
            )}','LUNAS')">Setujui (lunas)</button><button class="b r" onclick="aVerif('${esc(
              x.nim
            )}','DITOLAK')">Tolak</button></div></div>`
        )
        .join("")
    : `<div class="empty"><b>Tidak ada yang menunggu verifikasi</b>Bukti pembayaran baru dari mahasiswa akan muncul di sini.</div>`;

  $("a_tab").innerHTML =
    "<thead><tr><th>NIM</th><th>Nama</th><th>Nominal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>" +
    (tampil.length
      ? tampil
          .map(
            (x) =>
              `<tr><td data-l="NIM" class="num">${esc(x.nim)}</td><td data-l="Nama">${esc(x.nama)}</td><td data-l="Nominal">${rupiah(
                x.nominal
              )}</td><td data-l="Status"><span class="tag ${esc(x.status)}">${esc(
                x.status
              )}</span></td><td>${
                x.status === "LUNAS"
                  ? `<button class="b g sm" onclick="aStruk('${esc(x.nim)}')">Struk &amp; token</button> `
                  : ""
              }${
                rk.some((r) => r.nim === x.nim)
                  ? `<button class="b r sm" onclick="aUlang('${esc(x.nim)}')">Izinkan ulang</button>`
                  : ""
              }</td></tr>`
          )
          .join("")
      : `<tr><td colspan="5" class="muted">Tidak ada peserta yang cocok.</td></tr>`) +
    "</tbody>";
}
