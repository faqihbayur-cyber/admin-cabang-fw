// data-harian.js — view Data Harian: laporan kurir/sales per hari
import {
  collection, collectionGroup, query, where, getDocs, getDoc, doc,
  writeBatch, serverTimestamp, getAggregateFromServer, sum
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { toast, alertBox } from "../../js/ui.js";

export const css = new URL("./data-harian.css", import.meta.url).href;

// Di bawah BATAS_PCS galon, upah kurir dihitung per galon (closing x UPAH_PER_PCS), tanpa potongan & bonus.
const BATAS_PCS = 30;
const UPAH_PER_PCS = 1000;

/* ---------- Helper ---------- */
const nf = new Intl.NumberFormat("id-ID");
const fmt = (n) => nf.format(Math.round(Number(n) || 0));
const rp = (n) => `${n < 0 ? "-" : ""}Rp ${fmt(Math.abs(n))}`;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const digits = (s) => String(s || "").replace(/\D/g, "");

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function tglIndo(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  if (!y || !m || !d) return s;
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}

/* ---------- Cache lokal (tampil instan, lalu disegarkan di latar belakang) ---------- */
const cacheGet = (k) => { try { return JSON.parse(localStorage.getItem("dh:" + k) || "null"); } catch { return null; } };
const cacheSet = (k, v) => { try { localStorage.setItem("dh:" + k, JSON.stringify(v)); } catch { /* penuh/diblokir */ } };

function namaUser(u) {
  return u.nama || u.name || u.username || u.email || u.id;
}

/* ---------- Rumus bonus & potongan ----------
   Bonus   : closing >= ketentuan -> klaim, tambah klaim lagi tiap kelipatan di atas ketentuan
             (60 -> 5.000 | 65 -> 10.000 | 70 -> 15.000)
   Potongan: closing <  ketentuan -> potonganUpah, tambah lagi tiap kelipatan kekurangan
             (54..50 -> 5.000 | 49..45 -> 10.000)  */
export function hitungBonus(closing, b) {
  const ket = num(b?.ketentuan), klaim = num(b?.klaim), kel = num(b?.kelipatan);
  if (!ket || !klaim || closing < ket) return 0;
  const step = kel > 0 ? Math.floor((closing - ket) / kel) : 0;
  return klaim * (1 + step);
}

export function hitungPotongan(closing, p) {
  const ket = num(p?.ketentuan), pot = num(p?.potonganUpah), kel = num(p?.kelipatan);
  if (!ket || !pot || closing >= ket) return 0;
  const step = kel > 0 ? Math.ceil((ket - closing) / kel) : 1;
  return pot * step;
}

/* ---------- Mount ---------- */
export function mount(el, ctx) {
  const { db, user: admin, profile } = ctx;
  const idCabang = profile?.idCabang ? String(profile.idCabang) : "";
  let alive = true;
  let cabang = null;          // data kantorCabang (bonus & potongan)
  let users = [];             // daftar kurir/sales
  let sel = null;             // user terpilih
  let state = null;           // data laporan (null = belum ada, ready=false = dari cache)
  let loadToken = 0;
  let dirty = false;          // kasbon sudah diketik user

  el.innerHTML = `<section class="v-dh"></section>`;
  const root = el.firstElementChild;

  /* ===== LIST ===== */
  const skelRows = (n = 5) => Array.from({ length: n }, () => `
    <div class="dh-item skel-row">
      <span class="dh-avatar skel"></span>
      <span class="dh-item-main">
        <span class="skel" style="height:16px;width:55%"></span>
        <span class="skel" style="height:12px;width:30%"></span>
      </span>
    </div>`).join("");

  function listHtml() {
    return `
      <div class="dh-head">
        <h2>Pilih Kurir / Sales</h2>
        <p>${users.length} orang · ketuk nama untuk membuka laporan harian.</p>
      </div>
      <div class="dh-list">
        ${users.map((u) => `
          <button class="dh-item" type="button" data-id="${esc(u.id)}">
            <span class="dh-avatar">${esc(namaUser(u).charAt(0).toUpperCase())}</span>
            <span class="dh-item-main">
              <span class="dh-item-name">${esc(namaUser(u))}</span>
              <span class="dh-item-sub">
                <span class="dh-role ${esc(u.role)}">${esc(u.role)}</span>
                ${u.status === false ? `<span class="dh-role off">nonaktif</span>` : ""}
              </span>
            </span>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
          </button>`).join("")}
      </div>`;
  }

  function paintList() {
    if (!users.length) {
      root.innerHTML = `
        <div class="dh-head"><h2>Pilih Kurir / Sales</h2></div>
        <div class="dh-empty">Belum ada kurir atau sales di cabang ini.</div>`;
      return;
    }
    root.innerHTML = listHtml();
    root.querySelectorAll(".dh-item").forEach((b) => {
      b.addEventListener("click", () => {
        sel = users.find((u) => u.id === b.dataset.id);
        history.pushState({ dh: sel.id }, "");   // tombol back Android -> kembali ke daftar
        showDetail(todayStr());
      });
    });
  }

  async function showList() {
    sel = null; state = null; loadToken++;
    const token = loadToken;

    if (!idCabang) {
      root.innerHTML = `<div class="dh-empty">Akun ini belum punya idCabang.</div>`;
      return;
    }

    // Tampil instan: dari cache, kalau belum ada pakai kerangka (skeleton)
    const cached = cacheGet(`list:${idCabang}`);
    if (cached) {
      users = cached.users || [];
      cabang = cached.cabang || null;
      paintList();
    } else {
      root.innerHTML = `
        <div class="dh-head">
          <h2>Pilih Kurir / Sales</h2>
          <p>Ketuk nama untuk membuka laporan harian.</p>
        </div>
        <div class="dh-list">${skelRows()}</div>`;
    }

    // Segarkan dari server
    try {
      const [snap, cab] = await Promise.all([
        getDocs(query(
          collection(db, "users"),
          where("idCabang", "==", idCabang),
          where("role", "in", ["kurir", "sales", "konsumen"])
        )),
        getDoc(doc(db, "kantorCabang", idCabang))
      ]);
      if (!alive) return;
      const fresh = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => namaUser(a).localeCompare(namaUser(b), "id"));
      const freshCab = cab.exists() ? cab.data() : null;

      const changed = JSON.stringify(fresh) !== JSON.stringify(users);
      users = fresh;
      cabang = freshCab;
      cacheSet(`list:${idCabang}`, { users: fresh, cabang: freshCab });

      // jangan timpa layar kalau user sudah pindah ke detail
      if (token === loadToken && sel === null && (changed || !cached)) paintList();
      else if (sel) paintDetail();   // aturan bonus/potongan mungkin ikut berubah
    } catch (err) {
      console.error(err);
      if (!alive || cached) return;
      root.innerHTML = `<div class="dh-empty">Gagal memuat daftar. Cek aturan Firestore & koneksi.</div>`;
      toast("Gagal memuat daftar kurir/sales.", "error");
    }
  }

  /* ===== DATA LAPORAN ===== */
  async function ambilData(uid, tanggal) {
    const base = [
      where("createdBy", "==", uid),
      where("idCabang", "==", idCabang)
    ];

    const hariIni = await getDocs(query(
      collectionGroup(db, "dataHarian"), ...base, where("tanggal", "==", tanggal)
    ));

    let closing = 0, omset = 0, hutangSaldo = 0;
    hariIni.forEach((d) => {
      const x = d.data();
      closing += num(x.pengisianGalon);
      omset += num(x.pembayaran);
      hutangSaldo += num(x.keterangan);   // hutang / saldo sesuai tanggal saja
    });
    const repeat = hariIni.size;

    // Daftar pelanggan repeat: nama dari dokumen dataHarian, kalau kosong ambil dari dokumen induknya
    const namaPel = (x) => x.namaPelanggan || x.namaCustomer || x.pelanggan || x.customer || x.nama || x.name || "";
    const repeatList = await Promise.all(hariIni.docs.map(async (d) => {
      const x = d.data();
      let nama = namaPel(x);
      if (!nama) {
        try {
          const par = d.ref.parent.parent;
          if (par) { const ps = await getDoc(par); if (ps.exists()) nama = namaPel(ps.data()); }
        } catch { /* abaikan */ }
      }
      return { nama: String(nama || "(tanpa nama)"), galon: num(x.pengisianGalon), bayar: num(x.pembayaran), ket: num(x.keterangan) };
    }));
    repeatList.sort((a, b) => a.nama.localeCompare(b.nama, "id"));

    return { closing, repeat, omset, hutangSaldo, repeatList };
  }

  // Satu dokumen per tanggal: users/{admin}/laporanAdmin/{tanggal}
  // Isinya map per uid kurir/sales: { "<uid>": { ...laporan } }
  const adminRef = (tanggal) =>
    doc(db, "users", admin.uid, "laporanAdmin", tanggal);
  const mirrorRef = (uid, tanggal) =>
    doc(db, "users", uid, "laporan", tanggal);

  /* ===== DETAIL ===== */
  function showDetail(tanggal) {
    if (sel?.role === "sales" || sel?.role === "konsumen") return showDetailSales(tanggal);   // closing manual (sales: jual lepas, konsumen: beli langsung)
    const token = ++loadToken;
    const u = sel;
    dirty = false;

    // Tampil instan: angka dari cache (kalau ada), selain itu kerangka
    const c = cacheGet(`det:${u.id}:${tanggal}`);
    state = c
      ? { tanggal, ready: false, ...c }
      : { tanggal, ready: false, closing: null, repeat: null, omset: null, hutangSaldo: null, exists: null, saved: null, kasbon: 0 };
    renderDetail();

    (async () => {
      try {
        const [data, saved] = await Promise.all([
          ambilData(u.id, tanggal),
          getDoc(adminRef(tanggal))
        ]);
        if (!alive || token !== loadToken) return;

        const entry = saved.exists() ? (saved.data()[u.id] || null) : null;
        state = {
          tanggal,
          ready: true,
          ...data,
          exists: !!entry,
          saved: entry,
          kasbon: entry ? num(entry.kasbon) : 0,
          savedAtMs: entry?.updatedAt?.toMillis ? entry.updatedAt.toMillis() : null
        };
        cacheSet(`det:${u.id}:${tanggal}`, {
          closing: data.closing, repeat: data.repeat, omset: data.omset, hutangSaldo: data.hutangSaldo,
          repeatList: data.repeatList,
          exists: state.exists, kasbon: state.kasbon, savedAtMs: state.savedAtMs
        });

        // isi kasbon dari data tersimpan, kecuali user sudah mengetik sendiri
        const inp = root.querySelector("#dhKasbon");
        if (inp && !dirty) inp.value = state.kasbon ? fmt(state.kasbon) : "";
        paintDetail();
      } catch (err) {
        console.error(err);
        if (!alive || token !== loadToken) return;
        toast("Gagal memuat laporan. Cek aturan Firestore / index.", "error", 4500);
        const v = root.querySelector("#dhValid");
        if (v) v.innerHTML = `<div class="dh-valid-title">Validasi data sebelum disimpan</div>
          <div class="dh-v err"><span class="dh-v-ico">✕</span><span>Gagal memuat data. Simpan dinonaktifkan sampai data berhasil dimuat.</span></div>`;
      }
    })();
  }

  function detailHeader(u, tanggal) {
    return `
      <div class="dh-top">
        <button class="dh-back" type="button" id="dhBack" aria-label="Kembali">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>
        </button>
        <div class="dh-top-main">
          <div class="dh-top-name">${esc(namaUser(u))}</div>
          <span class="dh-role ${esc(u.role)}">${esc(u.role)}</span>
        </div>
      </div>
      <div class="dh-datebar">
        <label for="dhTanggal">Tanggal laporan</label>
        <input type="date" id="dhTanggal" value="${esc(tanggal)}" max="${todayStr()}">
      </div>`;
  }

  function hitung(kasbon) {
    const closing = state.closing || 0;
    const omset = state.omset || 0;
    const hppDistribusi = num(cabang?.hpp?.distribusi);
    const pembayaranProduksi = closing * hppDistribusi;
    const perPcs = closing < BATAS_PCS;
    const bonus = perPcs ? 0 : hitungBonus(closing, cabang?.bonus);
    const potongan = perPcs ? 0 : hitungPotongan(closing, cabang?.potongan);
    const kasDistribusi = omset - pembayaranProduksi - kasbon;   // boleh minus

    // hari kerja = jumlah hari pada bulan tanggal laporan dikurangi hari Minggu
    const [y, m] = String(state.tanggal).split("-").map(Number);
    const hariBulan = y && m ? new Date(y, m, 0).getDate() : 30;
    let hariMinggu = 0;
    if (y && m) {
      for (let d = 1; d <= hariBulan; d++) if (new Date(y, m - 1, d).getDay() === 0) hariMinggu++;
    }
    const hariKerja = Math.max(hariBulan - hariMinggu, 1);
    const pokokBulanan = num(cabang?.upahKurir);
    const upahHarian = pokokBulanan / hariKerja;
    // upah kurir hari itu: per galon kalau closing di bawah batas, selain itu pokok harian - potongan + bonus
    const upahKurir = Math.round(perPcs ? closing * UPAH_PER_PCS : upahHarian - potongan + bonus);
    const hargaJual = num(cabang?.hpp?.hargaJual);
    const pendapatan = closing * hargaJual;
    const marginDistribusi = pendapatan - pembayaranProduksi - upahKurir;   // boleh minus

    return {
      bonus, potongan, kasbon,
      hppDistribusi, pembayaranProduksi, kasDistribusi,
      hariBulan, hariMinggu, hariKerja, pokokBulanan, upahHarian, upahKurir, perPcs, hargaJual, pendapatan, marginDistribusi
    };
  }

  function validasi(kasbon) {
    const out = [];
    const add = (level, text) => out.push({ level, text });

    if (!/^\d{4}-\d{2}-\d{2}$/.test(state.tanggal)) add("err", "Tanggal tidak valid.");
    else add("ok", `Tanggal laporan ${tglIndo(state.tanggal)}.`);

    if (!idCabang) add("err", "Akun admin belum punya idCabang.");

    if (kasbon > 100000000) add("err", "Kasbon terlalu besar, periksa kembali.");
    else add("ok", kasbon === 0 ? "Kasbon kosong, disimpan sebagai Rp 0." : `Kasbon ${rp(kasbon)}.`);

    if (!cabang?.bonus?.ketentuan) add("warn", "Ketentuan bonus belum diatur di kantor cabang, bonus dihitung Rp 0.");
    if (!cabang?.potongan?.ketentuan) add("warn", "Ketentuan potongan belum diatur di kantor cabang, potongan dihitung Rp 0.");
    if (!num(cabang?.hpp?.hargaJual)) add("warn", "Harga jual belum diatur di kantor cabang (hpp.hargaJual), pendapatan margin dihitung Rp 0.");
    if (!num(cabang?.upahKurir)) add("warn", "Gaji pokok kurir (upahKurir) belum diatur di kantor cabang, upah kurir dihitung Rp 0 untuk closing 30 galon ke atas.");
    if (!num(cabang?.hpp?.distribusi)) add("warn", "HPP distribusi belum diatur di kantor cabang, pembayaran produksi dihitung Rp 0.");

    if (state.repeat === 0) {
      add("warn", "Belum ada entri data harian pada tanggal ini. Closing, repeat & omset bernilai 0" +
        (cabang?.potongan?.ketentuan ? " dan potongan tetap terhitung." : "."));
    } else {
      add("ok", `${state.repeat} entri data harian ditemukan.`);
    }

    if (state.exists) add("info", "Laporan ini sudah pernah disimpan. Menyimpan akan memperbarui dokumen yang ada.");
    return out;
  }

  // Kerangka detail: dirender sekali & langsung, angkanya diisi lewat paintDetail()
  function renderDetail() {
    root.innerHTML = `
      ${detailHeader(sel, state.tanggal)}

      <div class="dh-badge" id="dhBadge"></div>

      <div class="dh-grid">
        <div class="dh-stat">
          <span class="dh-stat-label">Closing</span>
          <span class="dh-stat-val" id="dhClosing"></span>
          <span class="dh-stat-note">galon diisi</span>
        </div>
        <button class="dh-stat dh-stat-btn" type="button" id="dhRepeatCard">
          <span class="dh-stat-label">Pelanggan Repeat</span>
          <span class="dh-stat-val" id="dhRepeat"></span>
          <span class="dh-stat-note">pelanggan · ketuk lihat nama</span>
        </button>
        <div class="dh-stat wide">
          <span class="dh-stat-label">Omset</span>
          <span class="dh-stat-val" id="dhOmset"></span>
        </div>
        <div class="dh-stat wide">
          <span class="dh-stat-label">Pembayaran Produksi</span>
          <span class="dh-stat-val" id="dhPayProd"></span>
          <span class="dh-stat-note" id="dhPayProdInfo"></span>
        </div>
        <div class="dh-stat wide" id="dhKasDistCard">
          <span class="dh-stat-label">Kas Distribusi</span>
          <span class="dh-stat-val" id="dhKasDist"></span>
          <span class="dh-stat-note">omset − pembayaran produksi − kasbon</span>
        </div>
        <div class="dh-stat wide" id="dhHSCard">
          <span class="dh-stat-label" id="dhHSLabel">Hutang / Saldo</span>
          <span class="dh-stat-val" id="dhHS"></span>
          <span class="dh-stat-note">jumlah keterangan sesuai tanggal</span>
        </div>
        <div class="dh-stat pos">
          <span class="dh-stat-label">Bonus</span>
          <span class="dh-stat-val" id="dhBonus"></span>
          <span class="dh-stat-note" id="dhBonusInfo"></span>
        </div>
        <div class="dh-stat neg">
          <span class="dh-stat-label">Potongan</span>
          <span class="dh-stat-val" id="dhPot"></span>
          <span class="dh-stat-note" id="dhPotInfo"></span>
        </div>
      </div>

      <div class="dh-form">
        <h3>Input</h3>
        <label for="dhKasbon">Kasbon (Rp)</label>
        <input id="dhKasbon" type="text" inputmode="numeric" autocomplete="off" placeholder="0" value="${state.kasbon ? fmt(state.kasbon) : ""}">
      </div>

      <div class="dh-valid" id="dhValid"></div>

      <button class="dh-save" id="dhSave" type="button" disabled>Simpan Laporan</button>
    `;

    root.querySelector("#dhBack").addEventListener("click", () => {
      if (history.state && history.state.dh) history.back();
      else showList();
    });
    const t = root.querySelector("#dhTanggal");
    t.addEventListener("change", () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.value)) return;
      showDetail(t.value);
    });

    const inp = root.querySelector("#dhKasbon");
    inp.addEventListener("input", () => {
      dirty = true;
      const raw = digits(inp.value);
      inp.value = raw ? fmt(raw) : "";
      paintDetail();
    });
    root.querySelector("#dhSave").addEventListener("click", simpan);
    root.querySelector("#dhRepeatCard").addEventListener("click", bukaRepeat);

    paintDetail();
  }

  /* ===== MODAL PELANGGAN REPEAT ===== */
  let modalEl = null;

  function tutupRepeat() {
    if (!modalEl) return;
    if (history.state && history.state.dhModal) history.back();   // onPop yang menutup
    else { modalEl.remove(); modalEl = null; }
  }

  function bukaRepeat() {
    if (!state || modalEl) return;
    if (!state.ready && !state.repeatList) { toast("Data masih dimuat, coba sebentar lagi.", "info"); return; }
    const list = state.repeatList || [];

    modalEl = document.createElement("div");
    modalEl.className = "dh-modal";
    modalEl.innerHTML = `
      <div class="dh-modal-sheet" role="dialog" aria-modal="true" aria-label="Pelanggan repeat">
        <div class="dh-modal-head">
          <div>
            <h3>Pelanggan Repeat</h3>
            <p>${esc(tglIndo(state.tanggal))} · ${fmt(list.length)} pelanggan</p>
          </div>
          <button class="dh-modal-close" type="button" aria-label="Tutup">✕</button>
        </div>
        <div class="dh-modal-body">
          ${list.length ? list.map((x, i) => `
            <div class="dh-rp-item${x.ket < 0 ? " hutang" : ""}">
              <span class="dh-rp-no">${i + 1}</span>
              <span class="dh-rp-main">
                <span class="dh-rp-name">${esc(x.nama)}</span>
                <span class="dh-rp-sub">${fmt(x.galon)} galon · ${rp(x.bayar)}${x.ket < 0 ? ` · Hutang ${rp(Math.abs(x.ket))}` : ""}</span>
              </span>
            </div>`).join("") : `<div class="dh-empty">Belum ada pelanggan repeat pada tanggal ini.</div>`}
        </div>
      </div>`;
    document.body.appendChild(modalEl);
    history.pushState({ dhModal: true }, "");   // tombol back Android -> tutup modal

    modalEl.addEventListener("click", (e) => { if (e.target === modalEl) tutupRepeat(); });
    modalEl.querySelector(".dh-modal-close").addEventListener("click", tutupRepeat);
  }

  const setVal = (id, v, text) => {
    const n = root.querySelector(id);
    if (!n) return;
    const empty = v === null || v === undefined;
    n.classList.toggle("skel", empty);
    n.textContent = empty ? "" : text;
  };

  // Isi angka ke kerangka. Nilai null = tampil skeleton.
  function paintDetail() {
    if (!state || !root.querySelector("#dhKasbon")) return;
    const s = state;
    const kasbon = num(digits(root.querySelector("#dhKasbon").value));
    const known = s.closing !== null && s.closing !== undefined;

    setVal("#dhClosing", s.closing, fmt(s.closing));
    setVal("#dhRepeat", s.repeat, fmt(s.repeat));
    setVal("#dhOmset", s.omset, rp(s.omset || 0));

    const hs = s.hutangSaldo;
    setVal("#dhHS", hs, rp(Math.abs(hs || 0)));
    root.querySelector("#dhHSLabel").textContent = hs === null || hs === undefined ? "Hutang / Saldo" : (hs < 0 ? "Hutang" : "Saldo");
    root.querySelector("#dhHSCard").className = "dh-stat wide " + (hs < 0 ? "neg" : hs > 0 ? "pos" : "");

    const h = hitung(kasbon);
    setVal("#dhPayProd", known ? 1 : null, rp(h.pembayaranProduksi));
    setVal("#dhKasDist", known ? 1 : null, rp(h.kasDistribusi));
    root.querySelector("#dhPayProdInfo").textContent = h.hppDistribusi
      ? `${fmt(s.closing || 0)} closing × ${rp(h.hppDistribusi)} (HPP distribusi)`
      : "HPP distribusi belum diatur";
    root.querySelector("#dhKasDistCard").className =
      "dh-stat wide " + (!known ? "" : h.kasDistribusi < 0 ? "neg" : h.kasDistribusi > 0 ? "pos" : "");
    setVal("#dhBonus", known ? 1 : null, rp(h.bonus));
    setVal("#dhPot", known ? 1 : null, rp(h.potongan));

    const b = cabang?.bonus, p = cabang?.potongan;
    root.querySelector("#dhBonusInfo").textContent = h.perPcs
      ? `Di bawah ${fmt(BATAS_PCS)} galon tidak ada bonus`
      : b?.ketentuan
      ? `Target ${fmt(b.ketentuan)} galon · ${rp(num(b.klaim))} tiap kelipatan ${fmt(b.kelipatan)}`
      : "Ketentuan belum diatur";
    root.querySelector("#dhPotInfo").textContent = h.perPcs
      ? `Di bawah ${fmt(BATAS_PCS)} galon upah per galon ${rp(UPAH_PER_PCS)}, tanpa potongan`
      : p?.ketentuan
      ? `Di bawah ${fmt(p.ketentuan)} galon · ${rp(num(p.potonganUpah))} tiap kelipatan ${fmt(p.kelipatan)}`
      : "Ketentuan belum diatur";

    // badge status simpan
    const badge = root.querySelector("#dhBadge");
    if (s.exists === null || s.exists === undefined) {
      badge.className = "dh-badge skel"; badge.textContent = "";
    } else if (s.exists) {
      const ms = s.savedAtMs;
      const waktu = ms ? " · " + new Date(ms).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
      badge.className = "dh-badge saved";
      badge.textContent = "✓ Sudah pernah disimpan" + waktu;
    } else {
      badge.className = "dh-badge new";
      badge.textContent = "Belum disimpan";
    }

    // validasi (hanya setelah data segar dari server)
    const valid = root.querySelector("#dhValid");
    const btn = root.querySelector("#dhSave");
    if (s.ready) {
      const v = validasi(kasbon);
      valid.innerHTML = `
        <div class="dh-valid-title">Validasi data sebelum disimpan</div>
        ${v.map((x) => `<div class="dh-v ${x.level}"><span class="dh-v-ico">${{ ok: "✓", warn: "!", err: "✕", info: "i" }[x.level]}</span><span>${esc(x.text)}</span></div>`).join("")}`;
      btn.disabled = false;
      btn.textContent = s.exists ? "Perbarui Laporan" : "Simpan Laporan";
    } else {
      valid.innerHTML = `
        <div class="dh-valid-title">Validasi data sebelum disimpan</div>
        <div class="skel" style="height:14px;width:80%"></div>
        <div class="skel" style="height:14px;width:65%"></div>
        <div class="skel" style="height:14px;width:72%"></div>`;
      btn.disabled = true;
      btn.textContent = s.exists ? "Perbarui Laporan" : "Simpan Laporan";
    }
  }

  /* ===== SALES (jual lepas: closing & setoran diisi manual) ===== */
  // Jumlah sisaBayar semua tanggal SEBELUM tanggal laporan (dari mirror users/{sales}/laporan)
  async function hutangSebelumnya(uid, tanggal) {
    const q = query(collection(db, "users", uid, "laporan"), where("tanggal", "<", tanggal));
    try {
      const agg = await getAggregateFromServer(q, { total: sum("sisaBayar") });
      return num(agg.data().total);
    } catch (err) {
      console.warn("Agregasi gagal, hitung manual:", err);
      const snap = await getDocs(q);
      let t = 0;
      snap.forEach((d) => { t += num(d.data().sisaBayar); });
      return t;
    }
  }

  const kons = () => sel?.role === "konsumen";   // konsumen = pembeli langsung di tempat produksi, bayar lunas

  function showDetailSales(tanggal) {
    const token = ++loadToken;
    const u = sel;
    dirty = false;

    const c = cacheGet(`sdet:${u.id}:${tanggal}`);
    state = c
      ? { tanggal, sales: true, ready: false, ...c }
      : { tanggal, sales: true, ready: false, closing: null, setoran: null, prevHutang: null, exists: null, savedAtMs: null };
    renderDetailSales();

    (async () => {
      try {
        const [saved, prev] = await Promise.all([
          getDoc(adminRef(tanggal)),
          u.role === "konsumen" ? Promise.resolve(0) : hutangSebelumnya(u.id, tanggal)
        ]);
        if (!alive || token !== loadToken) return;

        const entry = saved.exists() ? (saved.data()[u.id] || null) : null;
        const typed = dirty ? { closing: state.closing, setoran: state.setoran } : null;   // jangan timpa ketikan user
        state = {
          tanggal,
          sales: true,
          ready: true,
          closing: typed ? typed.closing : (entry ? num(entry.closing) : 0),
          setoran: typed ? typed.setoran : (entry ? num(entry.setoran) : 0),
          prevHutang: prev,
          exists: !!entry,
          savedAtMs: entry?.updatedAt?.toMillis ? entry.updatedAt.toMillis() : null
        };
        cacheSet(`sdet:${u.id}:${tanggal}`, {
          closing: state.closing, setoran: state.setoran, prevHutang: prev,
          exists: state.exists, savedAtMs: state.savedAtMs
        });

        if (!dirty) {
          const ci = root.querySelector("#dhSClosing"), si = root.querySelector("#dhSSetoran");
          if (ci) ci.value = state.closing ? fmt(state.closing) : "";
          if (si) si.value = state.setoran ? fmt(state.setoran) : "";
        }
        paintDetailSales();
      } catch (err) {
        console.error(err);
        if (!alive || token !== loadToken) return;
        toast("Gagal memuat laporan sales. Cek aturan Firestore / index.", "error", 4500);
        const v = root.querySelector("#dhValid");
        if (v) v.innerHTML = `<div class="dh-valid-title">Validasi data sebelum disimpan</div>
          <div class="dh-v err"><span class="dh-v-ico">✕</span><span>Gagal memuat data. Simpan dinonaktifkan sampai data berhasil dimuat.</span></div>`;
      }
    })();
  }

  function hitungSales() {
    const closing = state.closing || 0;
    const setoran = state.setoran || 0;
    // sales bayar per galon sesuai HPP distribusi, konsumen bayar sesuai harga jual (lunas)
    const hppDistribusi = num(kons() ? cabang?.hpp?.hargaJual : cabang?.hpp?.distribusi);
    const pembayaranProduksi = closing * hppDistribusi;          // yang harus dibayar
    const sisaBayar = kons() ? 0 : pembayaranProduksi - setoran; // plus = masih hutang, minus = lebih bayar
    const prev = state.prevHutang;
    const totalHutang = prev === null || prev === undefined ? null : prev + sisaBayar;
    return { closing, setoran, hppDistribusi, pembayaranProduksi, sisaBayar, totalHutang };
  }

  function validasiSales() {
    const out = [];
    const add = (level, text) => out.push({ level, text });
    const h = hitungSales();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(state.tanggal)) add("err", "Tanggal tidak valid.");
    else add("ok", `Tanggal laporan ${tglIndo(state.tanggal)}.`);

    if (!idCabang) add("err", "Akun admin belum punya idCabang.");

    if (h.closing > 100000) add("err", "Closing terlalu besar, periksa kembali.");
    else if (h.closing === 0) add("warn", "Closing 0 galon.");
    else add("ok", `Closing ${fmt(h.closing)} galon.`);

    if (kons()) {
      if (!h.hppDistribusi) add("warn", "Harga jual belum diatur di kantor cabang (hpp.hargaJual), total bayar dihitung Rp 0.");
    } else {
      if (h.setoran > 1000000000) add("err", "Setoran terlalu besar, periksa kembali.");
      else add("ok", h.setoran === 0 ? "Setoran kosong, disimpan sebagai Rp 0." : `Setoran ${rp(h.setoran)}.`);

      if (!h.hppDistribusi) add("warn", "HPP distribusi belum diatur di kantor cabang, total bayar dihitung Rp 0.");
    }
    if (!kons() && h.sisaBayar < 0) add("info", `Setoran lebih besar ${rp(Math.abs(h.sisaBayar))} dari total bayar hari ini, kelebihannya mengurangi hutang.`);

    if (state.exists) add("info", "Laporan ini sudah pernah disimpan. Menyimpan akan memperbarui dokumen yang ada.");
    return out;
  }

  function renderDetailSales() {
    root.innerHTML = `
      ${detailHeader(sel, state.tanggal)}

      <div class="dh-badge" id="dhBadge"></div>

      <div class="dh-grid">
        <div class="dh-stat wide">
          <span class="dh-stat-label">${kons() ? "Pemasukan Hari Ini" : "Total Bayar"}</span>
          <span class="dh-stat-val" id="dhSBayar"></span>
          <span class="dh-stat-note" id="dhSBayarInfo"></span>
        </div>
        ${kons() ? "" : `
        <div class="dh-stat wide" id="dhSSisaCard">
          <span class="dh-stat-label">Sisa Bayar Hari Ini</span>
          <span class="dh-stat-val" id="dhSSisa"></span>
          <span class="dh-stat-note">total bayar − setoran</span>
        </div>
        <div class="dh-stat">
          <span class="dh-stat-label">Hutang Sebelumnya</span>
          <span class="dh-stat-val" id="dhSPrev"></span>
          <span class="dh-stat-note">dari tanggal sebelumnya</span>
        </div>
        <div class="dh-stat" id="dhSTotalCard">
          <span class="dh-stat-label" id="dhSTotalLabel">Total Hutang</span>
          <span class="dh-stat-val" id="dhSTotal"></span>
          <span class="dh-stat-note">sampai tanggal ini</span>
        </div>`}
      </div>

      <div class="dh-form">
        <h3>Input</h3>
        <label for="dhSClosing">${kons() ? "Closing / galon dibeli konsumen hari ini" : "Closing / pengambilan (galon)"}</label>
        <input id="dhSClosing" type="text" inputmode="numeric" autocomplete="off" placeholder="0" value="${state.closing ? fmt(state.closing) : ""}">
        ${kons() ? "" : `
        <label for="dhSSetoran" style="margin-top:12px">Setoran (Rp)</label>
        <input id="dhSSetoran" type="text" inputmode="numeric" autocomplete="off" placeholder="0" value="${state.setoran ? fmt(state.setoran) : ""}">`}
      </div>

      <div class="dh-valid" id="dhValid"></div>

      <button class="dh-save" id="dhSave" type="button" disabled>Simpan Laporan</button>
    `;

    root.querySelector("#dhBack").addEventListener("click", () => {
      if (history.state && history.state.dh) history.back();
      else showList();
    });
    const t = root.querySelector("#dhTanggal");
    t.addEventListener("change", () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.value)) return;
      showDetail(t.value);
    });

    const bindNum = (id, key) => {
      const inp = root.querySelector(id);
      inp.addEventListener("input", () => {
        dirty = true;
        const raw = digits(inp.value);
        inp.value = raw ? fmt(raw) : "";
        state[key] = num(raw);
        paintDetailSales();
      });
    };
    bindNum("#dhSClosing", "closing");
    if (!kons()) bindNum("#dhSSetoran", "setoran");
    root.querySelector("#dhSave").addEventListener("click", simpanSales);

    paintDetailSales();
  }

  function paintDetailSales() {
    if (!state?.sales || !root.querySelector("#dhSClosing")) return;
    const s = state;
    const known = s.closing !== null && s.closing !== undefined;
    const h = hitungSales();

    setVal("#dhSBayar", known ? 1 : null, rp(h.pembayaranProduksi));
    const namaHarga = kons() ? "harga jual" : "HPP distribusi";
    root.querySelector("#dhSBayarInfo").textContent = h.hppDistribusi
      ? `${fmt(h.closing)} galon × ${rp(h.hppDistribusi)} (${namaHarga})`
      : `${namaHarga[0].toUpperCase() + namaHarga.slice(1)} belum diatur`;

    if (!kons()) {
      setVal("#dhSSisa", known ? 1 : null, rp(h.sisaBayar));
      root.querySelector("#dhSSisaCard").className =
        "dh-stat wide " + (!known ? "" : h.sisaBayar > 0 ? "neg" : h.sisaBayar < 0 ? "pos" : "");

      const prevKnown = s.prevHutang !== null && s.prevHutang !== undefined;
      setVal("#dhSPrev", prevKnown ? 1 : null, rp(s.prevHutang || 0));

      const tot = known && prevKnown ? h.totalHutang : null;
      setVal("#dhSTotal", tot === null ? null : 1, rp(Math.abs(tot || 0)));
      root.querySelector("#dhSTotalLabel").textContent = tot === null ? "Total Hutang" : (tot < 0 ? "Lebih Bayar" : "Total Hutang");
      root.querySelector("#dhSTotalCard").className = "dh-stat " + (tot === null ? "" : tot > 0 ? "neg" : tot < 0 ? "pos" : "");
    }

    const badge = root.querySelector("#dhBadge");
    if (s.exists === null || s.exists === undefined) {
      badge.className = "dh-badge skel"; badge.textContent = "";
    } else if (s.exists) {
      const ms = s.savedAtMs;
      const waktu = ms ? " · " + new Date(ms).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
      badge.className = "dh-badge saved";
      badge.textContent = "✓ Sudah pernah disimpan" + waktu;
    } else {
      badge.className = "dh-badge new";
      badge.textContent = "Belum disimpan";
    }

    const valid = root.querySelector("#dhValid");
    const btn = root.querySelector("#dhSave");
    if (s.ready) {
      const v = validasiSales();
      valid.innerHTML = `
        <div class="dh-valid-title">Validasi data sebelum disimpan</div>
        ${v.map((x) => `<div class="dh-v ${x.level}"><span class="dh-v-ico">${{ ok: "✓", warn: "!", err: "✕", info: "i" }[x.level]}</span><span>${esc(x.text)}</span></div>`).join("")}`;
      btn.disabled = false;
    } else {
      valid.innerHTML = `
        <div class="dh-valid-title">Validasi data sebelum disimpan</div>
        <div class="skel" style="height:14px;width:80%"></div>
        <div class="skel" style="height:14px;width:65%"></div>`;
      btn.disabled = true;
    }
    btn.textContent = s.exists ? "Perbarui Laporan" : "Simpan Laporan";
  }

  async function simpanSales() {
    if (!state?.ready || !state.sales) return;
    const btn = root.querySelector("#dhSave");
    const errs = validasiSales().filter((x) => x.level === "err");
    if (errs.length) {
      await alertBox({ title: "Data belum valid", text: errs.map((e) => "• " + e.text).join("\n"), type: "error" });
      return;
    }

    const u = sel, s = state;
    const h = hitungSales();
    const payload = {
      kurirUid: u.id,
      kurirNama: namaUser(u),
      kurirRole: u.role,
      adminUid: admin.uid,
      idCabang,
      tanggal: s.tanggal,
      closing: h.closing,
      pembayaranProduksi: h.pembayaranProduksi,   // konsumen: closing x harga jual
      updatedAt: serverTimestamp()
    };
    if (!kons()) { payload.setoran = h.setoran; payload.sisaBayar = h.sisaBayar; }
    if (!s.exists) payload.createdAt = serverTimestamp();

    btn.disabled = true;
    const label = btn.textContent;
    btn.innerHTML = `<span class="spinner"></span>`;

    try {
      const batch = writeBatch(db);
      batch.set(adminRef(s.tanggal), {
        tanggal: s.tanggal,
        adminUid: admin.uid,
        idCabang,
        updatedAt: serverTimestamp(),
        [u.id]: payload
      }, { merge: true });
      batch.set(mirrorRef(u.id, s.tanggal), payload, { merge: true });
      await batch.commit();
      if (!alive) return;

      state = { ...s, exists: true, savedAtMs: Date.now() };
      cacheSet(`sdet:${u.id}:${s.tanggal}`, {
        closing: h.closing, setoran: h.setoran, prevHutang: s.prevHutang,
        exists: true, savedAtMs: state.savedAtMs
      });
      toast(s.exists ? "Laporan diperbarui." : "Laporan tersimpan.", "success");
      paintDetailSales();
    } catch (err) {
      console.error(err);
      if (!alive) return;
      btn.disabled = false;
      btn.textContent = label;
      toast(err?.code === "permission-denied"
        ? "Ditolak aturan Firestore. Pastikan rules sudah diperbarui."
        : "Gagal menyimpan laporan.", "error", 4500);
    }
  }

  /* ===== SIMPAN ===== */
  async function simpan() {
    if (!state?.ready) return;
    const btn = root.querySelector("#dhSave");
    const inp = root.querySelector("#dhKasbon");
    const kasbonVal = num(digits(inp.value));
    const v = validasi(kasbonVal);
    const errs = v.filter((x) => x.level === "err");
    if (errs.length) {
      await alertBox({
        title: "Data belum valid",
        text: errs.map((e) => "• " + e.text).join("\n"),
        type: "error"
      });
      return;
    }

    const u = sel, s = state;
    const h = hitung(kasbonVal);

    const payload = {
      kurirUid: u.id,
      kurirNama: namaUser(u),
      kurirRole: u.role,
      adminUid: admin.uid,
      idCabang,
      tanggal: s.tanggal,
      closing: s.closing,
      pelangganRepeat: s.repeat,
      omset: s.omset,
      pembayaranProduksi: h.pembayaranProduksi,
      kasDistribusi: h.kasDistribusi,
      upahKurir: h.upahKurir,
      marginDistribusi: h.marginDistribusi,
      hutangSaldo: s.hutangSaldo,
      bonus: h.bonus,
      potongan: h.potongan,
      kasbon: h.kasbon,
      updatedAt: serverTimestamp()
    };
    if (!s.exists) payload.createdAt = serverTimestamp();

    btn.disabled = true;
    const label = btn.textContent;
    btn.innerHTML = `<span class="spinner"></span>`;   // spinner kecil hanya saat menyimpan

    try {
      const batch = writeBatch(db);
      // users/{admin}/laporanAdmin/{tanggal} -> field per uid (merge, uid lain tidak tertimpa)
      batch.set(adminRef(s.tanggal), {
        tanggal: s.tanggal,
        adminUid: admin.uid,
        idCabang,
        updatedAt: serverTimestamp(),
        [u.id]: payload
      }, { merge: true });
      batch.set(mirrorRef(u.id, s.tanggal), payload, { merge: true });  // users/{kurir}/laporan
      await batch.commit();
      if (!alive) return;

      state = { ...s, exists: true, kasbon: kasbonVal, savedAtMs: Date.now() };
      cacheSet(`det:${u.id}:${s.tanggal}`, {
        closing: s.closing, repeat: s.repeat, omset: s.omset, hutangSaldo: s.hutangSaldo,
        repeatList: s.repeatList,
        exists: true, kasbon: kasbonVal, savedAtMs: state.savedAtMs
      });
      toast(s.exists ? "Laporan diperbarui." : "Laporan tersimpan.", "success");
      paintDetail();
    } catch (err) {
      console.error(err);
      if (!alive) return;
      btn.disabled = false;
      btn.textContent = label;
      toast(err?.code === "permission-denied"
        ? "Ditolak aturan Firestore. Pastikan rules sudah diperbarui."
        : "Gagal menyimpan laporan.", "error", 4500);
    }
  }

  // Tombol back (Android / browser): detail -> daftar, tanpa keluar halaman
  const onPop = (e) => {
    if (!alive) return;
    if (modalEl) { modalEl.remove(); modalEl = null; return; }   // back menutup modal saja
    const id = e.state && e.state.dh;
    if (id) {
      const u = users.find((x) => x.id === id);
      if (u) { sel = u; showDetail(state?.tanggal || todayStr()); return; }
    }
    if (sel) showList();
  };
  window.addEventListener("popstate", onPop);

  // Bersihkan sisa state history dari kunjungan sebelumnya
  if (history.state && history.state.dh) history.replaceState(null, "");

  showList();

  return () => {
    alive = false;
    if (modalEl) { modalEl.remove(); modalEl = null; }
    window.removeEventListener("popstate", onPop);
  };
}
