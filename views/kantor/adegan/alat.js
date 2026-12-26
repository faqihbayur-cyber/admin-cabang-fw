import { IMG } from "./aset.js";

export function pasangAlat(adg) {
  const { THREE, host } = adg;
  const panggung = host.closest(".kt-stage");
  const HP = window.matchMedia("(pointer: coarse)").matches;       // layar sentuh: mode hemat
  const PERSPEKTIF = true;                                         // false = kembali ke kamera ortografik lama
  const J = 220;                                                   // jarak kamera ke titik pandang
  const FPS_DIAM = HP ? 24 : 30;                                   // saat disentuh selalu sampai 60
  adg.rasio = Math.min(window.devicePixelRatio || 1, 2.75);       // setajam layar HP; turunkan ke 2 kalau berat
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(adg.rasio);
  renderer.setClearColor(0xd9efff, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = HP ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement; canvas.className = "kt-canvas"; host.appendChild(canvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfeaff, 285, 400);   // tanah jauh memudar ke warna langit
  const cam = PERSPEKTIF ? new THREE.PerspectiveCamera(22, 1, 40, 700) : new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 700);
  const langit = new THREE.HemisphereLight(0xffffff, 0x8a8f98, 2); scene.add(langit);
  const sun = new THREE.DirectionalLight(0xffffff, 1.3);
  sun.position.set(-20, 50, 35); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 70, bottom: -65, far: 200 });
  scene.add(sun);

  const buang = [], mats = {};
  const bahan = (w) => mats[w] || (mats[w] = new THREE.MeshLambertMaterial({ color: w }));
  const BIRU = 0x0d4a9e, KREM = 0xfff6e6, PUTIH = 0xffffff, KAYU = 0xd9a066, ORANYE = 0xd96a0b, KACA = 0x8ecbf0, GELAP = 0x2c3e57;
  mats[KREM] = new THREE.MeshLambertMaterial({ color: KREM, emissive: 0x4a4740 });
  const kacaMat = mats.kaca = new THREE.MeshLambertMaterial({ color: KACA, transparent: true, opacity: 0.3 });
  mats.kacaBiru = new THREE.MeshLambertMaterial({ color: 0x3fa9e8, transparent: true, opacity: 0.28, depthWrite: false });
  mats.kacaLift = new THREE.MeshLambertMaterial({ color: 0x3fa9e8, transparent: true, opacity: 0.45, depthWrite: false });
  function kubus(w, h, d, warna, x, y, z, induk) {
    const g = new THREE.BoxGeometry(w, h, d); buang.push(g);
    const m = new THREE.Mesh(g, warna === "kaca" ? kacaMat : bahan(warna)); m.position.set(x, y, z);
    m.castShadow = warna !== "kaca"; m.receiveShadow = true; (induk || scene).add(m); return m;
  }
  // blok dari batas kiri-kanan, bawah-atas, belakang-depan
  const blok = (x0, x1, y0, y1, z0, z1, warna) => kubus(x1 - x0, y1 - y0, z1 - z0, warna, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  // kotak bersudut halus: dipakai kepala, pohon, dan semak supaya segaya dengan gedung
  function geoBulat(w, h, d, r) {
    const g = new THREE.BoxGeometry(w, h, d, 6, 6, 6), p = g.attributes.position, nor = g.attributes.normal;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const jepit = (n, m) => Math.max(-m, Math.min(m, n));
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i);
      b.set(jepit(a.x, w / 2 - r), jepit(a.y, h / 2 - r), jepit(a.z, d / 2 - r));
      a.sub(b).normalize(); nor.setXYZ(i, a.x, a.y, a.z);
      a.multiplyScalar(r).add(b); p.setXYZ(i, a.x, a.y, a.z);
    }
    buang.push(g);
    return g;
  }
  // bayangan kontak lembut di bawah benda
  const cvBayang = document.createElement("canvas"); cvBayang.width = cvBayang.height = 128;
  const kb = cvBayang.getContext("2d", { willReadFrequently: true }), grad = kb.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, "rgba(20,30,50,0.45)"); grad.addColorStop(0.55, "rgba(20,30,50,0.28)"); grad.addColorStop(1, "rgba(20,30,50,0)");
  kb.fillStyle = grad; kb.fillRect(0, 0, 128, 128);
  const txBayang = new THREE.CanvasTexture(cvBayang);
  const mtBayang = new THREE.MeshBasicMaterial({ map: txBayang, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  buang.push(txBayang, mtBayang);
  function bayang(x, y, z, l, d, induk) {
    const g = new THREE.PlaneGeometry(l, d).rotateX(-Math.PI / 2); buang.push(g);
    const m = new THREE.Mesh(g, mtBayang); m.position.set(x, y, z); (induk || scene).add(m); return m;
  }
  // tinggi permukaan lantai (lantai dasar beda: lorong putih dan lantai kayu cafe)
  const alas = (x, y) => (y < 0 ? (x > 7.8 ? -0.38 : -0.43) : y + 0.05);

  const tanaman = [];                                            // posisi pot; gambarnya dipasang setelah lantai diregangkan
  const pot = (x, y, z) => tanaman.push({ x, y, z });
  // papan logo memakai gambar di root web; kalau gagal dimuat, tetap tampil logo gambaran kode
  // crop = bagian gambar yang dipakai [x, y, lebar, tinggi] dalam pecahan (buang tepi kosong)
  const LOGO = {
    stiker: { url: new URL("stiker.png", IMG).href, crop: [0, 0, 1, 1] },
    fw: { url: new URL("../../../logofw.png", import.meta.url).href, crop: [30 / 512, 154 / 512, 452 / 512, 266 / 512] }
  };
  function papanLogo(x, y, z, l, t, logo = LOGO.stiker) {
    const c = document.createElement("canvas"); c.width = 1024; c.height = Math.round(1024 * t / l);
    const k = c.getContext("2d", { willReadFrequently: true }), h = c.height / 2;
    k.scale(2, 2);
    k.fillStyle = "#ffffff"; k.fillRect(0, 0, 512, h);
    k.fillStyle = "#0d4a9e"; k.beginPath(); k.moveTo(90, h * 0.14);
    k.bezierCurveTo(115, h * 0.34, 155, h * 0.48, 155, h * 0.64);
    k.bezierCurveTo(155, h * 0.92, 25, h * 0.92, 25, h * 0.64);
    k.bezierCurveTo(25, h * 0.48, 65, h * 0.34, 90, h * 0.14); k.fill();
    k.strokeStyle = "#d96a0b"; k.lineWidth = 14; k.lineCap = "round";
    k.beginPath(); k.arc(90, h * 0.64, 38, 0.3, 2.3); k.stroke();
    k.font = "900 92px sans-serif"; k.textBaseline = "middle";
    k.fillStyle = "#0d4a9e"; k.fillText("FAMILI", 172, h * 0.34, 320);
    k.fillStyle = "#d96a0b"; k.fillText("WATER", 172, h * 0.69, 320);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const g = new THREE.PlaneGeometry(l, t), mt = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, fog: false });
    buang.push(g, tx, mt);
    const m = new THREE.Mesh(g, mt); m.position.set(x, y, z); m.userData.logo = true; scene.add(m);
    const img = new Image();
    img.onload = () => {
      const [cx, cy, cw, ch] = logo.crop;
      const sw = img.naturalWidth * cw, sh = img.naturalHeight * ch;
      const s = Math.min(c.width / sw, c.height / sh) * 0.94;       // pas di papan, tidak gepeng
      k.setTransform(1, 0, 0, 1, 0, 0);
      k.fillStyle = "#ffffff"; k.fillRect(0, 0, c.width, c.height);
      k.drawImage(img, img.naturalWidth * cx, img.naturalHeight * cy, sw, sh,
        (c.width - sw * s) / 2, (c.height - sh * s) / 2, sw * s, sh * s);
      tx.needsUpdate = true;
    };
    img.src = logo.url;
  }

  // ikon di dinding belakang tiap ruang, tanpa latar; warnanya senada dengan karpet dan interior
  const IKON = {
    "Resepsionis": "tetes", "Admin Sosmed": "toa", "Cafe": "cangkir", "Penjadwal": "kalender", "Editor QC": "cari",
    "Finance": "grafik", "Ruang Rapat": "grafik", "Cyber": "perisai", "Desainer": "palet", "Penulis": "pena", "Lab AI": "gir",
    "Ruang Santai": "cangkir", "Arsip": "kalender"
  };
  const WARNA_IKON = {
    "Resepsionis": "#1f6f9f", "Admin Sosmed": "#2f66a8", "Cafe": "#fff1d8", "Penjadwal": "#b7791f", "Editor QC": "#6d4bb3",
    "Finance": "#2f7d4f", "Ruang Rapat": "#8a5a36", "Cyber": "#0f7c86", "Desainer": "#b83b75", "Penulis": "#c2601f", "Lab AI": "#475d78",
    "Ruang Santai": "#5f8a2f", "Arsip": "#8b5e3c"
  };
  function panelIkon(nama, x, y, z) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 192;
    const k = c.getContext("2d", { willReadFrequently: true }), jenis = IKON[nama];
    const bulat = (cx, cy, r) => { k.beginPath(); k.arc(cx, cy, r, 0, Math.PI * 2); k.fill(); };
    const jalur = (titik) => { k.beginPath(); titik.forEach(([a, b], i) => (i ? k.lineTo(a, b) : k.moveTo(a, b))); k.closePath(); k.fill(); };
    const lubang = () => { k.globalCompositeOperation = "destination-out"; };   // bagian dalam ikon dibuat tembus
    k.fillStyle = k.strokeStyle = WARNA_IKON[nama] || "#8b5e3c"; k.lineWidth = 14; k.lineCap = "round"; k.lineJoin = "round";
    if (jenis === "kalender") {
      k.strokeRect(68, 46, 120, 106); k.fillRect(68, 46, 120, 30); k.fillRect(90, 30, 12, 26); k.fillRect(154, 30, 12, 26);
      [0, 1, 2].forEach((a) => [0, 1].forEach((b) => k.fillRect(86 + a * 33, 90 + b * 28, 18, 16)));
    } else if (jenis === "cari") {
      k.beginPath(); k.arc(112, 82, 42, 0, Math.PI * 2); k.stroke();
      k.beginPath(); k.moveTo(144, 114); k.lineTo(182, 152); k.stroke();
    } else if (jenis === "grafik") {
      [[70, 112, 40], [116, 82, 70], [162, 48, 104]].forEach(([a, b, t]) => k.fillRect(a, b, 28, t));
    } else if (jenis === "toa") {
      jalur([[60, 78], [100, 78], [184, 38], [184, 146], [100, 108], [60, 108]]); k.fillRect(82, 106, 24, 46);
    } else if (jenis === "cangkir") {
      jalur([[76, 70], [164, 70], [154, 140], [86, 140]]); k.beginPath(); k.arc(168, 96, 22, -1.4, 1.4); k.stroke(); k.fillRect(66, 150, 110, 12);
    } else if (jenis === "perisai") {
      jalur([[128, 34], [184, 56], [174, 124], [128, 162], [82, 124], [72, 56]]);
      lubang(); bulat(128, 88, 16); k.fillRect(121, 92, 14, 34);
    } else if (jenis === "palet") {
      bulat(128, 96, 62);
      lubang(); [[100, 74], [132, 60], [160, 80], [98, 108]].forEach(([a, b]) => bulat(a, b, 11)); bulat(150, 128, 18);
    } else if (jenis === "pena") {
      jalur([[128, 30], [174, 108], [150, 140], [106, 140], [82, 108]]); k.fillRect(104, 148, 48, 18);
      lubang(); bulat(128, 100, 11); k.fillRect(125, 36, 6, 60);
    } else if (jenis === "gir") {
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; bulat(128 + Math.cos(a) * 52, 96 + Math.sin(a) * 52, 13); }
      bulat(128, 96, 48); lubang(); bulat(128, 96, 20);
    } else {
      k.beginPath(); k.moveTo(128, 28); k.bezierCurveTo(150, 66, 180, 84, 180, 112);
      k.bezierCurveTo(180, 182, 76, 182, 76, 112); k.bezierCurveTo(76, 84, 106, 66, 128, 28); k.fill();
    }
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const mt = new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, toneMapped: false });
    const mtSisi = new THREE.MeshBasicMaterial({ map: tx, color: 0x777777, alphaTest: 0.5, toneMapped: false });
    buang.push(tx, mt, mtSisi);
    // ikon timbul: beberapa lapis gelap sebagai tebal, lapis terang di depan (tiap lapis punya geometri sendiri)
    for (let i = 0; i <= 6; i++) {
      const g = new THREE.PlaneGeometry(1.9, 1.42); buang.push(g);
      const m = new THREE.Mesh(g, i < 6 ? mtSisi : mt); m.position.set(x, y, z + i * 0.032); scene.add(m);
    }
  }

  // lantai: putih di atas, lis biru tebal di tepi
  function pelat(x0, x1, y0, y1, z0, z1) {
    blok(x0, x1, y0, y1, z0, z1, PUTIH);
    blok(x0, x1 + 0.2, y0 - 0.15, y1 + 0.05, z1, z1 + 0.2, BIRU);
    blok(x1, x1 + 0.2, y0 - 0.15, y1 + 0.05, z0, z1, BIRU);
  }
  function pagar(x0, x1, y, z0, z1) {
    blok(x0 - 0.04, x1 + 0.04, y, y + 1.1, z0 - 0.04, z1 + 0.04, "kaca");
    blok(x0 - 0.08, x1 + 0.08, y + 1.1, y + 1.22, z0 - 0.08, z1 + 0.08, PUTIH);
    const n = Math.ceil(Math.max(x1 - x0, z1 - z0) / 3);
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
      blok(x - 0.06, x + 0.06, y, y + 1.1, z - 0.06, z + 0.06, PUTIH);
    }
  }
  function jendela(x, y, z, l = 3, t = 3) {
    blok(x - l / 2, x + l / 2, y - t / 2, y + t / 2, z, z + 0.1, BIRU);
    blok(x - l / 2 + 0.15, x + l / 2 - 0.15, y - t / 2 + 0.15, y + t / 2 - 0.15, z + 0.1, z + 0.15, KACA);
    blok(x - 0.05, x + 0.05, y - t / 2, y + t / 2, z + 0.15, z + 0.18, PUTIH);
  }

  blok(-22, 23, -1.6, -0.6, -11, 17, 0xd9dce1);

  Object.assign(adg, { panggung, HP, PERSPEKTIF, J, FPS_DIAM, renderer, canvas, scene, cam, langit, sun, buang, bahan, BIRU, KREM, PUTIH, KAYU, ORANYE, KACA, GELAP, kubus, blok, geoBulat, mtBayang, bayang, alas, tanaman, pot, LOGO, papanLogo, panelIkon, pelat, pagar, mats });
}
