// kantor.js — view Kantor AI: gambar gedung + close-up tiap lantai, karakter bergerak sesuai tugas konten ASLI dari bot WA
// Data: konten_tugas dan konten_log dibaca langsung. Semua aksi (buat, setujui, koreksi, batal) lewat Cloud Function kontenWeb.
// Karakter hanya "bekerja" kalau memang ada tugas di tahap itu. Kalau tidak ada tugas, mereka santai.
import {
  collection, query, orderBy, limit, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";

export const css = new URL("./kantor.css", import.meta.url).href;

const MACET_MS = 10 * 60 * 1000;      // tugas "bekerja" lebih dari 10 menit tanpa perubahan = dianggap macet
const GAGAL_MS = 60 * 60 * 1000;      // tugas gagal ditampilkan selama 1 jam
const PARTY_MS = 60 * 1000;           // perayaan setelah tayang selama 1 menit

/* ---------- Helper ---------- */
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}
function relatif(ms) {
  if (!ms) return "-";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}

/* ---------- Logika data (murni, bisa diuji) ---------- */
const ROLES = ["direktur", "penjadwal", "editor", "cyber", "penulis", "desainer", "sosmed", "ob"];
const PRI = { idle: 0, wait: 1, party: 2, work: 3, alert: 4 };

// Tahap sebuah tugas. Tugas lama (sebelum field "tahap" ada) diturunkan dari status.
export function tahapDari(t) {
  switch (t.status) {
    case "gagal": return "gagal";
    case "menunggu_approval": return "menunggu";
    case "tayang": return "selesai";
    case "dibatalkan": return "selesai";
    case "disetujui": return t.tahap || "selesai";
    case "memproses": return t.tahap || "menulis";
    case "dikerjakan": return t.tahap || "menerima";
    default: return t.tahap || "menerima";
  }
}

// Peta peran -> { mode: idle|work|wait|alert|party, teks }
export function hitungPeran(tugas, now, opsi) {
  const out = {};
  ROLES.forEach((id) => { out[id] = { mode: "idle", teks: "" }; });
  const set = (id, mode, teks) => {
    if (PRI[mode] > PRI[out[id].mode]) out[id] = { ...out[id], mode, teks };
  };
  const online = !(opsi && opsi.online === false);
  let menunggu = 0, aktif = 0, gagalN = 0, macetN = 0;
  let noMenunggu = "";

  for (const t of tugas) {
    const tahap = tahapDari(t);
    const umur = now - (t.ms || 0);
    const no = "#" + t.id;

    if (tahap === "menunggu") {
      menunggu++; noMenunggu = no;
      if (Array.isArray(t.peringatan) && t.peringatan.length) set("editor", "work", `Cek kata sensitif ${no}`);
      if (t.fbError) set("cyber", "alert", `Facebook menolak ${no}`);
      continue;
    }
    if (tahap === "gagal") {
      if (umur < GAGAL_MS) { gagalN++; set("direktur", "alert", `Tugas ${no} gagal`); set("cyber", "alert", `Tugas ${no} gagal, cek log`); }
      continue;
    }
    if (tahap === "selesai") {
      if (t.status === "tayang" && umur < PARTY_MS) set("sosmed", "party", `Tayang! ${no}`);
      continue;
    }

    let peran = null, teks = "";
    if (tahap === "menerima") {
      peran = t.sumber === "kalender" ? "penjadwal" : "direktur";
      teks = (t.sumber === "kalender" ? "Menyiapkan tugas harian " : "Menerima perintah ") + no;
    } else if (tahap === "menulis") { peran = "penulis"; teks = "Menulis caption " + no; }
    else if (tahap === "mendesain") { peran = "desainer"; teks = "Membuat gambar " + no; }
    else if (tahap === "memposting") { peran = "sosmed"; teks = "Memposting ke fanspage " + no; }
    if (!peran) continue;
    aktif++;

    if (umur > MACET_MS) { macetN++; set(peran, "alert", `Tugas ${no} macet?`); set("cyber", "alert", `Tugas ${no} macet?`); }
    else set(peran, "work", teks);
  }

  if (menunggu > 0) {
    set("direktur", "wait", menunggu === 1
      ? `Menunggu persetujuanmu ${noMenunggu}`
      : `Menunggu persetujuanmu (${menunggu} tugas)`);
  }
  if (!online) set("cyber", "alert", "Koneksi ke bot terputus");
  out.cyber.info = { aktif, gagal: gagalN, macet: macetN, online };
  return out;
}

const LABEL_TAHAP = {
  menerima: "Diterima", menulis: "Menulis caption", mendesain: "Membuat gambar",
  menunggu: "Menunggu persetujuan", memposting: "Memposting"
};
function labelStatus(t) {
  if (t.status === "tayang") return "Tayang di fanspage";
  if (t.status === "dibatalkan") return "Dibatalkan";
  if (t.status === "gagal") return "Gagal";
  if (t.status === "disetujui" && tahapDari(t) === "selesai") return "Disetujui";
  return LABEL_TAHAP[tahapDari(t)] || t.status || "-";
}
const LABEL_JENIS = { gambar: "Gambar", caption: "Teks", video: "Video" };

export const _test = { tahapDari, hitungPeran, jadwalDari, tentukan, rencanaJalan };

/* ---------- Jadwal harian (WIB) ---------- */
// Jam sholat sengaja dibuat perkiraan (bukan jadwal resmi). Ubah angka di sini kalau mau.
export const JADWAL = {
  subuh: 4 * 60 + 10, zuhur: 11 * 60 + 55, ashar: 15 * 60 + 30, magrib: 18 * 60 + 10,
  jamaah: 5,                              // menit per sholat berjamaah
  istirahatZuhur: 50, istirahatAshar: 20, // menit, dihitung dari awal sholat
  kerjaMulai: 7 * 60, kerjaSelesai: 17 * 60,
  tidurMulai: 21 * 60, tidurSelesai: 4 * 60
};
export function waktuWIB(ms) {
  const d = new Date(ms + 7 * 3600 * 1000);
  return { menit: d.getUTCHours() * 60 + d.getUTCMinutes(), hari: d.getUTCDay() };
}
export function jadwalDari(ms) {
  const { menit: m, hari } = waktuWIB(ms);
  const J = JADWAL, libur = hari === 0;
  const dlm = (a, n) => m >= a && m < a + n;
  const mk = (fase, label, jamaah) => ({ fase, label, jamaah: !!jamaah, libur, menit: m });
  if (dlm(J.subuh, J.jamaah)) return mk("sholat", "Sholat Subuh berjamaah", true);
  if (dlm(J.zuhur, J.jamaah)) return mk("sholat", "Sholat Zuhur berjamaah", true);
  if (dlm(J.ashar, J.jamaah)) return mk("sholat", "Sholat Ashar berjamaah", true);
  if (dlm(J.magrib, J.jamaah)) return mk("sholat", "Sholat Magrib berjamaah", true);
  if (m >= J.tidurMulai || m < J.tidurSelesai) return mk("tidur", "Waktu tidur");
  if (dlm(J.zuhur, J.istirahatZuhur)) return mk("istirahat", "Istirahat Zuhur");
  if (dlm(J.ashar, J.istirahatAshar)) return mk("istirahat", "Istirahat Ashar");
  if (libur) return mk("libur", "Hari libur");
  if (m >= J.kerjaMulai && m < J.kerjaSelesai) return mk("kerja", "Jam kerja");
  return mk("bebas", "Waktu santai");
}

