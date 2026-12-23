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

export const _test = { tahapDari, hitungPeran };

/* ---------- Adegan 3D ---------- */
function campur(hex, k) {            // campur warna dengan putih (untuk kedip layar)
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  const m = (v) => Math.round(v + (255 - v) * k);
  return (m(r) << 16) | (m(g) << 8) | m(b);
}

/* Kantor 1 lantai lebar (x -18..18, z -12..12) + taman di depan (z 12..20), dinding terpotong.
   Belakang: Direktur, meeting, Cyber, mushola. Tengah: meja kerja. Depan: pojok baca, lobi, pantry. */
const LORONG = [-15, -7.25, -1.75, 3.75, 9.25, 14.5];      // celah antar meja
function keLorong(x, z) {                                  // dari titik ke lorong terdekat
  if (z < -5) {
    const d = x < -9 ? -13.5 : (x < 3 ? -3 : (x < 11 ? 7 : 14.5));
    return [{ x: d, z: -5.6 }, { x: d, z: -3.5 }];
  }
  if (z > 12) return [{ x: 0, z: 12.6 }, { x: 0, z: 4 }];
  return [{ x, z: z < 0.5 ? -3.5 : 4 }];
}
function buatRute(x, z, tx, tz) {
  const a = keLorong(x, z), b = keLorong(tx, tz).reverse();
  const p = a[a.length - 1], q = b[0];
  if (p.z !== q.z) {
    const g = LORONG.reduce((m, n) => (Math.abs(p.x - n) + Math.abs(q.x - n) < Math.abs(p.x - m) + Math.abs(q.x - m) ? n : m));
    a.push({ x: g, z: p.z }, { x: g, z: q.z });
  }
  return [...a, ...b, { x: tx, z: tz }];
}

