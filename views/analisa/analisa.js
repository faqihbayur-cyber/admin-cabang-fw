// analisa.js — view Analisa: seberapa sering tiap customer repeat (dari input Data Harian)
import {
  collection, collectionGroup, query, where, getDocs
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { toast } from "../../js/ui.js";
import { esc, fmt, createIdb } from "../../js/lib.js";

export const css = new URL("./analisa.css", import.meta.url).href;

/* ---------- Konstanta ---------- */
const PERIODE = [7, 14, 30];   // pilihan periode (hari)
const AMBIL_HARI = 30;         // data ditarik sekali sebanyak ini, periode lebih pendek difilter lokal
const BATAS_AKTIF = 7;         // rata-rata repeat <= 7 hari sekali = aktif, di atas itu = jarang
const PAGE = 40;
const OVERLAP_HARI = 2;                    // tarik ulang 2 hari terakhir tiap refresh (jaga-jaga entri hari yang sama ditimpa)
const FULL_TTL = 7 * 24 * 3600 * 1000;     // tiap 7 hari tarik penuh 30 hari lagi (tangkap data yang dihapus)
const CUST_TTL = 30 * 60 * 1000;           // daftar customer dipakai ulang dari cache 30 menit
const CUST_TTL_MANUAL = 60 * 1000;         // kalau tekan "Muat ulang", customer ditarik ulang jika cache > 1 menit
const ROLES = ["kurir", "sales"];
const idb = createIdb("fw-analisa");

/* ---------- Helper ---------- */
const p2 = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const angka = (v) => (Math.round(v * 10) / 10).toLocaleString("id-ID");
const namaUser = (u) => u.nama || u.email || u.id;

// rentang `hari` hari terakhir, termasuk hari ini
function rentang(hari) {
  const s = new Date();
  s.setDate(s.getDate() - (hari - 1));
  return { dari: ymd(s), sampai: ymd(new Date()) };
}

// tanggal "YYYY-MM-DD" dikurangi n hari
function mundur(s, n) {
  const [y, m, d] = String(s).split("-").map(Number);
  return ymd(new Date(y, m - 1, d - n));
}

function tglPendek(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  if (!y || !m || !d) return s;
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

/* ---------- Mount ---------- */
export function mount(el, ctx) {
  const { db, profile } = ctx;
  const idCabang = profile?.idCabang ? String(profile.idCabang) : "";
  const cacheKey = `an5:${idCabang}`;

  let alive = true;
  let data = null;               // { custs, tgl, dari, sampai }
  let hari = 30;
  let kat = "all";               // all | aktif | jarang | nol
  let users = [];
  let owner = "all";
  let cari = "";
  let shown = PAGE;
  let rows = [];
  let hitung = { aktif: 0, jarang: 0, nol: 0 };
  let token = 0;
  let loading = false;
  let searchTimer = 0;

  el.innerHTML = `
    <section class="v-an">
      <div class="an-chips" id="anPeriode">
        ${PERIODE.map((h) => `<button type="button" class="an-chip${h === hari ? " on" : ""}" data-h="${h}">${h} hari</button>`).join("")}
      </div>
      <div class="an-chips an-owner" id="anOwner"></div>
      <div class="an-meta">
        <span class="an-range" id="anRange"></span>
        <button type="button" class="an-refresh" id="anRefresh">Muat ulang</button>
      </div>
      <div class="an-kpi" id="anKpi"></div>
      <div class="an-note" id="anAvg"></div>
      <div class="an-search">
        <input id="anCari" type="text" autocomplete="off" placeholder="Cari nama customer">
      </div>
      <div class="an-list" id="anList"></div>
    </section>`;

  const $ = (id) => el.querySelector(id);
  const listEl = $("#anList");
  const kpiEl = $("#anKpi");
  const rangeEl = $("#anRange");
  const avgEl = $("#anAvg");
  const refreshEl = $("#anRefresh");
  const ownerEl = $("#anOwner");

  /* ===== Data ===== */
  /* ----- Firestore REST dengan field mask (select): foto base64 TIDAK ikut terunduh ----- */
  const fatal = (e) => e?.code === "permission-denied" || e?.code === "failed-precondition";

  async function rest(structuredQuery) {
    const user = getAuth(db.app).currentUser;
    if (!user) throw Object.assign(new Error("belum login"), { code: "unauthenticated" });
    const token = await user.getIdToken();
    const proj = db.app.options.projectId;
    const dbId = db._databaseId?.database || "(default)";
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${proj}/databases/${encodeURIComponent(dbId)}/documents:runQuery`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ structuredQuery })
      }
    );
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = (Array.isArray(body) ? body[0]?.error : body?.error) || {};
      const status = String(err.status || "").toLowerCase().replace(/_/g, "-");
      throw Object.assign(new Error(err.message || `HTTP ${res.status}`), { code: status || "rest-error" });
    }
    return (body || []).filter((r) => r.document).map((r) => r.document);
  }

  const eq = (f, v) => ({ fieldFilter: { field: { fieldPath: f }, op: "EQUAL", value: { stringValue: v } } });
  const cmp = (f, op, v) => ({ fieldFilter: { field: { fieldPath: f }, op, value: { stringValue: v } } });
  const sel = (...f) => ({ fields: f.map((fieldPath) => ({ fieldPath })) });

  async function tarikCustomers() {
    try {
      const docs = await rest({
        from: [{ collectionId: "customers" }],
        where: eq("idCabang", idCabang),
        select: sel("namaPelanggan", "status", "pemilik")
      });
      return docs.map((d) => {
        const f = d.fields || {};
        return {
          id: d.name.split("/").pop(),
          nama: f.namaPelanggan?.stringValue || "",
          status: f.status?.booleanValue !== false,
          pemilik: f.pemilik?.stringValue || ""
        };
      });
    } catch (e) {
      if (fatal(e)) throw e;
      console.warn("REST customers gagal, fallback ke SDK (lebih berat):", e);
      const cs = await getDocs(query(collection(db, "customers"), where("idCabang", "==", idCabang)));
      return cs.docs.map((d) => {
        const x = d.data();
        return { id: d.id, nama: x.namaPelanggan || "", status: x.status !== false, pemilik: x.pemilik || "" };
      });
    }
  }

  // hasil: [{ custId, tanggal }]
  async function tarikHarian(dariFetch, sampai) {
    try {
      const docs = await rest({
        from: [{ collectionId: "dataHarian", allDescendants: true }],
        where: { compositeFilter: { op: "AND", filters: [
          eq("idCabang", idCabang),
          cmp("tanggal", "GREATER_THAN_OR_EQUAL", dariFetch),
          cmp("tanggal", "LESS_THAN_OR_EQUAL", sampai)
        ] } },
        select: sel("tanggal")
      });
      return docs.map((d) => {
        const parts = d.name.split("/");   // .../customers/{custId}/dataHarian/{entryId}
        return { custId: parts[parts.length - 3], tanggal: d.fields?.tanggal?.stringValue || "" };
      });
    } catch (e) {
      if (fatal(e)) throw e;
      console.warn("REST dataHarian gagal, fallback ke SDK (lebih berat):", e);
      const hs = await getDocs(query(
        collectionGroup(db, "dataHarian"),
        where("idCabang", "==", idCabang),
        where("tanggal", ">=", dariFetch),
        where("tanggal", "<=", sampai)
      ));
      return hs.docs.map((d) => ({ custId: d.ref.parent.parent?.id, tanggal: String(d.data().tanggal || "") }));
    }
  }

  // prev = data cache sebelumnya (kalau ada). Tanpa prev = tarik penuh 30 hari.
  async function ambil(prev, manual) {
    const now = Date.now();
    const { dari: dari30, sampai } = rentang(AMBIL_HARI);

    const bisaInkremental = !!(prev && prev.tgl && prev.fullAt && (now - prev.fullAt) < FULL_TTL && prev.dari && prev.dari <= dari30);
    const dariFetch = bisaInkremental
      ? (mundur(prev.sampai, OVERLAP_HARI) > dari30 ? mundur(prev.sampai, OVERLAP_HARI) : dari30)
      : dari30;

    const pakaiCacheCust = !!(prev && prev.custs && prev.custsAt && (now - prev.custsAt) < (manual ? CUST_TTL_MANUAL : CUST_TTL));

    const [custsBaru, harian] = await Promise.all([
      pakaiCacheCust ? null : tarikCustomers(),
      tarikHarian(dariFetch, sampai)
    ]);
    const custs = pakaiCacheCust ? prev.custs : custsBaru;

    // tanggal lama dari cache (sebelum dariFetch), tanggal baru dari server
    const tgl = {};
    if (bisaInkremental) {
      Object.keys(prev.tgl).forEach((id) => {
        const keep = prev.tgl[id].filter((t) => t >= dari30 && t < dariFetch);
        if (keep.length) tgl[id] = new Set(keep);
      });
    }
    harian.forEach(({ custId, tanggal }) => {
      if (!custId || !tanggal) return;
      (tgl[custId] ||= new Set()).add(tanggal);
    });
    Object.keys(tgl).forEach((id) => { tgl[id] = [...tgl[id]].sort(); });

    return {
      custs, tgl, dari: dari30, sampai,
      custsAt: pakaiCacheCust ? prev.custsAt : now,
      fullAt: bisaInkremental ? prev.fullAt : now
    };
  }

  function hitungRows() {
    if (!data) { rows = []; return; }
    const { dari } = rentang(hari);
    rows = data.custs.filter((c) => c.status && (owner === "all" || c.pemilik === owner)).map((c) => {
      const ds = (data.tgl[c.id] || []).filter((t) => t >= dari);
      const n = ds.length;
      const interval = n ? hari / n : 0;
      const k = !n ? "nol" : interval <= BATAS_AKTIF ? "aktif" : "jarang";
      return { id: c.id, nama: c.nama, ds, n, interval, k };
    });
    rows.sort((a, b) => b.n - a.n || a.nama.localeCompare(b.nama, "id"));
    hitung = { aktif: 0, jarang: 0, nol: 0 };
    rows.forEach((r) => { hitung[r.k]++; });
  }

  /* ===== Tampilan ===== */
  function paintMeta() {
    const { dari, sampai } = rentang(hari);
    rangeEl.textContent = `${tglPendek(dari)} – ${tglPendek(sampai)}`;
    refreshEl.disabled = loading;
    refreshEl.textContent = loading ? "Memuat…" : "Muat ulang";
  }

  function paintKpi() {
    const card = (k, num, lbl, sub) => `
      <button type="button" class="an-kpi-card ${k}${kat === k ? " on" : ""}" data-k="${k}">
        <span class="an-kpi-num${data ? "" : " skel"}">${data ? fmt(num) : ""}</span>
        <span class="an-kpi-lbl">${lbl}</span>
        <span class="an-kpi-sub">${sub}</span>
      </button>`;
    kpiEl.innerHTML =
      card("all", rows.length, "Semua", "customer berstatus aktif") +
      card("aktif", hitung.aktif, "Aktif", `tiap ≤ ${BATAS_AKTIF} hari sekali`) +
      card("jarang", hitung.jarang, "Jarang", `tiap > ${BATAS_AKTIF} hari sekali`) +
      card("nol", hitung.nol, "Tidak pernah", `0× dalam ${hari} hari`);

    const repeaters = rows.filter((r) => r.n > 0);
    if (!data || !repeaters.length) { avgEl.textContent = ""; return; }
    const totalN = repeaters.reduce((s, r) => s + r.n, 0);
    const rata = totalN / repeaters.length;
    avgEl.textContent = `Customer yang repeat: rata-rata ${angka(rata)}× dalam ${hari} hari (sekitar tiap ${angka(hari / rata)} hari sekali).`;
  }

  function subText(r) {
    if (!r.n) return `Tidak ada repeat dalam ${hari} hari`;
    const perMinggu = `${angka(r.n / (hari / 7))}× / minggu`;
    if (r.n === 1) return `1× dalam ${hari} hari · ${perMinggu}`;
    return `Tiap ${angka(r.interval)} hari sekali · ${perMinggu}`;
  }

  function itemHtml(r) {
    const detail = r.n
      ? `<div class="an-dates">${r.ds.map((t) => `<span class="an-date">${esc(tglPendek(t))}</span>`).join("")}</div>`
      : `<div class="an-dates-empty">Belum ada input Data Harian untuk customer ini selama ${hari} hari terakhir.</div>`;
    return `
      <div class="an-item" data-id="${esc(r.id)}">
        <button class="an-item-main" type="button" data-act="toggle">
          <span class="an-avatar ${r.k}">${esc((r.nama.trim().charAt(0) || "?").toUpperCase())}</span>
          <span class="an-item-text">
            <span class="an-item-name">${esc(r.nama || "(tanpa nama)")}</span>
            <span class="an-item-sub">${esc(subText(r))}</span>
          </span>
          <span class="an-badge ${r.k}">${fmt(r.n)}×</span>
        </button>
        <div class="an-detail">${detail}</div>
      </div>`;
  }

  function paintList() {
    if (!data) {
      listEl.innerHTML = Array.from({ length: 6 }, () => `
        <div class="an-item skel-row">
          <span class="an-avatar skel"></span>
          <span class="an-item-text">
            <span class="skel an-skel-name"></span>
            <span class="skel an-skel-sub"></span>
          </span>
        </div>`).join("");
      return;
    }
    const q = cari.trim().toLowerCase();
    const list = rows.filter((r) =>
      (kat === "all" || r.k === kat) && (!q || r.nama.toLowerCase().includes(q))
    );
    if (!list.length) {
      listEl.innerHTML = `<div class="an-empty">${q ? "Tidak ada customer yang cocok." : "Tidak ada customer di kategori ini."}</div>`;
      return;
    }
    listEl.innerHTML =
      list.slice(0, shown).map(itemHtml).join("") +
      (list.length > shown
        ? `<button class="an-more" type="button" data-act="more">Tampilkan lagi (${fmt(list.length - shown)})</button>`
        : "");
  }

  function render() {
    hitungRows();
    paintMeta();
    paintKpi();
    paintList();
  }

  function paintOwner() {
    ownerEl.innerHTML =
      `<button type="button" class="an-chip${owner === "all" ? " on" : ""}" data-o="all">Semua</button>` +
      users.map((u) => `<button type="button" class="an-chip${owner === u.id ? " on" : ""}" data-o="${esc(u.id)}">${esc(namaUser(u))}</button>`).join("");
  }

  async function loadUsers() {
    if (!idCabang) return;
    try {
      const snap = await getDocs(query(
        collection(db, "users"), where("idCabang", "==", idCabang), where("role", "in", ROLES)
      ));
      if (!alive) return;
      users = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => namaUser(a).localeCompare(namaUser(b), "id"));
      paintOwner();
    } catch (err) {
      console.error(err);
      toast("Gagal memuat daftar kurir/sales.", "error");
    }
  }

  /* ===== Muat data ===== */
  async function muat(manual = false) {
    if (!idCabang) {
      listEl.innerHTML = `<div class="an-empty">Akun ini belum punya idCabang.</div>`;
      return;
    }
    const t = ++token;
    loading = true;
    paintMeta();

    // tampil instan dari cache (kalau ada), lalu disegarkan dari server
    if (!data) {
      try {
        const c = await idb.get(cacheKey);
        if (c && alive && t === token && !data) { data = c; render(); }
      } catch { /* abaikan */ }
    }

    try {
      const fresh = await ambil(data, manual);
      if (!alive || t !== token) return;
      data = fresh;
      idb.set(cacheKey, fresh);
    } catch (err) {
      console.error(err);
      if (!alive || t !== token) return;
      toast(
        err?.code === "failed-precondition" ? "Index Firestore belum dibuat. Cek link index di console." :
        err?.code === "permission-denied" ? "Ditolak aturan Firestore. Pastikan rules sudah diperbarui." :
        "Gagal memuat data analisa.",
        "error", 4500
      );
      if (!data) listEl.innerHTML = `<div class="an-empty">Gagal memuat data. Coba muat ulang.</div>`;
    } finally {
      if (alive && t === token) { loading = false; if (data) render(); else paintMeta(); }
    }
  }

  /* ===== Event ===== */
  $("#anPeriode").addEventListener("click", (e) => {
    const b = e.target.closest(".an-chip");
    if (!b || Number(b.dataset.h) === hari) return;
    hari = Number(b.dataset.h);
    shown = PAGE;
    el.querySelectorAll(".an-chip").forEach((x) => x.classList.toggle("on", x === b));
    render();
  });

  ownerEl.addEventListener("click", (e) => {
    const b = e.target.closest(".an-chip");
    if (!b || b.dataset.o === owner) return;
    owner = b.dataset.o;
    shown = PAGE;
    paintOwner();
    render();
  });

  kpiEl.addEventListener("click", (e) => {
    const b = e.target.closest(".an-kpi-card");
    if (!b || !data) return;
    kat = b.dataset.k;
    shown = PAGE;
    paintKpi();
    paintList();
  });

  $("#anCari").addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      cari = e.target.value;
      shown = PAGE;
      paintList();
    }, 200);
  });

  refreshEl.addEventListener("click", () => { if (!loading) muat(true); });

  listEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    if (btn.dataset.act === "more") {
      const q = cari.trim().toLowerCase();
      const list = rows.filter((r) =>
        (kat === "all" || r.k === kat) && (!q || r.nama.toLowerCase().includes(q))
      );
      const from = shown;
      shown += PAGE;
      btn.remove();
      listEl.insertAdjacentHTML("beforeend",
        list.slice(from, shown).map(itemHtml).join("") +
        (list.length > shown
          ? `<button class="an-more" type="button" data-act="more">Tampilkan lagi (${fmt(list.length - shown)})</button>`
          : ""));
      return;
    }
    if (btn.dataset.act === "toggle") btn.closest(".an-item").classList.toggle("open");
  });

  paintMeta();
  paintKpi();
  paintList();
  paintOwner();
  loadUsers();
  muat();

  return () => {
    alive = false;
    clearTimeout(searchTimer);
  };
}
