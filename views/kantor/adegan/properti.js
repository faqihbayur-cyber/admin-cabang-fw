export function pasangProperti(adg) {
  const { THREE, scene, buang, bahan, BIRU, PUTIH, KAYU, GELAP, blok, geoBulat, papanRuang } = adg;
  /* ---------- detail dinding, plafon, dan properti ruang ---------- */
  // Benda di dalam Group hanya dinaikkan per lantai (bentuknya tidak ikut diregangkan).
  const hidup = [];                                                // fungsi gerak, dipanggil tiap frame
  const acak = (a, b) => a + Math.random() * (b - a);
  function kelompok(x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); return g; }
  function rakit(induk, geo, warna, x, y, z) {
    buang.push(geo);
    const m = new THREE.Mesh(geo, bahan(warna)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; induk.add(m); return m;
  }
  const tabung = (induk, ra, rb, t, warna, x, y, z) => rakit(induk, new THREE.CylinderGeometry(ra, rb, t, 16), warna, x, y, z);
  const bohlamLampu = [];                                           // lampu yang harus padam saat terang
  const lampuPadam = (m) => { bohlamLampu.push(m); return m; };
  function menyala(induk, geo, warna, x, y, z) {
    const mt = new THREE.MeshBasicMaterial({ color: warna, toneMapped: false, fog: false });
    buang.push(geo, mt);
    const m = new THREE.Mesh(geo, mt); m.position.set(x, y, z); induk.add(m); return m;
  }
  function lukis(induk, l, t, x, y, z, gambar) {
    const c = document.createElement("canvas"); c.width = 256; c.height = Math.round(256 * t / l);
    gambar(c.getContext("2d", { willReadFrequently: true }), c.width, c.height);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const g = new THREE.PlaneGeometry(l, t), mt = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false });
    buang.push(g, tx, mt);
    const m = new THREE.Mesh(g, mt); m.position.set(x, y, z); induk.add(m); return m;
  }
  // galon berbentuk asli: badan bergaris, bahu, dan leher
  const PROFIL_GALON = [[0, 0], [0.36, 0], [0.42, 0.06], [0.42, 0.3], [0.385, 0.34], [0.42, 0.38], [0.42, 0.64], [0.385, 0.68],
    [0.42, 0.72], [0.41, 0.86], [0.2, 1.0], [0.13, 1.04], [0.13, 1.14], [0, 1.14]].map(([a, b]) => new THREE.Vector2(a, b));
  const mtGalon = new THREE.MeshLambertMaterial({ color: 0x4fb6ec, transparent: true, opacity: 0.85 });
  const mtKosong = new THREE.MeshLambertMaterial({ color: 0xcfefff, transparent: true, opacity: 0.5 });
  buang.push(mtGalon, mtKosong);
  function galon(induk, x, y, z, skala) {
    const g = new THREE.LatheGeometry(PROFIL_GALON, 20); buang.push(g);
    const m = new THREE.Mesh(g, mtGalon); m.position.set(x, y, z); m.scale.setScalar(skala); m.castShadow = true; induk.add(m);
    tabung(m, 0.15, 0.15, 0.1, BIRU, 0, 1.16, 0);
    return m;
  }

  // list bawah dinding
  [[-0.6, -15, 15.3], [6.4, -15, 15.3], [13.4, -15, 15.3], [20.4, -15, 15.3], [28.1, -5.3, 13.3]]
    .forEach(([y, a, b]) => blok(a, b, y, y + 0.28, -7.2, -7.0, 0x9fb3cc));
  // stop kontak
  papanRuang.forEach(({ x, y }) => {
    blok(x - 3.25, x - 2.75, y + 0.6, y + 0.98, -7.2, -7.1, PUTIH);
    [-3.12, -2.94].forEach((d) => blok(x + d, x + d + 0.06, y + 0.74, y + 0.84, -7.1, -7.08, GELAP));
  });
  // lampu gantung tiap ruang
  papanRuang.forEach(({ x, y }) => {
    const g = kelompok(x, y + 6.3, -3.8);
    tabung(g, 0.03, 0.03, 1.5, GELAP, 0, -0.75, 0);
    tabung(g, 0.22, 0.75, 0.45, BIRU, 0, -1.7, 0);
    lampuPadam(menyala(g, new THREE.CylinderGeometry(0.6, 0.6, 0.07, 18), 0xfff1b8, 0, -1.95, 0));
  });
  // jam dinding: satu per lantai, mengikuti jam asli
  const jarum = [];
  papanRuang.filter((r) => ["Resepsionis", "Editor QC", "Arsip", "Penulis", "Ruang Rapat"].includes(r.nama)).forEach(({ x, y }) => {
    const g = kelompok(x - 1.1, y + 4.65, -7.05);
    rakit(g, new THREE.CylinderGeometry(0.68, 0.68, 0.14, 28).rotateX(Math.PI / 2), BIRU, 0, 0, 0);
    menyala(g, new THREE.CircleGeometry(0.56, 28), 0xffffff, 0, 0, 0.08);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      menyala(g, new THREE.CircleGeometry(i % 3 ? 0.022 : 0.04, 8), 0x1f2a44, Math.sin(a) * 0.46, Math.cos(a) * 0.46, 0.085);
    }
    const [jm, mn] = [[0.07, 0.3], [0.045, 0.45]].map(([l, t], i) =>
      menyala(g, new THREE.PlaneGeometry(l, t).translate(0, t / 2 - 0.04, 0), i ? 0xd96a0b : 0x1f2a44, 0, 0, 0.09 + i * 0.01));
    jarum.push({ jm, mn });
  });
  hidup.push(() => {
    const d = adg.jam ? adg.jam() : new Date(), m = d.getMinutes() + d.getSeconds() / 60;
    jarum.forEach((j) => { j.mn.rotation.z = -m * Math.PI / 30; j.jm.rotation.z = -(d.getHours() % 12 + m / 60) * Math.PI / 6; });
  });
  // poster di atas ikon
  const POSTER = {
    "Penjadwal": ["TEPAT", "WAKTU", "#b7791f"], "Finance": ["CATAT", "RAPI", "#2f7d4f"],
    "Admin Sosmed": ["SAPA", "PELANGGAN", "#2f66a8"], "Ruang Santai": ["JANGAN LUPA", "MINUM", "#0d4a9e"]
  };
  papanRuang.filter((r) => POSTER[r.nama]).forEach(({ nama, x, y }) => {
    const [a, b, warna] = POSTER[nama];
    const g = kelompok(x + 2.1, y + 4.68, -7.04);
    rakit(g, new THREE.BoxGeometry(1.5, 1.66, 0.1), KAYU, 0, 0, -0.07);
    lukis(g, 1.34, 1.5, 0, 0, 0, (k, w, h) => {
      k.fillStyle = "#ffffff"; k.fillRect(0, 0, w, h);
      k.fillStyle = warna; k.beginPath(); k.moveTo(128, 26);
      k.bezierCurveTo(150, 60, 172, 76, 172, 100); k.bezierCurveTo(172, 156, 84, 156, 84, 100); k.bezierCurveTo(84, 76, 106, 60, 128, 26); k.fill();
      k.textAlign = "center"; k.font = "900 34px sans-serif";
      k.fillText(a, 128, h - 72, w - 20); k.fillText(b, 128, h - 32, w - 20);
    });
  });

  // dispenser galon Famili Water (Ruang Santai)
  const dsp = kelompok(6.95, -0.6, -2.4);
  rakit(dsp, geoBulat(1.05, 2, 0.9, 0.14), PUTIH, 0, 1, 0);
  rakit(dsp, new THREE.BoxGeometry(0.8, 0.62, 0.05), 0xcbd5e1, 0, 1.45, 0.45);
  [[-0.18, 0xdc2626], [0.18, 0x2563eb]].forEach(([d, w]) => rakit(dsp, new THREE.BoxGeometry(0.16, 0.16, 0.22), w, d, 1.62, 0.55));
  rakit(dsp, new THREE.BoxGeometry(0.7, 0.07, 0.3), GELAP, 0, 1.16, 0.58);
  lukis(dsp, 0.9, 0.42, 0, 0.6, 0.46, (k, w, h) => {
    k.fillStyle = "#0d4a9e"; k.fillRect(0, 0, w, h);
    k.textAlign = "center"; k.font = "900 46px sans-serif";
    k.fillStyle = "#ffffff"; k.fillText("FAMILI", 128, 52); k.fillStyle = "#ffb04d"; k.fillText("WATER", 128, 102);
  });
  const galonDsp = galon(dsp, 0, 3.16, 0, 1); galonDsp.rotation.x = Math.PI;

  // printer (ruang Arsip): sesekali mengeluarkan kertas
  const prn = kelompok(6.4, 13.4, -2.6);
  rakit(prn, new THREE.BoxGeometry(1.8, 0.14, 1.3), KAYU, 0, 1.08, 0);
  [-0.75, 0.75].forEach((d) => rakit(prn, new THREE.BoxGeometry(0.14, 1.02, 1.1), PUTIH, d, 0.51, 0));
  rakit(prn, geoBulat(1.4, 0.55, 0.9, 0.14), 0x334155, 0, 1.43, -0.05);
  rakit(prn, new THREE.BoxGeometry(0.9, 0.5, 0.06), PUTIH, 0, 1.9, -0.42).rotation.x = -0.3;
  rakit(prn, new THREE.BoxGeometry(0.95, 0.08, 0.04), 0x0f172a, 0, 1.42, 0.41);
  const kertas = rakit(prn, new THREE.BoxGeometry(0.8, 0.03, 0.6), PUTIH, 0, 1.38, 0.3);
  const ledPrn = menyala(prn, new THREE.BoxGeometry(0.1, 0.07, 0.04), 0x22c55e, 0.5, 1.56, 0.41);
  hidup.push((t) => {
    const f = (t % 13) / 3;
    kertas.visible = f < 2.2; kertas.position.z = 0.15 + Math.min(1, f) * 0.6;
    ledPrn.visible = f > 1 || Math.sin(t * 14) > 0;
  });

  // studio foto produk (Desainer)
  const std = kelompok(-10.9, 20.4, -4.6);
  rakit(std, new THREE.BoxGeometry(2.5, 2.6, 0.06), 0xfbcfe8, 0, 1.45, -1.1);
  rakit(std, new THREE.BoxGeometry(2.5, 0.05, 1.6), 0xfbcfe8, 0, 0.08, -0.3);
  [-1.32, 1.32].forEach((d) => tabung(std, 0.05, 0.05, 2.9, GELAP, d, 1.45, -1.12));
  tabung(std, 0.05, 0.05, 2.75, GELAP, 0, 2.86, -1.12).rotation.z = Math.PI / 2;
  tabung(std, 0.5, 0.55, 0.75, PUTIH, -0.1, 0.45, -0.35);
  galon(std, -0.1, 0.82, -0.35, 0.8);
  tabung(std, 0.05, 0.05, 2.1, GELAP, 1.45, 1.05, 0.5);
  tabung(std, 0.35, 0.4, 0.08, GELAP, 1.45, 0.05, 0.5);
  const softbox = new THREE.Group(); softbox.position.set(1.45, 2.3, 0.5); softbox.rotation.y = -2.1; std.add(softbox);
  rakit(softbox, new THREE.BoxGeometry(0.9, 0.9, 0.3), GELAP, 0, 0, 0);
  const kilat = menyala(softbox, new THREE.PlaneGeometry(0.76, 0.76), 0xfff7d6, 0, 0, 0.16);
  [-0.3, 0.3].forEach((d) => { tabung(std, 0.035, 0.035, 1.35, GELAP, d / 2 - 0.1, 0.65, 1.3).rotation.z = d * 0.8; });
  rakit(std, geoBulat(0.62, 0.42, 0.36, 0.09), 0x1b2230, -0.1, 1.45, 1.3);
  rakit(std, new THREE.CylinderGeometry(0.15, 0.17, 0.28, 16).rotateX(Math.PI / 2), 0x0f172a, -0.1, 1.44, 1.02);
  let jepret = 4;
  hidup.push((t, dt) => {
    jepret -= dt;
    if (jepret < -0.15) jepret = acak(4, 9);
    kilat.material.color.setHex(jepret < 0 ? 0xffffff : 0xcbd5e1);
    kilat.scale.setScalar(jepret < 0 ? 1.35 : 1);
  });

  // robot kecil (Lab AI): berkeliling, berhenti, lalu jalan lagi
  const robot = kelompok(11, 20.4, 1.9);
  rakit(robot, geoBulat(0.95, 0.85, 0.72, 0.26), PUTIH, 0, 0.72, 0);
  rakit(robot, geoBulat(0.9, 0.62, 0.66, 0.22), PUTIH, 0, 1.52, 0);
  rakit(robot, geoBulat(0.68, 0.34, 0.1, 0.05), 0x0f172a, 0, 1.52, 0.32);
  const mataRobot = [-0.16, 0.16].map((d) => menyala(robot, new THREE.CircleGeometry(0.075, 12), 0x22d3ee, d, 1.52, 0.38));
  [-0.42, 0.42].forEach((d) => rakit(robot, new THREE.CylinderGeometry(0.22, 0.22, 0.18, 16).rotateZ(Math.PI / 2), GELAP, d, 0.24, 0));
  [-0.57, 0.57].forEach((d) => rakit(robot, geoBulat(0.16, 0.5, 0.2, 0.07), BIRU, d, 0.72, 0));
  tabung(robot, 0.025, 0.025, 0.32, GELAP, 0, 1.98, 0);
  const antena = menyala(robot, new THREE.SphereGeometry(0.09, 10, 8), 0xf59e0b, 0, 2.18, 0);
  const tugasRobot = { x: 11, tujuan: 13.5, diam: 0 };
  hidup.push((t, dt) => {
    const r = tugasRobot, selisih = r.tujuan - r.x;
    let arah = 0;
    if (r.diam > 0) r.diam -= dt;
    else if (Math.abs(selisih) < 0.1) { r.diam = acak(1.5, 5); r.tujuan = acak(7.4, 14.4); }
    else { r.x += Math.sign(selisih) * Math.min(Math.abs(selisih), 1.3 * dt); arah = Math.sign(selisih) * Math.PI / 2; }
    robot.position.x = r.x;
    robot.rotation.y += (arah - robot.rotation.y) * Math.min(1, 6 * dt);
    antena.visible = Math.sin(t * 5) > -0.3;
    mataRobot.forEach((m) => { m.scale.y = t % 3.7 < 0.12 ? 0.15 : 1; });
  });

  Object.assign(adg, { hidup, acak, kelompok, rakit, tabung, bohlamLampu, lampuPadam, menyala, mtGalon, mtKosong, galon, galonDsp, kertas, robot });
}