/* ---------- Peta gambar ---------- */
// Semua titik = pecahan lebar/tinggi gambar close-up (0..1). c = kotak isi gambar, m = kotak baris itu di gambar gedung.
const ASET = new URL("./", import.meta.url).href;   // semua gambar (kt_*.webp) ditaruh satu folder dengan kantor.js
const REF_H = 270;                       // tinggi sprite berdiri (px asli) sebagai acuan skala
const URUT = ["f4", "f3", "f3k", "f2", "f2k", "f1", "taman"];   // atas -> bawah
const GEDUNG = { img: "kt_gedung.webp", w: 1024, h: 1536 };

const SC = {
  f4:    { nama: "Lantai 4 · Direktur", img: "kt_f4.webp", ar: 1672 / 941, c: [.01, .12, .99, .92], m: [.03, .07, .93, .21], ph: .21, wy: .74, sl: [.15, .76] },
  f3:    { nama: "Lantai 3 · Penjadwal, Editor QC, Cyber Security", img: "kt_f3.webp", ar: 1672 / 941, c: [.01, .14, .99, .90], m: [.03, .205, .93, .33], ph: .21, wy: .52, sl: [.10, .56] },
  f3k:   { nama: "Lantai 3 · Kamar 1-3", img: "kt_f3k.webp", ar: 1774 / 887, c: [.01, .15, .99, .92], m: [.03, .325, .93, .455], ph: .215, wy: .58, sl: [.09, .60] },
  f2:    { nama: "Lantai 2 · Penulis, Desainer, Admin Sosmed", img: "kt_f2.webp", ar: 1774 / 887, c: [.01, .14, .99, .92], m: [.03, .44, .93, .555], ph: .215, wy: .63, sl: [.10, .63] },
  f2k:   { nama: "Lantai 2 · Kamar 1-3", img: "kt_f2k.webp", ar: 1774 / 887, c: [.01, .15, .99, .92], m: [.03, .55, .93, .66], ph: .215, wy: .64, sl: [.09, .64] },
  f1:    { nama: "Lantai 1 · Mushola, Kafe, Lobi, Office Boy", img: "kt_f1.webp", ar: 1774 / 887, c: [.01, .09, .99, .80], m: [.03, .655, .93, .785], ph: .215, wy: .56, sl: [.09, .50], bawah: [.5, .60], arrNaik: [.5, .60] },
  taman: { nama: "Taman Famili", img: "kt_taman.webp", ar: 1774 / 887, c: [.01, .17, .99, .85], m: [.03, .77, .95, .98], ph: .21, wy: .72, atas: [.5, .74], arrTurun: [.5, .74] }
};

// tempat tiap peran
const TEMPAT = {
  direktur:  { kursi: ["f4", .36, .53],  kasur: ["f4", .78, .61],  kamar: ["f4", .70, .68] },
  penjadwal: { kursi: ["f3", .231, .43], kasur: ["f3k", .258, .47], kamar: ["f3k", .20, .58] },
  editor:    { kursi: ["f3", .462, .44], kasur: ["f3k", .492, .49], kamar: ["f3k", .47, .60] },
  cyber:     { kursi: ["f3", .719, .48], kasur: ["f3k", .75, .52],  kamar: ["f3k", .72, .62] },
  penulis:   { kursi: ["f2", .254, .49], kasur: ["f2k", .258, .54], kamar: ["f2k", .22, .64] },
  desainer:  { kursi: ["f2", .50, .54],  kasur: ["f2k", .50, .59],  kamar: ["f2k", .50, .66] },
  sosmed:    { kursi: ["f2", .74, .55],  kasur: ["f2k", .76, .61],  kamar: ["f2k", .75, .67] },
  ob:        { kursi: ["f1", .79, .44],  kasur: ["f1", .60, .46],  kamar: ["f1", .60, .54] }
};
// barisan sholat di mushola (lantai 1): imam di depan
const SHOLAT = {
  direktur: [.27, .40], penjadwal: [.23, .44], editor: [.27, .44], cyber: [.31, .44],
  ob: [.27, .48], penulis: [.245, .515], desainer: [.285, .515], sosmed: [.325, .515]
};
const NAMA = { direktur: "Direktur", penjadwal: "Penjadwal", editor: "Editor QC", cyber: "Cyber", penulis: "Penulis", desainer: "Desainer", sosmed: "Sosmed", ob: "Office Boy" };
// sprite yang ada (sisanya memakai pose berdiri)
const SPRITE = {
  direktur: ["stand", "walk", "phone"], penjadwal: ["stand", "walk", "sit"], editor: ["stand", "walk"],
  cyber: ["sit", "pray"], penulis: ["stand"], desainer: ["stand"], sosmed: ["stand"], ob: ["stand"]
};
function spriteUntuk(id, pose) {
  const ada = SPRITE[id];
  let nama = "stand";
  if (pose === "jalan" && ada.includes("walk")) nama = "walk";
  else if (pose === "sholat" && ada.includes("pray")) nama = "pray";
  else if (pose === "telepon" && ada.includes("phone")) nama = "phone";
  else if (!ada.includes("stand")) nama = ada[0];
  return `kt_sp_${id}_${nama}.webp`;
}

// tempat santai (di luar jam kerja / istirahat)
function tempatBebas(id, jd, rnd) {
  const T = TEMPAT[id];
  const j = (v, s) => v + (rnd() - .5) * (s || .03);
  const p = (scene, x, y, pose, teks) => ({ scene, x: j(x), y: j(y, .02), pose, teks });
  if (id === "ob") {
    const o = [
      () => p("f1", .40, .38, "berdiri", "Melayani kafe"),
      () => p("f1", .70, .44, "berdiri", "Mengisi air galon"),
      () => p("f3", .50 + (rnd() - .5) * .3, .50, "berdiri", "Bersih-bersih"),
      () => p("f2", .50 + (rnd() - .5) * .3, .62, "berdiri", "Bersih-bersih"),
      () => p("f4", .55, .68, "berdiri", "Bersih-bersih ruang tamu"),
      () => p("f1", .55, .56, "berdiri", "Mengepel lobi"),
      () => p("taman", .35, .70, "berdiri", "Menyiram tanaman")
    ];
    return o[Math.floor(rnd() * o.length)]();
  }
  const pilihan = [
    ["rapat", () => { const r = [[.30, .58], [.40, .50], [.50, .50], [.60, .50], [.69, .57]]; const q = r[Math.floor(rnd() * r.length)]; return p("f3", q[0], q[1], "berdiri", "Ngobrol di meja rapat"); }],
    ["kafe", () => { const r = [[.358, .45], [.398, .45], [.435, .45]]; const q = r[Math.floor(rnd() * r.length)]; return p("f1", q[0], q[1], "duduk", "Ngopi di kafe"); }],
    ["lobi", () => p("f1", .52 + rnd() * .16, .54, "berdiri", "Santai di lobi")],
    ["tamu", () => p("f4", .50 + rnd() * .14, .66, "berdiri", "Ngobrol di ruang tamu")],
    ["kamar", () => p(T.kamar[0], T.kamar[1], T.kamar[2], "berdiri", "Istirahat di kamar")],
    ["kamar", () => p(T.kamar[0], T.kamar[1], T.kamar[2], "berdiri", "Istirahat di kamar")]
  ];
  const taman = [
    () => p("taman", .15, .56, "berdiri", "Duduk di gazebo"),
    () => p("taman", .83, .64, "duduk", "Duduk di bangku taman"),
    () => p("taman", .37 + rnd() * .2, .72, "berdiri", "Melihat kolam ikan"),
    () => p("taman", .30 + rnd() * .4, .70, "berdiri", "Jalan-jalan di taman")
  ];
  if (jd.libur && rnd() < .6) return taman[Math.floor(rnd() * taman.length)]();
  if (rnd() < .2) return taman[Math.floor(rnd() * taman.length)]();
  return pilihan[Math.floor(rnd() * pilihan.length)][1]();
}

