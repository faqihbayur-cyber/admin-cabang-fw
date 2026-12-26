export function pasangAnimasi(adg) {
  const { THREE, host, HP, J, FPS_DIAM, renderer, scene, cam, buang, labels, orang, nyalakan, lampu, hidup, kertas, robot, liftKiri, liftKanan, selesai, langkah, aturJalan, burung, motor, muatan, pk, kakiKurir, bawaan, daun, palang, satpam, lalu_lintas, isiPenuh, isiKosong, aturWaktu, YAW, PITCH, luncur, ptrs, gerakKamera } = adg;
  /* ---------- gabungkan benda diam satu warna jadi satu mesh (jauh lebih sedikit draw call) ---------- */
  function gabungDiam(induk, jangan) {
    induk.updateMatrixWorld(true);
    const kelompokBahan = new Map();
    induk.children.forEach((m) => {
      // hanya benda yang tidak pernah gerak sendiri; kaca, yang bertekstur, dan yang ada di daftar "jangan" dilewati
      if (!m.isMesh || m.isInstancedMesh || !m.visible || m.children.length || m.userData.gerak || jangan.has(m)) return;
      const mt = m.material;
      if (!mt.isMeshLambertMaterial || mt.transparent || mt.map) return;
      const kunci = mt.uuid + m.castShadow + m.receiveShadow;
      if (!kelompokBahan.has(kunci)) kelompokBahan.set(kunci, []);
      kelompokBahan.get(kunci).push(m);
    });
    kelompokBahan.forEach((daftar) => {
      if (daftar.length < 2) return;
      const posisi = [], normal = [], indeks = [];
      let awal = 0;
      daftar.forEach((m) => {
        m.updateMatrix();
        const g = m.geometry.clone().applyMatrix4(m.matrix);               // posisi relatif ke induknya
        const p = g.attributes.position, n = g.attributes.normal;
        for (let i = 0; i < p.count; i++) {
          posisi.push(p.getX(i), p.getY(i), p.getZ(i));
          normal.push(n.getX(i), n.getY(i), n.getZ(i));
        }
        if (g.index) for (let i = 0; i < g.index.count; i++) indeks.push(g.index.getX(i) + awal);
        else for (let i = 0; i < p.count; i++) indeks.push(i + awal);
        awal += p.count;
        g.dispose();
        induk.remove(m);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(posisi, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
      geo.setIndex(indeks);
      buang.push(geo);
      const gabung = new THREE.Mesh(geo, daftar[0].material);
      gabung.castShadow = daftar[0].castShadow;
      gabung.receiveShadow = daftar[0].receiveShadow;
      induk.add(gabung);
    });
  }
  // HP: bayangan matahari dihitung sekali saja; benda bergerak tidak ikut membuat bayangan
  if (HP) {
    [...orang.map((o) => o.g), motor, pk, satpam.g, robot, palang, kertas, isiPenuh, isiKosong,
      liftKiri.kabin, liftKanan.kabin, ...lalu_lintas.map((m) => m.g), ...burung.map((u) => u.b), ...daun.map((d) => d.g), ...adg.pintuMasuk.map((d) => d.g)]
      .forEach((g) => g.traverse((o) => { o.castShadow = false; }));
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  }
  // bagian yang digerakkan, disembunyikan, atau diganti warnanya sendiri-sendiri: jangan digabung
  const jangan = new Set([kertas, ...kakiKurir, bawaan, ...muatan]);
  orang.forEach((o) => { o.tangan.forEach((a) => jangan.add(a)); (o.kaki || []).forEach((k) => jangan.add(k)); });
  lalu_lintas.forEach((m) => { jangan.add(m.bodi); jangan.add(m.atap); });
  const induk = [];
  scene.traverse((o) => { if (o === scene || o.isGroup) induk.push(o); });
  induk.forEach((o) => gabungDiam(o, jangan));

  // berhenti menggambar saat kantor tidak kelihatan di layar
  let terlihat = true;
  const io = new IntersectionObserver((e) => { terlihat = e[e.length - 1].isIntersecting; });
  io.observe(host);

  let peran = null, raf = 0, last = 0;
  const v = new THREE.Vector3();
  let lalu = 0;
  function gerak(t) {
    const dt = Math.min(0.1, t - lalu); lalu = t;
    aturJalan(dt);
    hidup.forEach((f) => f(t, dt));
    const dekat = adg.kam.zoom >= 1.5;                                  // nama jabatan muncul saat di-zoom
    orang.forEach((o) => {
      if (o.dekat !== dekat) { o.dekat = dekat; o.nm.style.display = dekat ? "" : "none"; }
      const s = (peran && peran[o.id]) || { mode: "idle", teks: "" };
      const balon = s.mode === "idle" && adg.balon ? adg.balon(o) : "", teks = balon || s.teks;
      const santai = s.mode === "idle", laju = santai ? 1.5 : 12;
      o.tangan.forEach((a, n) => { a.position.y = 1.3 + Math.sin(t * laju + n * 2 + o.i) * (santai ? 0.03 : 0.15); });
      if (o.jalan && !santai) selesai(o);                          // ada tugas: langsung kembali ke meja
      if (o.jalan) { if (adg.sorot !== o.g) langkah(o, dt, t); }
      else o.g.position.y = o.y + (s.mode === "party" ? Math.abs(Math.sin(t * 7)) * 0.7 : 0);
      // lengan: mengayun saat jalan, turun saat berdiri, ke depan saat duduk di meja
      const { kepala, mata } = o.g.userData;
      const jam = (t + o.i * 5.3) % 23, rehat = santai && !o.jalan && o.kakiDuduk && jam < 2.6;   // sesekali meregang di kursi
      o.tangan.forEach((a, n) => {
        let x = o.kakiDuduk ? 0 : 1.3 + Math.sin(t * 1.5 + n) * 0.06;
        if (o.jalan) x = Math.PI / 2 + (o.melangkah ? Math.sin(o.ayun + n * Math.PI) * 0.6 : Math.sin(t * 1.4 + n) * 0.04);
        if (o.aksi === "regang" || rehat) x = -1.3 + Math.sin(t * 3 + n) * 0.12;
        else if (o.aksi === "ngobrol" && n === 0) x = 0.7 + Math.sin(t * 2.6 + o.i) * 0.35;
        if (o.aksi === "minum" && n === 0) x = 0.25 + Math.max(0, Math.sin(t * 1.2 + o.i)) * -0.6;
        a.rotation.x += (x - a.rotation.x) * Math.min(1, 10 * dt);
      });
      kepala.rotation.y = o.aksi === "lihat" ? Math.sin(t * 1.3 + o.i) * 0.8
        : santai && !o.jalan ? Math.sin(t * 0.5 + o.i * 2) * 0.45 + (jam > 11 && jam < 13 ? 0.6 : 0) : 0;   // noleh
      kepala.rotation.x = o.aksi === "ngobrol" ? Math.sin(t * 4 + o.i) * 0.12 : 0;                          // mengangguk
      mata.scale.y = (t + o.i * 1.7) % 4 < 0.13 ? 0.12 : 1;                                     // kedip
      if (o.meja) nyalakan(o.meja, s.mode, t);
      o.lab.p.set(o.g.position.x, o.g.position.y + o.tl, o.g.position.z);
      if (o.kunci !== s.mode + teks) {
        o.kunci = s.mode + teks;
        o.bub.textContent = teks;
        o.bub.className = "kt-bub" + (teks ? " kt-m-" + s.mode : "");
      }
    });
    const d = adg.jam ? adg.jam() : new Date();
    if (d.getHours() + ":" + d.getMinutes() !== adg.cekWaktu) aturWaktu();
    lampu.forEach((l) => {
      const kerja = !!(l.id && peran && peran[l.id] && peran[l.id].mode !== "idle");
      l.mt.opacity = adg.waktu.lampu ? adg.waktu.lampu + (kerja ? 0.18 : 0) : 0;
    });
    adg.gambarSorot(t);
    labels.forEach((l) => {
      v.copy(l.p).project(cam);
      const posisi = `translate(${((v.x * 0.5 + 0.5) * adg.lebarHost).toFixed(1)}px, ${((0.5 - v.y * 0.5) * adg.tinggiHost).toFixed(1)}px) translate(-50%, -100%)`;
      if (l.posisi !== posisi) { l.posisi = posisi; l.el.style.transform = posisi; }
    });
  }
  let berikut = 0, rafLalu = 0, totalSela = 0, contohSela = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const sela = now - rafLalu; rafLalu = now;
    const paksa = adg.perluGambar;                                    // sekali gambar walau sedang dijeda
    if (document.hidden || (!paksa && (!terlihat || document.body.classList.contains("panel-buka")))) return;
    if (paksa) { adg.perluGambar = false; berikut = 0; }
    const bergerak = ptrs.size || luncur.x || luncur.y || adg.pulangY || now - adg.sentuhAkhir < 200;
    // kalau HP terbukti keberatan saat digeser, resolusi diturunkan sedikit
    if (bergerak && sela < 100) {
      totalSela += sela; contohSela++;
      if (contohSela >= 60) {
        if (totalSela / contohSela > 24 && adg.rasio > 2) { adg.rasio = Math.max(2, adg.rasio - 0.25); renderer.setPixelRatio(adg.rasio); }
        totalSela = contohSela = 0;
      }
    }
    const antara = 1000 / (bergerak ? 60 : FPS_DIAM);
    if (bergerak && berikut > now + antara) berikut = now;
    if (now < berikut - 2) return;
    berikut = Math.max(berikut + antara, now);
    const dtKam = Math.min(0.05, (now - last) / 1000); last = now;
    gerakKamera(dtKam);
    cam.zoom = adg.kam.zoom;
    cam.position.set(adg.kam.x + J * Math.cos(PITCH) * Math.sin(YAW), adg.kam.y + J * Math.sin(PITCH), adg.kam.z + J * Math.cos(PITCH) * Math.cos(YAW));
    cam.lookAt(adg.kam.x, adg.kam.y, adg.kam.z);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    gerak(now / 1000);
    renderer.render(scene, cam);
  }
  raf = requestAnimationFrame(frame);
  adg.berhenti = () => cancelAnimationFrame(raf);

  Object.assign(adg, { peran, io });
}
