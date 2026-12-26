// Mushola Famili Water di kanan kantor (masih visual)
export function pasangMushola(adg) {
  const { THREE, scene, buang, blok, BIRU, PUTIH } = adg;
  const EMAS = 0xd4a843, NAVY = 0x0b2a5b, KREM = 0xf6f1e4, BATU = 0xd8cdb8;
  const bentuk = (geo, warna, x, y, z, induk = scene) => {
    const mt = new THREE.MeshLambertMaterial({ color: warna }); buang.push(geo, mt);
    const m = new THREE.Mesh(geo, mt); m.position.set(x, y, z); m.castShadow = true; induk.add(m); return m;
  };
  const kubah = (r, x, y, z) => {
    bentuk(new THREE.CylinderGeometry(r, r * 1.05, r * 0.35, 24), KREM, x, y + r * 0.17, z);
    bentuk(new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0x1d6fc4, x, y + r * 0.35, z);
    bentuk(new THREE.CylinderGeometry(0.05, 0.05, r * 0.5, 8), EMAS, x, y + r * 1.55, z);
    bentuk(new THREE.TorusGeometry(r * 0.2, r * 0.05, 8, 24, Math.PI * 1.5), EMAS, x, y + r * 1.95, z).rotation.z = Math.PI * 0.75;
  };
  // jalan setapak dari parkiran lewat bukaan pagar
  blok(24.5, 33, -0.6, -0.5, 24, 28, BATU); blok(30, 33.4, -0.6, -0.5, 18.4, 24, BATU);
  [23, 29].forEach((z) => { blok(26.2, 27, -0.6, 2.4, z - 0.4, z + 0.4, NAVY); blok(26.1, 27.1, 2.4, 2.65, z - 0.5, z + 0.5, EMAS); });
  // lantai panggung, bangunan utama, atap
  blok(27.6, 35.8, -0.6, 0, 7.5, 18.4, BATU); blok(28.4, 35, -0.6, -0.3, 18.4, 19.1, PUTIH);
  blok(28.2, 35.2, 0, 4.6, 8, 8.2, KREM); blok(28.2, 28.4, 0, 4.6, 8.2, 14.6, KREM);        // tembok belakang dan kiri
  blok(28.4, 35, 0, 0.03, 8.2, 14.4, 0x15803d);                                              // karpet dalam
  // muka dan kanan: tembok bawah, balok atas, tiang tipis, kaca bening; pintu tengah terbuka
  [[28.4, 30.65], [32.75, 35]].forEach(([a, b]) => { blok(a, b, 0, 0.6, 14.4, 14.6, KREM); blok(a, b, 0.6, 3.6, 14.48, 14.52, "kaca"); });
  blok(28.2, 35.2, 3.6, 4.6, 14.4, 14.6, KREM);
  [28.2, 30.5, 32.75, 35].forEach((x) => blok(x, x + 0.2, 0, 3.6, 14.38, 14.62, NAVY));
  blok(35, 35.2, 0, 0.6, 8.2, 14.4, KREM); blok(35, 35.2, 3.6, 4.6, 8.2, 14.4, KREM);
  blok(35.08, 35.12, 0.6, 3.6, 8.2, 14.4, "kaca");
  [8.2, 10.2, 12.3, 14.2].forEach((z) => blok(34.98, 35.22, 0.6, 3.6, z, z + 0.2, NAVY));
  blok(27.9, 35.5, 4.6, 4.95, 7.7, 14.9, NAVY); blok(28.1, 35.3, 4.95, 5.15, 7.9, 14.7, EMAS); blok(28.4, 35, 5.15, 5.5, 8.2, 14.4, PUTIH);
  kubah(2.3, 31.7, 5.5, 11.3);
  // serambi: tiang dan atap
  [28.2, 30.2, 32.9, 34.9].forEach((x) => { blok(x, x + 0.3, 0, 3.7, 17.4, 17.7, PUTIH); blok(x - 0.06, x + 0.36, 3.45, 3.7, 17.34, 17.76, EMAS); });
  blok(27.9, 35.5, 3.7, 4.1, 14.6, 18, NAVY); blok(27.9, 35.5, 4.1, 4.2, 14.6, 18.05, EMAS);
  // karpet sajadah di serambi
  for (let x = 28.7; x < 34.5; x += 1.15) blok(x, x + 0.95, 0, 0.03, 15.1, 16.9, 0x15803d);
  // menara
  bentuk(new THREE.CylinderGeometry(0.65, 0.8, 9.6, 16), KREM, 35.4, 4.8, 7.9);
  [6.8, 9.6].forEach((y) => bentuk(new THREE.CylinderGeometry(1, 1, 0.3, 20), NAVY, 35.4, y, 7.9));
  kubah(0.8, 35.4, 9.7, 7.9);
  // tempat wudhu: bak keramik dan keran, serta rak sandal
  blok(35.2, 36.2, 0, 0.8, 15, 17.6, 0x7fb6dd); blok(35.15, 36.25, 0.8, 0.92, 14.95, 17.65, PUTIH);
  [15.5, 16.3, 17.1].forEach((z) => { blok(36.2, 36.5, 0.62, 0.72, z - 0.06, z + 0.06, 0x94a3b8); blok(36.35, 36.8, -0.5, -0.1, z - 0.25, z + 0.25, BIRU); });
  [0.1, 0.55, 1].forEach((y) => blok(27.7, 28.1, y, y + 0.08, 15.2, 17, 0x8b5a2b));
  // papan nama di atas serambi
  const c = document.createElement("canvas"); c.width = 768; c.height = 128;
  const g = c.getContext("2d"); g.fillStyle = "#0b2a5b"; g.fillRect(0, 0, 768, 128);
  g.strokeStyle = "#d4a843"; g.lineWidth = 10; g.strokeRect(5, 5, 758, 118);
  g.fillStyle = "#ffffff"; g.font = "bold 52px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("MUSHOLA FAMILI WATER", 384, 66);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(6, 1), mt = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, fog: false });
  buang.push(tx, geo, mt);
  const papan = new THREE.Mesh(geo, mt); papan.position.set(31.7, 4.75, 18.08); scene.add(papan);

  /* --- jamaah: imam di depan, tiga makmum; menghadap kiri supaya gerakannya kelihatan --- */
  // [lama detik, tekuk badan, tinggi pinggul, lengan, lutut dilipat]
  const GERAK = [[5, 0, 0.75, 1.0, 0], [3, 1.4, 0.75, 0.15, 0], [2, 0, 0.75, 1.55, 0], [3, 1.55, 0.45, 0.05, 1],
    [2.5, 0.05, 0.4, 1.1, 1], [3, 1.55, 0.45, 0.05, 1]];
  const total = GERAK.reduce((n, p) => n + p[0], 0);
  // satu sosok sholat per karyawan (seragam sama), dibuat saat pertama kali dipakai
  const TEMPAT = [[29.6, 11.6], [31.8, 10], [31.8, 11.6], [31.8, 13.2], [33.6, 10.6], [33.6, 12.6]];
  TEMPAT.forEach(([x, z]) => blok(x - 1, x + 0.6, 0.03, 0.05, z - 0.55, z + 0.55, 0x9f1d2d));
  const jamaah = [], sosok = {};
  adg.jamaah = (id, nomor) => {
    if (!sosok[id]) {
      const luar = new THREE.Group(); luar.rotation.y = -Math.PI / 2; scene.add(luar);
      const pinggul = new THREE.Group(); pinggul.position.y = 0.75; luar.add(pinggul);
      const { g, tangan } = adg.chibi(0, 0, 0, adg.GAYA[id] || { baju: 0x1d4ed8 });
      g.position.set(0, -0.75, 0); g.children[0].visible = false; pinggul.add(g);
      const kaki = new THREE.Group(); luar.add(kaki);
      [-0.25, 0.25].forEach((d) => adg.kubus(0.3, 0.75, 0.35, 0x1f2937, d, 0, 0, kaki));
      luar.traverse((o) => { o.castShadow = false; });
      jamaah.push(sosok[id] = { luar, pinggul, kaki, tangan });
    }
    const [x, z] = TEMPAT[nomor]; sosok[id].luar.position.set(x, 0.03, z);
    return sosok[id].luar;
  };
  let tekuk = 0, tinggi = 0.75, lengan = 1, lipat = 0;
  adg.hidup.push((t, dt) => {
    let sisa = t % total, i = 0;
    while (sisa > GERAK[i][0]) sisa -= GERAK[i++][0];
    const [, a, b, c, d] = GERAK[i], k = Math.min(1, 4 * dt);       // berpindah gerakan pelan-pelan
    tekuk += (a - tekuk) * k; tinggi += (b - tinggi) * k; lengan += (c - lengan) * k; lipat += (d - lipat) * k;
    jamaah.forEach(({ pinggul, kaki, tangan }) => {
      pinggul.rotation.x = tekuk; pinggul.position.y = tinggi;
      tangan.forEach((tg) => { tg.rotation.x = lengan; });
      kaki.rotation.x = lipat * Math.PI / 2; kaki.position.set(0, 0.375 - lipat * 0.19, -lipat * 0.35);
    });
  });
}
