export function pasangWaktu(adg) {
  const { THREE, PERSPEKTIF, J, scene, cam, buang, hidup, acak, kelompok, tabung, lampuPadam, menyala, sebar, pabrik, lampuMalam, ARAH_KAMERA, jendelaMenyala, daftarAwan, txPendar, mtPendar, motor, lalu_lintas } = adg;
  /* ---------- waktu: pagi, siang, sore, malam ---------- */
  const WAKTU = {
    pagi:  { nama: "Pagi",  ikon: "🌅", latar: 0xd9efff, atas: 0xfff1d6, kuat: 1.8, matahari: 0xffdfae, terang: 1.2,  lampu: 0,    gambar: 0xfff3e4, sorot: 0 },
    siang: { nama: "Siang", ikon: "☀️", latar: 0xcfeaff, atas: 0xffffff, kuat: 2,   matahari: 0xffffff, terang: 1.3,  lampu: 0,    gambar: 0xffffff, sorot: 0 },
    sore:  { nama: "Sore",  ikon: "🌇", latar: 0xffc99a, atas: 0xffd2a8, kuat: 1.6, matahari: 0xff9a4d, terang: 1.4,  lampu: 0.1,  gambar: 0xffd6b8, sorot: 0.2 },
    malam: { nama: "Malam", ikon: "🌙", latar: 0x35528c, atas: 0xc4d4ff, kuat: 1.6, matahari: 0xa9bcff, terang: 0.7,  lampu: 0.35, gambar: 0xaebde6, sorot: 0.6 }
  };
  // genangan cahaya hangat di tanah: bawah lampu jalan, gerbang, lobi, parkiran, dan pabrik
  const mtSorot = new THREE.MeshBasicMaterial({ map: txPendar, transparent: true, color: 0xffb45a, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const geoSorot = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); buang.push(mtSorot, geoSorot);
  sebar(geoSorot, mtSorot, [[-26, 53, 13], [-12, 53, 13], [2, 53, 13], [16, 53, 13], [30, 53, 13], [-40, 53, 13],
    [-9.6, 43, 8], [-0.4, 43, 8], [-5, 18, 9], [11.5, 27, 12], [-37, 18, 8]].map(([x, z, l]) => [x, -0.43, z, 0, l]));
  // jendela pabrik
  const nyalaPabrik = new THREE.Sprite(jendelaMenyala("pabrik.webp", 1100, 698));
  nyalaPabrik.center.copy(pabrik.center); nyalaPabrik.scale.copy(pabrik.scale);
  nyalaPabrik.position.set(pabrik.position.x + ARAH_KAMERA[0], pabrik.position.y + ARAH_KAMERA[1], pabrik.position.z + ARAH_KAMERA[2]);
  scene.add(nyalaPabrik); lampuMalam.push(nyalaPabrik);
  // tiang lampu di parkiran dan jalur masuk
  [[-9.5, 32], [-0.5, 32], [25, 27], [25, 39], [-15, 38]].forEach(([x, z]) => {
    const g = kelompok(x, -0.55, z);
    tabung(g, 0.09, 0.14, 4.4, 0x2c3e57, 0, 2.2, 0);
    lampuPadam(menyala(g, new THREE.SphereGeometry(0.28, 10, 8), 0xffe9a8, 0, 4.5, 0));
    const p = new THREE.Sprite(mtPendar); p.scale.set(2.2, 2.2, 1); p.position.set(0, 4.5, 0); g.add(p);
  });
  sebar(geoSorot, mtSorot, [[-9.5, 32, 9], [-0.5, 32, 9], [25, 27, 9], [25, 39, 9], [-15, 38, 9]].map(([x, z, l]) => [x, -0.42, z, 0, l]));
  // lampu kendaraan: sorot depan di aspal dan pendar merah di belakang
  const mtRem = new THREE.SpriteMaterial({ map: adg.kanvas(64, 64, (k) => adg.bulatan(k, 32, 32, 30, "rgba(255,70,60,0.95)", "rgba(255,70,60,0)")),
    transparent: true, depthWrite: false, toneMapped: false, fog: false });
  mtRem.userData.nyala = true; buang.push(mtRem);
  function lampuKendaraan(induk, sorot, rem, panjang, lebar) {      // sorot/rem: posisi [x, y, z]
    const depan = new THREE.Mesh(geoSorot, mtSorot); depan.position.set(...sorot); depan.scale.set(panjang, 1, lebar);
    induk.add(depan); lampuMalam.push(depan);
    rem.forEach((posisi) => {
      const s = new THREE.Sprite(mtRem); s.position.set(...posisi); s.scale.set(0.9, 0.9, 1); induk.add(s); lampuMalam.push(s);
    });
  }
  lalu_lintas.forEach((m) => lampuKendaraan(m.g, [5, 0.08, 0], [[-2.3, 1, -0.65], [-2.3, 1, 0.65]], 6.5, 2.8));
  lampuKendaraan(motor, [0, 0.08, 4], [[0, 1.22, -2]], 2.2, 5);
  // bulan dan bintang: benda di langit (bukan latar), supaya tidak terpotong tanah di kejauhan
  function benda(w, h, gambar) {
    const mt = new THREE.SpriteMaterial({ map: adg.kanvas(w, h, gambar), transparent: true, depthWrite: false, toneMapped: false, fog: false });
    mt.userData.nyala = true; buang.push(mt);
    const sp = new THREE.Sprite(mt); sp.visible = false; scene.add(sp); return sp;
  }
  const bulan = benda(128, 128, (k) => {
    adg.bulatan(k, 64, 64, 62, "rgba(255,244,195,0.45)", "rgba(255,244,195,0)");
    const bulat = (x, y, r, warna) => { k.fillStyle = warna; k.beginPath(); k.arc(x, y, r, 0, Math.PI * 2); k.fill(); };
    bulat(64, 64, 30, "#fff3c4"); bulat(54, 54, 7, "#ecdca2"); bulat(76, 74, 5, "#ecdca2"); bulat(58, 80, 3, "#ecdca2");
  });
  const bintang = benda(512, 768, (k) => {
    k.fillStyle = "#ffffff";
    for (let i = 0; i < 1500; i++) {
      const r = i % 23 === 0 ? 1.8 : i % 5 === 0 ? 1.2 : 0.9;
      k.globalAlpha = acak(0.55, 1);
      k.beginPath(); k.arc(acak(2, 510), acak(2, 766), r, 0, Math.PI * 2); k.fill();
    }
  });
  bintang.renderOrder = -3; bulan.renderOrder = -2;
  const LAPIS = { bintang: 0.05, bulan: 0.1, awan: 0.3 };
  const geserKam = new THREE.Vector3();
  const arahPandang = new THREE.Vector3(), kanan = new THREE.Vector3(), atasLayar = new THREE.Vector3();
  hidup.push(() => {                                                // ikut kamera: posisi di layar tetap
    cam.matrixWorld.extractBasis(kanan, atasLayar, arahPandang);    // sumbu ketiga menunjuk ke belakang kamera
    const K = PERSPEKTIF ? 340 / J : 1;
    const lebar = cam.right / cam.zoom * K, tinggiLayar = cam.top / cam.zoom * K;
    const taruh = (sp, x, y) => sp.position.copy(cam.position).addScaledVector(arahPandang, -340)
      .addScaledVector(kanan, x * lebar).addScaledVector(atasLayar, y * tinggiLayar);
    geserKam.set(adg.kam.x - adg.AWAL.x, adg.kam.y - adg.AWAL.y, adg.kam.z - adg.AWAL.z);
    const gx = geserKam.dot(kanan) / lebar * K, gy = geserKam.dot(atasLayar) / tinggiLayar * K;
    const lapis = (f) => { const z = Math.pow(cam.zoom / adg.AWAL.zoom, f); return { z, x: (x) => (x - gx * f) * z, y: (y) => (y - gy * f) * z }; };
    const L = lapis(LAPIS.awan);
    daftarAwan.forEach((a) => {
      const x = ((a.x - gx * LAPIS.awan + 1.6) % 3.2 + 3.2) % 3.2 - 1.6, u = a.besar * tinggiLayar * L.z;
      taruh(a.s, x * L.z, L.y(a.y)); a.s.scale.set(u, u * a.tipis, 1);
    });
    if (!bulan.visible) return;
    const B = lapis(LAPIS.bulan), N = lapis(LAPIS.bintang);
    taruh(bulan, B.x(0.66), B.y(0.78)); bulan.scale.setScalar(tinggiLayar * 0.24 * B.z);
    taruh(bintang, N.x(0), N.y(0.4)); bintang.scale.set(lebar * 3 * N.z, tinggiLayar * 1.8 * N.z, 1);
  });

  Object.assign(adg, { WAKTU, mtSorot, bulan, bintang });
}
