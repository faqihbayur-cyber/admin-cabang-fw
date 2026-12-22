// kantor.js — view Kantor AI: kantor 3D (voxel) yang bergerak sesuai tugas konten ASLI dari bot WA
// Data: konten_tugas dan konten_log dibaca langsung. Semua aksi (buat, setujui, koreksi, batal) lewat Cloud Function kontenWeb.
// Karakter hanya "bekerja" kalau memang ada tugas di tahap itu. Kalau tidak ada tugas, mereka santai.
import {
  collection, query, orderBy, limit, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";

export const css = new URL("./kantor.css", import.meta.url).href;

const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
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
const ROLES = ["direktur", "penjadwal", "penulis", "desainer", "sosmed"];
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
export function hitungPeran(tugas, now) {
  const out = {};
  ROLES.forEach((id) => { out[id] = { mode: "idle", teks: "" }; });
  const set = (id, mode, teks) => {
    if (PRI[mode] > PRI[out[id].mode]) out[id] = { mode, teks };
  };
  let menunggu = 0;
  let noMenunggu = "";

  for (const t of tugas) {
    const tahap = tahapDari(t);
    const umur = now - (t.ms || 0);
    const no = "#" + t.id;

    if (tahap === "menunggu") { menunggu++; noMenunggu = no; continue; }
    if (tahap === "gagal") {
      if (umur < GAGAL_MS) set("direktur", "alert", `Tugas ${no} gagal`);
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

    if (umur > MACET_MS) set(peran, "alert", `Tugas ${no} macet?`);
    else set(peran, "work", teks);
  }

  if (menunggu > 0) {
    set("direktur", "wait", menunggu === 1
      ? `Menunggu persetujuanmu ${noMenunggu}`
      : `Menunggu persetujuanmu (${menunggu} tugas)`);
  }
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

export const _test = { tahapDari, hitungPeran };

/* ---------- Adegan 3D ---------- */
function campur(hex, k) {            // campur warna dengan putih (untuk kedip layar)
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  const m = (v) => Math.round(v + (255 - v) * k);
  return (m(r) << 16) | (m(g) << 8) | m(b);
}

function buatAdegan(THREE, host) {
  const PIX = 2; // render di resolusi setengah lalu diperbesar tajam = tampilan pixel-art + ringan di HP
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "kt-canvas";
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.set(14, 13, 14);
  cam.lookAt(0, 1.9, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sun.position.set(6, 12, 8);
  scene.add(sun);

  const mats = {};
  const mat = (hex) => mats[hex] || (mats[hex] = new THREE.MeshLambertMaterial({ color: hex }));
  const geos = [];
  const texs = [];
  function box(w, h, d, hex, x, y, z, parent) {
    const g = new THREE.BoxGeometry(w, h, d);
    geos.push(g);
    const m = new THREE.Mesh(g, mat(hex));
    m.position.set(x, y, z);
    (parent || scene).add(m);
    return m;
  }

  /* --- Lantai (kotak-kotak) + tebal lantai supaya tepinya terlihat --- */
  const tc = document.createElement("canvas");
  tc.width = 14; tc.height = 10;
  const tx = tc.getContext("2d");
  for (let i = 0; i < 14; i++) for (let j = 0; j < 10; j++) {
    tx.fillStyle = (i + j) % 2 ? "#b9dcf0" : "#dcf0fb";
    tx.fillRect(i, j, 1, 1);
  }
  const floorTex = new THREE.CanvasTexture(tc);
  floorTex.magFilter = THREE.NearestFilter;
  floorTex.minFilter = THREE.NearestFilter;
  floorTex.colorSpace = THREE.SRGBColorSpace;
  texs.push(floorTex);
  const floorGeo = new THREE.PlaneGeometry(14, 10);
  geos.push(floorGeo);
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  box(14.4, 0.5, 10.4, 0x5b93b8, 0, -0.27, 0);

  /* --- Dinding --- */
  box(14.8, 4.2, 0.4, 0xf8f1e3, 0, 2.1, -5.2);
  box(0.4, 4.2, 10.4, 0xefe6d6, -7.2, 2.1, -0.2);
  box(14.8, 0.25, 0.45, 0xb08f6a, 0, 0.12, -4.95);
  box(0.45, 0.25, 10.4, 0xb08f6a, -6.95, 0.12, -0.2);
  box(0.08, 1.6, 2.6, 0x8fd3ff, -6.98, 2.7, -2.2);        // jendela
  box(0.1, 1.8, 0.12, 0xffffff, -6.97, 2.7, -3.55);
  box(0.1, 1.8, 0.12, 0xffffff, -6.97, 2.7, -0.85);
  box(0.1, 0.12, 2.8, 0xffffff, -6.97, 2.7, -2.2);

  // papan nama di dinding belakang (huruf pixel, bukan logo foto)
  const sc = document.createElement("canvas");
  sc.width = 88; sc.height = 22;
  const sx = sc.getContext("2d");
  sx.fillStyle = "#0b7bd1"; sx.fillRect(0, 0, 88, 22);
  sx.fillStyle = "#19b5d6"; sx.fillRect(0, 0, 88, 2); sx.fillRect(0, 20, 88, 2);
  sx.fillStyle = "#ffffff";
  sx.fillRect(6, 9, 3, 5); sx.fillRect(5, 11, 5, 3); sx.fillRect(7, 6, 1, 3);   // tetes air
  sx.font = "bold 10px sans-serif";
  sx.textAlign = "center"; sx.textBaseline = "middle";
  sx.fillText("FAMILI WATER", 50, 12);
  const signTex = new THREE.CanvasTexture(sc);
  signTex.magFilter = THREE.NearestFilter;
  signTex.minFilter = THREE.NearestFilter;
  signTex.colorSpace = THREE.SRGBColorSpace;
  texs.push(signTex);
  const signGeo = new THREE.PlaneGeometry(4.4, 1.1);
  geos.push(signGeo);
  const sign = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(1.1, 3.1, -4.98);
  scene.add(sign);
  box(4.6, 1.3, 0.06, 0x7a5f47, 1.1, 3.1, -5.0);

  /* --- Karpet & dekorasi --- */
  box(5.4, 0.04, 3.6, 0xff9e80, 0.8, 0.03, 1.8);
  box(5.0, 0.05, 3.2, 0xffccbc, 0.8, 0.04, 1.8);
  // sofa di sisi kanan (menghadap ke -x)
  box(0.9, 0.5, 2.6, 0x5c6bc0, 6.2, 0.25, 2.05);
  box(0.25, 1.0, 2.6, 0x4a5ab0, 6.62, 0.6, 2.05);
  box(0.9, 0.5, 0.2, 0x4a5ab0, 6.2, 0.55, 0.85);
  box(0.9, 0.5, 0.2, 0x4a5ab0, 6.2, 0.55, 3.25);
  // tanaman
  box(0.6, 0.45, 0.6, 0xb5651d, -6.3, 0.22, 4.0);
  box(0.9, 0.9, 0.9, 0x43a047, -6.3, 0.95, 4.0);
  box(0.5, 0.5, 0.5, 0x66bb6a, -6.3, 1.55, 4.0);
  // galon air godogan (ciri khas Famili Water)
  box(0.9, 0.12, 0.9, 0x90a4ae, 6.4, 0.06, -2.2);
  box(0.8, 1.15, 0.8, 0x4fc3f7, 6.4, 0.7, -2.2);
  box(0.4, 0.2, 0.4, 0xfdd835, 6.4, 1.37, -2.2);

  /* --- Meja + monitor (monitor menyala hanya saat peran bekerja) --- */
  const layar = {};
  function meja(id, x, z, rotY, w, d, warnaLayar) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
    box(w, 0.1, d, 0xa9835f, 0, 0.9, 0, g);
    box(0.1, 0.85, d, 0x7a5f47, -(w / 2 - 0.05), 0.43, 0, g);
    box(0.1, 0.85, d, 0x7a5f47, (w / 2 - 0.05), 0.43, 0, g);
    box(w - 0.2, 0.55, 0.06, 0x8a6c52, 0, 0.6, d / 2 - 0.08, g);
    box(0.55, 0.05, 0.32, 0x37474f, -0.1, 0.98, 0.15, g);     // keyboard
    box(0.16, 0.3, 0.1, 0x455a64, 0, 1.12, -0.22, g);          // kaki monitor
    box(1.1, 0.7, 0.08, 0x263238, 0, 1.5, -0.26, g);           // bingkai
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.56), new THREE.MeshBasicMaterial({ color: 0x2c3e50 }));
    geos.push(s.geometry);
    s.position.set(0, 1.5, -0.215);
    g.add(s);
    layar[id] = { mesh: s, on: warnaLayar, alt: campur(warnaLayar, 0.45) };
    // barang kecil di meja
    box(0.2, 0.22, 0.2, 0xffffff, w / 2 - 0.45, 1.06, 0.2, g);                 // mug
    box(0.42, 0.03, 0.3, 0xffffff, -(w / 2 - 0.6), 0.97, 0.05, g);              // kertas
    if (id === "penjadwal") { box(0.34, 0.34, 0.08, 0xfde68a, w / 2 - 0.35, 1.15, -0.1, g); box(0.04, 0.13, 0.02, 0x333333, w / 2 - 0.35, 1.18, -0.05, g); }
    if (id === "penulis") { box(0.4, 0.06, 0.3, 0x3b82f6, -(w / 2 - 0.6), 1.0, 0.05, g); box(0.04, 0.04, 0.3, 0xfacc15, -(w / 2 - 0.9), 1.05, 0.05, g); }
    if (id === "desainer") { box(0.12, 0.08, 0.12, 0xef4444, -(w / 2 - 0.5), 1.0, 0.0, g); box(0.12, 0.08, 0.12, 0xfacc15, -(w / 2 - 0.7), 1.0, 0.0, g); box(0.12, 0.08, 0.12, 0x22c55e, -(w / 2 - 0.9), 1.0, 0.0, g); }
    if (id === "sosmed") { box(0.2, 0.04, 0.36, 0x111111, -(w / 2 - 0.5), 0.99, 0.05, g); }
    if (id === "direktur") { box(0.5, 0.1, 0.16, 0xfacc15, 0, 0.98, d / 2 - 0.25, g); }
  }

  const DEF = {
    direktur:  { nama: "Direktur",     baju: 0x1e3a8a, celana: 0x263238, rambut: 0x1b1b1b, kulit: 0xefc29a, aks: "dasi",     layar: 0x60a5fa, kursi: [-5.0, 1.0],  hadap: -Math.PI / 2 },
    penjadwal: { nama: "Penjadwal",    baju: 0xf59e0b, celana: 0x455a64, rambut: 0x3e2723, kulit: 0xf2c9a0, aks: "topi",     layar: 0xfbbf24, kursi: [-3.2, -3.0], hadap: Math.PI },
    penulis:   { nama: "Penulis",      baju: 0x16a34a, celana: 0x37474f, rambut: 0x212121, kulit: 0xe8b88a, aks: "kacamata", layar: 0x4ade80, kursi: [-0.4, -3.0], hadap: Math.PI },
    desainer:  { nama: "Desainer",     baju: 0x9333ea, celana: 0x37474f, rambut: 0x6d4c41, kulit: 0xf5d0b0, aks: "baret",    layar: 0xc084fc, kursi: [2.4, -3.0],  hadap: Math.PI },
    sosmed:    { nama: "Admin Sosmed", baju: 0xe11d48, celana: 0x263238, rambut: 0x111111, kulit: 0xf0c8a0, aks: "headset",  layar: 0xfb7185, kursi: [5.0, -3.0],  hadap: Math.PI }
  };
  meja("direktur", -6.3, 1.0, Math.PI / 2, 2.6, 1.2, DEF.direktur.layar);
  meja("penjadwal", -3.2, -4.3, 0, 2.2, 1.2, DEF.penjadwal.layar);
  meja("penulis", -0.4, -4.3, 0, 2.2, 1.2, DEF.penulis.layar);
  meja("desainer", 2.4, -4.3, 0, 2.2, 1.2, DEF.desainer.layar);
  meja("sosmed", 5.0, -4.3, 0, 2.2, 1.2, DEF.sosmed.layar);

  // kursi
  ROLES.forEach((id) => {
    const d = DEF[id];
    const hx = Math.sin(d.hadap), hz = Math.cos(d.hadap);
    box(0.66, 0.1, 0.66, 0x546e7a, d.kursi[0] - hx * 0.05, 0.45, d.kursi[1] - hz * 0.05);
    box(Math.abs(hz) > 0.5 ? 0.66 : 0.1, 0.65, Math.abs(hx) > 0.5 ? 0.66 : 0.1, 0x455a64,
      d.kursi[0] - hx * 0.4, 0.85, d.kursi[1] - hz * 0.4);
    box(0.1, 0.4, 0.1, 0x37474f, d.kursi[0] - hx * 0.05, 0.22, d.kursi[1] - hz * 0.05);
  });

  /* --- Orang kartun (chibi): kepala besar, wajah, aksesori sesuai peran --- */
  function buatOrang(def) {
    const g = new THREE.Group();
    box(0.72, 0.75, 0.45, def.baju, 0, 0.93, 0, g);                   // badan
    if (def.aks === "dasi") {
      box(0.34, 0.1, 0.03, 0xffffff, 0, 1.27, 0.235, g);
      box(0.12, 0.45, 0.03, 0xdc2626, 0, 0.98, 0.237, g);
    }
    const head = new THREE.Group();
    head.position.set(0, 1.72, 0);
    box(0.82, 0.8, 0.8, def.kulit, 0, 0, 0, head);
    box(0.88, 0.26, 0.88, def.rambut, 0, 0.4, -0.02, head);           // rambut atas
    box(0.88, 0.62, 0.14, def.rambut, 0, 0.08, -0.4, head);           // rambut belakang
    box(0.12, 0.42, 0.7, def.rambut, -0.43, 0.2, -0.02, head);
    box(0.12, 0.42, 0.7, def.rambut, 0.43, 0.2, -0.02, head);
    box(0.72, 0.14, 0.1, def.rambut, 0, 0.31, 0.4, head);             // poni
    [-1, 1].forEach((sx2) => {
      box(0.1, 0.17, 0.02, 0x111111, sx2 * 0.18, -0.02, 0.41, head);   // mata
      box(0.12, 0.07, 0.02, 0xf48fb1, sx2 * 0.28, -0.15, 0.41, head);  // pipi
    });
    box(0.2, 0.04, 0.02, 0x8d2f2f, 0, -0.2, 0.41, head);              // senyum
    if (def.aks === "kacamata") {
      [-1, 1].forEach((sx2) => {
        box(0.3, 0.04, 0.02, 0x222222, sx2 * 0.18, 0.1, 0.43, head);
        box(0.3, 0.04, 0.02, 0x222222, sx2 * 0.18, -0.14, 0.43, head);
        box(0.04, 0.26, 0.02, 0x222222, sx2 * 0.18 - 0.14, -0.02, 0.43, head);
        box(0.04, 0.26, 0.02, 0x222222, sx2 * 0.18 + 0.14, -0.02, 0.43, head);
      });
      box(0.08, 0.04, 0.02, 0x222222, 0, 0.04, 0.43, head);
    }
    if (def.aks === "topi") {
      box(0.94, 0.2, 0.94, 0xfbbf24, 0, 0.58, 0, head);
      box(0.22, 0.22, 0.22, 0xffffff, 0, 0.78, 0, head);
    }
    if (def.aks === "baret") {
      box(0.98, 0.12, 0.98, 0x6b21a8, 0.04, 0.55, 0, head);
      box(0.16, 0.14, 0.16, 0x6b21a8, 0.04, 0.66, 0, head);
    }
    if (def.aks === "headset") {
      box(0.94, 0.07, 0.12, 0x111111, 0, 0.55, 0, head);
      box(0.12, 0.28, 0.28, 0x111111, -0.47, 0, 0, head);
      box(0.12, 0.28, 0.28, 0x111111, 0.47, 0, 0, head);
      box(0.05, 0.05, 0.34, 0x111111, 0.4, -0.22, 0.22, head);
    }
    g.add(head);
    const lengan = (sx2) => {
      const a = new THREE.Group();
      a.position.set(sx2 * 0.47, 1.25, 0);
      box(0.2, 0.42, 0.2, def.baju, 0, -0.21, 0, a);
      box(0.2, 0.24, 0.2, def.kulit, 0, -0.54, 0, a);
      g.add(a);
      return a;
    };
    const kaki = (sx2) => {
      const l = new THREE.Group();
      l.position.set(sx2 * 0.18, 0.55, 0);
      box(0.28, 0.55, 0.28, def.celana, 0, -0.275, 0, l);
      box(0.3, 0.12, 0.38, 0x263238, 0, -0.5, 0.04, l);
      g.add(l);
      return l;
    };
    const bayangGeo = new THREE.CircleGeometry(0.5, 12);
    geos.push(bayangGeo);
    const bayang = new THREE.Mesh(bayangGeo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 }));
    bayang.rotation.x = -Math.PI / 2;
    bayang.position.y = 0.06;
    scene.add(bayang);
    scene.add(g);
    return { g, head, armL: lengan(-1), armR: lengan(1), legL: kaki(-1), legR: kaki(1), bayang };
  }

  /* --- Kebiasaan santai: tiap karakter punya zona sendiri + tempat favorit (satu orang per tempat) --- */
  const LOUNGE = { x0: -3.4, x1: 4.6, z0: -0.2, z1: 3.9 };
  const lebarZona = (LOUNGE.x1 - LOUNGE.x0) / ROLES.length;
  const titikZona = (idx) => {
    const a = Math.max(LOUNGE.x0, LOUNGE.x0 + idx * lebarZona - 0.4);
    const b = Math.min(LOUNGE.x1, LOUNGE.x0 + (idx + 1) * lebarZona + 0.4);
    return { x: a + Math.random() * (b - a), z: LOUNGE.z0 + Math.random() * (LOUNGE.z1 - LOUNGE.z0) };
  };
  const POI = [
    { id: "sofa1",   x: 6.0,  z: 1.5,  hadap: -Math.PI / 2, pose: "sit",   teks: "Istirahat dulu",       dur: [8, 14] },
    { id: "sofa2",   x: 6.0,  z: 2.6,  hadap: -Math.PI / 2, pose: "sit",   teks: "Istirahat dulu",       dur: [8, 14] },
    { id: "galon",   x: 5.4,  z: -2.2, hadap: Math.PI / 2,  pose: "minum", teks: "Minum air godogan",    dur: [4, 7] },
    { id: "jendela", x: -6.1, z: -2.2, hadap: -Math.PI / 2, pose: "lihat", teks: "Melihat keluar",       dur: [5, 9] },
    { id: "tanaman", x: -5.4, z: 3.6,  hadap: -Math.PI / 2, pose: "lihat", teks: "Melihat tanaman",      dur: [4, 8] }
  ];
  POI.forEach((p) => { p.dipakai = null; });
  const acak = (a, b) => a + Math.random() * (b - a);

  /* --- Label HTML di atas karakter --- */
  const chars = ROLES.map((id, idx) => {
    const d = DEF[id];
    const lab = document.createElement("div");
    lab.className = "kt-lab";
    lab.innerHTML = `<span class="kt-bub"></span><span class="kt-nama">${esc(d.nama)}</span>`;
    host.appendChild(lab);
    const p = titikZona(idx);
    return {
      id, idx, def: d, lab,
      bub: lab.querySelector(".kt-bub"),
      model: buatOrang(d),
      x: p.x, z: p.z, hadap: Math.random() * 6.28,
      sasaran: null, poi: null, tinggal: 0, tunggu: acak(0.5, 3),
      kunci: ""
    };
  });

  let peran = null;
  function setPeran(map) {
    peran = map;
    ROLES.forEach((id) => {
      const aktif = map && map[id] && map[id].mode !== "idle";
      if (!aktif) layar[id].mesh.material.color.setHex(0x2c3e50);
    });
  }

  /* --- Gerak --- */
  const SPEED = 2.4;
  function jalanKe(c, tx, tz, dt) {
    const dx = tx - c.x, dz = tz - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.06) { c.x = tx; c.z = tz; return true; }
    const s = Math.min(d, SPEED * dt);
    c.x += dx / d * s; c.z += dz / d * s;
    c.hadap = Math.atan2(dx, dz);
    return false;
  }
  function lepasPoi(c) {
    if (c.poi) { c.poi.dipakai = null; c.poi = null; }
    if (c.sasaran && c.sasaran.poi) { c.sasaran.poi.dipakai = null; }
    c.sasaran = null;
  }

  function terapkanPose(c, pose, t) {
    const m = c.model;
    m.armL.rotation.set(0, 0, 0); m.armR.rotation.set(0, 0, 0);
    m.legL.rotation.set(0, 0, 0); m.legR.rotation.set(0, 0, 0);
    m.head.rotation.set(0, 0, 0);
    m.g.position.y = 0;
    const duduk = Math.PI / 2;
    switch (pose) {
      case "walk": {
        const s = Math.sin(t * 10) * 0.75;
        m.legL.rotation.x = s; m.legR.rotation.x = -s;
        m.armL.rotation.x = -s * 0.8; m.armR.rotation.x = s * 0.8;
        m.g.position.y = Math.abs(Math.sin(t * 10)) * 0.09;
        m.head.rotation.z = Math.sin(t * 10) * 0.05;
        break;
      }
      case "work":
        m.legL.rotation.x = m.legR.rotation.x = -duduk;
        m.armL.rotation.x = -1.15 + Math.sin(t * 14) * 0.2;
        m.armR.rotation.x = -1.15 + Math.sin(t * 14 + 1.6) * 0.2;
        m.head.rotation.x = 0.12 + Math.sin(t * 3) * 0.05;
        m.g.position.y = Math.abs(Math.sin(t * 14)) * 0.02;
        break;
      case "wait":
        m.legL.rotation.x = m.legR.rotation.x = -duduk;
        m.armR.rotation.z = Math.PI * 0.85 + Math.sin(t * 8) * 0.3;
        m.armL.rotation.x = -0.8;
        m.head.rotation.y = Math.sin(t * 1.5) * 0.35;
        break;
      case "alert":
        m.legL.rotation.x = m.legR.rotation.x = -duduk;
        m.armL.rotation.z = -Math.PI * 0.8 + Math.sin(t * 12) * 0.2;
        m.armR.rotation.z = Math.PI * 0.8 - Math.sin(t * 12) * 0.2;
        m.head.rotation.y = Math.sin(t * 14) * 0.4;
        break;
      case "party":
        m.armR.rotation.z = Math.PI * 0.85 + Math.sin(t * 12) * 0.2;
        m.armL.rotation.z = -Math.PI * 0.85 - Math.sin(t * 12) * 0.2;
        m.g.position.y = Math.abs(Math.sin(t * 7)) * 0.7;
        m.head.rotation.z = Math.sin(t * 7) * 0.12;
        break;
      case "sit":
        m.legL.rotation.x = m.legR.rotation.x = -duduk;
        m.armL.rotation.x = -0.45; m.armR.rotation.x = -0.45;
        m.head.rotation.y = Math.sin(t * 0.8 + c.idx) * 0.3;
        break;
      case "minum":
        m.armR.rotation.x = -2.4 + Math.sin(t * 3) * 0.08;
        m.head.rotation.x = -0.25;
        m.armL.rotation.x = Math.sin(t * 1.6) * 0.06;
        break;
      case "lihat":
        m.head.rotation.y = Math.sin(t * 0.9 + c.idx) * 0.5;
        m.armL.rotation.x = Math.sin(t * 1.6) * 0.06;
        m.armR.rotation.x = -Math.sin(t * 1.6) * 0.06;
        break;
      default: // idle: berdiri santai
        m.armL.rotation.x = Math.sin(t * 1.6) * 0.07;
        m.armR.rotation.x = -Math.sin(t * 1.6) * 0.07;
        m.head.rotation.y = Math.sin(t * 0.9 + c.idx) * 0.3;
        m.g.position.y = Math.abs(Math.sin(t * 2.2 + c.idx)) * 0.03;
    }
  }

  const v = new THREE.Vector3();
  function perbarui(dt, t) {
    const W = host.clientWidth, H = host.clientHeight;
    chars.forEach((c) => {
      const ps = peran && peran[c.id] ? peran[c.id] : { mode: "idle", teks: "" };
      let pose = "idle";
      let teks = ps.teks;
      let mode = ps.mode;

      if (ps.mode !== "idle") {                       // ada tugas nyata -> ke meja
        lepasPoi(c);
        const [sx, sz] = c.def.kursi;
        if (!jalanKe(c, sx, sz, dt)) pose = "walk";
        else { c.hadap = c.def.hadap; pose = ps.mode; }
      } else if (c.poi) {                             // sedang di tempat favorit
        c.hadap = c.poi.hadap;
        pose = c.poi.pose;
        teks = c.poi.teks;
        c.tinggal -= dt;
        if (c.tinggal <= 0) { lepasPoi(c); c.tunggu = acak(1, 3); }
      } else if (c.sasaran) {                         // sedang berjalan
        if (jalanKe(c, c.sasaran.x, c.sasaran.z, dt)) {
          if (c.sasaran.poi) { c.poi = c.sasaran.poi; c.tinggal = acak(c.poi.dur[0], c.poi.dur[1]); }
          else c.tunggu = acak(1.5, 4);
          c.sasaran = null;
        } else pose = "walk";
      } else if (c.tunggu > 0) {
        c.tunggu -= dt;
      } else {                                        // pilih kegiatan santai berikutnya
        const bebas = POI.filter((p) => !p.dipakai);
        if (bebas.length && Math.random() < 0.55) {
          const p = bebas[Math.floor(Math.random() * bebas.length)];
          p.dipakai = c.id;
          c.sasaran = { x: p.x, z: p.z, poi: p };
        } else {
          c.sasaran = titikZona(Math.random() < 0.25 ? Math.floor(Math.random() * ROLES.length) : c.idx);
        }
      }

      c.model.g.position.x = c.x; c.model.g.position.z = c.z;
      c.model.g.rotation.y = c.hadap;
      c.model.bayang.position.x = c.x; c.model.bayang.position.z = c.z;
      terapkanPose(c, pose, t);

      // layar monitor: menyala + berkedip hanya saat bekerja nyata
      if (ps.mode !== "idle") {
        const l = layar[c.id];
        l.mesh.material.color.setHex(Math.floor(t * 4) % 2 ? l.on : l.alt);
      }

      // label
      const kunci = mode + "|" + teks;
      if (kunci !== c.kunci) {
        c.kunci = kunci;
        c.bub.textContent = teks;
        c.bub.className = "kt-bub" + (teks ? " kt-m-" + mode : "");
      }
      v.set(c.x, 2.95, c.z).project(cam);
      c.lab.style.transform =
        `translate(${((v.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  /* --- Ukuran & loop --- */
  function ukur() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(Math.max(1, Math.floor(w / PIX)), Math.max(1, Math.floor(h / PIX)), false);
    let hw = 9.4, hh = hw * h / w;
    if (hh < 7.4) { hh = 7.4; hw = hh * w / h; }
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh;
    cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(ukur);
  ro.observe(host);
  ukur();

  let raf = 0, last = 0, t = 0, mati = false;
  function frame(now) {
    if (mati) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    const ms = now - last;
    if (ms < 33) return;                 // ± 30 fps, hemat baterai
    last = now;
    const dt = Math.min(ms / 1000, 0.1);
    t += dt;
    perbarui(dt, t);
    renderer.render(scene, cam);
  }
  raf = requestAnimationFrame(frame);

  function dispose() {
    mati = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    geos.forEach((g) => g.dispose());
    Object.values(mats).forEach((m) => m.dispose());
    texs.forEach((x) => x.dispose());
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch { /* abaikan */ }
    chars.forEach((c) => c.lab.remove());
    canvas.remove();
  }
  return { setPeran, dispose };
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
      </div>
      <div class="kt-stage" id="ktStage"><div class="kt-loading">Memuat kantor…</div></div>
      <p class="kt-note">Gerak karakter mengikuti data tugas asli. Kalau tidak ada tugas, mereka santai.</p>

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
  function setSibuk(v) {
    sibuk = v;
    kirimBtn.disabled = v;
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
    peran = hitungPeran(tugas, Date.now());
    if (adegan) adegan.setPeran(peran);
  }
  function segarkan() { segarkanPeran(); gambarDaftar(); }

  // 3D dimuat terpisah: kalau gagal (offline / WebGL tidak ada), chat dan daftar tugas tetap jalan
  (async () => {
    try {
      const THREE = await import(THREE_URL);
      if (batal) return;
      stage.innerHTML = "";
      adegan = buatAdegan(THREE, stage);
      if (peran) adegan.setPeran(peran);
    } catch (err) {
      console.error(err);
      if (!batal) stage.innerHTML = `<div class="kt-loading">Tampilan 3D tidak bisa dimuat di perangkat ini. Chat dan daftar tugas tetap berjalan.</div>`;
    }
  })();

  // Data tugas langsung (realtime)
  const q = query(collection(db, "konten_tugas"), orderBy("updatedAt", "desc"), limit(15));
  const stop = onSnapshot(q, (snap) => {
    tugas = snap.docs.map((d) => {
      const x = d.data();
      return { id: d.id, ...x, ms: x.updatedAt && x.updatedAt.toMillis ? x.updatedAt.toMillis() : 0 };
    });
    dot.className = "kt-dot on";
    info.textContent = "Terhubung langsung ke bot";
    segarkan();
  }, (err) => {
    console.error(err);
    dot.className = "kt-dot off";
    info.textContent = "Tidak bisa membaca data tugas (cek izin / internet)";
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
  const tickWaktu = setInterval(() => {
    if (!listEl.contains(document.activeElement)) gambarDaftar();
  }, 30000);

  return () => {
    batal = true;
    clearInterval(tick);
    clearInterval(tickWaktu);
    stop();
    stopChat();
    if (adegan) adegan.dispose();
  };
}
