export function pasangPerabot(adg) {
  const { THREE, scene, buang, bahan, BIRU, PUTIH, KAYU, ORANYE, GELAP, kubus, blok, geoBulat, bayang, pot, papanLogo, LOGO, karyawan, staf, kursi, lemari } = adg;
  /* ---------- pembatas ruang: hanya menonjol di dinding belakang, ruangan tetap menyatu ---------- */
  const Z0 = -7.2;                                                 // muka dinding belakang
  function pilar(x, y) {                                           // tonjolan tembok dengan kepala oranye
    blok(x - 0.45, x + 0.45, y, y + 6.3, Z0, -6, PUTIH);
    blok(x - 0.55, x + 0.55, y, y + 0.35, Z0, -5.9, BIRU);
    blok(x - 0.55, x + 0.55, y + 5.1, y + 6.3, Z0, -5.9, ORANYE);
  }
  function rakBuku(x, y) {                                         // perpustakaan kecil
    blok(x - 0.75, x + 0.75, y, y + 4.4, Z0, -6.8, 0x8b5a2b);
    [-0.75, 0.63].forEach((d) => blok(x + d, x + d + 0.12, y, y + 4.4, -6.8, -6.1, KAYU));
    [0, 1.1, 2.2, 3.3, 4.28].forEach((h) => blok(x - 0.63, x + 0.63, y + h, y + h + 0.12, -6.8, -6.1, KAYU));
    [0.12, 1.22, 2.32, 3.42].forEach((h, n) => {
      for (let i = 0; i < 4; i++) {
        const bx = x - 0.58 + i * 0.3, t = 0.6 + ((i + n) % 3) * 0.11;
        blok(bx, bx + 0.22, y + h, y + h + t, -6.8, -6.3, [BIRU, ORANYE, 0x15803d, 0xdc2626, PUTIH][(i + n * 2) % 5]);
      }
    });
    blok(x - 0.75, x + 0.75, y + 4.4, y + 6.3, Z0, -6.3, PUTIH);
  }
  function panelKayu(x, y) {                                       // panel bilah kayu
    blok(x - 0.7, x + 0.7, y, y + 6.3, Z0, -6.7, KAYU);
    [-0.5, -0.17, 0.16, 0.49].forEach((d) => blok(x + d - 0.08, x + d + 0.08, y, y + 6.3, -6.7, -6.45, 0xc48a50));
  }
  function pilarPajang(x, y) {                                     // tonjolan tembok dengan ambalan pajangan
    pilar(x, y);
    [1.6, 3.1].forEach((h) => {
      blok(x - 0.6, x + 0.6, y + h, y + h + 0.12, -6, -5.6, KAYU);
      blok(x - 0.4, x - 0.1, y + h + 0.12, y + h + 0.65, -5.95, -5.7, ORANYE);
      blok(x + 0.15, x + 0.4, y + h + 0.12, y + h + 0.45, -5.95, -5.7, BIRU);
    });
  }
  [[-0.7, -0.6, rakBuku], [7.6, -0.6, pilar],                     // [x batas, lantai y, jenis]
   [-0.7, 6.4, panelKayu], [7.6, 6.4, rakBuku],
   [-0.7, 13.4, pilarPajang], [7.6, 13.4, panelKayu],
   [-3, 20.4, rakBuku], [6, 20.4, pilar],
   [1.5, 28.1, rakBuku]
  ].forEach(([x, y, buat]) => buat(x, y));

  function papanGambar(l, t, x, y, z, gambar) {
    const c = document.createElement("canvas"); c.width = 256; c.height = Math.round(256 * t / l);
    const k = c.getContext("2d", { willReadFrequently: true });
    k.fillStyle = "#ffffff"; k.fillRect(0, 0, c.width, c.height);
    gambar(k, c.width, c.height);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const g = new THREE.PlaneGeometry(l, t), mt = new THREE.MeshBasicMaterial({ map: tx });
    buang.push(g, tx, mt);
    blok(x - l / 2 - 0.12, x + l / 2 + 0.12, y - t / 2 - 0.12, y + t / 2 + 0.12, z - 0.14, z - 0.02, KAYU);
    const m = new THREE.Mesh(g, mt); m.position.set(x, y, z); scene.add(m);
  }
  const kaki2 = (x, y, z, l) => [-l, l].forEach((d) => blok(x + d - 0.07, x + d + 0.07, y, y + 1.3, z - 0.2, z - 0.06, KAYU));
  // desainer: papan sketsa dan contoh warna
  kaki2(-7.6, 20.4, -3.4, 0.7);
  papanGambar(2, 2.2, -7.6, 22.8, -3.4, (k) => {
    k.strokeStyle = "#1f2a44"; k.lineWidth = 6; k.strokeRect(60, 70, 130, 170);
    k.beginPath(); k.arc(125, 135, 38, 0, Math.PI * 2); k.moveTo(75, 215); k.lineTo(175, 215); k.stroke();
    ["#db2777", "#e56b1f", "#0d4a9e", "#22c55e"].forEach((w, i) => { k.fillStyle = w; k.fillRect(20 + i * 56, 16, 46, 30); });
  });
  // penulis: rak buku tinggi dan papan catatan
  blok(2.1, 5.3, 20.4, 24.4, -7.15, -6.7, 0x8b5a2b);
  [20.6, 21.85, 23.1].forEach((y, n) => {
    blok(2.2, 5.2, y - 0.15, y, -6.7, -6.2, KAYU);
    for (let i = 0; i < 9; i++) {
      const x = 2.3 + i * 0.32;
      blok(x, x + 0.24, y, y + 0.75 + ((i + n) % 3) * 0.12, -6.7, -6.35, [BIRU, ORANYE, 0x15803d, 0xdc2626, PUTIH][(i + n * 2) % 5]);
    }
  });
  kaki2(5, 20.4, 0.8, 0.7);
  papanGambar(2, 1.8, 5, 22.6, 0.8, (k) => {
    [["#fde68a", 20, 20], ["#bfdbfe", 140, 30], ["#fbcfe8", 40, 120], ["#bbf7d0", 150, 130]].forEach(([w, a, b]) => {
      k.fillStyle = w; k.fillRect(a, b, 90, 80);
      k.fillStyle = "#475569"; [18, 36, 54].forEach((d) => k.fillRect(a + 12, b + d, 62, 6));
    });
  });
  // editor QC: papan cek konten
  kaki2(6.85, 6.4, 1.2, 0.7);
  papanGambar(2.1, 2.3, 6.85, 8.8, 1.2, (k, w) => {
    k.fillStyle = "#0d4a9e"; k.fillRect(0, 0, w, 52);
    k.fillStyle = "#ffffff"; k.font = "800 30px sans-serif"; k.fillText("Cek konten", 46, 37);
    ["Ejaan", "Harga", "Foto", "Ajakan"].forEach((teks, i) => {
      const y = 76 + i * 50;
      k.strokeStyle = "#475569"; k.lineWidth = 5; k.strokeRect(22, y, 30, 30);
      k.strokeStyle = "#16a34a"; k.lineWidth = 8; k.beginPath(); k.moveTo(27, y + 14); k.lineTo(37, y + 25); k.lineTo(56, y); k.stroke();
      k.fillStyle = "#1f2a44"; k.font = "700 30px sans-serif"; k.fillText(teks, 74, y + 27);
    });
  });

  // meja resepsionis: ujung bulat, bilah kayu, meja marmer berlis emas, logo dan komputer
  blok(-6.6, -3, -0.5, 0.95, 1.5, 2.6, 0x0b2a5b);
  [-6.6, -3].forEach((x) => { silinder(0.55, 1.45, 0x0b2a5b, x, 0.22, 2.05); silinder(0.68, 0.14, 0xf6f3ec, x, 1.04, 2.05); silinder(0.69, 0.05, 0xd4a843, x, 0.95, 2.05); });
  blok(-6.6, -3, 0.97, 1.11, 1.37, 2.73, 0xf6f3ec); blok(-6.6, -3, 0.92, 0.97, 2.6, 2.74, 0xd4a843);
  for (let x = -6.55; x < -3.1; x += 0.3) if (x < -5.75 || x > -3.95) blok(x, x + 0.18, -0.3, 0.8, 2.6, 2.68, 0xb7794a);
  blok(-6.6, -3, -0.42, -0.34, 2.6, 2.66, 0xffe9a8);                  // lampu bawah meja
  papanLogo(-4.8, 0.32, 2.7, 1.8, 0.95, LOGO.fw);
  blok(-4.3, -3.4, 1.4, 2, 1.8, 1.9, 0x1f2937); blok(-3.9, -3.8, 1.11, 1.4, 1.8, 1.9, 0x1f2937);      // monitor
  silinder(0.14, 0.35, 0xf6f3ec, -6.3, 1.29, 2.2); silinder(0.25, 0.3, 0x2f9e57, -6.3, 1.6, 2.2);     // vas tanaman
  /* ---------- cafe: lantai kayu, bar, meja bundar, kanopi ---------- */
  const COKLAT = 0x6f4628, MERAH = 0xc0392b, KRIM = 0xf3e2c7;
  function silinder(r, t, warna, x, y, z) {
    const g = new THREE.CylinderGeometry(r, r, t, 18); buang.push(g);
    const m = new THREE.Mesh(g, bahan(warna)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }
  // lantai papan kayu selang-seling, sampai ke teras depan
  for (let i = 0; i < 8; i++) blok(7.8 + i, 8.8 + i, -0.5, -0.4, -6.4, 13.8, i % 2 ? KAYU : 0xc48a50);
  blok(7.8, 15.8, -0.4, 4.2, -7.19, -7.05, COKLAT);                 // dinding bata coklat
  blok(8.4, 13.4, -0.4, 1.1, -3.4, -2.2, COKLAT); blok(8.2, 13.6, 1.1, 1.35, -3.6, -2, KRIM);   // meja bar
  blok(8.9, 10.2, 1.35, 2.3, -3.2, -2.4, GELAP);                    // mesin kopi
  [11, 11.7, 12.4].forEach((x) => silinder(0.2, 0.45, PUTIH, x, 1.6, -2.7));
  [9.2, 10.8, 12.4].forEach((x) => { silinder(0.45, 0.2, MERAH, x, 0.65, -1); silinder(0.12, 1, GELAP, x, 0.1, -1); });
  // meja bundar, kursi, dan cangkir
  [[10, 7.8], [13.4, 11]].forEach(([x, z]) => {
    bayang(x, -0.37, z, 4.4, 2.8);
    silinder(1.15, 0.16, KRIM, x, 1, z); silinder(0.14, 1.4, GELAP, x, 0.25, z);
    silinder(0.22, 0.35, MERAH, x - 0.35, 1.26, z); silinder(0.22, 0.35, PUTIH, x + 0.4, 1.26, z + 0.2);
    [-1.6, 1.6].forEach((d) => {
      blok(x + d - 0.4, x + d + 0.4, 0.4, 0.6, z - 0.4, z + 0.4, COKLAT);
      blok(x + d * 1.22 - 0.08, x + d * 1.22 + 0.08, 0.6, 1.6, z - 0.4, z + 0.4, COKLAT);
      blok(x + d - 0.1, x + d + 0.1, -0.4, 0.4, z - 0.1, z + 0.1, GELAP);
    });
  });

  // ruang santai (lantai 1): sofa dan meja kopi
  const bantal = (w, h, d, r, warna, x, y, z) => {
    const m = new THREE.Mesh(geoBulat(w, h, d, r), bahan(warna)); m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true; scene.add(m); return m;
  };
  bantal(4.8, 0.5, 1.8, 0.15, 0x1e40af, 3.45, -0.25, -0.7);                       // rangka sofa
  [2.36, 4.54].forEach((x) => {
    bantal(2.15, 0.55, 1.5, 0.26, 0x3b82f6, x, 0.18, -0.55);                      // dudukan
    bantal(2.15, 1.25, 0.6, 0.29, 0x3b82f6, x, 0.85, -1.35).rotation.x = -0.14;   // sandaran
  });
  [0.95, 5.95].forEach((x) => bantal(0.65, 1.1, 1.9, 0.31, 0x2563eb, x, 0.08, -0.7));
  bantal(0.8, 0.7, 0.3, 0.14, ORANYE, 1.75, 0.75, -0.9).rotation.z = 0.22;
  bantal(0.8, 0.7, 0.3, 0.14, 0xfde68a, 5.15, 0.75, -0.9).rotation.z = -0.22;
  // sisi tangga: sofa kecil dan tanaman
  [6.4, 13.4].forEach((y) => {
    bantal(3, 0.45, 1.4, 0.15, 0x1e40af, -12.4, y + 0.3, -4.8);
    bantal(3, 1.1, 0.45, 0.2, 0x3b82f6, -12.4, y + 0.95, -5.4);
    [-14, -10.8].forEach((x) => bantal(0.45, 0.85, 1.4, 0.2, 0x2563eb, x, y + 0.45, -4.8));
    bantal(0.8, 0.65, 0.3, 0.14, ORANYE, -13.2, y + 0.85, -5);
    pot(-9.9, y, -4.4);
  });
  pot(-10.4, -0.6, -4.2); pot(-13.4, -0.6, -4.8);
  blok(2.4, 4.5, -0.1, 0.1, 1.2, 2.4, KAYU);
  blok(3.3, 3.6, -0.6, -0.1, 1.65, 1.95, GELAP);
  // ruang arsip (lantai 3): lemari tambahan dan meja
  lemari(2, 13.4);
  karyawan("arsip", 3.45, 13.4, 1.5);
  // ruang rapat besar (lantai 5)
  bayang(7.75, 28.15, -2.2, 10, 3.4);
  blok(3.6, 11.9, 29.2, 29.4, -3.2, -1.2, KAYU);
  [4.2, 11.3].forEach((x) => blok(x - 0.15, x + 0.15, 28.1, 29.2, -2.4, -2, GELAP));
  [4.6, 6.2, 7.8, 9.4, 11].forEach((x) => { kursi(x, 28.1, -4, -1); kursi(x, 28.1, -0.4, 1); });
  // kursi tamu di ruang direktur
  [-3.8, -0.8].forEach((x) => kursi(x, 28.1, 0.7, 1));
  // server di lab AI
  [7.4, 9.3, 11.2].forEach((x) => {
    blok(x, x + 1.6, 20.4, 24, -3.5, -2.3, GELAP);
    for (let i = 0; i < 7; i++) blok(x + 0.2, x + 1.4, 20.9 + i * 0.4, 21 + i * 0.4, -2.3, -2.25, i % 2 ? 0x22c55e : 0x38bdf8);
  });

  // tempat ngopi direktur di teras atap (bekas papan logo): meja dan dua kursi
  silinder(1.3, 0.18, KAYU, -10.6, 29.35, -2.8); silinder(0.16, 1.2, GELAP, -10.6, 28.7, -2.8);
  silinder(0.6, 0.1, GELAP, -10.6, 28.15, -2.8);
  kursi(-10.6, 28.1, -4.6, -1); kursi(-10.6, 28.1, -1, 1);

  /* ---------- staf pendukung (santai, tidak terhubung ke tugas bot) ---------- */
  staf("resepsionis", -4.8, -0.6, 0.7, ORANYE);
  staf("barista", 10.6, -0.4, -4.3, MERAH);
  staf("peneliti", 9.6, 20.4, 0, PUTIH);
  staf("notulen", 12.8, 28.1, -2.2, BIRU);
  const ob = staf("ob", 6.4, -0.6, 2.2, 0x16a34a);
  kubus(0.1, 2, 0.1, KAYU, 0.95, 1.05, 0.7, ob);                   // gagang pel
  kubus(0.6, 0.18, 0.35, PUTIH, 0.95, 0.1, 0.7, ob);
}