function buatAdegan(THREE, host, panggung) {
  const kecil = (host.clientWidth || 400) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  let dpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, kecil ? 1.5 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const canvas = renderer.domElement;
  canvas.className = "kt-canvas";
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 220);
  const OFS = [40, 37, 40];
  const SIN_EL = 18.5 / Math.hypot(20, 18.5, 20);

  scene.add(new THREE.HemisphereLight(0xe6f2ff, 0xf3e3cf, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(kecil ? 1024 : 2048, kecil ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 100;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  sun.position.set(16, 30, 14);
  scene.add(sun.target);
  const isi = new THREE.DirectionalLight(0xdde8ff, 0.55);
  isi.position.set(-10, 8, 14);
  scene.add(isi);

  let P = scene;                         // induk bangunan yang sedang dibuat (grup lantai)
    /* ---------- Bahan & bentuk (di-cache supaya ringan) ---------- */
  const geos = [], texs = [], mats = {}, cacheGeo = new Map();
  const bahan = (hex, kasar = 0.82) => {
    const k = hex + "|" + kasar;
    return mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ color: hex, roughness: kasar, metalness: 0.02 }));
  };
  const kaca = () => mats.kaca || (mats.kaca = new THREE.MeshStandardMaterial({ color: 0xcfeaf7, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }));
  function geo(nama, ...args) {
    const k = nama + JSON.stringify(args);
    let g = cacheGeo.get(k);
    if (!g) { g = new THREE[nama](...args); cacheGeo.set(k, g); geos.push(g); }
    return g;
  }
  function geoBulat(w, h, d, r) {           // kotak bersudut membulat
    const k = "bulat" + [w, h, d, r].join("|");
    let g = cacheGeo.get(k);
    if (g) return g;
    r = Math.max(0.001, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002));
    g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
    const pos = g.attributes.position, nor = g.attributes.normal;
    const hx = w / 2, hy = h / 2, hz = d / 2;
    const peta = (t, half) => {
      const a = Math.round(t * 4);
      return a <= -2 ? -half : a === -1 ? -(half - r) : a === 0 ? 0 : a === 1 ? half - r : half;
    };
    const jepit = (v, m) => Math.max(-m, Math.min(m, v));
    for (let i = 0; i < pos.count; i++) {
      const x = peta(pos.getX(i), hx), y = peta(pos.getY(i), hy), z = peta(pos.getZ(i), hz);
      const ix = jepit(x, hx - r), iy = jepit(y, hy - r), iz = jepit(z, hz - r);
      let dx = x - ix, dy = y - iy, dz = z - iz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-6) { dx /= len; dy /= len; dz /= len; }
      else { dx = nor.getX(i); dy = nor.getY(i); dz = nor.getZ(i); }
      pos.setXYZ(i, ix + dx * r, iy + dy * r, iz + dz * r);
      nor.setXYZ(i, dx, dy, dz);
    }
    cacheGeo.set(k, g);
    geos.push(g);
    return g;
  }
  function pasang(m, x, y, z, parent, opt) {
    m.position.set(x, y, z);
    m.castShadow = !(opt && opt.bayang === false);
    m.receiveShadow = !(opt && opt.terima === false);
    if (!(opt && opt.hidup)) { m.updateMatrix(); m.matrixAutoUpdate = false; }
    (parent || P).add(m);
    return m;
  }
  // kotak(lebar, tinggi, dalam, warna, x, y, z, induk, {r: radius sudut, kasar, bayang, terima, hidup})
  function kotak(w, h, d, hex, x, y, z, parent, opt) {
    const o = opt || {};
    const g = o.r ? geoBulat(w, h, d, o.r) : geo("BoxGeometry", w, h, d);
    return pasang(new THREE.Mesh(g, o.bahan || bahan(hex, o.kasar)), x, y, z, parent, o);
  }
  function bentuk(nama, args, hex, x, y, z, parent, opt) {
    const o = opt || {};
    return pasang(new THREE.Mesh(geo(nama, ...args), o.bahan || bahan(hex, o.kasar)), x, y, z, parent, o);
  }
  function papanTeks(teks, lebar, tinggi, warnaLatar, warnaTeks, x, y, z, rotY, ukFont) {
    const c = document.createElement("canvas");
    c.width = 512; c.height = Math.max(64, Math.round(512 * tinggi / lebar));
    const t = c.getContext("2d");
    t.fillStyle = warnaLatar; t.fillRect(0, 0, c.width, c.height);
    t.fillStyle = "rgba(255,255,255,.18)"; t.fillRect(0, 0, c.width, 6); t.fillRect(0, c.height - 6, c.width, 6);
    t.fillStyle = warnaTeks;
    t.font = "bold " + (ukFont || 56) + "px sans-serif";
    t.textAlign = "center"; t.textBaseline = "middle";
    t.fillText(teks, c.width / 2, c.height / 2 + 3);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    texs.push(tex);
    const m = new THREE.Mesh(geo("PlaneGeometry", lebar, tinggi), new THREE.MeshBasicMaterial({ map: tex }));
    m.rotation.y = rotY || 0;
    return pasang(m, x, y, z, P, { bayang: false, terima: false });
  }
  function gambarDinding(lukis, lebar, tinggi, x, y, z, rotY, px, py) {
    const c = document.createElement("canvas");
    c.width = px; c.height = py;
    lukis(c.getContext("2d"), px, py);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    texs.push(tex);
    const m = new THREE.Mesh(geo("PlaneGeometry", lebar, tinggi), new THREE.MeshBasicMaterial({ map: tex }));
    m.rotation.y = rotY || 0;
    return pasang(m, x, y, z, P, { bayang: false, terima: false });
  }

  /* ---------- Tekstur kayu & lantai ---------- */
  const kayu = document.createElement("canvas");
  kayu.width = 256; kayu.height = 256;
  const kx = kayu.getContext("2d");
  const warnaPapan = ["#e9e2d6", "#e6dfd2", "#ebe5da", "#e4ddd0"];
  for (let i = 0; i < 8; i++) {
    kx.fillStyle = warnaPapan[i % 4]; kx.fillRect(0, i * 32, 256, 32);
    kx.fillStyle = "rgba(120,105,85,.16)"; kx.fillRect(0, i * 32, 256, 2);
    kx.fillRect((i * 71) % 256, i * 32, 2, 32);
  }
  const kayuTex = new THREE.CanvasTexture(kayu);
  kayuTex.colorSpace = THREE.SRGBColorSpace;
  kayuTex.wrapS = THREE.RepeatWrapping; kayuTex.wrapT = THREE.RepeatWrapping;
  kayuTex.anisotropy = 4;
  texs.push(kayuTex);
  const matKayu = new THREE.MeshStandardMaterial({ map: kayuTex, roughness: 0.75 });
  function papanLantai(x0, x1, z0, z1, mat) {
    const w = x1 - x0, d = z1 - z0;
    const k = "pl" + w + "|" + d;
    let g = cacheGeo.get(k);
    if (!g) {
      g = new THREE.PlaneGeometry(w, d);
      const uv = g.attributes && g.attributes.uv;
      if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 4, uv.getY(i) * d / 4);
      cacheGeo.set(k, g); geos.push(g);
    }
    const m = new THREE.Mesh(g, mat || matKayu);
    m.rotation.x = -Math.PI / 2;
    return pasang(m, (x0 + x1) / 2, 0.005, (z0 + z1) / 2, P, { bayang: false });
  }

  /* ---------- Perabot umum ---------- */
  const layar = {};
  const DEF = {
    direktur:  { nama: "Direktur",       baju: 0x1e3a8a, celana: 0x1f2937, rambut: 0x171717, kulit: 0xf6cfaa, aks: "dasi",     rb: "rapi",   jas: true,  layar: 0x60a5fa, lantai: 4 },
    penjadwal: { nama: "Penjadwal",      baju: 0xf97316, celana: 0x374151, rambut: 0x3e2723, kulit: 0xf6cfaa, aks: "topi",     rb: "pendek", rompi: true, layar: 0xfbbf24, lantai: 3 },
    editor:    { nama: "Editor QC",      baju: 0x14b8a6, celana: 0x374151, rambut: 0x1f1f1f, kulit: 0xf0c29a, aks: "kacamata", rb: "rapi",   layar: 0x5eead4, lantai: 3 },
    cyber:     { nama: "Cyber Security", baju: 0x1e3a8a, celana: 0x111827, rambut: 0x0f0f0f, kulit: 0xf6cfaa, aks: "dasi",     rb: "jambul", jas: true,  layar: 0x22c55e, lantai: 3 },
    penulis:   { nama: "Penulis",        baju: 0x22c55e, celana: 0x374151, rambut: 0x1f1f1f, kulit: 0xf0c29a, aks: "kacamata", rb: "pendek", layar: 0x4ade80, lantai: 2 },
    desainer:  { nama: "Desainer",       baju: 0x9333ea, celana: 0x1e3a5f, rambut: 0x4b2e1f, kulit: 0xf8d8bb, aks: "",         rb: "panjang", cewek: true, layar: 0xc084fc, lantai: 2 },
    sosmed:    { nama: "Admin Sosmed",   baju: 0xdc2626, celana: 0x1f2937, rambut: 0x2a1a14, kulit: 0xf8d8bb, aks: "headset",  rb: "panjang", cewek: true, layar: 0xfb7185, lantai: 2 },
    ob:        { nama: "Office Boy",     baju: 0xf97316, celana: 0x1f2937, rambut: 0x4a3328, kulit: 0xe9b98b, aks: "topiOB",   rb: "pendek", rompi: true, layar: 0, lantai: 1 }
  };

  function telepon(parent, x, y, z) {
    kotak(0.28, 0.08, 0.22, 0x1f2937, x, y + 0.04, z, parent, { r: 0.03 });
    kotak(0.34, 0.05, 0.08, 0x111827, x, y + 0.11, z - 0.02, parent, { r: 0.025 });
    kotak(0.12, 0.012, 0.1, 0xcbd5e1, x, y + 0.085, z + 0.06, parent, { bayang: false });
  }
  function kursi(x, z, hadap, warna) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = hadap; P.add(g);
    kotak(0.78, 0.14, 0.78, warna, 0, 0.5, 0, g, { r: 0.06 });
    kotak(0.74, 0.9, 0.12, warna, 0, 1.0, -0.4, g, { r: 0.07 });
    bentuk("CylinderGeometry", [0.06, 0.06, 0.42, 10], 0x2f3a45, 0, 0.27, 0, g);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      kotak(0.46, 0.06, 0.08, 0x2f3a45, Math.cos(a) * 0.23, 0.08, Math.sin(a) * 0.23, g, { r: 0.02 }).rotation.y = -a;
    }
    return g;
  }
  function kursiMini(x, z, hadap, warna) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = hadap; P.add(g);
    kotak(0.62, 0.1, 0.62, warna, 0, 0.5, 0, g, { r: 0.04 });
    kotak(0.62, 0.62, 0.09, warna, 0, 0.86, -0.3, g, { r: 0.05 });
    kotak(0.1, 0.46, 0.1, 0x2f3a45, 0, 0.25, 0, g);
    return g;
  }
  function rak(x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY || 0; P.add(g);
    kotak(1.6, 2.4, 0.5, 0xa97f55, 0, 1.2, 0, g, { r: 0.04 });
    kotak(1.4, 0.04, 0.46, 0xe9d8bd, 0, 0.8, 0.02, g, { bayang: false });
    kotak(1.4, 0.04, 0.46, 0xe9d8bd, 0, 1.6, 0.02, g, { bayang: false });
    const buku = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0x8b5cf6, 0x14b8a6];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) kotak(0.14, 0.4 + (i % 3) * 0.05, 0.3, buku[(i + r) % 6], -0.55 + i * 0.22, 0.4 + r * 0.8 + 0.1, 0.06, g, { bayang: false });
    return g;
  }
  function tanaman(x, z, tinggi) {
    const t = tinggi || 1.6;
    bentuk("CylinderGeometry", [0.42, 0.32, 0.55, 14], 0xf1eee7, x, 0.28, z, P);
    bentuk("CylinderGeometry", [0.4, 0.4, 0.06, 14], 0x4a2f1b, x, 0.56, z, P, { bayang: false });
    bentuk("SphereGeometry", [0.62, 14, 10], 0x4e7a52, x, 0.55 + t * 0.35, z, P);
    bentuk("SphereGeometry", [0.46, 12, 9], 0x66936a, x + 0.22, 0.55 + t * 0.62, z - 0.1, P);
    bentuk("SphereGeometry", [0.38, 12, 9], 0x7fa880, x - 0.18, 0.55 + t * 0.8, z + 0.08, P);
  }
  function karpet(cx, cz, w, d, warna) {
    kotak(w, 0.04, d, warna, cx, 0.03, cz, P, { r: 0.015, bayang: false });
    kotak(w - 0.5, 0.05, d - 0.5, campur(warna, 0.35), cx, 0.035, cz, P, { r: 0.015, bayang: false });
  }
  function sekatZ(x, z0, z1) {
    const len = z1 - z0, zc = (z0 + z1) / 2;
    kotak(0.26, 1.05, len, 0xfffaf0, x, 0.525, zc, P, { r: 0.05 });
    kotak(0.1, 1.7, len - 0.1, 0, x, 1.9, zc, P, { bahan: kaca(), bayang: false, terima: false });
  }
  function pagarKaca(x, z, panjang, sumbu) {      // sumbu "x": memanjang ke arah x; "z": ke arah z
    const w = sumbu === "x" ? panjang : 0.1, d = sumbu === "x" ? 0.1 : panjang;
    kotak(w, 0.95, d, 0, x, 0.5, z, P, { bahan: kaca(), bayang: false, terima: false });
    kotak(sumbu === "x" ? panjang : 0.12, 0.08, sumbu === "x" ? 0.12 : panjang, LIS, x, 1.0, z, P, { r: 0.03, bayang: false });
  }
  function jendela(x, y, z, rotY, lebar, tinggi) {
    kotak(lebar + 0.3, tinggi + 0.3, 0.14, 0x4a4f52, x, y, z, P, { r: 0.04, bayang: false }).rotation.y = rotY;
    gambarDinding((t, w, h) => {
      const g = t.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#cfdcdf"); g.addColorStop(1, "#eef3f2");
      t.fillStyle = g; t.fillRect(0, 0, w, h);
      t.fillStyle = "rgba(255,255,255,.85)";
      t.beginPath(); t.arc(w * 0.28, h * 0.35, h * 0.12, 0, 6.3); t.arc(w * 0.36, h * 0.37, h * 0.15, 0, 6.3); t.arc(w * 0.45, h * 0.35, h * 0.11, 0, 6.3); t.fill();
      t.strokeStyle = "#4a4f52"; t.lineWidth = 8; t.beginPath(); t.moveTo(w / 2, 0); t.lineTo(w / 2, h); t.moveTo(0, h / 2); t.lineTo(w, h / 2); t.stroke();
    }, lebar, tinggi, x + Math.sin(rotY) * 0.09, y, z + Math.cos(rotY) * 0.09, rotY, 160, 120);
  }
  function papanKecil(teks, x, y, z, rotY, warna) {
    papanTeks(teks, 2.6, 0.5, warna, "#ffffff", x, y, z, rotY, 40);
  }

  // meja kerja + monitor + telepon (+ pernik khas tiap peran)
  function meja(id, cx, cz, rotY, w, d, warnaLayar) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    P.add(g);
    kotak(w, 0.1, d, 0xc99b6d, 0, 0.92, 0, g, { r: 0.04 });
    kotak(0.12, 0.88, d - 0.1, 0x8b6a47, -(w / 2 - 0.1), 0.44, 0, g, { r: 0.03 });
    kotak(0.12, 0.88, d - 0.1, 0x8b6a47, w / 2 - 0.1, 0.44, 0, g, { r: 0.03 });
    kotak(w - 0.3, 0.6, 0.06, 0x9c7a55, 0, 0.55, -(d / 2 - 0.12), g, { bayang: false });
    kotak(0.8, 0.62, d - 0.3, 0x2b2f33, w / 2 - 0.62, 0.55, 0.02, g, { r: 0.04 });
    kotak(0.7, 0.06, 0.26, 0xf1efe9, w / 2 - 0.62, 0.62, d / 2 - 0.12, g, { r: 0.02, bayang: false });
    kotak(0.62, 0.05, 0.28, 0x3b4252, -0.1, 0.99, 0.25, g, { r: 0.02 });
    kotak(0.16, 0.34, 0.12, 0x56616e, 0, 1.17, -0.18, g, { r: 0.04 });
    kotak(1.34, 0.82, 0.1, 0x20262e, 0, 1.62, -0.24, g, { r: 0.07 });
    const s = new THREE.Mesh(geo("PlaneGeometry", 1.2, 0.68), new THREE.MeshBasicMaterial({ color: 0x2c3e50 }));
    pasang(s, 0, 1.62, -0.185, g, { bayang: false, terima: false, hidup: true });
    layar[id] = { mesh: s, on: warnaLayar, alt: campur(warnaLayar, 0.45) };
    bentuk("CylinderGeometry", [0.11, 0.1, 0.22, 14], 0xffffff, w / 2 - 0.45, 1.08, 0.28, g);
    bentuk("CylinderGeometry", [0.095, 0.095, 0.02, 14], 0x6b3f1d, w / 2 - 0.45, 1.19, 0.28, g, { bayang: false });
    kotak(0.46, 0.03, 0.34, 0xffffff, -(w / 2 - 0.65), 0.985, 0.1, g, { r: 0.01 });
    telepon(g, 1.0, 0.97, 0.3);
    if (id === "penjadwal") { kotak(0.38, 0.38, 0.06, 0xfde68a, w / 2 - 0.4, 1.2, -0.3, g, { r: 0.02 }); kotak(0.3, 0.28, 0.5, 0xfff7d6, -(w / 2 - 0.5), 1.12, -0.1, g, { r: 0.03 }); }
    if (id === "penulis") { kotak(0.5, 0.1, 0.36, 0x3b82f6, -(w / 2 - 0.7), 1.04, 0.05, g, { r: 0.03 }); kotak(0.05, 0.36, 0.05, 0x374151, -(w / 2 - 0.4), 1.2, -0.3, g); kotak(0.38, 0.05, 0.05, 0x374151, -(w / 2 - 0.55), 1.38, -0.3, g); bentuk("SphereGeometry", [0.12, 12, 8], 0xfacc15, -(w / 2 - 0.72), 1.42, -0.3, g); }
    if (id === "desainer") { kotak(0.6, 0.04, 0.42, 0x111827, -(w / 2 - 0.8), 0.99, 0.35, g, { r: 0.02 }); [0xef4444, 0xfacc15, 0x22c55e, 0x3b82f6].forEach((c, i) => kotak(0.1, 0.07, 0.1, c, -(w / 2 - 0.35) + i * 0.13, 1.0, -0.1, g, { r: 0.03 })); }
    if (id === "sosmed") { kotak(0.2, 0.05, 0.36, 0x111827, -(w / 2 - 0.55), 0.99, 0.1, g, { r: 0.02 }); bentuk("TorusGeometry", [0.15, 0.03, 8, 16], 0xe11d48, -(w / 2 - 1.0), 1.1, 0.3, g).rotation.x = Math.PI / 2; }
    if (id === "direktur") { kotak(0.64, 0.12, 0.18, 0xfacc15, 0, 1.0, d / 2 - 0.22, g, { r: 0.04 }); bentuk("CylinderGeometry", [0.07, 0.07, 0.5, 10], 0x2d3748, -(w / 2 - 0.5), 1.2, -0.25, g); }
    if (id === "editor") { kotak(0.5, 0.12, 0.38, 0xffffff, -(w / 2 - 0.7), 1.0, 0.05, g, { r: 0.02 }); kotak(0.5, 0.1, 0.38, 0xfef3c7, -(w / 2 - 0.72), 1.11, 0.04, g, { r: 0.02 }); bentuk("TorusGeometry", [0.12, 0.025, 8, 16], 0x0d9488, -(w / 2 - 1.3), 1.02, 0.35, g).rotation.x = Math.PI / 2; }
    if (id === "cyber") {
      [-1, 1].forEach((sx) => {
        kotak(0.9, 0.62, 0.08, 0x111827, sx * 1.25, 1.45, -0.05, g, { r: 0.05 }).rotation.y = -sx * 0.45;
        const sm = new THREE.Mesh(geo("PlaneGeometry", 0.78, 0.5), new THREE.MeshBasicMaterial({ color: 0x052e16 }));
        sm.position.set(sx * 1.25 - sx * 0.02, 1.45, -0.0); sm.rotation.y = -sx * 0.45;
        const dd = 0.052; sm.position.x += Math.sin(-sx * 0.45) * dd; sm.position.z += Math.cos(-sx * 0.45) * dd;
        pasang(sm, sm.position.x, sm.position.y, sm.position.z, g, { bayang: false, terima: false, hidup: true });
      });
      kotak(0.7, 0.04, 0.26, 0x14532d, 0.9, 0.985, 0.28, g, { r: 0.02 });
    }
    return g;
  }

  /* ---------- Ruang & perabot kantor ---------- */
  const KREM = 0xf6f3ec, KAYU = 0xbd8c5f, SAGE = 0x6f8a70, GELAP = 0x25292d;
  const POI = [];
  const acak = (a, b) => a + Math.random() * (b - a);
  const poi = (id, x, z, hadap, pose, teks, untuk) => POI.push({ id, x, z, hadap, pose, teks, untuk, dur: [8, 14] });
  const papan = (teks, x, z) => {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 112;
    const t = c.getContext("2d");
    t.beginPath(); t.roundRect(4, 4, 504, 104, 26);
    t.fillStyle = "#1456c8"; t.fill();
    t.lineWidth = 8; t.strokeStyle = "#ffffff"; t.stroke();
    t.fillStyle = "#ffffff"; t.font = "bold 54px sans-serif";
    t.textAlign = "center"; t.textBaseline = "middle";
    t.fillText(teks, 256, 60, 470);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    texs.push(tex);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false });
    mats["papan" + teks] = mat;
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, 3.4, z); sp.scale.set(4.2, 0.92, 1); sp.renderOrder = 10;
    P.add(sp);
  };
  function logoDinding(x, y, z, w, h) {
    const c = document.createElement("canvas");
    c.width = 768; c.height = Math.round(768 * h / w);
    const t = c.getContext("2d");
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    texs.push(tex);
    const lukis = (img) => {
      const W = c.width, H = c.height;
      t.fillStyle = "#ffffff"; t.fillRect(0, 0, W, H);
      t.textAlign = "center"; t.textBaseline = "middle";
      t.font = "bold " + Math.round(H * 0.19) + "px sans-serif";
      t.fillStyle = "#1456c8"; t.fillText("FAMILI", W * (img ? 0.68 : 0.5), H * 0.38, W * 0.55);
      t.fillStyle = "#f57c00"; t.fillText("WATER", W * (img ? 0.68 : 0.5), H * 0.64, W * 0.55);
      if (img) {
        const k = Math.min(W * 0.34 / img.width, H * 0.84 / img.height);
        t.drawImage(img, W * 0.21 - img.width * k / 2, H / 2 - img.height * k / 2, img.width * k, img.height * k);
      }
      tex.needsUpdate = true;
    };
    lukis(null);
    const img = new Image();
    img.onload = () => lukis(img);
    img.src = new URL("./logo.png", document.baseURI).href;
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    mats["logo" + w + "|" + x] = mat;
    pasang(new THREE.Mesh(geo("PlaneGeometry", w, h), mat), x, y, z, P, { bayang: false, terima: false });
  }
  function pohon(x, z, k) {
    bentuk("CylinderGeometry", [0.18, 0.26, 1.6, 8], 0x7a5230, x, 0.5, z, P);
    [[0, 2, 0, 1.2, 0x2f8f46], [0.6, 2.6, -0.3, 0.85, 0x45a857], [-0.5, 2.7, 0.3, 0.75, 0x5cbc63]].forEach(([dx, y, dz, r, w]) =>
      bentuk("SphereGeometry", [r * (k || 1), 12, 9], w, x + dx, y, z + dz, P));
  }
  function semak(x, z) {
    bentuk("SphereGeometry", [0.5, 10, 8], 0x3d9a4c, x, -0.05, z, P);
    bentuk("SphereGeometry", [0.34, 8, 6], 0x5cbc63, x + 0.4, -0.1, z + 0.15, P);
  }
  function taman() {
    kotak(56, 0.3, 42, 0x63ad52, 0, -0.75, 3, P, { bayang: false });
    kotak(3, 0.05, 11, 0xd9d2c3, 0, -0.56, 17.8, P, { bayang: false });
    [-24, -19.5].forEach((x) => { for (let z = -15; z <= 21; z += 5) pohon(x + (z % 2), z); });
    [21.5, 25].forEach((x) => { for (let z = -15; z <= 21; z += 6) pohon(x, z + (x % 3)); });
    for (let x = -14; x <= 17; x += 4.4) pohon(x, -15.5);
    for (let x = -17; x <= 17; x += 1.7) if (Math.abs(x) > 2.4) { semak(x, 13.2); semak(x, 22.3); }
    bentuk("CylinderGeometry", [2.9, 2.9, 0.3, 28], 0x9aa1a8, -7, -0.5, 18, P);
    bentuk("CylinderGeometry", [2.5, 2.5, 0.34, 28], 0x3fa9e6, -7, -0.46, 18, P, { kasar: 0.15 });
    [[-8.6, 15.9, 0.8], [-7.2, 15.6, 1.1], [-5.8, 15.9, 0.8], [-9.6, 17, 0.5], [-4.4, 17.2, 0.5]].forEach(([x, z, r]) =>
      bentuk("DodecahedronGeometry", [r], 0x7d8288, x, 0, z, P));
    kotak(0.9, 1.3, 0.12, 0xbfe8ff, -7.2, 0.3, 16.6, P, { kasar: 0.1 });
    [-16.3, -12.7].forEach((x) => [15.6, 18.8].forEach((z) => kotak(0.22, 2.8, 0.22, KAYU, x, 0.8, z, P)));
    bentuk("ConeGeometry", [3.2, 1.3, 4], 0x4a5058, -14.5, 2.85, 17.2, P).rotation.y = Math.PI / 4;
    pasang(P.children[P.children.length - 1], -14.5, 2.85, 17.2, P);
    kotak(3.2, 0.2, 2.8, KAYU, -14.5, -0.45, 17.2, P);
    [-14.5, 7, 13].forEach((x, i) => {
      kotak(2.4, 0.14, 0.75, KAYU, x, 0.35, 16.4, P, { r: 0.04 });
      kotak(2.4, 0.7, 0.12, KAYU, x, 0.75, 16.05, P, { r: 0.04 });
      poi("bangku" + i, x, 16.5, 0, "sit", "Santai di taman");
    });
    papan("TAMAN FAMILI", 4, 19.5);
  }
  function sekatKaca(x0, x1, z, pintu) {                 // dinding depan kaca dengan celah pintu
    [[x0, pintu - 1], [pintu + 1, x1]].forEach(([a, b]) => {
      if (b - a < 0.2) return;
      kotak(b - a, 2.2, 0.08, 0, (a + b) / 2, 1.1, z, P, { bahan: kaca(), bayang: false, terima: false });
      kotak(b - a, 0.14, 0.16, KAYU, (a + b) / 2, 2.25, z, P, { bayang: false });
      kotak(b - a, 0.16, 0.16, KAYU, (a + b) / 2, 0.08, z, P, { bayang: false });
    });
    [x0, pintu - 1, pintu + 1, x1].forEach((x) => kotak(0.12, 2.3, 0.16, KAYU, x, 1.15, z, P));
  }
  function sofa(x, z, rotY, warna) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY; P.add(g);
    kotak(2.6, 0.55, 1.1, warna, 0, 0.3, 0, g, { r: 0.16 });
    kotak(2.6, 1.1, 0.35, warna, 0, 0.7, -0.55, g, { r: 0.15 });
    [-1.35, 1.35].forEach((sx) => kotak(0.3, 0.85, 1.2, warna, sx, 0.45, 0, g, { r: 0.12 }));
  }
  function mejaBulat(x, z, r) {
    bentuk("CylinderGeometry", [r, r, 0.08, 24], 0xf5f0e6, x, 0.8, z, P);
    bentuk("CylinderGeometry", [0.1, 0.1, 0.76, 8], GELAP, x, 0.4, z, P);
  }
  function kursiLounge(x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY; P.add(g);
    kotak(1.2, 0.3, 1.05, SAGE, 0, 0.42, 0, g, { r: 0.14 });
    kotak(1.2, 0.9, 0.24, SAGE, 0, 0.88, -0.48, g, { r: 0.12 });
    [-0.62, 0.62].forEach((sx) => kotak(0.18, 0.42, 1, SAGE, sx, 0.66, -0.02, g, { r: 0.08 }));
    [-0.45, 0.45].forEach((sx) => kotak(0.08, 0.3, 0.8, KAYU, sx, 0.15, 0, g));
  }
  function boks(x, z) {                                   // phone booth, terbuka ke depan
    kotak(2.2, 3, 0.2, SAGE, x, 1.5, z - 0.8, P, { r: 0.09 });
    [-1, 1].forEach((sx) => {
      kotak(0.2, 3, 1.7, SAGE, x + sx, 1.5, z, P, { r: 0.09 });
      kotak(0.1, 2.6, 0.1, KAYU, x + sx * 0.85, 1.3, z + 0.82, P);
    });
    kotak(2.2, 0.28, 1.8, SAGE, x, 3.05, z, P, { r: 0.12 });
    kotak(1.8, 0.1, 0.1, KAYU, x, 2.62, z + 0.82, P);
    kotak(1.6, 0.08, 0.45, KAYU, x, 1.1, z - 0.48, P);
    bentuk("SphereGeometry", [0.13, 10, 8], 0xfff1c9, x, 2.75, z, P, { bayang: false });
  }
  function bangunKantor() {
    taman();
    kotak(10.6, 3.6, 0.35, 0xffffff, -3, 6.2, -12.2, P, { r: 0.06 });
    [-7.4, 1.4].forEach((x) => { for (let i = 0; i < 4; i++) kotak(0.22, 3.4, 0.2, KAYU, x - 0.6 + i * 0.4, 6.2, -11.95, P); });
    logoDinding(-3, 6.2, -11.98, 6.6, 3);
    kotak(36.6, 0.6, 24.6, 0xd9d1c3, 0, -0.3, 0, P, { bayang: false });
    papanLantai(-18, 18, -12, 12);
    kotak(36.4, 4.4, 0.4, KREM, 0, 2.2, -12.2, P, { bayang: false });        // dinding belakang
    kotak(0.4, 4.4, 24.4, 0xece4d6, -18.2, 2.2, 0, P, { bayang: false });    // dinding kiri
    kotak(0.4, 0.7, 24.4, KREM, 18.2, 0.35, 0, P);                           // dinding potong kanan
    [-10.1, 10.1].forEach((x) => kotak(16.2, 0.7, 0.4, KREM, x, 0.35, 12.2, P));

    kotak(36.8, 0.12, 0.5, KAYU, 0, 4.46, -12.2, P, { bayang: false });
    kotak(0.5, 0.12, 24.8, KAYU, -18.2, 4.46, 0, P, { bayang: false });
    kotak(0.5, 0.1, 24.4, KAYU, 18.2, 0.74, 0, P);
    [-10.1, 10.1].forEach((x) => kotak(16.2, 0.1, 0.5, KAYU, x, 0.74, 12.2, P));
    // sekat ruang belakang
    [-9, 3, 11].forEach((x) => { kotak(0.24, 3.2, 7, KREM, x, 1.6, -8.5, P, { r: 0.04 }); kotak(0.34, 0.1, 7, KAYU, x, 3.25, -8.5, P); });
    sekatKaca(-18, -9, -5, -13.5); sekatKaca(-9, 3, -5, -3); sekatKaca(3, 11, -5, 7);

    // Direktur
    karpet(-13.5, -8.5, 7, 5.4, 0xb9c4b0);
    meja("direktur", -13.5, -9.6, 0, 4.4, 1.5, DEF.direktur.layar);
    kursi(-13.5, -7.9, Math.PI, 0x1e3a8a);
    rak(-16.8, -11.6, 0); rak(-10.2, -11.6, 0);
    tanaman(-17, -6, 1.5);
    papan("DIREKTUR", -16.2, -4.6);

    // Ruang meeting
    karpet(-3, -8.5, 10, 5.6, 0xcfc8bb);
    kotak(11.6, 4.4, 0.08, KAYU, -3, 2.2, -11.96, P, { bayang: false });
    kotak(6, 0.14, 2, KAYU, -3, 0.95, -8.8, P, { r: 0.05 });
    [-5.2, -0.8].forEach((x) => kotak(0.2, 0.9, 1.5, 0x8b6a47, x, 0.45, -8.8, P));
    [-5.4, -3.8, -2.2, -0.6].forEach((x, i) => {
      kursiMini(x, -10.4, 0, GELAP); kursiMini(x, -7.2, Math.PI, GELAP);
      poi("rapat" + i, x, -7.2, Math.PI, "sit", "Ngobrol di ruang meeting");
    });
    kotak(3.8, 1.9, 0.1, 0x111827, -3, 2.3, -11.88, P, { r: 0.04 });
    papan("RUANG MEETING", -6.8, -4.6, 3.6);

    // Cyber Security + rak server
    karpet(7, -8.5, 6.8, 5.4, 0xb9c4b0);
    meja("cyber", 7, -9.6, 0, 4.2, 1.5, DEF.cyber.layar);
    kursi(7, -7.9, Math.PI, GELAP);
    [3.9, 10.1].forEach((x) => {
      kotak(1.2, 2.6, 0.9, 0x1f2937, x, 1.3, -11.3, P, { r: 0.05 });
      for (let i = 0; i < 6; i++) kotak(0.9, 0.06, 0.04, i % 2 ? 0x22c55e : 0x38bdf8, x, 0.5 + i * 0.35, -10.83, P, { bayang: false });
    });
    papan("CYBER", 4.6, -4.6, 2);

    // Mushola
    kotak(6.8, 0.04, 6.6, 0x3f8f6a, 14.5, 0.04, -8.5, P, { bayang: false });
    [12.6, 14.5, 16.4].forEach((x) => [-10.2, -7.8].forEach((z) => kotak(1.2, 0.03, 1.9, 0x14532d, x, 0.08, z, P, { bayang: false })));
    jendela(14.5, 2.3, -11.95, 0, 2.4, 1.2);
    papan("MUSHOLA", 17, -4.6, 2);

    // Meja kerja terbuka
    [["penjadwal", -10, "PENJADWAL"], ["penulis", -4.5, "PENULIS"], ["desainer", 1, "DESAINER"], ["editor", 6.5, "EDITOR QC"], ["sosmed", 12, "SOSMED"]].forEach(([id, x, nama]) => {
      karpet(x, 0.3, 4.8, 4, 0xd9d2c3);
      meja(id, x, -0.5, 0, 4.2, 1.5, DEF[id].layar);
      kursi(x, 1.4, Math.PI, GELAP);
      papan(nama, x, -1.6, 2.4);
    });
    [-2.6, 0.4, 3.4].forEach((z) => jendela(-17.95, 2.1, z, Math.PI / 2, 2.6, 2));
    kotak(1, 0.55, 9, KAYU, -17.4, 0.28, 0.4, P, { r: 0.05 });
    [-2.6, 0.4, 3.4].forEach((z) => kotak(0.95, 0.22, 2.85, SAGE, -17.4, 0.66, z, P, { r: 0.09 }));
    papan("HOT DESKS", -13.6, 2.8, 2.6);
    tanaman(16.8, 0, 1.8);

    // Pojok baca (depan kiri)
    karpet(-13.5, 8, 7.6, 5.6, 0xded3c0);
    rak(-17.6, 7, Math.PI / 2); rak(-17.6, 9, Math.PI / 2);
    kursiLounge(-13.5, 6.2, 0); kursiLounge(-13.5, 10.2, Math.PI); kursiLounge(-15.7, 8.2, Math.PI / 2);
    [6.6, 8, 9.4].forEach((z, i) => {
      kotak(0.04, 1, 0.04, GELAP, -17.2, 3.4 - i * 0.15, z, P);
      bentuk("SphereGeometry", [0.28, 14, 10], 0xfff4d6, -17.2, 2.75 - i * 0.15, z, P, { bayang: false });
    });
    mejaBulat(-13.5, 8.2, 0.8);
    poi("baca1", -13.5, 6.3, 0, "sit", "Santai di pojok baca");
    poi("baca2", -13.5, 10.1, Math.PI, "sit", "Santai di pojok baca");
    papan("QUIET LIBRARY", -9.2, 10.8, 3.4);

    // Lobi & resepsionis
    karpet(0, 8.8, 11, 5.6, 0xc4d3c0);
    kotak(4.2, 1.15, 0.9, KAYU, -3, 0.58, 7, P, { r: 0.08 });
    kotak(4.4, 0.1, 1.1, 0xf5f0e6, -3, 1.2, 7, P, { r: 0.04 });
    papanTeks("FAMILI WATER", 3.6, 0.7, "#0b7bd1", "#ffffff", -3, 0.62, 7.47, 0, 56);
    boks(3, 7); boks(5.8, 7); boks(8.6, 7);
    poi("lobi", 5.8, 7, 0, "sit", "Santai di phone booth");
    papan("PHONE BOOTHS", 5.8, 9.6, 3.4);
    tanaman(-6.6, 11, 1.7); tanaman(7, 11, 1.7);
    kotak(4.6, 2.2, 0.3, KREM, -3.8, 1.1, 12.2, P, { r: 0.04 });
    kotak(4.7, 0.1, 0.4, KAYU, -3.8, 2.25, 12.2, P);
    logoDinding(-3.8, 0.9, 12.37, 4.2, 1.7);

    // Pantry / kafe
    kotak(8, 0.03, 6.4, 0xb9bec4, 13.8, 0.03, 8.4, P, { bayang: false });
    kotak(5, 1.1, 0.9, 0x7c4a2d, 13, 0.55, 5.8, P, { r: 0.05 });
    kotak(5.2, 0.1, 1.05, 0xf3ede2, 13, 1.15, 5.8, P, { r: 0.04 });
    kotak(0.9, 0.6, 0.55, GELAP, 11.6, 1.5, 5.8, P, { r: 0.07 });
    kotak(1, 1.7, 1, 0xe8edf2, 17, 0.85, 5.8, P, { r: 0.1 });
    bentuk("CylinderGeometry", [0.4, 0.4, 1, 20], 0x56b8f0, 17, 2.2, 5.8, P, { kasar: 0.3 });
    mejaBulat(13.5, 9.4, 0.9);
    kursiMini(12.1, 9.4, Math.PI / 2, 0xc2703d); kursiMini(14.9, 9.4, -Math.PI / 2, 0xc2703d);
    poi("kafe1", 12.1, 9.4, Math.PI / 2, "sit", "Ngopi di pantry");
    poi("kafe2", 14.9, 9.4, -Math.PI / 2, "sit", "Ngopi di pantry");
    poi("galon", 15.8, 6.6, 1.9, "minum", "Minum air godogan");
    poi("layani", 14, 4.9, 0, "layani", "Menyiapkan minuman", ["ob"]);
    poi("pel1", -7, 4.5, 0.6, "pel", "Ngepel lantai", ["ob"]);
    poi("pel2", 7.5, -3.2, 2.4, "pel", "Ngepel lantai", ["ob"]);
    papan("PANTRY", 16, 11, 2.4);

  }

  const SEAT = {
    direktur: { x: -13.5, z: -7.9 }, cyber: { x: 7, z: -7.9 }, penjadwal: { x: -10, z: 1.4 }, penulis: { x: -4.5, z: 1.4 },
    desainer: { x: 1, z: 1.4 }, editor: { x: 6.5, z: 1.4 }, sosmed: { x: 12, z: 1.4 }
  };
  Object.values(SEAT).forEach((v) => { v.hadap = Math.PI; });
  const JALAN = [[-15, -3.5], [-7, -3.5], [3.75, -3.5], [14.5, -3.5], [-7, 4], [1, 4], [9, 4], [0, 11], [0, 14], [4, 18], [-3, 14.5]];
  bangunKantor();

  /* ---------- Orang kartun ---------- */
  function buatOrang(def) {
    const hid = { hidup: true };
    const g = new THREE.Group();
    kotak(0.76, 0.82, 0.52, def.baju, 0, 0.95, 0, g, { r: 0.2, hidup: true });
    if (def.jas) {
      [-1, 1].forEach((sx) => {
        const k = kotak(0.2, 0.62, 0.06, 0x172554, sx * 0.2, 1.08, 0.27, g, { r: 0.03, hidup: true, bayang: false });
        k.rotation.z = sx * 0.12;
      });
    }
    if (def.rompi) {
      [0.8, 1.14].forEach((y) => kotak(0.8, 0.07, 0.56, 0xe5e7eb, 0, y, 0, g, { hidup: true, bayang: false, kasar: 0.3 }));
    }
    if (def.aks === "dasi") {
      kotak(0.36, 0.1, 0.04, 0xffffff, 0, 1.3, 0.27, g, { hidup: true, bayang: false });
      kotak(0.13, 0.5, 0.04, 0xdc2626, 0, 1.03, 0.28, g, { r: 0.02, hidup: true, bayang: false });
    }
    const head = new THREE.Group();
    head.position.set(0, 1.92, 0);
    head.scale.setScalar(1.24);
    const kepala = bentuk("SphereGeometry", [0.5, 28, 20], def.kulit, 0, 0, 0, head, { hidup: true, kasar: 0.42 });
    kepala.scale.set(1.04, 0.96, 0.98);
    const rk = { hidup: true, kasar: 0.38 };
    const rambut = bentuk("SphereGeometry", [0.54, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.58], def.rambut, 0, 0.04, -0.04, head, rk);
    rambut.rotation.x = -0.3;
    bentuk("SphereGeometry", [0.5, 18, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.3], def.rambut, 0, -0.02, -0.12, head, { hidup: true, bayang: false, kasar: 0.38 }).scale.set(1.0, 1.0, 0.92);
    // poni
    [[-0.28, 0.3, 0.38, 0.5], [0, 0.34, 0.42, 0.42], [0.28, 0.3, 0.38, -0.5]].forEach(([px, py, pz, rz]) => {
      const p = bentuk("SphereGeometry", [0.2, 12, 8], def.rambut, px, py, pz, head, { hidup: true, bayang: false, kasar: 0.38 });
      p.scale.set(1.15, 0.7, 0.8); p.rotation.z = rz;
    });
    if (def.rb === "jambul") {
      const j = bentuk("SphereGeometry", [0.24, 12, 8], def.rambut, 0.05, 0.56, 0.1, head, rk);
      j.scale.set(1.2, 0.9, 1.3);
    }
    if (def.rb === "panjang") {
      const b = bentuk("SphereGeometry", [0.56, 18, 14], def.rambut, 0, -0.18, -0.2, head, rk);
      b.scale.set(1.0, 1.15, 0.78);
      [-1, 1].forEach((sx) => {
        const l = bentuk("SphereGeometry", [0.17, 10, 8], def.rambut, sx * 0.46, -0.2, 0.1, head, rk);
        l.scale.set(0.8, 1.7, 0.9);
      });
    }
    // telinga
    [-1, 1].forEach((sx) => bentuk("SphereGeometry", [0.09, 8, 6], def.kulit, sx * 0.51, -0.02, 0.02, head, { hidup: true, bayang: false, kasar: 0.45 }).scale.set(0.5, 1, 0.8));
    [-1, 1].forEach((sx) => {
      bentuk("SphereGeometry", [0.105, 14, 12], 0xffffff, sx * 0.19, 0.0, 0.44, head, { hidup: true, bayang: false, kasar: 0.2 }).scale.set(1, 1.3, 0.5);
      const iris = bentuk("SphereGeometry", [0.082, 14, 12], def.cewek ? 0x5b3a29 : 0x2b1a12, sx * 0.19, -0.005, 0.47, head, { hidup: true, bayang: false, kasar: 0.2 });
      iris.scale.set(1, 1.3, 0.5);
      bentuk("SphereGeometry", [0.045, 8, 8], 0x050505, sx * 0.19, -0.005, 0.495, head, { hidup: true, bayang: false }).scale.set(1, 1.3, 0.4);
      bentuk("SphereGeometry", [0.028, 8, 6], 0xffffff, sx * 0.19 + 0.035, 0.05, 0.515, head, { hidup: true, bayang: false, kasar: 0.1 });
      bentuk("SphereGeometry", [0.014, 6, 6], 0xffffff, sx * 0.19 - 0.025, -0.04, 0.515, head, { hidup: true, bayang: false, kasar: 0.1 });
      const alis = kotak(0.15, 0.03, 0.03, def.rambut, sx * 0.19, 0.19, 0.46, head, { r: 0.012, hidup: true, bayang: false });
      alis.rotation.z = sx * -0.1;
      const pipi = bentuk("SphereGeometry", [0.075, 10, 8], 0xf79ab0, sx * 0.31, -0.14, 0.4, head, { hidup: true, bayang: false });
      pipi.scale.set(1.2, 0.7, 0.4);
    });
    bentuk("SphereGeometry", [0.035, 8, 6], def.kulit, 0, -0.06, 0.5, head, { hidup: true, bayang: false, kasar: 0.4 });
    const senyum = bentuk("TorusGeometry", [0.1, 0.018, 6, 14, Math.PI], 0x8d2f2f, 0, -0.14, 0.48, head, { hidup: true, bayang: false });
    senyum.rotation.z = Math.PI;
    if (def.aks === "kacamata") {
      [-1, 1].forEach((sx) => bentuk("TorusGeometry", [0.115, 0.016, 8, 18], 0x222222, sx * 0.19, 0.0, 0.5, head, { hidup: true, bayang: false }));
      kotak(0.1, 0.02, 0.02, 0x222222, 0, 0.02, 0.5, head, { hidup: true, bayang: false });
    }
    if (def.aks === "topiOB") {
      bentuk("SphereGeometry", [0.55, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5], 0xfbbf24, 0, 0.1, -0.02, head, { hidup: true, kasar: 0.5 });
      kotak(0.55, 0.06, 0.36, 0xf59e0b, 0, 0.1, 0.52, head, { r: 0.03, hidup: true, bayang: false });
    }
    if (def.aks === "topi2") {
      bentuk("SphereGeometry", [0.54, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45], 0x2563eb, 0, 0.1, 0, head, hid);
      kotak(0.5, 0.06, 0.34, 0x1d4ed8, 0, 0.1, 0.5, head, { r: 0.03, hidup: true, bayang: false });
    }
    if (def.aks === "hoodie") {
      bentuk("SphereGeometry", [0.6, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.62], 0x111827, 0, 0.04, -0.06, head, hid);
      [-1, 1].forEach((sx) => kotak(0.3, 0.06, 0.04, 0x22c55e, sx * 0.19, 0.0, 0.52, head, { hidup: true, bayang: false }));
    }
    if (def.aks === "topi") {
      bentuk("SphereGeometry", [0.56, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.46], 0xfbbf24, 0, 0.1, 0, head, hid);
      bentuk("TorusGeometry", [0.54, 0.07, 8, 22], 0xf59e0b, 0, 0.12, 0, head, { hidup: true, bayang: false }).rotation.x = Math.PI / 2;
      bentuk("SphereGeometry", [0.13, 10, 8], 0xffffff, 0, 0.6, 0, head, hid);
    }
    if (def.aks === "baret") {
      const b = bentuk("SphereGeometry", [0.56, 18, 10], 0x6b21a8, 0.06, 0.42, 0, head, hid);
      b.scale.set(1, 0.38, 1); b.rotation.z = -0.2;
      bentuk("SphereGeometry", [0.07, 8, 6], 0x6b21a8, 0.06, 0.6, 0, head, hid);
    }
    if (def.aks === "headset") {
      bentuk("TorusGeometry", [0.54, 0.035, 8, 24, Math.PI], 0x1f2937, 0, 0.02, 0, head, hid);
      [-1, 1].forEach((sx) => kotak(0.12, 0.3, 0.26, 0x1f2937, sx * 0.54, -0.02, 0, head, { r: 0.05, hidup: true }));
      kotak(0.04, 0.04, 0.34, 0x1f2937, 0.46, -0.2, 0.22, head, { hidup: true, bayang: false });
      bentuk("SphereGeometry", [0.05, 8, 6], 0xef4444, 0.46, -0.2, 0.4, head, { hidup: true, bayang: false });
    }
    g.add(head);
    const lengan = (sx) => {
      const a = new THREE.Group();
      a.position.set(sx * 0.5, 1.28, 0);
      kotak(0.22, 0.46, 0.22, def.baju, 0, -0.2, 0, a, { r: 0.09, hidup: true });
      bentuk("SphereGeometry", [0.12, 10, 8], def.kulit, 0, -0.5, 0, a, hid);
      g.add(a);
      return a;
    };
    const kaki = (sx) => {
      const l = new THREE.Group();
      l.position.set(sx * 0.19, 0.56, 0);
      kotak(0.3, 0.58, 0.3, def.celana, 0, -0.27, 0, l, { r: 0.11, hidup: true });
      kotak(0.32, 0.14, 0.42, 0xf8fafc, 0, -0.52, 0.05, l, { r: 0.06, hidup: true });
      g.add(l);
      return l;
    };
    const prop = new THREE.Group();
    prop.position.set(0.55, 0, 0.5); prop.visible = false;
    bentuk("CylinderGeometry", [0.04, 0.04, 1.7, 8], 0x8b6a47, 0, 0.85, 0, prop, { hidup: true });
    kotak(0.6, 0.1, 0.3, 0xe5e7eb, 0, 0.06, 0, prop, { r: 0.03, hidup: true });
    g.add(prop);
    scene.add(g);
    return { g, prop, head, armL: lengan(-1), armR: lengan(1), legL: kaki(-1), legR: kaki(1), dy: 0 };
  }

  /* ---------- Orang & kebiasaan santai ---------- */
  const SEMUA = ["direktur", "penjadwal", "editor", "cyber", "penulis", "desainer", "sosmed", "ob"];
  const chars = SEMUA.map((id, idx) => {
    const d = DEF[id];
    const lab = document.createElement("div");
    lab.className = "kt-lab";
    lab.innerHTML = `<span class="kt-bub"></span><span class="kt-nama">${esc(d.nama)}</span>`;
    host.appendChild(lab);
    const j = JALAN[idx % JALAN.length];
    return {
      id, idx, def: d, lab,
      bub: lab.querySelector(".kt-bub"),
      model: buatOrang(d),
      x: j[0], z: j[1], hadap: Math.random() * 6.28,
      rute: [], seg: null, poi: null, sasaranPoi: null, tinggal: 0, tunggu: acak(0.5, 3), kunci: "", tujuan: ""
    };
  });
  POI.forEach((p) => { p.dipakai = null; });

  /* ---------- Layar Cyber Security: angka asli dari data tugas ---------- */
  const cyberCv = document.createElement("canvas");
  cyberCv.width = 256; cyberCv.height = 144;
  const cyberTex = new THREE.CanvasTexture(cyberCv);
  cyberTex.colorSpace = THREE.SRGBColorSpace;
  texs.push(cyberTex);
  let cyberKunci = "";
  function gambarCyber(info, mode) {
    const k = JSON.stringify(info) + mode;
    if (k === cyberKunci) return;
    cyberKunci = k;
    const t = cyberCv.getContext("2d");
    const merah = mode === "alert";
    t.fillStyle = "#04110a"; t.fillRect(0, 0, 256, 144);
    t.fillStyle = merah ? "#f87171" : "#4ade80";
    t.font = "bold 20px monospace"; t.textAlign = "left"; t.textBaseline = "top";
    t.fillText(merah ? "!! PERHATIAN" : "> SIAGA", 10, 8);
    t.font = "16px monospace";
    const baris = info ? [
      "Tugas aktif : " + info.aktif,
      "Gagal (1 jam): " + info.gagal,
      "Macet       : " + info.macet,
      "Bot         : " + (info.online ? "online" : "TERPUTUS")
    ] : ["Menunggu data..."];
    baris.forEach((s, i) => t.fillText(s, 10, 40 + i * 22));
    t.fillStyle = merah ? "#7f1d1d" : "#14532d"; t.fillRect(10, 130, 236, 3);
    cyberTex.needsUpdate = true;
  }
  if (layar.cyber) {
    layar.cyber.mesh.material = new THREE.MeshBasicMaterial({ map: cyberTex });
    layar.cyber.tex = true;
  }
  gambarCyber(null, "idle");

  let peran = null;
  function setPeran(map) {
    peran = map;
    SEMUA.forEach((id) => {
      if (!layar[id] || layar[id].tex) return;
      const aktif = map && map[id] && map[id].mode !== "idle";
      if (!aktif) layar[id].mesh.material.color.setHex(0x2c3e50);
    });
    if (map && map.cyber) gambarCyber(map.cyber.info || null, map.cyber.mode);
  }

  /* ---------- Gerak ---------- */
  const SPEED = 2.6;
  function jalanKe(c, p, dt) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (d < 0.07) { c.x = p.x; c.z = p.z; return true; }
    const s = Math.min(d, SPEED * dt);
    c.x += dx / d * s; c.z += dz / d * s;
    c.hadap = Math.atan2(dx, dz);
    return false;
  }
  function ikutiRute(c, dt) {
    if (!c.rute.length) return true;
    if (jalanKe(c, c.rute[0], dt)) c.rute.shift();
    return c.rute.length === 0;
  }
  function lepasPoi(c) {
    if (c.poi) { c.poi.dipakai = null; c.poi = null; }
    if (c.sasaranPoi) { c.sasaranPoi.dipakai = null; c.sasaranPoi = null; }
  }
  function menujuKe(c, tx, tz, kunci) {
    c.rute = buatRute(c.x, c.z, tx, tz);
    c.tujuan = kunci;
  }

  function terapkanPose(c, pose, t) {
    const m = c.model;
    m.armL.rotation.set(0, 0, 0); m.armR.rotation.set(0, 0, 0);
    m.legL.rotation.set(0, 0, 0); m.legR.rotation.set(0, 0, 0);
    m.head.rotation.set(0, 0, 0);
    m.dy = 0;
    m.prop.visible = pose === "pel";
    const duduk = Math.PI / 2;
    switch (pose) {
      case "walk": {
        const s = Math.sin(t * 10) * 0.75;
        m.legL.rotation.x = s; m.legR.rotation.x = -s;
        m.armL.rotation.x = -s * 0.8; m.armR.rotation.x = s * 0.8;
        m.dy = Math.abs(Math.sin(t * 10)) * 0.09;
        m.head.rotation.z = Math.sin(t * 10) * 0.05;
        break;
      }
      case "work":
        m.legL.rotation.x = m.legR.rotation.x = -duduk;
        m.armL.rotation.x = -1.15 + Math.sin(t * 14) * 0.2;
        m.armR.rotation.x = -1.15 + Math.sin(t * 14 + 1.6) * 0.2;
        m.head.rotation.x = 0.12 + Math.sin(t * 3) * 0.05;
        m.dy = Math.abs(Math.sin(t * 14)) * 0.02;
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
        m.dy = Math.abs(Math.sin(t * 7)) * 0.7;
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
      case "layani":
        m.armR.rotation.x = -0.9 + Math.sin(t * 3) * 0.25;
        m.armL.rotation.x = -0.5;
        m.head.rotation.x = 0.1;
        break;
      case "pel":
        m.armR.rotation.x = -0.7;
        m.armL.rotation.x = -0.5;
        m.legL.rotation.x = Math.sin(t * 3) * 0.25; m.legR.rotation.x = -Math.sin(t * 3) * 0.25;
        m.head.rotation.x = 0.15;
        m.dy = Math.abs(Math.sin(t * 3)) * 0.03;
        break;
      default: // idle: berdiri santai
        m.armL.rotation.x = Math.sin(t * 1.6) * 0.07;
        m.armR.rotation.x = -Math.sin(t * 1.6) * 0.07;
        m.head.rotation.y = Math.sin(t * 0.9 + c.idx) * 0.3;
        m.dy = Math.abs(Math.sin(t * 2.2 + c.idx)) * 0.03;
    }
  }

  /* ---------- Kamera ---------- */
  const AWAL = { x: 0, z: 2, zoom: 1 };
  const kam = { ...AWAL }, tuju = { ...AWAL };
  const ZOOM_MIN = 0.55, ZOOM_MAX = 5;
  let baseHalfH = 14;
  function jepitPan() {
    tuju.x = Math.max(-24, Math.min(24, tuju.x));
    tuju.z = Math.max(-11, Math.min(18, tuju.z));
  }
  function setZoom(z) { tuju.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)); }

  /* ---------- Perilaku tiap frame ---------- */
  const v = new THREE.Vector3();
  function perbarui(dt, t) {
    const W = host.clientWidth, H = host.clientHeight;
    const label = [];
    chars.forEach((c) => {
      const ps = peran && peran[c.id] ? peran[c.id] : { mode: "idle", teks: "" };
      const kerja = SEAT[c.id] && ps.mode !== "idle";
      let pose = "idle";
      let teks = ps.teks;
      const mode = kerja ? ps.mode : "idle";
      if (!kerja) teks = "";

      if (kerja) {                                      // ada tugas nyata -> ke meja sendiri
        lepasPoi(c);
        const s = SEAT[c.id];
        const kunciKerja = "kerja|" + c.id;
        if (c.tujuan !== kunciKerja) menujuKe(c, s.x, s.z, kunciKerja);
        if (!ikutiRute(c, dt)) pose = "walk";
        else { c.hadap = s.hadap; pose = mode; }
      } else {
        if (c.tujuan.startsWith("kerja|")) { c.tujuan = ""; c.rute = []; c.tunggu = acak(0.3, 1.2); }
        if (c.poi) {                                    // sedang di tempat favorit
          c.hadap = c.poi.hadap;
          pose = c.poi.pose;
          teks = c.poi.teks;
          c.tinggal -= dt;
          if (c.tinggal <= 0) { lepasPoi(c); c.tunggu = acak(1, 3); c.tujuan = ""; }
        } else if (c.rute.length) {                     // sedang berjalan
          if (ikutiRute(c, dt)) {
            if (c.sasaranPoi) { c.poi = c.sasaranPoi; c.sasaranPoi = null; c.tinggal = acak(c.poi.dur[0], c.poi.dur[1]); }
            else c.tunggu = acak(1.5, 4);
            c.tujuan = "";
          } else pose = "walk";
        } else if (c.tunggu > 0) {
          c.tunggu -= dt;
        } else {                                        // pilih kegiatan santai berikutnya
          const bebas = POI.filter((p) => !p.dipakai && (!p.untuk || p.untuk.includes(c.id)));
          const wajib = c.id === "ob" && Math.random() < 0.7;
          const calon = wajib ? bebas.filter((p) => p.untuk) : bebas;
          if (calon.length && (wajib || Math.random() < 0.55)) {
            const p = calon[Math.floor(Math.random() * calon.length)];
            p.dipakai = c.id;
            c.sasaranPoi = p;
            menujuKe(c, p.x, p.z, "poi|" + p.id);
          } else {
            const q = JALAN[Math.floor(Math.random() * JALAN.length)];
            menujuKe(c, q[0], q[1], "jalan");
          }
        }
      }

      const m = c.model;
      terapkanPose(c, pose, t);
      m.g.position.set(c.x, m.dy, c.z);
      m.g.rotation.y = c.hadap;

      const l = layar[c.id];                            // monitor menyala + berkedip hanya saat bekerja nyata
      if (l && !l.tex && mode !== "idle") l.mesh.material.color.setHex(Math.floor(t * 4) % 2 ? l.on : l.alt);

      const kunci = mode + "|" + teks;
      if (kunci !== c.kunci) {
        c.kunci = kunci;
        c.bub.textContent = teks;
        c.bub.className = "kt-bub" + (teks ? " kt-m-" + (kerja ? mode : "idle") : "");
      }
      v.set(c.x, 3, c.z).project(cam);
      label.push({ el: c.lab, x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, w: c.lab.offsetWidth, h: c.lab.offsetHeight });
    });
    label.sort((a, b) => b.y - a.y).forEach((a, i) => {
      for (let n = 0; n < i; n++) {
        const tabrak = label.slice(0, i).find((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && a.y > b.y - b.h && a.y - a.h < b.y);
        if (!tabrak) break;
        a.y = tabrak.y - tabrak.h - 2;
      }
      a.el.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  function geser(dx, dy) {
    const w = Math.max(1, host.clientWidth);
    const upp = (cam.right - cam.left) / cam.zoom / w;
    const R = 0.7071;
    const gx = -R * upp * (dx + dy / SIN_EL);
    const gz = R * upp * (dx - dy / SIN_EL);
    tuju.x += gx; tuju.z += gz; kam.x += gx; kam.z += gz;
    jepitPan();
  }
  const ptrs = new Map();
  let jarakAwal = 0, zoomAwal = 1;
  const jarak2 = () => {
    const a = [...ptrs.values()];
    return a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0;
  };
  canvas.addEventListener("pointerdown", (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
    if (ptrs.size === 2) { jarakAwal = jarak2(); zoomAwal = tuju.zoom; }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) { if (e.pointerType !== "touch" || tuju.zoom > 1.05) geser(dx, dy); }
    else if (ptrs.size === 2 && jarakAwal > 0) setZoom(zoomAwal * jarak2() / jarakAwal);
  });
  const lepas = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) jarakAwal = 0; };
  canvas.addEventListener("pointerup", lepas);
  canvas.addEventListener("pointercancel", lepas);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    setZoom(tuju.zoom * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  const ctl = document.createElement("div");
  ctl.className = "kt-zoom";
  ctl.innerHTML = `<button type="button" data-z="in" aria-label="Perbesar">+</button><button type="button" data-z="out" aria-label="Perkecil">−</button><button type="button" data-z="reset" aria-label="Kembali ke tengah">⌂</button>`;
  ctl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-z]");
    if (!b) return;
    if (b.dataset.z === "in") setZoom(tuju.zoom * 1.5);
    else if (b.dataset.z === "out") setZoom(tuju.zoom / 1.5);
    else Object.assign(tuju, AWAL);
  });
  (panggung || host).appendChild(ctl);

  /* ---------- Ukuran & loop ---------- */
  function ukur() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    const aspek = w / h;
    baseHalfH = Math.max(19.5, 31 / aspek);
    cam.left = -baseHalfH * aspek; cam.right = baseHalfH * aspek;
    cam.top = baseHalfH; cam.bottom = -baseHalfH;
    cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(ukur);
  ro.observe(host);
  ukur();

  let raf = 0, last = 0, t = 0, mati = false, dekat = false;
  let lambat = 0, tingkat = 0;
  function turunkanKualitas() {
    tingkat++;
    if (tingkat === 1) { sun.castShadow = false; }
    else if (tingkat === 2 && dpr > 1) { dpr = 1; renderer.setPixelRatio(1); ukur(); }
  }
  function frame(now) {
    if (mati) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    const ms = now - last;
    if (ms < 30) return;
    last = now;
    const dt = Math.min(ms / 1000, 0.1);
    t += dt;
    if (ms > 55) { lambat++; if (lambat > 45 && tingkat < 2) { lambat = 0; turunkanKualitas(); } }
    else if (lambat > 0) lambat--;
    const k = 1 - Math.exp(-dt * 7);
    kam.x += (tuju.x - kam.x) * k; kam.z += (tuju.z - kam.z) * k;
    kam.zoom += (tuju.zoom - kam.zoom) * k;
    cam.zoom = kam.zoom;
    cam.position.set(kam.x + OFS[0], OFS[1], kam.z + OFS[2]);
    cam.lookAt(kam.x, 0, kam.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const d = kam.zoom > 1.8;
    if (d !== dekat) { dekat = d; if (host.classList) { host.classList.toggle("kt-dekat", d); } }
    if (host.classList) host.classList.toggle("kt-zoomed", tuju.zoom > 1.05);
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
    try { renderer.forceContextLoss(); } catch (err) { /* abaikan */ }
    chars.forEach((c) => c.lab.remove());
    ctl.remove();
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
      <p class="kt-note">Geser untuk melihat seluruh kantor, cubit atau tombol + − untuk zoom. Gerak karakter mengikuti data tugas asli; kalau tidak ada tugas, mereka santai.</p>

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
    peran = hitungPeran(tugas, Date.now(), { online });
    if (adegan) adegan.setPeran(peran);
  }
  function segarkan() { segarkanPeran(); gambarDaftar(); }

  // 3D dimuat terpisah: kalau gagal (offline / WebGL tidak ada), chat dan daftar tugas tetap jalan
  (async () => {
    try {
      const THREE = await import(THREE_URL);
      if (batal) return;
      stage.innerHTML = "";
      const gulir = document.createElement("div");
      gulir.className = "kt-gulir";
      const lantai = document.createElement("div");
      lantai.className = "kt-lantai";
      gulir.appendChild(lantai);
      stage.appendChild(gulir);
      const lebarkan = () => { lantai.style.width = Math.round(Math.max(gulir.clientWidth, gulir.clientHeight * 44 / 27)) + "px"; };
      lebarkan();
      new ResizeObserver(lebarkan).observe(gulir);
      adegan = buatAdegan(THREE, lantai, stage);
      gulir.scrollLeft = (lantai.clientWidth - gulir.clientWidth) / 2;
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
