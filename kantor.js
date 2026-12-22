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

/* Denah (satuan ~ meter, kamera isometrik dari sisi +x +z):
   - Lantai bawah 24 x 18. Deretan ruang di dinding belakang: Penjadwal, Penulis, Desainer.
   - Ruang Admin Sosmed di pojok kiri depan. Tengah = lounge (sofa, galon, pantry).
   - Lantai atas (mezzanine, di pojok kiri belakang) = ruang Direktur, naik lewat tangga di dinding kiri. */
const LANTAI_ATAS = 3.5;
const TANGGA = { x0: -11.1, x1: -9.7, zAtas: -3.0, zBawah: 2.8 };
const MEZZ = { x0: -12, x1: -6, z0: -9, z1: -3 };
const KAMAR = {
  penjadwal: { x0: -6, x1: 0, z0: -9, z1: -3.2 },
  penulis:   { x0: 0, x1: 6, z0: -9, z1: -3.2 },
  desainer:  { x0: 6, x1: 12, z0: -9, z1: -3.2 },
  sosmed:    { x0: -12, x1: -6, z0: 4, z1: 9 }
};
const SIMPUL = {
  D_penjadwal: { x: -3, z: -1.9 }, D_penulis: { x: 3, z: -1.9 }, D_desainer: { x: 9, z: -1.9 }, D_sosmed: { x: -5, z: 6.5 },
  L1: { x: -5, z: 3 }, L5: { x: 1, z: 3.2 }, L6: { x: 7, z: 3.2 }, L8: { x: -8.4, z: 3 },
  S0: { x: -10.4, z: 3 }, S1: { x: -10.4, z: -3.3 }
};
const SISI = [
  ["D_sosmed", "L1"], ["L1", "L5"], ["L5", "L6"], ["L1", "D_penjadwal"], ["L5", "D_penulis"], ["L6", "D_desainer"],
  ["D_penjadwal", "D_penulis"], ["D_penulis", "D_desainer"], ["L1", "L8"], ["L8", "S0"], ["S0", "S1"]
];
const PINTU_RUANG = { penjadwal: "D_penjadwal", penulis: "D_penulis", desainer: "D_desainer", sosmed: "D_sosmed" };
const SIMPUL_LOUNGE = ["L1", "L5", "L6", "L8", "D_penjadwal", "D_penulis", "D_desainer", "D_sosmed"];

