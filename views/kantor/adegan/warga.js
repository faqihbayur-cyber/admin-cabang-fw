// Warga sekitar: pabrik, jalan, taman, dan rumah. Aktif 05.00-19.00, setelah itu tidur (hilang).
const BANGUN = 5, TIDUR = 19;

export function pasangWarga(adg) {
  const { THREE, scene, kubus, hidup } = adg;
  const benda = (w, h, d, warna, x, y, z, induk) => {
    const m = kubus(w, h, d, warna, x, y, z, induk); m.userData.gerak = true; m.castShadow = false; return m;
  };
  const semua = new THREE.Group(); scene.add(semua);
  const BAJU = [0xe4572e, 0x1d6fc4, 0x2f9e62, 0xd9a400, 0x8e5bb5, 0xef7fa0];

  let terakhir = null;
  function orang(n, baju = BAJU[n % BAJU.length], skala = 1.1) {
    const g = new THREE.Group(); g.scale.setScalar(skala); semua.add(g);
    const anggota = (x, y, w, h, warna) => {                        // poros di bahu / pinggul
      const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p); benda(w, h, w, warna, 0, -h / 2, 0, p); return p;
    };
    const kaki = [-0.14, 0.14].map((x) => anggota(x, 0.65, 0.22, 0.65, 0x374151));
    const tangan = [-0.39, 0.39].map((x) => anggota(x, 1.3, 0.16, 0.6, baju));
    benda(0.6, 0.7, 0.34, baju, 0, 1, 0, g);
    benda(0.46, 0.44, 0.42, 0xf1c27d, 0, 1.6, 0, g);
    benda(0.5, 0.16, 0.46, 0x2b1b12, 0, 1.86, 0, g);
    [-0.1, 0.1].forEach((x) => benda(0.06, 0.06, 0.03, 0x111827, x, 1.62, 0.22, g));
    terakhir = g;
    return { g, kaki, tangan };
  }

  const daftar = [];
  // jalan bolak-balik dari a ke b; bawa = memanggul galon
  function jalan(a, b, y, laju, bawa, skala) {
    const n = daftar.length, o = orang(n, bawa ? 0x0b2a5b : undefined, skala);
    if (bawa) { benda(0.45, 0.55, 0.45, 0x60b8f0, 0, 1.05, 0.42, o.g); benda(0.18, 0.12, 0.18, 0x1d6fc4, 0, 1.39, 0.42, o.g); }
    const dx = b[0] - a[0], dz = b[1] - a[1], jarak = Math.hypot(dx, dz);
    daftar.push((t) => {
      const s = (t * laju + n * 3.7) % (jarak * 2), maju = s < jarak, u = (maju ? s : jarak * 2 - s) / jarak;
      o.g.position.set(a[0] + dx * u, y, a[1] + dz * u);
      o.g.rotation.y = Math.atan2(maju ? dx : -dx, maju ? dz : -dz);
      const ayun = Math.sin(t * laju * 3.5 + n) * 0.55;
      o.kaki.forEach((k, i) => { k.rotation.x = i ? -ayun : ayun; });
      o.tangan.forEach((k, i) => { k.rotation.x = bawa ? -1.3 : i ? ayun : -ayun; });
    });
  }
  // aktivitas di tempat: sapu, siram, ngobrol, senam, duduk
  function diam(jenis, x, z, y, hadap = 0.5) {
    const n = daftar.length, o = orang(n);
    o.g.position.set(x, y, z); o.g.rotation.y = hadap;
    let alat = null;
    if (jenis === "sapu") {
      alat = new THREE.Group(); alat.position.set(0.3, 0, 0.55); o.g.add(alat);
      benda(0.07, 1.2, 0.07, 0x8b5a2b, 0, 0.65, 0, alat); benda(0.45, 0.2, 0.2, 0xd9a400, 0, 0.1, 0, alat);
    } else if (jenis === "siram") {
      benda(0.32, 0.28, 0.28, 0x2f9e62, 0.2, 0.95, 0.55, o.g);
      alat = new THREE.Group(); o.g.add(alat);
      [0, 1, 2].forEach(() => benda(0.06, 0.12, 0.06, 0x9fd3f5, 0.2, 0.8, 0.8, alat));
    } else if (jenis === "duduk") {
      o.g.position.y = y - 0.25; o.kaki.forEach((k) => { k.rotation.x = -1.5; });
      benda(0.8, 0.14, 0.55, 0x8b5a2b, 0, 0.52, -0.1, o.g);
    }
    daftar.push((t) => {
      const s = Math.sin(t * 3 + n);
      if (jenis === "sapu") { o.tangan.forEach((k) => { k.rotation.x = -0.8 + s * 0.3; }); alat.rotation.x = s * 0.35; }
      else if (jenis === "siram") {
        o.tangan.forEach((k) => { k.rotation.x = -1; });
        alat.children.forEach((c, i) => { const u = (t * 1.5 + i / 3) % 1; c.position.set(0.2, 0.9 - u * 0.85, 0.7 + u * 0.5); });
      } else if (jenis === "senam") { o.tangan.forEach((k, i) => { k.rotation.z = (i ? 1 : -1) * (1.5 + s * 1.3); }); }
      else if (jenis === "ngobrol") { o.tangan[1].rotation.x = Math.sin(t * 0.7 + n) > 0 ? -0.9 + s * 0.3 : 0; }
      else o.tangan[0].rotation.x = -0.9 + s * 0.08;
    });
  }
  function motor(z, arah, laju, warna, awal) {
    const o = orang(awal, warna, 1), g = o.g;
    o.kaki.forEach((k) => { k.rotation.x = -1.2; }); o.tangan.forEach((k) => { k.rotation.x = -1.2; });
    benda(0.4, 0.35, 1.5, warna, 0, 0.5, 0.15, g); benda(0.16, 0.6, 0.6, 0x111827, 0, 0.2, -0.55, g); benda(0.16, 0.6, 0.6, 0x111827, 0, 0.2, 0.85, g);
    g.rotation.y = arah * Math.PI / 2;
    daftar.push((t) => { g.position.set(arah * (((t * laju + awal * 37) % 140) - 70), -0.45, z); });
  }

  const catat = (f) => { f.g = terakhir; f.tunda = 0; daftar.push(f); };
  const awalPabrik = daftar.length;
  // pabrik: karyawan keluar-masuk pintu, muat galon ke truk, supervisor keliling
  // titik relatif gambar pabrik: s = geser kanan layar, m = maju ke arah kamera
  const P = (s, m) => [-37 + s * 0.877 + m * 0.479, 4 - s * 0.479 + m * 0.877];
  const PINTU = [0, 0.8];                                     // UBAH kalau posisi pintu di gambar beda
  const KANAN = Math.atan2(0.877, -0.479), DEPAN = 0.502, Y = -0.53;
  const galon = (x, y, z, induk) => {
    const g = new THREE.Group(); g.position.set(x, y, z); induk.add(g);
    benda(0.45, 0.55, 0.45, 0x60b8f0, 0, 0, 0, g); benda(0.18, 0.12, 0.18, 0x1d6fc4, 0, 0.33, 0, g); return g;
  };
  const helm = (o, warna) => benda(0.56, 0.18, 0.52, warna, 0, 1.94, 0, o.g);

  // truk bak terbuka
  const truk = new THREE.Group(), [tx, tz] = P(11, 7); truk.position.set(tx, Y, tz); truk.rotation.y = KANAN; semua.add(truk);
  benda(2.3, 0.25, 4, 0x374151, 0, 0.75, -0.6, truk);
  [-1.1, 1.1].forEach((x) => benda(0.12, 0.45, 4, 0x1d6fc4, x, 1.1, -0.6, truk));
  benda(2.3, 1.7, 1.5, 0x0b2a5b, 0, 1.5, 2.2, truk); benda(2.1, 0.6, 0.08, 0x9fd3f5, 0, 1.9, 2.98, truk);
  [-1.15, 1.15].forEach((x) => [-1.8, 2].forEach((z) => benda(0.35, 0.8, 0.8, 0x111827, x, 0.4, z, truk)));
  const muatan = Array.from({ length: 12 }, (_, i) => galon(-0.6 + (i % 3) * 0.6, 1.16, 1 - Math.floor(i / 3) * 0.75, truk));

  // pemuat: ambil galon di pintu -> taruh di bak truk -> kembali masuk
  const JALUR = [PINTU, [2, 4], [7.4, 7.2]].map(([s, m]) => P(s, m));
  const ruas = [0, 1].map((i) => Math.hypot(JALUR[i + 1][0] - JALUR[i][0], JALUR[i + 1][1] - JALUR[i][1]));
  const PANJANG = ruas[0] + ruas[1], LAJU = 2.2, TEMPUH = PANJANG / LAJU, SIKLUS = TEMPUH * 2 + 4;
  function titik(d) {                                         // posisi dan arah pada jarak d dari pintu
    const i = d < ruas[0] ? 0 : 1, u = (d - (i ? ruas[0] : 0)) / ruas[i], a = JALUR[i], c = JALUR[i + 1];
    return [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u, Math.atan2(c[0] - a[0], c[1] - a[1])];
  }
  const PEMUAT = 4;
  for (let n = 0; n < PEMUAT; n++) {
    const o = orang(n, 0x1d6fc4), bawaan = galon(0, 1.05, 0.42, o.g); helm(o, 0xffffff);
    catat((t) => {
      const w = (t + n * SIKLUS / PEMUAT) % SIKLUS, pergi = w < TEMPUH;
      const taruh = !pergi && w < TEMPUH + 1.5, pulang = !pergi && !taruh && w < TEMPUH * 2 + 1.5;
      o.g.visible = pergi || taruh || pulang;                 // selain itu sedang di dalam pabrik
      if (!o.g.visible) return;
      const d = pergi ? w * LAJU : taruh ? PANJANG : PANJANG - (w - TEMPUH - 1.5) * LAJU;
      const [x, z, hadap] = titik(Math.max(0, Math.min(PANJANG - 0.01, d)));
      o.g.position.set(x, Y, z); o.g.rotation.y = pulang ? hadap + Math.PI : hadap;
      bawaan.visible = pergi || taruh;
      const ayun = taruh ? 0 : Math.sin(t * 8 + n) * 0.55;
      o.kaki.forEach((k, i) => { k.rotation.x = i ? -ayun : ayun; });
      o.tangan.forEach((k, i) => { k.rotation.x = bawaan.visible ? -1.3 : i ? ayun : -ayun; });
    });
  }
  catat((t) => {                                        // isi bak bertambah, penuh lalu mulai lagi
    const isi = Math.floor(Math.max(0, t - TEMPUH) / (SIKLUS / PEMUAT)) % (muatan.length + 1);
    muatan.forEach((g, i) => { g.visible = i < isi; });
  });

  // supervisor: keliling, berhenti memeriksa, menunjuk
  const sv = orang(0, 0xffffff, 1.2); helm(sv, 0xd9a400);
  benda(0.06, 0.45, 0.05, 0xe4572e, 0, 1.08, 0.2, sv.g);
  benda(0.34, 0.44, 0.05, 0x8b5a2b, -0.39, 0.85, 0.2, sv.g);
  const POS = [P(-4, 5), P(4, 3.5), P(5, 9.5)];
  catat((t) => {
    const i = Math.floor(t / 9) % 3, w = t % 9, u = Math.min(1, w / 4), a = POS[i], c = POS[(i + 1) % 3], jalanSv = u < 1;
    sv.g.position.set(a[0] + (c[0] - a[0]) * u, Y, a[1] + (c[1] - a[1]) * u);
    sv.g.rotation.y = jalanSv ? Math.atan2(c[0] - a[0], c[1] - a[1]) : DEPAN;
    const ayun = jalanSv ? Math.sin(t * 6) * 0.5 : 0;
    sv.kaki.forEach((k, j) => { k.rotation.x = j ? -ayun : ayun; });
    sv.tangan[1].rotation.x = jalanSv ? -ayun : -1.4 + Math.sin(t * 3) * 0.2;
  });

  // checker pencatat di belakang truk, pencuci galon, dan tukang sapu
  const [cx, cz] = P(8, 9.3); diam("ngobrol", cx, cz, Y, KANAN); daftar[daftar.length - 1].g = terakhir;
  [-10, -7.8].forEach((s) => {
    const [x, z] = P(s, 4), n = daftar.length, o = orang(n, 0x2f9e62); helm(o, 0xffffff);
    o.g.position.set(x, Y, z); o.g.rotation.y = DEPAN;
    benda(0.8, 0.5, 0.6, 0xcbd5e1, 0, 0.3, 0.75, o.g); galon(0, 0.85, 0.75, o.g);
    catat((t) => { o.tangan.forEach((k, i) => { k.rotation.x = -1 + Math.sin(t * 7 + i * 3 + n) * 0.25; }); });
  });
  const [sx, sz] = P(-12, 9); diam("sapu", sx, sz, Y); daftar[daftar.length - 1].g = terakhir;
  const PABRIK = [...Array(4).fill(["Karyawan Muat", "Galon masuk truk dulu, Bos!"]), null,
    ["Supervisor", "Aman, target hari ini jalan."], ["Checker", "Sebentar, lagi hitung galon."],
    ["Pencuci Galon", "Galon harus kinclong!"], ["Pencuci Galon", "Disikat sampai bersih."], ["Kebersihan", "Area pabrik harus rapi."]];
  adg.sasaranPabrik = daftar.slice(awalPabrik).map((f, i) => PABRIK[i] && { g: f.g, nama: PABRIK[i][0], teks: PABRIK[i][1] }).filter(Boolean);
  // jalan: pejalan kaki di kedua trotoar, dan motor
  jalan([-32, 44.6], [8, 44.6], -0.5, 1.6); jalan([30, 45.2], [-6, 45.2], -0.5, 1.2);
  jalan([-20, 56.6], [26, 56.6], -0.5, 1.5); jalan([46, 56.6], [12, 56.6], -0.5, 1.1);
  motor(46.8, 1, 9, 0xe4572e, 1); motor(54.8, -1, 11, 0x1d6fc4, 2);
  // taman depan: senam, duduk santai, anak berlarian, nyapu
  diam("senam", 22, 90, -0.54); diam("senam", 25, 91, -0.54); diam("senam", 28, 92, -0.54);
  diam("duduk", 20, 93, -0.54); diam("duduk", 40, 88, -0.54);
  jalan([38, 86], [46, 92], -0.54, 3.2, false, 0.75); jalan([46, 86], [38, 92], -0.54, 2.8, false, 0.75);
  diam("sapu", 30, 66, -0.545);
  // rumah: siram tanaman, nyapu halaman, duduk di teras, ngobrol
  diam("siram", -71, -13, -0.6); diam("sapu", -71, 6, -0.6); diam("duduk", -71, 25, -0.6); diam("siram", -71, 44, -0.6);
  diam("sapu", -2, -41, -0.6); diam("duduk", 14, -41, -0.6, 0);
  diam("ngobrol", 27, -41, -0.6, Math.PI / 2); diam("ngobrol", 28.4, -41, -0.6, -Math.PI / 2);

  hidup.push((t, dt) => {
    const jam = adg.jam().getHours();
    semua.visible = jam >= BANGUN && jam < TIDUR;
    if (semua.visible) daftar.forEach((f) => {
      if (f.g && f.g === adg.sorot) f.tunda = (f.tunda || 0) + dt;   // disorot: berhenti dulu
      else f(t - (f.tunda || 0));
    });
  });
}
