export function pasangKarakter(adg) {
  const { THREE, scene, buang, bahan, BIRU, PUTIH, ORANYE, GELAP, kubus, blok, geoBulat, bayang, alas } = adg;
  /* ---------- interior ---------- */
  const GAYA = {
    direktur:  { baju: 0x1f2a44, rambut: 0x1f1a17, aks: "dasi" },
    penjadwal: { baju: 0xd9a400, rambut: 0x5b341c, aks: "cepol" },
    editor:    { baju: 0x7c3aed, rambut: 0x2b2b2b, aks: "kacamata" },
    cyber:     { baju: 0x0f766e, rambut: 0x111111, aks: "hoodie" },
    penulis:   { baju: 0xe56b1f, rambut: 0x7a4a24, aks: "kacamata" },
    desainer:  { baju: 0xdb2777, rambut: 0x3b1f4a, aks: "baret" },
    sosmed:    { baju: 0x2563eb, rambut: 0x8a4b20, aks: "headset" },
    finance:   { baju: 0x15803d, rambut: 0x55575c, aks: "dasi" },
    arsip:     { baju: 0x8b5e3c, rambut: 0xb9bcc2, aks: "kacamata" },
    resepsionis: { baju: 0x1d6fd6, rambut: 0x3a2314, aks: "panjang" },
    barista:     { baju: 0xf3e2c7, rambut: 0x2b1a12, aks: "topi", topi: 0x6f4628 },
    peneliti:    { baju: 0xf8fafc, rambut: 0x1f1a17, aks: "kacamata" },
    notulen:     { baju: 0x1d6fd6, rambut: 0x4a2d18 },
    ob:          { baju: 0x16a34a, rambut: 0x1f1a17, aks: "topi", topi: 0x14532d }
  };
  function chibi(x, y, z, gaya) {
    const { baju, rambut = 0x1f1a17, aks, topi } = typeof gaya === "number" ? { baju: gaya } : gaya;
    const id = Object.keys(GAYA).find((k) => GAYA[k] === gaya);      // jabatan menentukan seragam
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    g.visible = true;                                               // karakter divisi tampil dan bergerak sesuai tugas
    g.scale.setScalar(1.18);                                        // besar karakter
    bayang(0, alas(x, y) - y, 0, 1.7, 1.5, g);
    const halus = (w, h, d, r, warna, px, py, pz) => {
      const m = new THREE.Mesh(geoBulat(w, h, d, r), bahan(warna)); m.position.set(px, py, pz); m.castShadow = true; g.add(m);
    };
    const KULIT = 0xf8d3b0;
    const bentuk = (geo, warna, px, py, pz, induk = g) => {
      buang.push(geo);
      const m = new THREE.Mesh(geo, bahan(warna)); m.position.set(px, py, pz); m.castShadow = true; induk.add(m); return m;
    };
    const bola = (r, warna, px, py, pz, induk) => bentuk(new THREE.SphereGeometry(r, 16, 12), warna, px, py, pz, induk);
    /* --- badan dan seragam per jabatan --- */
    halus(1, 1, 0.7, 0.22, baju, 0, 1.15, 0);
    const depan = (l, t, warna, px, py, lapis = 0) => kubus(l, t, 0.04, warna, px, py, 0.36 + lapis * 0.02, g);
    const kerah = () => [-1, 1].forEach((s) => { depan(0.26, 0.12, PUTIH, s * 0.14, 1.56, 2).rotation.z = s * 0.45; });
    const dasi = (w) => { depan(0.12, 0.1, w, 0, 1.5, 3); depan(0.16, 0.5, w, 0, 1.2, 3); };
    const logoFw = () => { depan(0.2, 0.18, PUTIH, 0.26, 1.32, 1); depan(0.08, 0.1, ORANYE, 0.26, 1.32, 2); };
    const celemek = (w) => { depan(0.66, 0.72, w, 0, 1.02, 1); [-0.22, 0.22].forEach((d) => depan(0.08, 0.3, w, d, 1.5, 1)); };
    if (id === "direktur") { depan(0.34, 0.62, PUTIH, 0, 1.33); kerah(); dasi(0xdc2626); depan(0.14, 0.07, 0xfbbf24, -0.3, 1.36, 1); }
    else if (id === "finance") { depan(0.32, 0.55, PUTIH, 0, 1.36); kerah(); dasi(0x14532d); [-0.3, 0.3].forEach((d) => depan(0.18, 0.05, 0xfbbf24, d, 1.05, 1)); }
    else if (id === "penjadwal") { kerah(); [-0.12, 0.12].forEach((d) => depan(0.04, 0.42, GELAP, d, 1.38, 1)); depan(0.3, 0.24, PUTIH, 0, 1.08, 2); }
    else if (id === "editor") { depan(0.3, 0.3, PUTIH, 0, 1.5); kerah(); depan(1, 0.1, 0x5b21b6, 0, 0.74, 1); }
    else if (id === "cyber") { [-0.12, 0.12].forEach((d) => depan(0.05, 0.4, PUTIH, d, 1.36, 1)); depan(0.56, 0.24, 0x115e59, 0, 0.92, 1); }
    else if (id === "penulis") { depan(0.22, 0.92, 0xfff1d8, 0, 1.15); kerah(); [1.35, 1.1, 0.85].forEach((h) => depan(0.07, 0.07, 0x7a4a24, 0, h, 1)); }
    else if (id === "desainer") { celemek(0x334155); [["#f59e0b", -0.16], ["#22c55e", 0], ["#38bdf8", 0.16]].forEach(([w, d]) => depan(0.11, 0.11, w, d, 0.95, 2)); }
    else if (id === "arsip") { depan(0.3, 0.92, 0xf3e2c7, 0, 1.15); kerah(); [-0.28, 0.28].forEach((d) => depan(0.22, 0.18, 0x6f4628, d, 0.94, 1)); }
    else if (id === "resepsionis") { kerah(); depan(0.3, 0.16, ORANYE, 0, 1.52, 3); depan(0.14, 0.34, ORANYE, 0.06, 1.3, 3).rotation.z = 0.25; logoFw(); }
    else if (id === "barista") { celemek(0x6f4628); depan(0.3, 0.16, 0xf3e2c7, 0, 0.94, 2); }
    else if (id === "peneliti") { depan(0.26, 0.9, 0x38bdf8, 0, 1.15); kerah(); depan(0.18, 0.22, 0xcbd5e1, -0.28, 1.3, 1); depan(0.04, 0.16, BIRU, -0.28, 1.42, 2); }
    else if (id === "ob") { kerah(); depan(1, 0.12, GELAP, 0, 0.78, 1); depan(0.24, 0.2, 0xbbf7d0, -0.22, 1.25, 1); }
    else { kerah(); logoFw(); depan(0.06, 0.6, PUTIH, 0, 1.12, 1); }
    /* --- kepala chibi: satu grup supaya bisa menoleh --- */
    const kepala = new THREE.Group(); kepala.position.set(0, 2.3, 0); g.add(kepala);
    bola(0.72, KULIT, 0, 0, 0, kepala).scale.set(1, 0.95, 0.95);
    [-0.71, 0.71].forEach((d) => bola(0.13, KULIT, d, -0.08, 0, kepala));                          // telinga
    bentuk(new THREE.SphereGeometry(0.76, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.34), rambut, 0, 0, 0, kepala).scale.set(1, 0.95, 0.96);
    bentuk(new THREE.SphereGeometry(0.755, 24, 16, Math.PI, Math.PI, 0, Math.PI * 0.72), rambut, 0, 0, 0, kepala).scale.set(1, 0.95, 0.97);
    [[-0.33, 0.4, 0.4], [-0.02, 0.45, 0.2], [0.32, 0.41, -0.35]].forEach(([a, b, miring]) => {   // poni
      const p = bola(0.24, rambut, a, b, 0.5, kepala); p.scale.set(1.15, 0.6, 0.55); p.rotation.z = miring;
    });
    const mata = new THREE.Group(); mata.position.set(0, -0.07, 0); kepala.add(mata);
    [-0.24, 0.24].forEach((d) => {
      bola(0.11, 0x1b130f, d, 0, 0.625, mata).scale.set(0.9, 1.15, 0.6);
      bola(0.033, PUTIH, d + 0.035, 0.045, 0.69, mata);
      kubus(0.2, 0.045, 0.03, rambut, d, 0.12, 0.655, kepala);                                     // alis
      bola(0.1, 0xf4a0a0, d * 1.75, -0.22, 0.52, kepala).scale.set(1, 0.65, 0.4);                 // pipi
    });
    bentuk(new THREE.TorusGeometry(0.11, 0.028, 6, 14, Math.PI), 0x9b3b30, 0, -0.26, 0.63, kepala).rotation.z = Math.PI;
    if (aks === "cepol") bola(0.3, rambut, 0, 0.82, -0.2, kepala);
    if (aks === "panjang") {
      bentuk(geoBulat(1.3, 1.05, 0.45, 0.2), rambut, 0, -0.45, -0.45, kepala);
      bola(0.11, ORANYE, 0.55, 0.45, 0.28, kepala);
    }
    if (aks === "hoodie") halus(0.95, 0.75, 0.5, 0.2, baju, 0, 1.8, -0.55);
    if (aks === "kacamata") {
      [-0.24, 0.24].forEach((d) => bentuk(new THREE.TorusGeometry(0.17, 0.028, 8, 18), 0x111111, d, -0.07, 0.72, kepala));
      kubus(0.14, 0.04, 0.04, 0x111111, 0, -0.05, 0.72, kepala);
    }
    if (aks === "headset") {
      bentuk(new THREE.TorusGeometry(0.79, 0.06, 8, 24, Math.PI), 0xffffff, 0, 0.05, 0, kepala);
      [-0.77, 0.77].forEach((d) => kubus(0.18, 0.4, 0.34, ORANYE, d, -0.05, 0, kepala));
      kubus(0.07, 0.07, 0.65, 0x222222, 0.72, -0.33, 0.36, kepala);
    }
    if (aks === "baret") {
      bentuk(new THREE.CylinderGeometry(0.62, 0.55, 0.22, 20), 0xdc2626, 0.1, 0.74, -0.08, kepala).rotation.z = -0.18;
      bola(0.09, 0xdc2626, 0.14, 0.92, -0.08, kepala);
    }
    if (aks === "topi") {
      bentuk(new THREE.SphereGeometry(0.79, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.32), topi, 0, 0.03, 0, kepala);
      kubus(0.8, 0.08, 0.42, topi, 0, 0.47, 0.72, kepala);
    }
    /* --- lengan dengan telapak tangan, berporos di bahu --- */
    const tangan = [-0.65, 0.65].map((d) => {
      const lengan = new THREE.Group(); lengan.position.set(d, 1.3, 0); g.add(lengan);
      bentuk(geoBulat(0.27, 0.27, 0.72, 0.11), baju, 0, 0, 0.3, lengan);
      bola(0.16, KULIT, 0, 0, 0.74, lengan);
      return lengan;
    });
    Object.assign(g.userData, { kepala, mata });
    return { g, tangan };
  }

  // meja besar, dua monitor; karyawan duduk di depan meja menghadap dinding belakang
  function stasiun(x, y, z, id) {
    const MEJA = 0xe0b078, HITAM = 0x1b2230, mz = z - 0.5;
    blok(x - 2.3, x + 2.3, y + 1.08, y + 1.25, mz - 0.85, mz + 0.85, MEJA);
    blok(x - 2.2, x - 2.05, y, y + 1.08, mz - 0.75, mz + 0.75, PUTIH);      // kaki kiri
    blok(x + 1.3, x + 2.2, y, y + 1.08, mz - 0.75, mz + 0.75, PUTIH);       // laci kanan
    [0.3, 0.65].forEach((h) => {
      blok(x + 1.35, x + 2.15, y + h, y + h + 0.04, mz + 0.75, mz + 0.77, 0x94a3b8);
      blok(x + 1.6, x + 1.9, y + h + 0.14, y + h + 0.2, mz + 0.75, mz + 0.8, GELAP);
    });
    blok(x - 2.05, x + 1.3, y + 0.35, y + 1.08, mz - 0.75, mz - 0.67, PUTIH);  // papan belakang
    [-1, 1].forEach((sisi) => {                                               // dua monitor, agak menyerong
      const m = new THREE.Group(); m.position.set(x + sisi, y, z - 0.95); m.rotation.y = -sisi * 0.18; scene.add(m);
      kubus(0.6, 0.06, 0.4, HITAM, 0, 1.28, 0, m);
      kubus(0.14, 0.45, 0.1, HITAM, 0, 1.5, -0.05, m);
      kubus(1.45, 0.92, 0.1, HITAM, 0, 2.15, 0, m);
      kubus(1.31, 0.78, 0.02, 0x60a5fa, 0, 2.15, 0.06, m);
      kubus(1.31, 0.12, 0.02, BIRU, 0, 2.48, 0.075, m);
      [[-0.3, 2.25, 0.55], [-0.2, 2.08, 0.75], [-0.35, 1.91, 0.45]].forEach(([a, b, l]) => kubus(l, 0.07, 0.02, PUTIH, a, b, 0.075, m));
    });
    blok(x - 0.65, x + 0.45, y + 1.25, y + 1.31, mz + 0.3, mz + 0.72, HITAM);    // keyboard
    blok(x - 0.57, x + 0.37, y + 1.31, y + 1.33, mz + 0.36, mz + 0.66, 0xcbd5e1);
    blok(x + 0.75, x + 0.98, y + 1.25, y + 1.34, mz + 0.35, mz + 0.68, HITAM);   // mouse
    blok(x - 1.75, x - 1.45, y + 1.25, y + 1.6, mz + 0.25, mz + 0.55, ORANYE);   // cangkir
    blok(x - 1.9, x - 1.35, y, y + 0.95, mz - 0.5, mz + 0.4, HITAM);             // CPU
    blok(x - 1.72, x - 1.53, y + 0.7, y + 0.78, mz + 0.4, mz + 0.42, 0x38bdf8);
    // kursi kantor di belakang punggung karyawan
    const k = z + 0.9;
    blok(x - 0.65, x + 0.65, y + 0.5, y + 0.68, k - 0.55, k + 0.55, GELAP);
    blok(x - 0.6, x + 0.6, y + 0.85, y + 1.85, k + 0.45, k + 0.65, GELAP);
    blok(x - 0.1, x + 0.1, y + 0.1, y + 0.9, k + 0.4, k + 0.55, HITAM);
    blok(x - 0.09, x + 0.09, y + 0.1, y + 0.5, k - 0.09, k + 0.09, HITAM);
    blok(x - 0.65, x + 0.65, y, y + 0.12, k - 0.09, k + 0.09, HITAM);
    blok(x - 0.09, x + 0.09, y, y + 0.12, k - 0.65, k + 0.65, HITAM);
    bayang(x, alas(x, y), mz, 5.6, 2.8);
    bayang(x, alas(x, y) + 0.005, k, 2.2, 2);
    const c = chibi(x, y, k, GAYA[id] || BIRU);
    c.g.rotation.y = Math.PI;
    // kaki ditekuk selama duduk: paha ke depan, betis turun, sepatu di lantai
    c.kakiDuduk = new THREE.Group(); c.g.add(c.kakiDuduk);
    [-0.25, 0.25].forEach((d) => {
      kubus(0.32, 0.3, 0.8, GELAP, d, 0.76, 0.42, c.kakiDuduk);
      kubus(0.3, 0.6, 0.3, GELAP, d, 0.4, 0.72, c.kakiDuduk);
      kubus(0.34, 0.16, 0.48, 0x111111, d, 0.18, 0.82, c.kakiDuduk);
    });
    return c;
  }

  Object.assign(adg, { GAYA, chibi, stasiun });
}
