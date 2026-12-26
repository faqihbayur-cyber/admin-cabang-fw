export function pasangKurir(adg) {
  const { THREE, scene, bahan, PUTIH, ORANYE, GELAP, kubus, geoBulat, bayang, chibi, hidup, acak, kelompok, rakit, tabung, lampuPadam, menyala, mtGalon, mtKosong, galon, galonDsp, dekati } = adg;
  /* --- motor skuter kurir --- */
  const motor = new THREE.Group(); scene.add(motor);
  const badan = new THREE.Group(); motor.add(badan);               // bagian yang miring saat belok
  const HITAM = 0x151a23, KROM = 0xcbd5e1, CAT = 0x1d6fd6;
  const roda = [-1.35, 1.35].map((z) => {
    const r = new THREE.Group(); r.position.set(0, 0.57, z); badan.add(r);
    rakit(r, new THREE.TorusGeometry(0.42, 0.15, 10, 24).rotateY(Math.PI / 2), HITAM, 0, 0, 0);
    rakit(r, new THREE.TorusGeometry(0.27, 0.045, 8, 20).rotateY(Math.PI / 2), KROM, 0, 0, 0);
    [0, 1, 2].forEach((i) => { rakit(r, new THREE.BoxGeometry(0.07, 0.54, 0.05), KROM, 0, 0, 0).rotation.x = i * Math.PI / 3; });
    rakit(r, new THREE.CylinderGeometry(0.1, 0.1, 0.36, 12).rotateZ(Math.PI / 2), 0x64748b, 0, 0, 0);
    return r;
  });
  function profil(titikSamping, lebar, warna) {                    // bodi dibentuk dari siluet samping [z, y]
    const bentuk = new THREE.Shape(titikSamping.map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(bentuk, { depth: lebar, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.09, bevelSegments: 3 });
    return rakit(badan, g.rotateY(-Math.PI / 2).translate(lebar / 2, 0, 0), warna, 0, 0, 0);
  }
  profil([[-1.8, 1.15], [-1.6, 1.34], [-0.15, 1.38], [0.22, 0.82], [0.1, 0.55], [-0.72, 0.62], [-0.95, 1.05], [-1.5, 1.02]], 0.52, CAT);
  profil([[0.1, 0.52], [0.86, 0.52], [0.86, 0.68], [0.1, 0.68]], 0.62, HITAM);
  profil([[0.76, 0.56], [1.02, 0.66], [1.34, 1.3], [1.26, 1.96], [1.02, 2.02], [0.94, 1.35], [0.74, 0.8]], 0.62, CAT);
  [-0.37, 0.37].forEach((x) => rakit(badan, new THREE.BoxGeometry(0.04, 0.09, 1.3), ORANYE, x, 1.18, -0.85));
  rakit(badan, new THREE.TorusGeometry(0.66, 0.08, 8, 18, Math.PI * 0.75).rotateZ(Math.PI * 0.125).rotateY(Math.PI / 2), CAT, 0, 0.57, 1.35).scale.x = 2.4;
  [-0.22, 0.22].forEach((x) => { tabung(badan, 0.05, 0.05, 1.34, KROM, x, 1.22, 1.24).rotation.x = -0.17; });
  rakit(badan, new THREE.CylinderGeometry(0.05, 0.05, 1.35, 10).rotateZ(Math.PI / 2), HITAM, 0, 2.08, 1.1);
  [-0.5, 0.5].forEach((x) => {
    tabung(badan, 0.02, 0.02, 0.42, KROM, x, 2.28, 1.1).rotation.z = x > 0 ? -0.3 : 0.3;
    rakit(badan, geoBulat(0.24, 0.16, 0.08, 0.04), HITAM, x * 1.14, 2.5, 1.1);
  });
  lampuPadam(menyala(badan, new THREE.SphereGeometry(0.17, 14, 10), 0xfff3b0, 0, 1.85, 1.34));
  lampuPadam(menyala(badan, new THREE.BoxGeometry(0.3, 0.14, 0.08), 0xef4444, 0, 1.22, -1.9));
  rakit(badan, new THREE.CylinderGeometry(0.1, 0.13, 1.1, 12).rotateX(Math.PI / 2), KROM, 0.44, 0.58, -1.05);
  rakit(badan, geoBulat(0.56, 0.2, 1.1, 0.09), HITAM, 0, 1.52, -0.45);
  rakit(badan, new THREE.BoxGeometry(1.4, 0.09, 0.95), 0x64748b, 0, 1.42, -1.55);
  [-0.68, 0.68].forEach((x) => rakit(badan, new THREE.BoxGeometry(0.06, 0.45, 0.95), 0x64748b, x, 1.65, -1.55));
  const muatan = [-0.34, 0.34].map((x) => galon(badan, x, 1.47, -1.55, 0.8));
  function helm(orangnya) {
    const kepala = orangnya.userData.kepala;
    rakit(kepala, new THREE.SphereGeometry(0.84, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.4), ORANYE, 0, 0.03, 0);
    rakit(kepala, new THREE.SphereGeometry(0.835, 24, 12, Math.PI, Math.PI, Math.PI * 0.4, Math.PI * 0.27), ORANYE, 0, 0.03, 0);
    rakit(kepala, new THREE.TorusGeometry(0.8, 0.05, 8, 28).rotateX(Math.PI / 2), PUTIH, 0, 0.3, 0);
  }
  const gayaKurir = { baju: CAT, rambut: 0x1f1a17 };
  const kurir = chibi(0, -0.54, 0, gayaKurir);
  kurir.g.children[0].visible = false;                             // bayangan bawaan tidak dipakai saat duduk
  kurir.g.position.set(0, 0.88, -0.35); kurir.g.scale.setScalar(0.8); kurir.g.rotation.x = 0.16; badan.add(kurir.g);
  kurir.tangan.forEach((a) => { a.scale.z = 1.65; a.rotation.x = 0.05; });
  helm(kurir.g);
  [-0.27, 0.27].forEach((x) => {
    rakit(badan, geoBulat(0.28, 0.28, 0.9, 0.12), GELAP, x, 1.55, 0.02);
    rakit(badan, geoBulat(0.26, 0.85, 0.28, 0.11), GELAP, x * 1.2, 1.18, 0.48).rotation.x = -0.15;
    rakit(badan, geoBulat(0.28, 0.17, 0.46, 0.07), HITAM, x * 1.2, 0.78, 0.6);
  });
  bayang(0, 0.03, 0, 2.1, 4.6, motor);
  // kurir yang turun dan berjalan membawa galon
  const pejalanKurir = chibi(0, -0.52, 0, gayaKurir);
  const pk = pejalanKurir.g; pk.scale.setScalar(0.85); pk.visible = false;
  helm(pk);
  pejalanKurir.tangan.forEach((a) => { a.rotation.x = 0.15; });
  const kakiKurir = [-0.25, 0.25].map((x) => kubus(0.3, 0.66, 0.35, GELAP, x, 0.33, 0, pk));
  const bawaan = galon(pk, 0, 0.62, 0.82, 0.85);

  /* --- alur antar: datang, parkir, antar galon ke lobi, bawa galon kosong, pergi --- */
  const jalur = (t) => new THREE.CatmullRomCurve3(t.map(([x, z]) => new THREE.Vector3(Math.abs(x) >= 40 ? x * 3 : x, -0.54, z)), false, "centripetal");
  // jalan umum lajur kiri: arah kanan di z 48.5, arah kiri di z 53; masuk area lewat gerbang
  const MASUK = [
    jalur([[-48, 48.5], [-20, 48.5], [-9, 48.2], [-5.6, 45.5], [-5, 41], [-5.5, 34], [-8.5, 30.5], [-13, 29]]),
    jalur([[42, 53], [12, 53], [0, 52], [-4.4, 48], [-5, 43], [-5.5, 34], [-8.5, 30.5], [-13, 29]])
  ];
  const KELUAR = [
    jalur([[-13, 29], [-10, 31.5], [-6, 34], [-5, 38], [-5, 42], [-3.6, 46.5], [1, 48.5], [12, 48.5], [42, 48.5]]),
    jalur([[-13, 29], [-10, 31.5], [-6, 34], [-5, 38], [-5, 42], [-5.8, 47], [-8.5, 52], [-15, 53], [-48, 53]])
  ];
  const LEWAT = [jalur([[-48, 48.5], [42, 48.5]]), jalur([[42, 53], [-48, 53]])];

  /* --- gerbang geser, palang, dan satpam --- */
  const daun = [-1, 1].map((s) => {
    const g = kelompok(-5 + s * 2, -0.6, 43);
    [0.35, 1.9].forEach((y) => kubus(4, 0.16, 0.14, 0x334155, 0, y, 0, g));
    for (let i = 0; i <= 8; i++) kubus(0.12, 1.9, 0.12, 0x334155, -1.95 + i * 0.487, 1.1, 0, g);
    return { g, s };
  });
  const palang = kelompok(-0.9, 0.6, 41.6);
  for (let i = 0; i < 8; i++) kubus(0.95, 0.2, 0.2, i % 2 ? PUTIH : 0xdc2626, -0.5 - i * 0.95, 0, 0, palang);
  kubus(0.4, 1.3, 0.4, GELAP, -0.9, -0.05, 41.6);
  const satpam = chibi(0.6, -0.54, 41.9, { baju: 0x1f2a44, rambut: 0x1f1a17, aks: "topi", topi: 0x0f172a });
  [-0.25, 0.25].forEach((x) => kubus(0.3, 0.66, 0.35, GELAP, x, 0.33, 0, satpam.g));
  satpam.tangan.forEach((a) => { a.rotation.x = 1.35; });
  let buka = 0;
  hidup.push((t, dt) => {
    const dekat = motor.visible && Math.hypot(motor.position.x + 5, motor.position.z - 42.5) < 12;
    buka = dekati(buka, dekat ? 1 : 0, 1.4 * dt);
    daun.forEach(({ g, s }) => { g.position.x = -5 + s * (2 + buka * 3.6); });
    palang.rotation.z = -buka * 1.45;
  });

  /* --- pintu kaca lobi: membuka kalau kurir atau karakter lain mendekat --- */
  let bukaPintu = 0;
  hidup.push((t, dt) => {
    const dekat = (o) => o.visible && o.position.y < 3 && Math.hypot(o.position.x + 5, o.position.z - 18.7) < 4.5;
    bukaPintu = dekati(bukaPintu, dekat(pk) || adg.orang.some((o) => dekat(o.g)) ? 1 : 0, 2 * dt);
    adg.pintuMasuk.forEach(({ g, s }) => { g.position.x = -5 + s * (1.15 + bukaPintu * 2.1); });
  });

  /* --- mobil lalu lalang di jalan umum: warna, jeda, dan arah diacak --- */
  const WARNA_MOBIL = [0xdc2626, 0xf8fafc, 0x1f2937, 0xf59e0b, 0x0ea5e9, 0x16a34a, 0x94a3b8];
  // rute [x, z], lajur kiri: jalan utama, jalan belakang, dan dua jalan samping
  const RUTE = [
    [[-150, 48.5], [150, 48.5]], [[150, 53], [-150, 53]],
    [[-150, -34], [150, -34]], [[150, -30], [-150, -30]],
    [[150, -30], [42.25, -30], [42.25, 48.5], [150, 48.5]],
    [[-150, 48.5], [38.75, 48.5], [38.75, -34], [150, -34]],
    [[-150, -34], [-59.75, -34], [-59.75, 48.5], [150, 48.5]],
    [[150, 53], [-63.25, 53], [-63.25, -30], [-150, -30]],
  ];
  const lalu_lintas = RUTE.map((rute, i) => {
    const g = kelompok(0, -0.55, 0); g.visible = false;
    const bodi = rakit(g, geoBulat(4.4, 1.05, 2.1, 0.35), WARNA_MOBIL[i % WARNA_MOBIL.length], 0, 0.95, 0);
    const atap = rakit(g, geoBulat(2.4, 0.95, 1.95, 0.36), WARNA_MOBIL[i % WARNA_MOBIL.length], -0.35, 1.8, 0);
    rakit(g, geoBulat(2.15, 0.6, 2.02, 0.15), 0x1e3a5f, -0.35, 1.82, 0);
    [-1.4, 1.45].forEach((x) => [-0.98, 0.98].forEach((z) => {
      rakit(g, new THREE.CylinderGeometry(0.48, 0.48, 0.3, 16).rotateX(Math.PI / 2), 0x151a23, x, 0.5, z);
      rakit(g, new THREE.CylinderGeometry(0.2, 0.2, 0.34, 10).rotateX(Math.PI / 2), 0xcbd5e1, x, 0.5, z);
    }));
    [-0.65, 0.65].forEach((z) => lampuPadam(menyala(g, new THREE.BoxGeometry(0.08, 0.22, 0.42), 0xfff3b0, 2.21, 1.02, z)));
    const panjang = rute.slice(1).map((p, k) => Math.hypot(p[0] - rute[k][0], p[1] - rute[k][1]));
    return { g, bodi, atap, rute, panjang, total: panjang.reduce((n, p) => n + p, 0), s: 0, macet: 0, tunggu: i * 1.7 };
  });
  function taruhMobil(m) {
    let sisa = m.s, k = 0;
    while (k < m.panjang.length - 1 && sisa > m.panjang[k]) sisa -= m.panjang[k++];
    const a = m.rute[k], c = m.rute[k + 1], u = Math.min(1, sisa / m.panjang[k]);
    const x = a[0] + (c[0] - a[0]) * u, z = a[1] + (c[1] - a[1]) * u;
    m.dx = (c[0] - a[0]) / m.panjang[k]; m.dz = (c[1] - a[1]) / m.panjang[k];
    m.g.position.x = x; m.g.position.z = z; m.g.rotation.y = Math.atan2(-m.dz, m.dx);
    // makin jauh dari kamera (YAW 0.5) makin kecil
    m.g.scale.setScalar(Math.max(0.55, Math.min(1.05, 1 + (x * 0.479 + z * 0.877 - 44) * 0.004)));
  }
  const terhalang = (m, o) => {                                   // ada kendaraan tepat di depan
    const x = o.position.x - m.g.position.x, z = o.position.z - m.g.position.z;
    const depan = x * m.dx + z * m.dz;
    return o.visible && depan > 0 && depan < 7 && Math.abs(x * m.dz - z * m.dx) < 2;
  };
  hidup.push((t, dt) => {
    lalu_lintas.forEach((m) => {
      if (!m.g.visible) {
        m.tunggu -= dt;
        const [x, z] = m.rute[0];
        if (m.tunggu > 0 || lalu_lintas.some((o) => o.g.visible && Math.hypot(o.g.position.x - x, o.g.position.z - z) < 14)) return;
        m.bodi.material = m.atap.material = bahan(WARNA_MOBIL[Math.floor(Math.random() * WARNA_MOBIL.length)]);
        m.s = 0; m.macet = 0; taruhMobil(m); m.g.visible = true;
      }
      const tahan = terhalang(m, motor) || lalu_lintas.some((o) => o !== m && terhalang(m, o.g));
      m.macet = tahan ? m.macet + dt : 0;
      if (!tahan || m.macet > 3) m.s += 9 * dt;                    // lewat 3 detik tetap maju supaya tidak saling kunci
      taruhMobil(m);
      if (m.s >= m.total) { m.g.visible = false; m.tunggu = acak(1, 9); }
    });
  });
  const KE_LOBI = jalur([[-12.4, 27.8], [-9, 24.8], [-5.6, 22], [-5, 20], [-5, 17.5], [-5, 14.5], [-4.6, 9], [-2.8, 4.6], [0, 3.6], [4, 3.4], [6.5, 2.6], [6.95, 0.9], [6.95, -0.9]]);
  const pilih = (a) => a[Math.floor(Math.random() * a.length)];
  const antar = { fase: "tunggu", sisa: 2, rute: null, s: 0, v: 0, hadap: 0 };
  motor.visible = false;
  function mulai(fase, rute, laju) {
    antar.fase = fase; antar.rute = rute; antar.s = 0; antar.v = laju;
    const a = rute.getTangentAt(0);
    if (fase !== "keluar") antar.hadap = Math.atan2(a.x, a.z);     // saat keluar, motor berbelok pelan dari posisi parkir
  }
  function berkendara(t, dt) {                                     // true kalau sudah sampai ujung jalur
    const panjang = antar.rute.getLength(), u = Math.min(1, antar.s / panjang);
    const p = antar.rute.getPointAt(u), a = antar.rute.getTangentAt(u);
    let target = p.z < 44 ? 5 : 10;                             // pelan di halaman
    if (antar.fase === "masuk") target = Math.min(target, Math.sqrt(6 * Math.max(0, panjang - antar.s)) + 0.35);
    antar.v = dekati(antar.v, target, (target < antar.v ? 7 : 3.5) * dt);
    antar.s += antar.v * dt;
    let beda = Math.atan2(a.x, a.z) - antar.hadap;
    beda = Math.atan2(Math.sin(beda), Math.cos(beda));
    antar.hadap += beda * Math.min(1, 7 * dt);
    motor.position.copy(p); motor.rotation.y = antar.hadap;
    badan.rotation.z = dekati(badan.rotation.z, Math.max(-0.22, Math.min(0.22, -beda * antar.v * 0.12)), dt);
    badan.position.y = Math.sin(t * 24) * 0.012;
    roda.forEach((r) => { r.rotation.x += antar.v * dt / 0.57; });
    return u >= 1;
  }
  function berjalan(t, dt, maju) {                                 // maju = 1 ke lobi, -1 kembali ke motor
    const panjang = KE_LOBI.getLength();
    antar.s += 3.4 * dt;
    const u = Math.min(1, antar.s / panjang), q = maju > 0 ? u : 1 - u;
    const a = KE_LOBI.getTangentAt(q);
    pk.position.copy(KE_LOBI.getPointAt(q)); pk.position.y = (pk.position.z < 19 ? -0.45 : -0.52) + Math.abs(Math.sin(t * 9)) * 0.06;
    pk.rotation.y = Math.atan2(a.x * maju, a.z * maju);
    kakiKurir.forEach((k, n) => { const ayun = Math.sin(t * 9 + n * Math.PI); k.position.z = ayun * 0.24; k.rotation.x = -ayun * 0.35; });
    return u >= 1;
  }
  /* --- pasang galon di dispenser: taruh yang penuh, angkat yang kosong, pasang pelan, bawa pulang yang kosong --- */
  const propGalon = (bahanGalon) => {                               // pusat putar di tengah galon
    const g = kelompok(0, 0, 0); galon(g, 0, -0.57, 0, 1).material = bahanGalon; g.visible = false; return g;
  };
  const isiPenuh = propGalon(mtGalon), isiKosong = propGalon(mtKosong);
  // [x, y, z, putarX, skala]
  const PEGANG = [6.95, 0.46, -1.6, 0, 0.72], ANGKAT = [6.95, 2.9, -1.35, 0, 1], ATAS = [6.95, 1.99, -2.4, Math.PI, 1];
  const LANTAI_PENUH = [6.1, 0.12, -1.2, 0, 1], LANTAI_KOSONG = [7.75, 0.12, -1.6, 0, 1];
  function pindah(prop, a, b, u) {
    const k = Math.max(0, Math.min(1, u)), h = k * k * (3 - 2 * k), n = (i) => a[i] + (b[i] - a[i]) * h;
    prop.visible = true; prop.position.set(n(0), n(1), n(2)); prop.rotation.x = n(3); prop.scale.setScalar(n(4));
    const lengan = 0.15 - (n(1) - 0.46) * 0.48;                     // tangan ikut naik turun
    pejalanKurir.tangan.forEach((tg) => { tg.rotation.x = lengan; });
  }
  function pasangGalon(w) {                                         // w = detik sejak sampai; true kalau selesai
    bawaan.visible = false;
    if (w < 1.5) pindah(isiPenuh, PEGANG, LANTAI_PENUH, w / 1.5);
    else if (w < 2.7) { galonDsp.visible = false; pindah(isiKosong, ATAS, ANGKAT, (w - 1.5) / 1.2); }
    else if (w < 4.2) pindah(isiKosong, ANGKAT, LANTAI_KOSONG, (w - 2.7) / 1.5);
    else if (w < 6.2) pindah(isiPenuh, LANTAI_PENUH, ANGKAT, (w - 4.2) / 2);
    else if (w < 8.2) pindah(isiPenuh, ANGKAT, ATAS, (w - 6.2) / 2);   // dibalik dan dipasang pelan
    else if (w < 9.5) {                                             // terpasang, dicek sebentar
      isiPenuh.visible = false; galonDsp.visible = true; galonDsp.material = mtGalon;
      pejalanKurir.tangan.forEach((tg) => { tg.rotation.x = 0.15; });
    } else if (w < 11) pindah(isiKosong, LANTAI_KOSONG, PEGANG, (w - 9.5) / 1.5);
    else {
      isiKosong.visible = false; isiPenuh.visible = false; galonDsp.visible = true; galonDsp.material = mtGalon;
      bawaan.visible = true; bawaan.material = mtKosong;
      pejalanKurir.tangan.forEach((tg) => { tg.rotation.x = 0.15; });
      return true;
    }
    return false;
  }
  const diKotak = new THREE.Vector3(), diTangan = new THREE.Vector3();
  function oper(prop, u, ambil) {                                   // galon berpindah kotak motor <-> tangan; true kalau selesai
    motor.updateMatrixWorld(true);
    badan.localToWorld(diKotak.set(0.34, 1.93, -1.55));
    pk.rotation.y = Math.atan2(diKotak.x - pk.position.x, diKotak.z - pk.position.z);
    pk.updateMatrixWorld(true); pk.localToWorld(diTangan.set(0, 1.1, 0.82));
    const k = Math.max(0, Math.min(1, u)), h = k * k * (3 - 2 * k), q = ambil ? h : 1 - h;
    prop.visible = u < 1 && (u > 0 || !ambil);
    prop.position.lerpVectors(diKotak, diTangan, q); prop.position.y += Math.sin(q * Math.PI) * 0.8;
    prop.rotation.x = 0; prop.scale.setScalar(0.72);
    pejalanKurir.tangan.forEach((tg) => { tg.rotation.x = -0.9 * Math.sin(k * Math.PI) + 0.15; });
    return u >= 1;
  }
  hidup.push((t, dt) => {
    if (adg.sorot && (adg.sorot === motor || adg.sorot === pk)) return;   // disorot: berhenti dulu
    const f = antar.fase;
    if (f === "tunggu") {
      antar.sisa -= dt;
      if (antar.sisa > 0) return;
      motor.visible = true; kurir.g.visible = true;
      muatan.forEach((m) => { m.visible = true; m.material = mtGalon; });
      if (Math.random() < 0.7) { galonDsp.material = mtKosong; mulai("masuk", pilih(MASUK), 6); } else mulai("lewat", pilih(LEWAT), 8);
    } else if (f === "masuk") {
      if (berkendara(t, dt)) {
        antar.fase = "ambil"; antar.sisa = 0; badan.rotation.z = 0;
        kurir.g.visible = false; bawaan.visible = false; bawaan.material = mtGalon;
        pk.visible = true; pk.position.copy(KE_LOBI.getPointAt(0)); pk.position.y = -0.52;
      }
    } else if (f === "ambil") {                                     // turunkan galon dari kotak motor
      antar.sisa += dt;
      if (antar.sisa > 0.4) muatan[1].visible = false;
      if (oper(isiPenuh, (antar.sisa - 0.4) / 1.4, true)) { bawaan.visible = true; antar.fase = "pergi"; antar.s = 0; }
    } else if (f === "taruh") {                                     // taruh galon kosong ke kotak motor
      antar.sisa += dt; bawaan.visible = false;
      if (oper(isiKosong, (antar.sisa - 0.3) / 1.4, false)) {
        muatan[1].visible = true; muatan[1].material = mtKosong; bawaan.visible = true;
        pk.visible = false; kurir.g.visible = true;
        mulai("keluar", pilih(KELUAR), 0);
      }
    } else if (f === "pergi") {
      if (berjalan(t, dt, 1)) {
        antar.fase = "dalam"; antar.sisa = 0;                       // sampai di dispenser, kurir tetap kelihatan
        pk.position.y = -0.45; pk.rotation.y = Math.PI;
        kakiKurir.forEach((k) => { k.position.z = 0; k.rotation.x = 0; });
      }
    } else if (f === "dalam") {
      antar.sisa += dt;
      if (pasangGalon(antar.sisa)) { antar.fase = "balik"; antar.s = 0; }
    } else if (f === "balik") {
      if (berjalan(t, dt, -1)) {
        antar.fase = "taruh"; antar.sisa = 0; kakiKurir.forEach((k) => { k.position.z = 0; k.rotation.x = 0; });
      }
    } else if (berkendara(t, dt)) {
      antar.fase = "tunggu"; antar.sisa = acak(5, 20); motor.visible = false;
    }
  });

  Object.assign(adg, { motor, muatan, pk, kakiKurir, bawaan, daun, palang, satpam, lalu_lintas, isiPenuh, isiKosong });
}