function wilayahDari(x, z) {
  if (x >= MEZZ.x0 && x <= MEZZ.x1 && z >= MEZZ.z0 && z <= MEZZ.z1) return "mezz";
  if (x >= TANGGA.x0 - 0.2 && x <= TANGGA.x1 + 0.2 && z > TANGGA.zAtas && z < TANGGA.zBawah + 0.2) return "tangga";
  for (const id in KAMAR) {
    const k = KAMAR[id];
    if (x >= k.x0 && x <= k.x1 && z >= k.z0 && z <= k.z1) return id;
  }
  return "lounge";
}
function tinggiLantai(x, z) {
  if (x >= MEZZ.x0 && x <= MEZZ.x1 && z >= MEZZ.z0 && z <= MEZZ.z1) return LANTAI_ATAS;
  if (x >= TANGGA.x0 - 0.2 && x <= TANGGA.x1 + 0.2 && z > TANGGA.zAtas && z < TANGGA.zBawah + 0.2) {
    const t = (TANGGA.zBawah - z) / (TANGGA.zBawah - TANGGA.zAtas);
    return Math.max(0, Math.min(1, t)) * LANTAI_ATAS;
  }
  return 0;
}
function simpulTerdekat(x, z) {
  let best = SIMPUL_LOUNGE[0], bd = Infinity;
  for (const id of SIMPUL_LOUNGE) {
    const d = Math.hypot(SIMPUL[id].x - x, SIMPUL[id].z - z);
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}
function jalurGraf(dari, ke) {          // Dijkstra kecil di atas SIMPUL/SISI
  if (dari === ke) return [dari];
  const jarak = {}, asal = {}, belum = new Set(Object.keys(SIMPUL));
  Object.keys(SIMPUL).forEach((k) => { jarak[k] = Infinity; });
  jarak[dari] = 0;
  while (belum.size) {
    let u = null;
    belum.forEach((k) => { if (u === null || jarak[k] < jarak[u]) u = k; });
    if (u === null || jarak[u] === Infinity) break;
    belum.delete(u);
    if (u === ke) break;
    for (const [a, b] of SISI) {
      const v = a === u ? b : (b === u ? a : null);
      if (!v || !belum.has(v)) continue;
      const alt = jarak[u] + Math.hypot(SIMPUL[a].x - SIMPUL[b].x, SIMPUL[a].z - SIMPUL[b].z);
      if (alt < jarak[v]) { jarak[v] = alt; asal[v] = u; }
    }
  }
  const out = [ke];
  while (out[0] !== dari && asal[out[0]]) out.unshift(asal[out[0]]);
  return out;
}
// Rute jalan dari posisi (x,z) ke (tx,tz) di wilayah tujuan, lewat pintu dan tangga (tidak menembus dinding)
function buatRute(x, z, tx, tz) {
  const dari = wilayahDari(x, z);
  const ke = wilayahDari(tx, tz);
  const titik = [];
  let mulai;
  if (PINTU_RUANG[dari]) mulai = PINTU_RUANG[dari];
  else if (dari === "mezz") mulai = "S1";
  else if (dari === "tangga") mulai = (ke === "mezz" || z < -0.2) ? "S1" : "S0";
  else mulai = simpulTerdekat(x, z);
  let akhir;
  if (PINTU_RUANG[ke]) akhir = PINTU_RUANG[ke];
  else if (ke === "mezz") akhir = "S1";
  else akhir = simpulTerdekat(tx, tz);
  const jalur = jalurGraf(mulai, akhir);
  jalur.forEach((id) => titik.push({ x: SIMPUL[id].x, z: SIMPUL[id].z }));
  titik.push({ x: tx, z: tz });
  return titik;
}

function buatAdegan(THREE, host) {
  const kecil = (host.clientWidth || 400) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  let dpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, kecil ? 1.5 : 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.className = "kt-canvas";
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 140);
  const OFS = [20, 18.5, 20];
  const SIN_EL = 18.5 / Math.hypot(20, 18.5, 20);

  scene.add(new THREE.HemisphereLight(0xe6f2ff, 0xf3e3cf, 1.25));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.7);
  sun.position.set(14, 24, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(kecil ? 1024 : 2048, kecil ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 80;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const isi = new THREE.DirectionalLight(0xdde8ff, 0.55);
  isi.position.set(-10, 8, 14);
  scene.add(isi);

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
    (parent || scene).add(m);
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
    return pasang(m, x, y, z, scene, { bayang: false, terima: false });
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
    return pasang(m, x, y, z, scene, { bayang: false, terima: false });
  }

  /* ---------- Lantai, dinding ---------- */
  const kayu = document.createElement("canvas");
  kayu.width = 256; kayu.height = 256;
  const kx = kayu.getContext("2d");
  const warnaPapan = ["#d9b98c", "#cfae80", "#dcbf95", "#d3b486"];
  for (let i = 0; i < 8; i++) {
    kx.fillStyle = warnaPapan[i % 4]; kx.fillRect(0, i * 32, 256, 32);
    kx.fillStyle = "rgba(90,60,30,.18)"; kx.fillRect(0, i * 32, 256, 2);
    const geser = (i * 71) % 256;
    kx.fillRect(geser, i * 32, 2, 32);
  }
  const kayuTex = new THREE.CanvasTexture(kayu);
  kayuTex.colorSpace = THREE.SRGBColorSpace;
  kayuTex.wrapS = THREE.RepeatWrapping; kayuTex.wrapT = THREE.RepeatWrapping;
  kayuTex.repeat.set(6, 4);
  kayuTex.anisotropy = 4;
  texs.push(kayuTex);
  const lantaiGeo = geo("PlaneGeometry", 24, 18);
  const lantai = new THREE.Mesh(lantaiGeo, new THREE.MeshStandardMaterial({ map: kayuTex, roughness: 0.75 }));
  lantai.rotation.x = -Math.PI / 2;
  pasang(lantai, 0, 0, 0, scene, { bayang: false });
  kotak(24.8, 0.7, 18.8, 0x56839f, 0, -0.37, 0, scene, { bayang: false });

  const DINDING = 0xf6efe2, DINDING2 = 0xece3d2, LIS = 0xb69974;
  kotak(24.4, 4.6, 0.4, DINDING, 0.0, 2.3, -9.2, scene, { bayang: false });                  // belakang (rendah)
  kotak(6.2, 3.0, 0.4, DINDING, -9.0, 6.1, -9.2, scene, { bayang: false });                  // belakang, atas mezzanine
  kotak(0.4, 7.4, 12.4, DINDING2, -12.2, 3.7, -2.8, scene, { bayang: false });               // kiri (tinggi, sampai tangga)
  kotak(0.4, 4.6, 5.8, DINDING2, -12.2, 2.3, 6.1, scene, { bayang: false });                 // kiri (rendah, ruang sosmed)
  kotak(24.4, 0.22, 0.46, LIS, 0, 0.11, -8.96, scene, { bayang: false });
  kotak(0.46, 0.22, 18, LIS, -11.96, 0.11, 0, scene, { bayang: false });

  /* ---------- Sekat ruang (rendah + kaca) ---------- */
  function sekatZ(x, z0, z1) {            // dinding sepanjang sumbu z di posisi x
    const len = z1 - z0, zc = (z0 + z1) / 2;
    kotak(0.26, 1.05, len, 0xfffaf0, x, 0.525, zc, scene, { r: 0.05 });
    kotak(0.1, 1.7, len - 0.1, 0, x, 1.9, zc, scene, { bahan: kaca(), bayang: false, terima: false });
  }
  function sekatX(z, x0, x1) {
    const len = x1 - x0, xc = (x0 + x1) / 2;
    kotak(len, 1.05, 0.26, 0xfffaf0, xc, 0.525, z, scene, { r: 0.05 });
    kotak(len - 0.1, 1.7, 0.1, 0, xc, 1.9, z, scene, { bahan: kaca(), bayang: false, terima: false });
  }
  sekatZ(-6, -9, -3.2);
  sekatZ(0, -9, -3.2);
  sekatZ(6, -9, -3.2);
  sekatX(4, -12, -6);

  // karpet per ruang (warna tiap divisi)
  const KARPET = { penjadwal: 0xf3d18a, penulis: 0xa8d8b0, desainer: 0xd6b8f0, sosmed: 0xf2a9b4 };
  for (const id in KARPET) {
    const k = KAMAR[id];
    kotak(k.x1 - k.x0 - 0.5, 0.04, k.z1 - k.z0 - 0.6, KARPET[id], (k.x0 + k.x1) / 2, 0.03, (k.z0 + k.z1) / 2, scene, { r: 0.015, bayang: false });
  }
  // lantai mezzanine
  kotak(6, 0.3, 6, 0xcdb28a, -9, 3.35, -6, scene, { r: 0.04 });
  kotak(5.5, 0.04, 5.5, 0x9fb7d8, -9, 3.52, -6, scene, { r: 0.015, bayang: false });
  kotak(0.35, 3.3, 0.35, 0xe7dfd0, -6.1, 1.65, -3.1, scene, { r: 0.1 });
  kotak(0.35, 3.3, 0.35, 0xe7dfd0, -11.8, 1.65, -3.1, scene, { r: 0.1 });
  // pagar kaca mezzanine (celah di ujung tangga)
  kotak(0.1, 1.0, 0.9, 0, -11.55, 4.0, -3.05, scene, { bahan: kaca(), bayang: false, terima: false });
  kotak(3.7, 1.0, 0.1, 0, -7.85, 4.0, -3.05, scene, { bahan: kaca(), bayang: false, terima: false });
  kotak(0.1, 1.0, 6, 0, -6.05, 4.0, -6, scene, { bahan: kaca(), bayang: false, terima: false });
  kotak(3.7, 0.08, 0.12, 0xb69974, -7.85, 4.52, -3.05, scene, { r: 0.03 });
  kotak(0.12, 0.08, 6, 0xb69974, -6.05, 4.52, -6, scene, { r: 0.03 });
  // tangga
  const nTangga = 9, pjg = TANGGA.zBawah - TANGGA.zAtas;
  for (let i = 0; i < nTangga; i++) {
    const t = (i + 1) / nTangga;
    const z = TANGGA.zBawah - (i + 0.5) * pjg / nTangga;
    kotak(TANGGA.x1 - TANGGA.x0, 0.12, pjg / nTangga + 0.05, 0xd8c4a0, -10.4, t * LANTAI_ATAS - 0.06, z, scene, { r: 0.04 });
    kotak(TANGGA.x1 - TANGGA.x0 - 0.1, t * LANTAI_ATAS - 0.12, 0.08, 0xbfa57e, -10.4, (t * LANTAI_ATAS - 0.12) / 2, z + pjg / nTangga / 2 - 0.02, scene, { bayang: false });
  }
  kotak(0.08, 0.9, pjg, 0xb69974, TANGGA.x1 + 0.08, 1.9, (TANGGA.zAtas + TANGGA.zBawah) / 2, scene, { r: 0.03, bayang: false }).rotation.x = Math.atan2(-LANTAI_ATAS, pjg) * -1;

  /* ---------- Dekor dinding ---------- */
  function jendela(x, y, z, rotY, lebar, tinggi) {
    kotak(lebar + 0.3, tinggi + 0.3, 0.14, 0xffffff, x, y, z, scene, { r: 0.04, bayang: false }).rotation.y = rotY;
        gambarDinding((t, w, h) => {
      const g = t.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#7cc4f0"); g.addColorStop(1, "#d7effc");
      t.fillStyle = g; t.fillRect(0, 0, w, h);
      t.fillStyle = "rgba(255,255,255,.85)";
      t.beginPath(); t.arc(w * 0.28, h * 0.35, h * 0.12, 0, 6.3); t.arc(w * 0.36, h * 0.37, h * 0.15, 0, 6.3); t.arc(w * 0.45, h * 0.35, h * 0.11, 0, 6.3); t.fill();
      t.strokeStyle = "#ffffff"; t.lineWidth = 8; t.beginPath(); t.moveTo(w / 2, 0); t.lineTo(w / 2, h); t.moveTo(0, h / 2); t.lineTo(w, h / 2); t.stroke();
    }, lebar, tinggi, x + Math.sin(rotY) * 0.09, y, z + Math.cos(rotY) * 0.09, rotY, 160, 120);
  }
  jendela(-11.95, 2.9, 0.4, Math.PI / 2, 3.2, 2.0);       // dinding kiri, di atas tangga
  jendela(-9.0, 6.0, -8.95, 0, 2.4, 1.4);                  // atas ruang direktur
  jendela(-3.0, 3.2, -8.95, 0, 1.8, 1.2);
  jendela(9.0, 3.2, -8.95, 0, 1.8, 1.2);

  papanTeks("FAMILI WATER", 4.6, 1.1, "#0b7bd1", "#ffffff", -11.93, 5.4, -0.2, Math.PI / 2, 66);
  const NAMA_RUANG = {
    direktur: ["DIREKTUR", "#1e3a8a", -9, 6.4, -8.95],
    penjadwal: ["PENJADWAL", "#d97706", -3, 3.95, -8.95],
    penulis: ["PENULIS", "#15803d", 3, 3.95, -8.95],
    desainer: ["DESAINER", "#7e22ce", 9, 3.95, -8.95]
  };
  for (const id in NAMA_RUANG) {
    const n = NAMA_RUANG[id];
    papanTeks(n[0], 2.8, 0.7, n[1], "#ffffff", n[2], n[3], n[4], 0, 50);
  }
  papanTeks("ADMIN SOSMED", 2.8, 0.7, "#be123c", "#ffffff", -11.93, 3.7, 6.5, Math.PI / 2, 46);

  // papan kalender / catatan di dinding belakang
  gambarDinding((t, w, h) => {
    t.fillStyle = "#ffffff"; t.fillRect(0, 0, w, h);
    t.fillStyle = "#f59e0b"; t.fillRect(0, 0, w, 26);
    t.strokeStyle = "#e5e7eb"; t.lineWidth = 2;
    for (let i = 0; i <= 7; i++) { t.beginPath(); t.moveTo(i * w / 7, 26); t.lineTo(i * w / 7, h); t.stroke(); }
    for (let j = 0; j <= 5; j++) { t.beginPath(); t.moveTo(0, 26 + j * (h - 26) / 5); t.lineTo(w, 26 + j * (h - 26) / 5); t.stroke(); }
    t.fillStyle = "#3b82f6"; t.fillRect(w * 0.15, 26 + (h - 26) * 0.2 + 6, w / 7 - 8, 22);
    t.fillStyle = "#16a34a"; t.fillRect(w * 0.43, 26 + (h - 26) * 0.4 + 6, w / 7 - 8, 22);
    t.fillStyle = "#ef4444"; t.fillRect(w * 0.72, 26 + (h - 26) * 0.6 + 6, w / 7 - 8, 22);
  }, 2.4, 1.7, -4.2, 2.4, -8.95, 0, 256, 180);
  gambarDinding((t, w, h) => {
    t.fillStyle = "#c58f5b"; t.fillRect(0, 0, w, h);
    const w2 = ["#fde68a", "#fca5a5", "#a7f3d0", "#bfdbfe", "#fbcfe8"];
    for (let i = 0; i < 9; i++) { t.fillStyle = w2[i % 5]; t.fillRect(18 + (i % 3) * 78, 14 + Math.floor(i / 3) * 52, 62, 42); }
  }, 2.4, 1.6, 3.0, 2.5, -8.95, 0, 256, 170);
  gambarDinding((t, w, h) => {
    t.fillStyle = "#ffffff"; t.fillRect(0, 0, w, h);
    const w3 = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"];
    for (let i = 0; i < 6; i++) { t.fillStyle = w3[i]; t.fillRect(14 + (i % 3) * 78, 14 + Math.floor(i / 3) * 70, 62, 54); }
  }, 2.4, 1.6, 7.6, 2.5, -8.95, 0, 256, 170);

  /* ---------- Meja kerja ---------- */
  const layar = {};
  function meja(id, cx, cz, rotY, w, d, warnaLayar) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    scene.add(g);
    kotak(w, 0.1, d, 0xb98b5e, 0, 0.92, 0, g, { r: 0.04 });
    kotak(0.12, 0.88, d - 0.1, 0x8b6a47, -(w / 2 - 0.1), 0.44, 0, g, { r: 0.03 });
    kotak(0.12, 0.88, d - 0.1, 0x8b6a47, w / 2 - 0.1, 0.44, 0, g, { r: 0.03 });
    kotak(w - 0.3, 0.6, 0.06, 0x9c7a55, 0, 0.55, -(d / 2 - 0.12), g, { bayang: false });
    kotak(0.8, 0.62, d - 0.3, 0xa97f55, w / 2 - 0.62, 0.55, 0.02, g, { r: 0.04 });
    kotak(0.7, 0.06, 0.26, 0xf1efe9, w / 2 - 0.62, 0.62, d / 2 - 0.12, g, { r: 0.02, bayang: false });
    kotak(0.62, 0.05, 0.28, 0x3b4252, -0.1, 0.99, 0.25, g, { r: 0.02 });      // keyboard
    kotak(0.16, 0.34, 0.12, 0x56616e, 0, 1.17, -0.18, g, { r: 0.04 });          // kaki monitor
    kotak(1.34, 0.82, 0.1, 0x20262e, 0, 1.62, -0.24, g, { r: 0.07 });           // bingkai
    const s = new THREE.Mesh(geo("PlaneGeometry", 1.2, 0.68), new THREE.MeshBasicMaterial({ color: 0x2c3e50 }));
    pasang(s, 0, 1.62, -0.185, g, { bayang: false, terima: false, hidup: true });
    layar[id] = { mesh: s, on: warnaLayar, alt: campur(warnaLayar, 0.45) };
    // barang di meja
    const mug = bentuk("CylinderGeometry", [0.11, 0.1, 0.22, 14], 0xffffff, w / 2 - 0.45, 1.08, 0.28, g);
    bentuk("CylinderGeometry", [0.095, 0.095, 0.02, 14], 0x6b3f1d, w / 2 - 0.45, 1.19, 0.28, g, { bayang: false });
    kotak(0.46, 0.03, 0.34, 0xffffff, -(w / 2 - 0.65), 0.985, 0.1, g, { r: 0.01 });
    if (id === "penjadwal") { kotak(0.38, 0.38, 0.06, 0xfde68a, w / 2 - 0.4, 1.2, -0.3, g, { r: 0.02 }); kotak(0.3, 0.28, 0.5, 0xfff7d6, -(w / 2 - 0.5), 1.12, -0.1, g, { r: 0.03 }); }
    if (id === "penulis") { kotak(0.5, 0.1, 0.36, 0x3b82f6, -(w / 2 - 0.7), 1.04, 0.05, g, { r: 0.03 }); kotak(0.05, 0.36, 0.05, 0x374151, -(w / 2 - 0.4), 1.2, -0.3, g); kotak(0.38, 0.05, 0.05, 0x374151, -(w / 2 - 0.55), 1.38, -0.3, g); bentuk("SphereGeometry", [0.12, 12, 8], 0xfacc15, -(w / 2 - 0.72), 1.42, -0.3, g); }
    if (id === "desainer") { kotak(0.6, 0.04, 0.42, 0x111827, -(w / 2 - 0.8), 0.99, 0.35, g, { r: 0.02 }); [0xef4444, 0xfacc15, 0x22c55e, 0x3b82f6].forEach((c, i) => kotak(0.1, 0.07, 0.1, c, -(w / 2 - 0.35) + i * 0.13, 1.0, -0.1, g, { r: 0.03 })); }
    if (id === "sosmed") { kotak(0.2, 0.05, 0.36, 0x111827, -(w / 2 - 0.55), 0.99, 0.1, g, { r: 0.02 }); bentuk("TorusGeometry", [0.15, 0.03, 8, 16], 0xe11d48, -(w / 2 - 1.0), 1.1, 0.3, g).rotation.x = Math.PI / 2; }
    if (id === "direktur") { kotak(0.64, 0.12, 0.18, 0xfacc15, 0, 1.0, d / 2 - 0.22, g, { r: 0.04 }); bentuk("CylinderGeometry", [0.07, 0.07, 0.5, 10], 0x2d3748, -(w / 2 - 0.5), 1.2, -0.25, g); }
    return g;
  }

  const SEAT = {
    direktur:  { x: -9.0, z: -6.3, hadap: Math.PI },
    penjadwal: { x: -3.0, z: -6.3, hadap: Math.PI },
    penulis:   { x: 3.0, z: -6.3, hadap: Math.PI },
    desainer:  { x: 9.0, z: -6.3, hadap: Math.PI },
    sosmed:    { x: -9.3, z: 6.5, hadap: -Math.PI / 2 }
  };
  const DEF = {
    direktur:  { nama: "Direktur",     baju: 0x1e3a8a, celana: 0x263238, rambut: 0x1b1b1b, kulit: 0xf0c49c, aks: "dasi",     layar: 0x60a5fa },
    penjadwal: { nama: "Penjadwal",    baju: 0xf59e0b, celana: 0x455a64, rambut: 0x3e2723, kulit: 0xf4cba4, aks: "topi",     layar: 0xfbbf24 },
    penulis:   { nama: "Penulis",      baju: 0x16a34a, celana: 0x37474f, rambut: 0x212121, kulit: 0xe9b98b, aks: "kacamata", layar: 0x4ade80 },
    desainer:  { nama: "Desainer",     baju: 0x9333ea, celana: 0x37474f, rambut: 0x6d4c41, kulit: 0xf6d2b2, aks: "baret",    layar: 0xc084fc },
    sosmed:    { nama: "Admin Sosmed", baju: 0xe11d48, celana: 0x263238, rambut: 0x111111, kulit: 0xf1c9a2, aks: "headset",  layar: 0xfb7185 }
  };
  meja("direktur", -9, -8.2, 0, 4.2, 1.5, DEF.direktur.layar);
  meja("penjadwal", -3, -8.2, 0, 4.0, 1.4, DEF.penjadwal.layar);
  meja("penulis", 3, -8.2, 0, 4.0, 1.4, DEF.penulis.layar);
  meja("desainer", 9, -8.2, 0, 4.0, 1.4, DEF.desainer.layar);
  meja("sosmed", -11.2, 6.5, Math.PI / 2, 4.0, 1.4, DEF.sosmed.layar);

  function kursi(x, z, hadap, warna) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = hadap;
    scene.add(g);
    kotak(0.78, 0.14, 0.78, warna, 0, 0.5, 0, g, { r: 0.06 });
    kotak(0.74, 0.9, 0.12, warna, 0, 1.0, -0.4, g, { r: 0.07 });
    bentuk("CylinderGeometry", [0.06, 0.06, 0.42, 10], 0x2f3a45, 0, 0.27, 0, g);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5;
      kotak(0.46, 0.06, 0.08, 0x2f3a45, Math.cos(a) * 0.23, 0.08, Math.sin(a) * 0.23, g, { r: 0.02 }).rotation.y = -a;
    }
    return g;
  }
  const WARNA_KURSI = { direktur: 0x7c3aed, penjadwal: 0x64748b, penulis: 0x64748b, desainer: 0x64748b, sosmed: 0x64748b };
  ROLES.forEach((id) => kursi(SEAT[id].x, SEAT[id].z, SEAT[id].hadap, id === "direktur" ? 0x1e3a8a : WARNA_KURSI[id]).position.y = id === "direktur" ? LANTAI_ATAS : 0);

  // rak buku & tanaman tiap ruang
  function rak(x, y, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = rotY || 0; scene.add(g);
    kotak(1.6, 2.4, 0.5, 0xa97f55, 0, 1.2, 0, g, { r: 0.04 });
    kotak(1.4, 0.04, 0.46, 0xe9d8bd, 0, 0.8, 0.02, g, { bayang: false });
    kotak(1.4, 0.04, 0.46, 0xe9d8bd, 0, 1.6, 0.02, g, { bayang: false });
    const buku = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0x8b5cf6, 0x14b8a6];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) kotak(0.14, 0.4 + (i % 3) * 0.05, 0.3, buku[(i + r) % 6], -0.55 + i * 0.22, 0.4 + r * 0.8 + 0.1, 0.06, g, { bayang: false });
    return g;
  }
  function tanaman(x, z, tinggi, y0) {
    const y = y0 || 0, t = tinggi || 1.6;
    bentuk("CylinderGeometry", [0.42, 0.32, 0.55, 14], 0xc2703d, x, y + 0.28, z, scene);
    bentuk("CylinderGeometry", [0.4, 0.4, 0.06, 14], 0x4a2f1b, x, y + 0.56, z, scene, { bayang: false });
    bentuk("SphereGeometry", [0.62, 14, 10], 0x2e9e5b, x, y + 0.55 + t * 0.35, z, scene);
    bentuk("SphereGeometry", [0.46, 12, 9], 0x43b36f, x + 0.22, y + 0.55 + t * 0.62, z - 0.1, scene);
    bentuk("SphereGeometry", [0.38, 12, 9], 0x58c785, x - 0.18, y + 0.55 + t * 0.8, z + 0.08, scene);
  }
  rak(-11.0, LANTAI_ATAS, -8.5, 0); rak(-1.0, 0, -8.55, 0); rak(5.0, 0, -8.55, 0); rak(-7.1, 0, -8.55, 0);
  tanaman(-6.6, -2.7, 1.7); tanaman(-0.6, -2.7, 1.5); tanaman(5.4, -2.7, 1.7); tanaman(11.3, -2.7, 1.5);
  tanaman(-5.3, 8.2, 2.1); tanaman(11.2, 7.6, 1.7); tanaman(-7.0, -3.6, 1.2, LANTAI_ATAS);
  // ruang desainer: papan gambar (easel) & ruang sosmed: ring light
  kotak(0.08, 1.7, 0.08, 0x8b6a47, 11.0, 0.85, -7.0, scene);
  kotak(0.9, 0.7, 0.06, 0xffffff, 11.0, 1.7, -7.0, scene, { r: 0.02 });
  bentuk("TorusGeometry", [0.34, 0.05, 10, 24], 0xffffff, -10.6, 2.0, 8.3, scene).rotation.y = Math.PI / 2;
  kotak(0.05, 1.5, 0.05, 0x2f3a45, -10.6, 0.75, 8.3, scene);

  /* ---------- Lounge ---------- */
  kotak(7.2, 0.05, 4.6, 0xe9a58f, 2.8, 0.035, 2.6, scene, { r: 0.02, bayang: false });
  kotak(6.6, 0.06, 4.0, 0xf7cdbd, 2.8, 0.04, 2.6, scene, { r: 0.02, bayang: false });
  kotak(5.0, 0.07, 0.12, 0xe9a58f, 2.8, 0.05, 2.6, scene, { bayang: false });
  // sofa (menghadap -x)
  kotak(1.3, 0.55, 4.2, 0x4f6bd8, 10.9, 0.28, 2.5, scene, { r: 0.14 });
  kotak(0.4, 1.25, 4.2, 0x405bc4, 11.45, 0.78, 2.5, scene, { r: 0.14 });
  kotak(1.3, 0.95, 0.4, 0x405bc4, 10.9, 0.55, 0.55, scene, { r: 0.14 });
  kotak(1.3, 0.95, 0.4, 0x405bc4, 10.9, 0.55, 4.45, scene, { r: 0.14 });
  kotak(0.95, 0.2, 1.8, 0x6b84e6, 10.75, 0.62, 1.5, scene, { r: 0.08 });
  kotak(0.95, 0.2, 1.8, 0x6b84e6, 10.75, 0.62, 3.5, scene, { r: 0.08 });
  kotak(0.3, 0.5, 0.5, 0xfacc15, 11.0, 0.95, 3.7, scene, { r: 0.12 }).rotation.y = 0.4;
  bentuk("CylinderGeometry", [0.8, 0.8, 0.12, 24], 0xf5f0e6, 8.6, 0.5, 2.5, scene);
  bentuk("CylinderGeometry", [0.12, 0.12, 0.45, 10], 0x2f3a45, 8.6, 0.24, 2.5, scene);
  bentuk("CylinderGeometry", [0.2, 0.18, 0.28, 12], 0xffffff, 8.5, 0.69, 2.4, scene);
  // galon air godogan
  kotak(1.05, 1.7, 1.0, 0xe8edf2, 11.1, 0.85, -1.6, scene, { r: 0.1 });
  kotak(0.75, 0.18, 0.04, 0x60a5fa, 10.56, 1.15, -1.6, scene, { bayang: false });
  bentuk("CylinderGeometry", [0.4, 0.4, 1.0, 20], 0x56b8f0, 11.1, 2.2, -1.6, scene, { kasar: 0.3 });
  bentuk("SphereGeometry", [0.4, 18, 10, 0, 6.2832, 0, 1.4], 0x56b8f0, 11.1, 2.7, -1.6, scene, { kasar: 0.3 });
  bentuk("CylinderGeometry", [0.14, 0.14, 0.12, 12], 0xfdd835, 11.1, 2.82, -1.6, scene);
  // pantry di depan
  kotak(4.4, 1.1, 0.85, 0xf3ede2, 4.8, 0.55, 8.35, scene, { r: 0.06 });
  kotak(4.5, 0.1, 0.95, 0x8b6a47, 4.8, 1.12, 8.35, scene, { r: 0.04 });
  kotak(0.5, 0.45, 0.4, 0x2f3a45, 3.6, 1.4, 8.3, scene, { r: 0.08 });
  bentuk("CylinderGeometry", [0.12, 0.12, 0.25, 12], 0xffffff, 4.9, 1.29, 8.2, scene);
  bentuk("CylinderGeometry", [0.12, 0.12, 0.25, 12], 0xf87171, 5.3, 1.29, 8.3, scene);
  // lampu lantai
  bentuk("CylinderGeometry", [0.04, 0.04, 2.0, 8], 0x2f3a45, 9.7, 1.0, 5.4, scene);
  bentuk("CylinderGeometry", [0.34, 0.5, 0.5, 16], 0xffe9a8, 9.7, 2.15, 5.4, scene, { kasar: 0.4 });
  bentuk("CylinderGeometry", [0.3, 0.3, 0.06, 14], 0x2f3a45, 9.7, 0.03, 5.4, scene);

  /* ---------- Orang kartun ---------- */
  function buatOrang(def) {
    const hid = { hidup: true };
    const g = new THREE.Group();
    kotak(0.76, 0.82, 0.52, def.baju, 0, 0.95, 0, g, { r: 0.2, hidup: true });
    if (def.aks === "dasi") {
      kotak(0.36, 0.1, 0.04, 0xffffff, 0, 1.3, 0.27, g, { hidup: true, bayang: false });
      kotak(0.13, 0.5, 0.04, 0xdc2626, 0, 1.03, 0.28, g, { r: 0.02, hidup: true, bayang: false });
    }
    const head = new THREE.Group();
    head.position.set(0, 1.8, 0);
    const kepala = bentuk("SphereGeometry", [0.5, 22, 16], def.kulit, 0, 0, 0, head, hid);
    kepala.scale.set(1.04, 0.96, 0.98);
    const rambut = bentuk("SphereGeometry", [0.53, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.6], def.rambut, 0, 0.03, -0.04, head, hid);
    rambut.rotation.x = -0.32;
    bentuk("SphereGeometry", [0.5, 18, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.3], def.rambut, 0, -0.02, -0.12, head, { hidup: true, bayang: false }).scale.set(1.0, 1.0, 0.92);
    [-1, 1].forEach((sx) => {
      const mata = bentuk("SphereGeometry", [0.07, 10, 8], 0x111111, sx * 0.19, 0.0, 0.46, head, { hidup: true, bayang: false });
      mata.scale.set(1, 1.45, 0.5);
      bentuk("SphereGeometry", [0.025, 6, 6], 0xffffff, sx * 0.19 + 0.02, 0.05, 0.495, head, { hidup: true, bayang: false });
      const pipi = bentuk("SphereGeometry", [0.075, 10, 8], 0xf79ab0, sx * 0.31, -0.13, 0.4, head, { hidup: true, bayang: false });
      pipi.scale.set(1.2, 0.7, 0.4);
    });
    const senyum = bentuk("TorusGeometry", [0.09, 0.016, 6, 14, Math.PI], 0x8d2f2f, 0, -0.1, 0.49, head, { hidup: true, bayang: false });
    senyum.rotation.z = Math.PI;
    if (def.aks === "kacamata") {
      [-1, 1].forEach((sx) => bentuk("TorusGeometry", [0.115, 0.016, 8, 18], 0x222222, sx * 0.19, 0.0, 0.5, head, { hidup: true, bayang: false }));
      kotak(0.1, 0.02, 0.02, 0x222222, 0, 0.02, 0.5, head, { hidup: true, bayang: false });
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
    scene.add(g);
    return { g, head, armL: lengan(-1), armR: lengan(1), legL: kaki(-1), legR: kaki(1), dy: 0 };
  }

  /* ---------- Kebiasaan santai ---------- */
  const LOUNGE = { x0: -4.5, x1: 7.8, z0: 0.2, z1: 7.6 };
  const lebarZona = (LOUNGE.x1 - LOUNGE.x0) / ROLES.length;
  const titikZona = (idx) => {
    const a = Math.max(LOUNGE.x0, LOUNGE.x0 + idx * lebarZona - 0.5);
    const b = Math.min(LOUNGE.x1, LOUNGE.x0 + (idx + 1) * lebarZona + 0.5);
    return { x: a + Math.random() * (b - a), z: LOUNGE.z0 + Math.random() * (LOUNGE.z1 - LOUNGE.z0) };
  };
  const POI = [
    { id: "sofa1",   x: 10.55, z: 1.5, hadap: -Math.PI / 2, pose: "sit",   teks: "Istirahat dulu",    dur: [8, 14] },
    { id: "sofa2",   x: 10.55, z: 3.5, hadap: -Math.PI / 2, pose: "sit",   teks: "Istirahat dulu",    dur: [8, 14] },
    { id: "galon",   x: 9.8,   z: -1.5, hadap: Math.PI / 2, pose: "minum", teks: "Minum air godogan", dur: [4, 7] },
    { id: "jendela", x: -8.3,  z: 0.0, hadap: -Math.PI / 2, pose: "lihat", teks: "Melihat keluar",    dur: [5, 9] },
    { id: "tanaman", x: -4.0,  z: 7.8, hadap: -Math.PI / 2, pose: "lihat", teks: "Melihat tanaman",   dur: [4, 8] }
  ];
  POI.forEach((p) => { p.dipakai = null; });
  const acak = (a, b) => a + Math.random() * (b - a);

  /* ---------- Label HTML di atas karakter ---------- */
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
      rute: [], poi: null, tinggal: 0, tunggu: acak(0.5, 3), kunci: "", tujuan: ""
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

  /* ---------- Gerak ---------- */
  const SPEED = 2.6;
  function jalanKe(c, tx, tz, dt) {
    const dx = tx - c.x, dz = tz - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.07) { c.x = tx; c.z = tz; return true; }
    const s = Math.min(d, SPEED * dt);
    c.x += dx / d * s; c.z += dz / d * s;
    c.hadap = Math.atan2(dx, dz);
    return false;
  }
  function ikutiRute(c, dt) {
    if (!c.rute.length) return true;
    const p = c.rute[0];
    if (jalanKe(c, p.x, p.z, dt)) c.rute.shift();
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
      default: // idle: berdiri santai
        m.armL.rotation.x = Math.sin(t * 1.6) * 0.07;
        m.armR.rotation.x = -Math.sin(t * 1.6) * 0.07;
        m.head.rotation.y = Math.sin(t * 0.9 + c.idx) * 0.3;
        m.dy = Math.abs(Math.sin(t * 2.2 + c.idx)) * 0.03;
    }
  }

  const v = new THREE.Vector3();
  function perbarui(dt, t) {
    const W = host.clientWidth, H = host.clientHeight;
    chars.forEach((c) => {
      const ps = peran && peran[c.id] ? peran[c.id] : { mode: "idle", teks: "" };
      let pose = "idle";
      let teks = ps.teks;
      const mode = ps.mode;

      if (mode !== "idle") {                            // ada tugas nyata -> ke meja sendiri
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
          const bebas = POI.filter((p) => !p.dipakai);
          if (bebas.length && Math.random() < 0.55) {
            const p = bebas[Math.floor(Math.random() * bebas.length)];
            p.dipakai = c.id;
            c.sasaranPoi = p;
            menujuKe(c, p.x, p.z, "poi|" + p.id);
          } else {
            const q = titikZona(Math.random() < 0.25 ? Math.floor(Math.random() * ROLES.length) : c.idx);
            menujuKe(c, q.x, q.z, "jalan");
          }
        }
      }

      const lantaiY = tinggiLantai(c.x, c.z);
      const m = c.model;
      terapkanPose(c, pose, t);
      m.g.position.set(c.x, lantaiY + m.dy, c.z);
      m.g.rotation.y = c.hadap;

      const l = layar[c.id];                            // monitor menyala + berkedip hanya saat bekerja nyata
      if (mode !== "idle") l.mesh.material.color.setHex(Math.floor(t * 4) % 2 ? l.on : l.alt);

      const kunci = mode + "|" + teks;
      if (kunci !== c.kunci) {
        c.kunci = kunci;
        c.bub.textContent = teks;
        c.bub.className = "kt-bub" + (teks ? " kt-m-" + mode : "");
      }
      v.set(c.x, lantaiY + 3.0, c.z).project(cam);
      c.lab.style.transform =
        `translate(${((v.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  /* ---------- Kamera: zoom, geser, fokus ke ruang ---------- */
  const kam = { x: 0, y: 2.4, z: 0, zoom: 1 };
  const tuju = { x: 0, y: 2.4, z: 0, zoom: 1 };
  const FOKUS = {
    semua:     { x: 0,    y: 2.4, z: 0,    zoom: 1 },
    direktur:  { x: -9,   y: 4.6, z: -6.5, zoom: 2.7 },
    penjadwal: { x: -3,   y: 1.3, z: -6,   zoom: 2.5 },
    penulis:   { x: 3,    y: 1.3, z: -6,   zoom: 2.5 },
    desainer:  { x: 9,    y: 1.3, z: -6,   zoom: 2.5 },
    sosmed:    { x: -9,   y: 1.3, z: 6.4,  zoom: 2.6 }
  };
  const ZOOM_MIN = 1, ZOOM_MAX = 4.5;
  let baseHalfH = 12;
  function jepitPan() {
    const f = Math.max(0, 1 - 1 / tuju.zoom);
    tuju.x = Math.max(-13 * f - 0.001, Math.min(13 * f + 0.001, tuju.x));
    tuju.z = Math.max(-10 * f - 0.001, Math.min(10 * f + 0.001, tuju.z));
  }
  function setZoom(z) {
    tuju.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
    if (tuju.zoom <= 1.001) { tuju.x = 0; tuju.z = 0; tuju.y = 2.4; }
    jepitPan();
    canvas.style.touchAction = tuju.zoom > 1.02 ? "none" : "pan-y";
  }
  function fokus(id) {
    const f = FOKUS[id] || FOKUS.semua;
    tuju.x = f.x; tuju.y = f.y; tuju.z = f.z; tuju.zoom = f.zoom;
    canvas.style.touchAction = tuju.zoom > 1.02 ? "none" : "pan-y";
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
  canvas.style.touchAction = "pan-y";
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
    if (ptrs.size === 1 && tuju.zoom > 1.02) geser(dx, dy);
    else if (ptrs.size === 2 && jarakAwal > 0) setZoom(zoomAwal * jarak2() / jarakAwal);
  });
  const lepas = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) jarakAwal = 0; };
  canvas.addEventListener("pointerup", lepas);
  canvas.addEventListener("pointercancel", lepas);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    setZoom(tuju.zoom * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  // tombol + / - / reset di pojok panggung
  const ctl = document.createElement("div");
  ctl.className = "kt-zoom";
  ctl.innerHTML = `<button type="button" data-z="in" aria-label="Perbesar">+</button><button type="button" data-z="out" aria-label="Perkecil">−</button><button type="button" data-z="reset" aria-label="Tampilkan semua">⌂</button>`;
  ctl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-z]");
    if (!b) return;
    if (b.dataset.z === "in") setZoom(tuju.zoom * 1.5);
    else if (b.dataset.z === "out") setZoom(tuju.zoom / 1.5);
    else fokus("semua");
  });
  host.appendChild(ctl);

  /* ---------- Ukuran & loop ---------- */
  function ukur() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    const aspek = w / h;
    baseHalfH = Math.max(12.5, 16.5 / aspek);       // seluruh gedung (±16.5 lebar, ±12 tinggi) muat di zoom 1
    cam.left = -baseHalfH * aspek; cam.right = baseHalfH * aspek;
    cam.top = baseHalfH; cam.bottom = -baseHalfH;
    cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(ukur);
  ro.observe(host);
  ukur();

  let raf = 0, last = 0, t = 0, mati = false;
  let lambat = 0, tingkat = 0;                   // kualitas otomatis turun kalau HP kewalahan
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
    kam.x += (tuju.x - kam.x) * k; kam.y += (tuju.y - kam.y) * k; kam.z += (tuju.z - kam.z) * k;
    kam.zoom += (tuju.zoom - kam.zoom) * k;
    cam.zoom = kam.zoom;
    cam.position.set(kam.x + OFS[0], kam.y + OFS[1], kam.z + OFS[2]);
    cam.lookAt(kam.x, kam.y, kam.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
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
  return { setPeran, fokus, dispose };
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
      <div class="kt-fokus" id="ktFokus">
        <button type="button" class="kt-chip on" data-fokus="semua">Semua</button>
        <button type="button" class="kt-chip" data-fokus="direktur">Direktur</button>
        <button type="button" class="kt-chip" data-fokus="penjadwal">Penjadwal</button>
        <button type="button" class="kt-chip" data-fokus="penulis">Penulis</button>
        <button type="button" class="kt-chip" data-fokus="desainer">Desainer</button>
        <button type="button" class="kt-chip" data-fokus="sosmed">Sosmed</button>
      </div>
      <div class="kt-stage" id="ktStage"><div class="kt-loading">Memuat kantor…</div></div>
      <p class="kt-note">Geser untuk menggeser, cubit atau tombol + − untuk zoom. Gerak karakter mengikuti data tugas asli; kalau tidak ada tugas, mereka santai.</p>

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
  fokusEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fokus]");
    if (!b) return;
    fokusEl.querySelectorAll(".kt-chip").forEach((c) => c.classList.toggle("on", c === b));
    if (adegan) adegan.fokus(b.dataset.fokus);
  });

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