// Mau ke mana karakter ini sekarang? null = bebas.
export function tentukan(id, jd, pr) {
  const T = TEMPAT[id];
  if (jd.jamaah) {
    const [x, y] = SHOLAT[id];
    return { key: "sholat", scene: "f1", x, y, pose: "sholat", teks: jd.label };
  }
  const m = pr && pr[id] ? pr[id] : { mode: "idle", teks: "" };
  const kerjaNyata = m.mode === "work" || m.mode === "alert" || m.mode === "party";
  if (kerjaNyata && id !== "ob") {
    return { key: "kursi", scene: T.kursi[0], x: T.kursi[1], y: T.kursi[2], pose: "duduk", teks: m.teks };
  }
  if (jd.fase === "tidur") {
    return { key: "tidur", scene: T.kasur[0], x: T.kasur[1], y: T.kasur[2], pose: "tidur", teks: "Tidur" };
  }
  if (jd.fase === "kerja" && id !== "ob") {
    const teks = m.mode === "wait" ? m.teks : "Siaga di meja";
    return { key: "kursi", scene: T.kursi[0], x: T.kursi[1], y: T.kursi[2], pose: "duduk", teks };
  }
  return null;
}

// rute antar adegan: titik keluar & titik masuk tangga
function keluar(s, arah) { const S = SC[s]; return arah > 0 ? (S.bawah || S.sl) : (S.atas || S.sl); }   // arah>0 = turun
function masuk(s, arah) { const S = SC[s]; return arah > 0 ? (S.arrTurun || S.sl) : (S.arrNaik || S.sl); }
function lewatJalan(sc, x0, y0, x1, y1) {
  const wy = SC[sc].wy, st = [];
  if (Math.abs(y0 - wy) > .03 && Math.abs(x1 - x0) > .03) st.push({ t: "jalan", x: x0, y: wy });
  if (Math.abs(x1 - x0) > .02 && (st.length || Math.abs(y1 - wy) > .03)) st.push({ t: "jalan", x: x1, y: wy });
  st.push({ t: "jalan", x: x1, y: y1 });
  return st;
}
export function rencanaJalan(s0, x0, y0, s1, x1, y1) {
  const a = URUT.indexOf(s0), b = URUT.indexOf(s1), steps = [];
  if (a === b) return lewatJalan(s0, x0, y0, x1, y1);
  const arah = b > a ? 1 : -1;
  let s = s0, x = x0, y = y0;
  while (s !== s1) {
    const nx = URUT[URUT.indexOf(s) + arah];
    const k = keluar(s, arah), d = masuk(nx, arah);
    steps.push(...lewatJalan(s, x, y, k[0], k[1]));
    steps.push({ t: "loncat", ke: nx, x: d[0], y: d[1] });
    s = nx; x = d[0]; y = d[1];
  }
  steps.push(...lewatJalan(s, x, y, x1, y1));
  return steps;
}

/* ---------- Tampilan gambar: gedung + close-up + karakter ---------- */
const KEC = 0.10;            // kecepatan jalan (lebar gambar / detik)
export function buatAdegan(host, opsi) {
  const rnd = (opsi && opsi.rnd) || Math.random;
  const lantaiNama = (s) => (s === "gedung" ? "Gedung Kantor AI" : SC[s].nama);
  host.innerHTML = `
    <div class="kt-world"><img class="kt-bg" alt="" draggable="false"><div class="kt-chs"></div><div class="kt-hack" hidden></div></div>
    <div class="kt-judul"></div>
    <button type="button" class="kt-back" hidden>&larr; Gedung</button>
    <div class="kt-zoom"><button type="button" data-z="+">+</button><button type="button" data-z="-">&minus;</button></div>`;
  const world = host.querySelector(".kt-world");
  const bg = host.querySelector(".kt-bg");
  const chs = host.querySelector(".kt-chs");
  const hack = host.querySelector(".kt-hack");
  const judul = host.querySelector(".kt-judul");
  const back = host.querySelector(".kt-back");

  const view = { mode: "gedung", scene: null, W: 0, H: 0, sw: 0, sh: 0 };
  const cam = { s: 1, x: 0, y: 0 };
  let peran = null, jd = jadwalDari(Date.now()), pasang = true, mati = false, raf = 0, tAkhir = 0, tTick = 0;
  const kanan = new Set(); // karakter yang gelembungnya disematkan

  const C = {};
  ROLES.forEach((id) => {
    const el = document.createElement("div");
    el.className = "kt-ch";
    el.dataset.id = id;
    el.innerHTML = `<img class="kt-sp" alt="" draggable="false"><span class="kt-bdg"></span><div class="kt-lab"><span class="kt-nama">${esc(NAMA[id])}</span><span class="kt-bub"></span></div>`;
    chs.appendChild(el);
    C[id] = { id, el, img: el.querySelector(".kt-sp"), bdg: el.querySelector(".kt-bdg"), bub: el.querySelector(".kt-bub"),
      scene: TEMPAT[id].kursi[0], x: TEMPAT[id].kursi[1], y: TEMPAT[id].kursi[2], pose: "berdiri", flip: false,
      path: [], key: "", sampai: 0, fade: 1, fadeKe: 1, mode: "idle", teks: "", dering: 0, src: "", label: "", pin: false, lompat: null };
  });

  /* --- ukuran & kamera --- */
  function ukuran() {
    const sw = host.clientWidth || 360;
    view.sw = sw;
    if (view.mode === "gedung") {
      view.W = sw; view.H = sw * GEDUNG.h / GEDUNG.w;
      view.sh = Math.min(view.H, Math.max(320, (window.innerHeight || 700) * .78));
    } else {
      view.W = sw; view.H = sw / SC[view.scene].ar;
      view.sh = Math.min(sw * 1.05, Math.max(300, (window.innerHeight || 700) * .72));
    }
    host.style.height = view.sh + "px";
    world.style.width = view.W + "px";
    world.style.height = view.H + "px";
    const f = view.W / 100;
    hack.style.fontSize = Math.max(3, f * .62) + "px";
  }
  function jepit() {
    const Ws = view.W * cam.s, Hs = view.H * cam.s;
    cam.x = Ws <= view.sw ? (view.sw - Ws) / 2 : Math.min(0, Math.max(view.sw - Ws, cam.x));
    cam.y = Hs <= view.sh ? (view.sh - Hs) / 2 : Math.min(0, Math.max(view.sh - Hs, cam.y));
  }
  function terapkan() {
    jepit();
    world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`;
    host.style.touchAction = cam.s > 1.02 ? "none" : "pan-y";
    host.style.setProperty("--inv", String(view.mode === "scene" ? 1 / cam.s : 1));
  }
  function zoomKe(s, cx, cy) {                 // cx, cy: titik layar yang dipertahankan
    const ns = Math.max(1, Math.min(5, s));
    const wx = (cx - cam.x) / cam.s, wy = (cy - cam.y) / cam.s;
    cam.s = ns; cam.x = cx - wx * ns; cam.y = cy - wy * ns;
    terapkan();
  }
  function pusatKe(nx, ny, s) {                 // nx, ny pecahan dunia
    cam.s = Math.max(1, Math.min(5, s));
    cam.x = view.sw / 2 - nx * view.W * cam.s;
    cam.y = view.sh / 2 - ny * view.H * cam.s;
    terapkan();
  }

  /* --- ganti tampilan --- */
  function tampil(mode, scene, fokusPt, zoom) {
    view.mode = mode; view.scene = scene;
    const src = ASET + (mode === "gedung" ? GEDUNG.img : SC[scene].img);
    if (bg.getAttribute("src") !== src) bg.setAttribute("src", src);
    world.classList.add("ganti");
    ukuran();
    if (fokusPt) pusatKe(fokusPt[0], fokusPt[1], zoom || 2); else if (mode === "scene") pusatKe(.5, .5, zoom || Math.max(1.4, view.sh / view.H)); else { cam.s = 1; cam.x = 0; cam.y = 0; terapkan(); }
    hack.hidden = !(mode === "scene" && scene === "f3");
    back.hidden = mode === "gedung";
    judul.textContent = lantaiNama(mode === "gedung" ? "gedung" : scene);
    setTimeout(() => world.classList.remove("ganti"), 30);
    tataSemua();
  }

  /* --- tata letak karakter --- */
  function tata(c) {
    let vis = false, X = 0, Y = 0, h = 10;
    if (view.mode === "scene") {
      if (c.scene === view.scene) { vis = true; X = c.x * view.W; Y = c.y * view.H; h = SC[c.scene].ph * view.H; }
    } else {
      const S = SC[c.scene], [c0, c1, c2, c3] = S.c, [m0, m1, m2, m3] = S.m;
      vis = true;
      X = (m0 + (c.x - c0) / (c2 - c0) * (m2 - m0)) * view.W;
      Y = (m1 + (c.y - c1) / (c3 - c1) * (m3 - m1)) * view.H;
      h = S.ph / (c3 - c1) * (m3 - m1) * view.H * 1.35;
    }
    c.vis = vis;
    c.el.style.display = vis ? "" : "none";
    if (!vis) return;
    const nama = spriteUntuk(c.id, c.pose);
    if (c.src !== nama) { c.src = nama; c.img.src = ASET + nama; }
    const ih = h * (c.pose === "tidur" ? .8 : 1);
    c.img.style.height = ih + "px";
    c.el.style.setProperty("--ih", ih + "px");
    c.el.style.transform = `translate(${X}px,${Y}px)`;
    c.el.style.zIndex = String(1000 + Math.round(Y) + (c.pose === "tidur" ? -300 : 0));
    c.el.style.opacity = String(c.fade);
    const k = c.pose;
    c.el.className = "kt-ch kt-p-" + k + (c.flip ? " kt-flip" : "") + (view.mode === "scene" ? " kt-dekat" : "") + (c.pin ? " kt-pin" : "") + " kt-m-" + c.mode;
    c.el.style.setProperty("--lab", (k === "duduk" ? .62 : 1) * h + "px");
  }
  function tataSemua() { ROLES.forEach((id) => tata(C[id])); }

  /* --- teks & lencana --- */
  function segarkanTeks() {
    const now = Date.now();
    ROLES.forEach((id) => {
      const c = C[id], m = peran && peran[id] ? peran[id] : { mode: "idle", teks: "" };
      c.mode = m.mode;
      let t = m.mode === "idle" ? c.label : m.teks;
      if (c.dering > now && m.mode !== "idle") t = "📞 " + t;
      c.bub.textContent = t || "";
      c.bdg.textContent = m.mode === "alert" ? "!" : m.mode === "work" ? "●" : m.mode === "wait" ? "…" : m.mode === "party" ? "★" : "";
    });
    if (peran && peran.cyber && peran.cyber.info) {
      const i = peran.cyber.info;
      hack.innerHTML = `<b>CYBER</b><br>BOT: ${i.online ? "ON" : "OFF"}<br>AKTIF ${i.aktif}<br>GAGAL ${i.gagal}<br>MACET ${i.macet}`;
    }
  }

  /* --- rencana gerak --- */
  function pergi(c, want, langsung) {
    if (langsung) { c.scene = want.scene; c.x = want.x; c.y = want.y; c.path = []; c.pose = want.pose; return; }
    c.path = rencanaJalan(c.scene, c.x, c.y, want.scene, want.x, want.y);
    c.akhir = want;
  }
  function tickKeputusan(now, awal) {
    jd = jadwalDari(now);
    ROLES.forEach((id) => {
      const c = C[id];
      let want = tentukan(id, jd, peran);
      if (want) {
        c.label = want.teks;
        if (c.key !== want.key + want.scene) {
          c.key = want.key + want.scene;
          pergi(c, want, awal);
          if (awal) c.pose = want.pose;
        } else if (!c.path.length && c.pose !== want.pose) c.pose = want.pose;
        c.sampai = 0;
        return;
      }
      // bebas: pilih tempat, diam sebentar, pilih lagi
      const aktif = c.key.startsWith("bebas");
      if (aktif && (c.path.length || c.lompat || now < c.sampai)) return;
      const b = tempatBebas(id, jd, rnd);
      c.key = "bebas" + now;
      c.label = b.teks;
      c.akhir = { ...b };
      pergi(c, b, awal);
      if (awal) c.pose = b.pose;
      c.sampai = now + (15 + rnd() * 30) * 1000;
    });
    segarkanTeks();
  }

  /* --- gerak per frame --- */
  function langkah(dt) {
    ROLES.forEach((id) => {
      const c = C[id];
      if (c.lompat) {
        const L = c.lompat;
        L.t += dt;
        if (L.fase === "keluar") {
          c.fade = Math.max(0, 1 - L.t / .25);
          if (L.t >= .25) { c.scene = L.ke; c.x = L.x; c.y = L.y; L.fase = "masuk"; L.t = 0; }
        } else {
          c.fade = Math.min(1, L.t / .25);
          if (L.t >= .25) { c.fade = 1; c.lompat = null; }
        }
        return;
      }
      if (!c.path.length) {
        if (c.pose === "jalan") { c.pose = (c.akhir && c.akhir.pose) || "berdiri"; if (c.akhir) { c.x = c.akhir.x; c.y = c.akhir.y; } }
        return;
      }
      const s = c.path[0];
      if (s.t === "loncat") { c.path.shift(); c.lompat = { fase: "keluar", t: 0, ke: s.ke, x: s.x, y: s.y }; c.pose = "jalan"; return; }
      const dx = s.x - c.x, dy = (s.y - c.y) * .6, jarak = Math.hypot(dx, dy);
      const lg = KEC * dt;
      c.pose = "jalan";
      if (Math.abs(dx) > .004) c.flip = dx < 0;
      if (jarak <= lg) { c.x = s.x; c.y = s.y; c.path.shift(); }
      else { c.x += (s.x - c.x) * lg / jarak; c.y += (s.y - c.y) * lg / jarak; }
    });
  }
  function frame(t) {
    if (mati) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) { tAkhir = 0; return; }
    const dt = tAkhir ? Math.min(.1, (t - tAkhir) / 1000) : 0;
    tAkhir = t;
    langkah(dt);
    tataSemua();
    if (t - tTick > 1000) { tTick = t; tickKeputusan(Date.now(), false); world.classList.toggle("malam", jd.fase === "tidur"); }
  }

  /* --- input: geser, cubit, ketuk --- */
  const ptr = new Map();
  let gerak = 0, jarak0 = 0, s0 = 1, awalTap = null;
  host.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { host.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    if (ptr.size === 1) { gerak = 0; awalTap = e.target.closest(".kt-ch"); }
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; jarak0 = Math.hypot(a.x - b.x, a.y - b.y); s0 = cam.s; }
  });
  host.addEventListener("pointermove", (e) => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    gerak += Math.abs(dx) + Math.abs(dy);
    if (ptr.size === 1 && cam.s > 1.02) { cam.x += dx; cam.y += dy; terapkan(); }
    else if (ptr.size === 2) {
      const [a, b] = [...ptr.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = host.getBoundingClientRect();
      if (jarak0 > 0) zoomKe(s0 * d / jarak0, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    }
  });
  const lepas = (e) => {
    const ada = ptr.delete(e.pointerId);
    if (ada && e.type === "pointerup" && ptr.size === 0 && gerak < 8) ketuk(e);
  };
  host.addEventListener("pointerup", lepas);
  host.addEventListener("pointercancel", lepas);
  host.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = host.getBoundingClientRect();
    zoomKe(cam.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  function ketuk(e) {
    if (awalTap && view.mode === "scene") {
      const c = C[awalTap.dataset.id];
      if (c) { c.pin = !c.pin; tata(c); }
      return;
    }
    if (view.mode !== "gedung") return;
    const r = host.getBoundingClientRect();
    const nx = (e.clientX - r.left - cam.x) / cam.s / view.W, ny = (e.clientY - r.top - cam.y) / cam.s / view.H;
    let pil = null, jmin = 1e9;
    URUT.forEach((s) => {
      const m = SC[s].m;
      if (nx >= m[0] - .02 && nx <= m[2] + .02 && ny >= m[1] && ny <= m[3]) {
        const d = Math.abs(ny - (m[1] + m[3]) / 2);
        if (d < jmin) { jmin = d; pil = s; }
      }
    });
    if (pil) tampil("scene", pil);
  }
  host.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b === back) { tampil("gedung"); return; }
    if (b.dataset.z) zoomKe(cam.s * (b.dataset.z === "+" ? 1.4 : 1 / 1.4), view.sw / 2, view.sh / 2);
  });
  const onResize = () => { ukuran(); terapkan(); tataSemua(); };
  window.addEventListener("resize", onResize);

  /* --- antarmuka ke luar --- */
  function fokus(id) {
    if (id === "gedung") { tampil("gedung"); return; }
    if (SC[id]) { tampil("scene", id); return; }
    if (id === "mushola") { tampil("scene", "f1", [.27, .46], 2.6); return; }
    const c = C[id];
    if (c) tampil("scene", c.scene, [c.x, Math.max(.3, c.y - .05)], 2.3);
  }
  function setPeran(pr) {
    const now = Date.now();
    if (peran) ROLES.forEach((id) => {
      const lama = peran[id] ? peran[id].mode : "idle", baru = pr[id] ? pr[id].mode : "idle";
      if (lama === "idle" && (baru === "work" || baru === "alert")) C[id].dering = now + 6000;
    });
    peran = pr;
    tickKeputusan(now, false);
  }
  function dispose() {
    mati = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", onResize);
    host.innerHTML = "";
  }

  tampil("gedung");
  tickKeputusan(Date.now(), true);
  tataSemua();
  raf = requestAnimationFrame(frame);
  return { setPeran, fokus, dispose, _C: C, _view: view, _tampil: tampil, _tick: tickKeputusan, _langkah: langkah };
}

/* ---------- Panggilan ke server ---------- */
let _panggil = null;
async function panggil(data) {
  if (!_panggil) _panggil = httpsCallable(getFunctions(getApp(), "asia-southeast2"), "kontenWeb", { timeout: 300000 });
  const r = await _panggil(data);
  return r.data || {};
}
function bacaFile(file) {            // File -> base64 (tanpa awalan data:)
  return new Promise((ok, gagal) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(",")[1] || "");
    fr.onerror = () => gagal(new Error("File tidak bisa dibaca"));
    fr.readAsDataURL(file);
  });
}
function kecilkan(file) {            // foto -> JPEG maks 1600px supaya ringan dikirim
  return new Promise((ok, gagal) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k));
      const h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      ok({ mime: "image/jpeg", b64: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); gagal(new Error("Foto tidak bisa dibaca")); };
    img.src = url;
  });
}
const BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
function tglPendek(t) {
  const m = String(t || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Number(m[3]) + " " + BLN[Number(m[2]) - 1] : String(t || "");
}
function pesanError(err) {
  const kode = String((err && err.code) || "");
  if (kode.includes("not-found")) return "Fungsi kontenWeb belum aktif di server (belum di-deploy).";
  if (kode.includes("permission-denied")) return "Akun ini tidak punya izin untuk Kantor AI.";
  if (kode.includes("unauthenticated")) return "Sesi login habis. Muat ulang halaman lalu login lagi.";
  if (kode.includes("failed-precondition")) return String((err && err.message) || "Gagal diproses.");
  if (kode.includes("unavailable") || kode.includes("deadline")) return "Koneksi ke server bermasalah. Coba lagi sebentar.";
  return "Gagal: " + String((err && err.message) || "tidak diketahui");
}

const JENIS_BARU = [
  { id: "gambar", label: "Foto", hint: "Contoh: postingan air godogan buat ibu-ibu, hook soal capek godog air sendiri" },
  { id: "poster", label: "Poster", hint: "Contoh: poster promo galon, tulisan besar dan mencolok" },
  { id: "teks", label: "Teks saja", hint: "Contoh: caption singkat ajakan pesan air hari Senin" }
];
const jam = (ms) => {
  if (!ms) return "";
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
};

/* ---------- View ---------- */
export async function mount(el, ctx) {
  const db = ctx.db;
  el.innerHTML = `
    <div class="v-kt">
      <div class="kt-head">
        <span class="kt-dot" id="ktDot"></span>
        <span id="ktInfo">Menghubungkan ke bot…</span>
        <span class="kt-jadwal" id="ktJadwal"></span>
      </div>
      <div class="kt-fokus" id="ktLantai">
        <button type="button" class="kt-chip on" data-fokus="gedung">Gedung</button>
        <button type="button" class="kt-chip" data-fokus="f4">Lantai 4</button>
        <button type="button" class="kt-chip" data-fokus="f3">Lantai 3</button>
        <button type="button" class="kt-chip" data-fokus="f3k">Kamar Lt 3</button>
        <button type="button" class="kt-chip" data-fokus="f2">Lantai 2</button>
        <button type="button" class="kt-chip" data-fokus="f2k">Kamar Lt 2</button>
        <button type="button" class="kt-chip" data-fokus="f1">Lantai 1</button>
        <button type="button" class="kt-chip" data-fokus="taman">Taman</button>
      </div>
      <div class="kt-fokus" id="ktFokus">
        <button type="button" class="kt-chip" data-fokus="direktur">Direktur</button>
        <button type="button" class="kt-chip" data-fokus="penjadwal">Penjadwal</button>
        <button type="button" class="kt-chip" data-fokus="editor">Editor QC</button>
        <button type="button" class="kt-chip" data-fokus="cyber">Cyber</button>
        <button type="button" class="kt-chip" data-fokus="penulis">Penulis</button>
        <button type="button" class="kt-chip" data-fokus="desainer">Desainer</button>
        <button type="button" class="kt-chip" data-fokus="sosmed">Sosmed</button>
        <button type="button" class="kt-chip" data-fokus="ob">Office Boy</button>
        <button type="button" class="kt-chip" data-fokus="mushola">Mushola</button>
      </div>
      <div class="kt-stage" id="ktStage"></div>
      <p class="kt-note">Ketuk satu lantai di gedung untuk masuk ke dalamnya, atau pakai tombol di atas. Geser dan cubit (atau tombol + −) untuk zoom. Karakter hanya bekerja kalau ada tugas asli; di luar itu mereka mengikuti jadwal harian (jam kerja 07.00-17.00, istirahat, sholat berjamaah, tidur 21.00-04.00; Minggu libur). Layar Cyber Security hanya menampilkan data tugas, bukan pemantauan keamanan sungguhan.</p>

      <h3 class="kt-h">Chat konten</h3>
      <div class="kt-chat">
        <div class="kt-msgs" id="ktMsgs"><div class="kt-empty">Belum ada obrolan. Tulis tugas pertamamu di bawah.</div></div>
        <div class="kt-jenis-pilih" id="ktJenis"></div>
        <textarea class="kt-input" id="ktInput" rows="3" maxlength="1000"></textarea>
        <div class="kt-foto-row" id="ktFotoRow">
          <label class="kt-btn kt-btn-kecil" for="ktFile">+ Foto acuan</label>
          <input type="file" id="ktFile" accept="image/*" hidden>
          <span class="kt-foto-nama" id="ktFotoNama"></span>
          <button type="button" class="kt-btn kt-btn-kecil" id="ktFotoHapus" hidden>Hapus</button>
        </div>
        <div class="kt-kirim-row">
          <span class="kt-err" id="ktErr"></span>
          <button type="button" class="kt-btn kt-btn-utama" id="ktKirim">Kirim ke tim</button>
        </div>
        <p class="kt-note">Video belum otomatis: rekam dan unggah sendiri ke Facebook. Tayang ke fanspage hanya setelah kamu menekan Setujui.</p>
      </div>

      <h3 class="kt-h">Kalender konten</h3>
      <div class="kt-chat" id="ktKal">
        <div class="kt-aksi">
          <label class="kt-btn kt-btn-utama" for="ktKalFile">Unggah kalender</label>
          <input type="file" id="ktKalFile" accept=".docx,.pdf,.txt,.md" hidden>
          <button type="button" class="kt-btn" data-kal="muat">Muat ulang</button>
        </div>
        <div id="ktKalIsi"></div>
        <span class="kt-err" id="ktKalErr"></span>
      </div>

      <h3 class="kt-h">Tugas</h3>
      <div class="kt-list" id="ktList"></div>
    </div>`;

  const stage = el.querySelector("#ktStage");
  const dot = el.querySelector("#ktDot");
  const info = el.querySelector("#ktInfo");
  const listEl = el.querySelector("#ktList");
  const msgsEl = el.querySelector("#ktMsgs");
  const jenisEl = el.querySelector("#ktJenis");
  const inputEl = el.querySelector("#ktInput");
  const kirimBtn = el.querySelector("#ktKirim");
  const errEl = el.querySelector("#ktErr");
  const fotoRow = el.querySelector("#ktFotoRow");
  const fileEl = el.querySelector("#ktFile");
  const fotoNama = el.querySelector("#ktFotoNama");
  const fotoHapus = el.querySelector("#ktFotoHapus");
  const kalEl = el.querySelector("#ktKal");
  const kalIsi = el.querySelector("#ktKalIsi");
  const kalErr = el.querySelector("#ktKalErr");
  const kalFile = el.querySelector("#ktKalFile");

  const fokusEl = el.querySelector("#ktFokus");
  const lantaiEl = el.querySelector("#ktLantai");
  let online = true;
  let tugas = [];
  let chat = [];
  let adegan = null;
  let peran = null;
  let batal = false;
  let jenis = "gambar";
  let sibuk = false;                 // sedang menunggu server
  let fotoAcuan = null;              // { mime, b64 } foto acuan yang dilampirkan
  let kalDraf = null;                // hasil baca kalender yang menunggu disimpan
  let kalDaftar = null;              // kalender tersimpan (null = belum dimuat)
  let kalSibuk = false;
  const koreksiBuka = new Set();     // id tugas yang kotak koreksinya terbuka
  const draft = {};                  // catatan koreksi yang sedang diketik
  const gambarCache = new Map();     // "id:path" -> dataURL | "gagal" | "memuat"

  /* --- fokus ruangan --- */
  const klikFokus = (e) => {
    const b = e.target.closest("[data-fokus]");
    if (!b) return;
    [fokusEl, lantaiEl].forEach((r) => r.querySelectorAll(".kt-chip").forEach((c) => c.classList.toggle("on", c === b)));
    if (adegan) adegan.fokus(b.dataset.fokus);
  };
  fokusEl.addEventListener("click", klikFokus);
  lantaiEl.addEventListener("click", klikFokus);

  /* --- pilihan jenis --- */
  function gambarJenis() {
    jenisEl.innerHTML = JENIS_BARU.map((j) =>
      `<button type="button" class="kt-chip${j.id === jenis ? " on" : ""}" data-jenis="${j.id}">${esc(j.label)}</button>`
    ).join("");
    inputEl.placeholder = JENIS_BARU.find((j) => j.id === jenis).hint;
    fotoRow.hidden = jenis === "teks";
  }
  jenisEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-jenis]");
    if (!b) return;
    jenis = b.dataset.jenis;
    gambarJenis();
  });
  gambarJenis();

  function setErr(teks) { errEl.textContent = teks || ""; }
  const jadwalEl = el.querySelector("#ktJadwal");
  function blokirJamaah() {
    const j = jadwalDari(Date.now());
    return j.jamaah ? `${j.label} (sekitar 5 menit). Tugas baru bisa dikirim setelah selesai.` : "";
  }
  function segarkanJadwal() {
    const j = jadwalDari(Date.now());
    jadwalEl.textContent = j.label;
    const blok = j.jamaah;
    if (blok) { kirimBtn.disabled = true; setErr(blokirJamaah()); }
    else if (!sibuk) { kirimBtn.disabled = false; if (errEl.textContent.startsWith("Sholat")) setErr(""); }
  }
  function setSibuk(v) {
    sibuk = v;
    kirimBtn.disabled = v || jadwalDari(Date.now()).jamaah;
    kirimBtn.textContent = v ? "Mengirim…" : "Kirim ke tim";
    listEl.querySelectorAll("button").forEach((b) => { b.disabled = v; });
  }

  async function jalankan(data) {
    if (sibuk) return false;
    setErr("");
    setSibuk(true);
    try {
      await panggil(data);
      return true;
    } catch (err) {
      console.error(err);
      setErr(pesanError(err));
      return false;
    } finally {
      setSibuk(false);
    }
  }

  kirimBtn.addEventListener("click", async () => {
    const blok = blokirJamaah();
    if (blok) { setErr(blok); return; }
    const teks = inputEl.value.trim();
    if (teks.length < 5) { setErr("Tulis dulu maunya apa (minimal 5 huruf)."); return; }
    const data = { aksi: "buat", jenis, teks };
    if (fotoAcuan && jenis !== "teks") data.foto = fotoAcuan;
    if (await jalankan(data)) { inputEl.value = ""; hapusFoto(); }
  });

  function hapusFoto() {
    fotoAcuan = null;
    fileEl.value = "";
    fotoNama.textContent = "";
    fotoHapus.hidden = true;
  }
  fotoHapus.addEventListener("click", hapusFoto);
  fileEl.addEventListener("change", async () => {
    const f = fileEl.files && fileEl.files[0];
    if (!f) return;
    setErr("");
    try {
      fotoAcuan = await kecilkan(f);
      fotoNama.textContent = f.name;
      fotoHapus.hidden = false;
    } catch (err) {
      hapusFoto();
      setErr(pesanError(err));
    }
  });

  /* --- chat --- */
  function gambarChat() {
    if (!chat.length) return;
    const dasar = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 60;
    msgsEl.innerHTML = chat.map((m) =>
      `<div class="kt-msg ${m.dari === "saya" ? "me" : "bot"}">
         <div class="kt-msg-isi">${esc(m.detail)}</div>
         <div class="kt-msg-jam">${esc(jam(m.ms))}</div>
       </div>`
    ).join("");
    if (dasar) msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  /* --- gambar preview (diambil lewat server, tanpa ubah rules Storage) --- */
  function muatGambar(t) {
    const kunci = t.id + ":" + (t.gambarPath || "");
    if (!t.gambarPath || gambarCache.has(kunci)) return kunci;
    gambarCache.set(kunci, "memuat");
    panggil({ aksi: "gambar", nomor: t.id }).then((r) => {
      gambarCache.set(kunci, r && r.ada ? `data:${r.mime};base64,${r.b64}` : "gagal");
    }).catch((err) => {
      console.error(err);
      gambarCache.set(kunci, "gagal");
    }).finally(() => { if (!batal) gambarDaftar(); });
    return kunci;
  }

  /* --- kartu tugas --- */
  function tombolTugas(t) {
    if (t.adminPhone !== "web") return "";
    const id = esc(t.id);
    const video = t.jenis === "video";
    const b = [];
    if (t.status === "menunggu_approval") {
      b.push(`<button type="button" class="kt-btn kt-btn-utama" data-aksi="setuju" data-id="${id}">${video ? "Sudah ditangani" : "Setujui & tayangkan"}</button>`);
      b.push(`<button type="button" class="kt-btn" data-aksi="koreksi-buka" data-id="${id}">Koreksi</button>`);
      b.push(`<button type="button" class="kt-btn kt-btn-bahaya" data-aksi="batal" data-id="${id}">Batal</button>`);
    } else if (t.status === "gagal") {
      b.push(`<button type="button" class="kt-btn kt-btn-utama" data-aksi="koreksi-buka" data-id="${id}">Coba lagi</button>`);
      b.push(`<button type="button" class="kt-btn kt-btn-bahaya" data-aksi="batal" data-id="${id}">Batal</button>`);
    } else if (t.status === "dikerjakan" || t.status === "memproses") {
      b.push(`<button type="button" class="kt-btn kt-btn-bahaya" data-aksi="batal" data-id="${id}">Batal</button>`);
    }
    if (!b.length) return "";
    const kotak = koreksiBuka.has(t.id) ? `
      <div class="kt-kor">
        <textarea class="kt-input kt-kor-txt" data-id="${id}" rows="2" maxlength="500" placeholder="Apa yang mau diubah? (boleh kosong, bikin versi baru)"></textarea>
        <div class="kt-aksi">
          <button type="button" class="kt-btn kt-btn-utama" data-aksi="koreksi-kirim" data-id="${id}">Kirim koreksi</button>
          <button type="button" class="kt-btn" data-aksi="koreksi-tutup" data-id="${id}">Tutup</button>
        </div>
      </div>` : "";
    return `<div class="kt-aksi">${b.join("")}</div>${kotak}`;
  }

  function kartu(t) {
    const tahap = tahapDari(t);
    const kls = tahap === "gagal" ? "bad" : (t.status === "tayang" ? "ok" : (tahap === "menunggu" ? "wait" : "run"));
    const punyaIsi = t.caption && ["menunggu_approval", "tayang", "disetujui", "gagal"].includes(t.status);
    let isi = "";
    if (punyaIsi) {
      isi += `<div class="kt-caption">${esc(t.caption)}</div>`;
      if (t.gambarPath) {
        const g = gambarCache.get(muatGambar(t));
        isi += g && g.startsWith("data:")
          ? `<img class="kt-foto" alt="Gambar tugas #${esc(t.id)}" src="${g}">`
          : `<div class="kt-foto-ket">${g === "gagal" ? "Gambar tidak bisa dimuat." : "Memuat gambar…"}</div>`;
      }
    } else {
      const brief = String(t.brief || "").replace(/\s+/g, " ").slice(0, 120);
      isi += `<div class="kt-item-brief">${esc(brief) || "-"}</div>`;
    }
    if (t.status === "menunggu_approval" && t.fbError) isi += `<div class="kt-warn">Facebook menolak: ${esc(t.fbError)}</div>`;
    if (t.status === "gagal" && t.error) isi += `<div class="kt-warn">${esc(t.error)}</div>`;
    if (Array.isArray(t.peringatan) && t.peringatan.length && t.status === "menunggu_approval") {
      isi += `<div class="kt-warn">Ada kata sensitif: ${esc(t.peringatan.join(", "))}. Cek dulu sebelum disetujui.</div>`;
    }
    const fb = t.status === "tayang" && t.fbPostId
      ? `<a class="kt-link" href="https://www.facebook.com/${encodeURIComponent(t.fbPostId)}" target="_blank" rel="noopener">Lihat di Facebook</a>` : "";
    return `
      <div class="kt-item">
        <div class="kt-item-top">
          <b>#${esc(t.id)}</b>
          <span class="kt-jenis">${esc(LABEL_JENIS[t.jenis] || t.jenis || "")}${t.revisi ? " · revisi " + esc(t.revisi) : ""}</span>
          <span class="kt-st ${kls}">${esc(labelStatus(t))}</span>
        </div>
        ${isi}
        <div class="kt-item-time">${esc(relatif(t.ms))} ${fb}</div>
        ${tombolTugas(t)}
      </div>`;
  }

  function gambarDaftar() {
    // simpan ketikan & fokus supaya tidak hilang saat daftar digambar ulang
    listEl.querySelectorAll(".kt-kor-txt").forEach((x) => { draft[x.dataset.id] = x.value; });
    const aktif = document.activeElement;
    const idFokus = aktif && aktif.classList && aktif.classList.contains("kt-kor-txt") && listEl.contains(aktif) ? aktif.dataset.id : null;

    if (!tugas.length) {
      listEl.innerHTML = `<div class="kt-empty">Belum ada tugas.</div>`;
      return;
    }
    listEl.innerHTML = tugas.map(kartu).join("");
    listEl.querySelectorAll(".kt-kor-txt").forEach((x) => {
      if (draft[x.dataset.id]) x.value = draft[x.dataset.id];
      if (x.dataset.id === idFokus) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); }
    });
    if (sibuk) listEl.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  }

  listEl.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-aksi]");
    if (!b || sibuk) return;
    const id = b.dataset.id;
    const aksi = b.dataset.aksi;
    if (aksi === "koreksi-buka") { koreksiBuka.add(id); gambarDaftar(); return; }
    if (aksi === "koreksi-tutup") { koreksiBuka.delete(id); gambarDaftar(); return; }
    if (aksi === "koreksi-kirim") {
      const box = listEl.querySelector(`.kt-kor-txt[data-id="${CSS.escape(id)}"]`);
      const catatan = box ? box.value.trim() : "";
      if (await jalankan({ aksi: "koreksi", nomor: id, catatan })) { koreksiBuka.delete(id); delete draft[id]; gambarDaftar(); }
      return;
    }
    if (aksi === "setuju") {
      const t = tugas.find((x) => x.id === id);
      const tanya = t && t.jenis === "video"
        ? `Tandai tugas #${id} sudah ditangani? (Video diunggah manual.)`
        : `Tayangkan tugas #${id} ke fanspage Facebook sekarang?`;
      if (!window.confirm(tanya)) return;
      await jalankan({ aksi: "setuju", nomor: id });
      return;
    }
    if (aksi === "batal") {
      if (!window.confirm(`Batalkan tugas #${id}?`)) return;
      await jalankan({ aksi: "batal", nomor: id });
    }
  });

  /* --- kalender konten --- */
  function gambarKal() {
    if (kalDraf) {
      const baris = kalDraf.map((h) =>
        `<div class="kt-kal-baris"><b>${esc(tglPendek(h.tanggal))}</b><span>${esc(h.tema || "-")}</span><span class="kt-jenis">${esc(h.jenis)}${h.adaCaption ? " · caption ok" : ""}</span></div>`
      ).join("");
      kalIsi.innerHTML = `
        <div class="kt-note">Terbaca ${kalDraf.length} hari. Cek dulu, kalau ada yang salah perbaiki filenya lalu unggah ulang.</div>
        <div class="kt-kal-daftar">${baris}</div>
        <div class="kt-aksi">
          <button type="button" class="kt-btn kt-btn-utama" data-kal="simpan">Simpan kalender</button>
          <button type="button" class="kt-btn kt-btn-bahaya" data-kal="buang">Buang</button>
        </div>`;
    } else if (kalDaftar === null) {
      kalIsi.innerHTML = `<div class="kt-note">Memuat kalender…</div>`;
    } else if (!kalDaftar.length) {
      kalIsi.innerHTML = `<div class="kt-note">Belum ada kalender tersimpan. Unggah file ide bulanan (docx, pdf, atau txt). Tiap pagi jam 07.00 postingan hari itu otomatis disiapkan.</div>`;
    } else {
      const baris = kalDaftar.map((h) => {
        const siap = h.status === "menunggu";
        const st = siap ? "Terjadwal" : (h.nomor ? "Sudah jadi #" + h.nomor : "Sudah dibuat");
        const tombol = siap ? `<button type="button" class="kt-btn kt-btn-kecil" data-kal="hari" data-tgl="${esc(h.tanggal)}">Siapkan sekarang</button>` : "";
        return `<div class="kt-kal-baris"><b>${esc(tglPendek(h.tanggal))}</b><span>${esc(h.tema || "-")}</span><span class="kt-jenis">${esc(h.jenis)} · ${esc(st)}</span>${tombol}</div>`;
      }).join("");
      kalIsi.innerHTML = `<div class="kt-kal-daftar">${baris}</div>`;
    }
    kalIsi.querySelectorAll("button").forEach((b) => { b.disabled = kalSibuk; });
  }

  async function kalJalankan(data, tulisan) {
    if (kalSibuk) return null;
    kalErr.textContent = "";
    kalSibuk = true;
    if (tulisan) kalErr.textContent = tulisan;
    gambarKal();
    try {
      const r = await panggil(data);
      kalErr.textContent = "";
      return r;
    } catch (err) {
      console.error(err);
      kalErr.textContent = pesanError(err);
      return null;
    } finally {
      kalSibuk = false;
      if (!batal) gambarKal();
    }
  }

  async function kalMuat() {
    const r = await kalJalankan({ aksi: "kalenderDaftar" });
    if (r) kalDaftar = r.daftar || [];
    else if (kalDaftar === null) kalDaftar = [];
    if (!batal) gambarKal();
  }

  kalFile.addEventListener("change", async () => {
    const f = kalFile.files && kalFile.files[0];
    kalFile.value = "";
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { kalErr.textContent = "File terlalu besar (maksimal 5 MB)."; return; }
    if (!/\.(docx|pdf|txt|md)$/i.test(f.name)) { kalErr.textContent = "Pakai file docx, pdf, txt, atau md."; return; }
    let b64;
    try { b64 = await bacaFile(f); } catch (err) { kalErr.textContent = pesanError(err); return; }
    const r = await kalJalankan({ aksi: "kalenderBaca", nama: f.name, mime: f.type || "", b64 }, "Membaca kalender, tunggu sebentar…");
    if (!r) return;
    if (!r.hari || !r.hari.length) { kalErr.textContent = "Tidak ada tanggal yang terbaca. Pastikan tiap ide ada tanggalnya."; return; }
    kalDraf = r.hari;
    gambarKal();
  });

  kalEl.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-kal]");
    if (!b || kalSibuk) return;
    const aksi = b.dataset.kal;
    if (aksi === "muat") { await kalMuat(); return; }
    if (aksi === "buang") {
      if (await kalJalankan({ aksi: "kalenderBuang" })) { kalDraf = null; gambarKal(); }
      return;
    }
    if (aksi === "simpan") {
      const r = await kalJalankan({ aksi: "kalenderSimpan" });
      if (!r) return;
      kalDraf = null;
      kalErr.textContent = r.kosong ? "Draf sudah tidak ada. Unggah ulang." :
        `Tersimpan ${r.tersimpan} hari.` + (r.dilewati ? ` (${r.dilewati} tanggal dilewati karena sudah dikerjakan)` : "");
      await kalMuat();
      return;
    }
    if (aksi === "hari") {
      const tgl = b.dataset.tgl;
      const blok = blokirJamaah();
      if (blok) { kalErr.textContent = blok; return; }
      if (!window.confirm(`Siapkan postingan tanggal ${tglPendek(tgl)} sekarang? Hasilnya muncul di daftar tugas.`)) return;
      const r = await kalJalankan({ aksi: "kalenderHari", tanggal: tgl });
      if (r) {
        kalErr.textContent = r.hasil === "ok" ? `Tugas #${r.nomor} dibuat. Hasilnya menyusul di bawah.` :
          (r.hasil === "sudah" ? "Tanggal itu sudah dibuat." : "Tanggal itu tidak ada di kalender.");
        await kalMuat();
      }
    }
  });
  gambarKal();
  kalMuat();

  function segarkanPeran() {
    peran = hitungPeran(tugas, Date.now(), { online });
    if (adegan) adegan.setPeran(peran);
  }
  function segarkan() { segarkanPeran(); gambarDaftar(); }

  // Tampilan gambar dibuat terpisah: kalau gagal, chat dan daftar tugas tetap jalan
  try {
    stage.innerHTML = "";
    adegan = buatAdegan(stage);
    if (peran) adegan.setPeran(peran);
  } catch (err) {
    console.error(err);
    stage.innerHTML = `<div class="kt-loading">Tampilan kantor tidak bisa dimuat di perangkat ini. Chat dan daftar tugas tetap berjalan.</div>`;
  }

  // Data tugas langsung (realtime)
  const q = query(collection(db, "konten_tugas"), orderBy("updatedAt", "desc"), limit(15));
  const stop = onSnapshot(q, (snap) => {
    tugas = snap.docs.map((d) => {
      const x = d.data();
      return { id: d.id, ...x, ms: x.updatedAt && x.updatedAt.toMillis ? x.updatedAt.toMillis() : 0 };
    });
    online = true;
    dot.className = "kt-dot on";
    info.textContent = "Terhubung langsung ke bot";
    segarkan();
  }, (err) => {
    console.error(err);
    online = false;
    dot.className = "kt-dot off";
    info.textContent = "Tidak bisa membaca data tugas (cek izin / internet)";
    segarkanPeran();
  });

  // Obrolan: konten_log yang aksinya 'chat'
  const qc = query(collection(db, "konten_log"), orderBy("createdAt", "desc"), limit(80));
  const stopChat = onSnapshot(qc, (snap) => {
    chat = snap.docs.map((d) => d.data())
      .filter((x) => x.aksi === "chat")
      .map((x) => ({ ...x, ms: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : Date.now() }))
      .reverse();
    gambarChat();
  }, (err) => console.error(err));

  // Hanya untuk hal yang bergantung waktu (macet, perayaan). Daftar tugas tidak digambar ulang supaya ketikan aman.
  const tick = setInterval(segarkanPeran, 5000);
  const tickJadwal = setInterval(segarkanJadwal, 3000);
  segarkanJadwal();
  const tickWaktu = setInterval(() => {
    if (!listEl.contains(document.activeElement)) gambarDaftar();
  }, 30000);

  return () => {
    batal = true;
    clearInterval(tick);
    clearInterval(tickJadwal);
    clearInterval(tickWaktu);
    stop();
    stopChat();
    if (adegan) adegan.dispose();
  };
}
