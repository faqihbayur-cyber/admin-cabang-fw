import { IMG } from "./aset.js";

export function pasangHalaman(adg) {
  const { THREE, scene, buang, BIRU, PUTIH, ORANYE, KACA, blok, bayang, LOGO, papanLogo } = adg;
  /* ---------- halaman (tahap 7) ---------- */
  blok(-23, 25, -0.7, -0.58, -11, 28, 0x7cc36a);                   // rumput
  blok(-7, -3, -0.58, -0.52, 19, 23, 0xe5e7eb);                    // jalan setapak
  blok(-31, 25, -0.58, -0.54, 22.5, 42, 0x7d8696);                 // parkiran
  for (let x = 3.25; x <= 20; x += 5.5) blok(x, x + 0.15, -0.54, -0.52, 22.8, 27.6, PUTIH);
  // mobil (mobil1-3.webp). Gambar digeser ke arah kamera supaya turun di layar tanpa terpotong tanah.
  // 0.502 = sudut putar kamera (YAW 0.5)
  [[6, 376, 222], [11.5, 364, 226], [17, 374, 239]].forEach(([x, l, t], i) => {
    bayang(x, -0.51, 25.1, 4.5, 6.4);
    const mt = new THREE.SpriteMaterial({ alphaTest: 0.5, toneMapped: false, fog: false, visible: false });
    const tx = new THREE.TextureLoader().load(new URL(`mobil${i + 1}.webp`, IMG).href, () => { mt.visible = true; });
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    mt.map = tx; buang.push(tx, mt);
    const s = new THREE.Sprite(mt), lebar = 6.4, maju = 4.6;
    s.center.set(0.5, 0.02); s.scale.set(lebar, lebar * t / l, 1);
    s.position.set(x + maju * Math.sin(0.502), -0.5, 25.1 + maju * Math.cos(0.502)); scene.add(s);
  });
  // jalan lebar dengan jalur hijau di sampingnya
  blok(-31, -23, -0.7, -0.58, -11, 28, 0x7cc36a);
  /* ---------- area dalam: parkiran, pagar keliling, gerbang, pos satpam; di luarnya jalan umum ---------- */
  blok(-300, 300, -0.9, -0.66, -280, 320, 0x7cc36a);                   // tanah dasar
  // jalur masuk dari gerbang ke lobi
  blok(-8.6, -1.4, -0.54, -0.525, 22.5, 42, 0x969eac);
  for (let z = 24; z < 41; z += 3.5) blok(-5.12, -4.88, -0.525, -0.515, z, z + 1.8, PUTIH);
  // garis parkir baris kedua (mobil) dan parkir motor di kiri
  for (let x = 6; x <= 24; x += 4.5) blok(x, x + 0.15, -0.54, -0.52, 33.5, 40.5, PUTIH);
  blok(6, 24.15, -0.54, -0.52, 40.5, 40.65, PUTIH);
  for (let x = -29; x <= -15; x += 2) blok(x, x + 0.12, -0.54, -0.52, 35.5, 40, PUTIH);
  [].forEach(([x, l, t, n]) => {                                    // baris kedua dikosongkan
    bayang(x, -0.51, 37, 4.5, 6.4);
    const mt = new THREE.SpriteMaterial({ alphaTest: 0.5, toneMapped: false, fog: false, visible: false });
    const tx = new THREE.TextureLoader().load(new URL(`mobil${n}.webp`, IMG).href, () => { mt.visible = true; });
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; mt.map = tx; buang.push(tx, mt);
    const s = new THREE.Sprite(mt); s.center.set(0.5, 0.02); s.scale.set(6.4, 6.4 * t / l, 1);
    s.position.set(x + 4.6 * Math.sin(0.502), -0.5, 37 + 4.6 * Math.cos(0.502)); scene.add(s);
  });
  // pagar keliling: tembok rendah putih, jeruji biru
  function pagarArea(x0, z0, x1, z1) {
    blok(x0 - 0.2, x1 + 0.2, -0.6, 0.15, z0 - 0.2, z1 + 0.2, PUTIH);
    blok(x0 - 0.05, x1 + 0.05, 1.25, 1.4, z0 - 0.05, z1 + 0.05, BIRU);
    const panjang = Math.max(x1 - x0, z1 - z0), n = Math.round(panjang / 0.9);
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
      blok(x - 0.07, x + 0.07, 0.15, 1.6, z - 0.07, z + 0.07, BIRU);
    }
  }
  pagarArea(-54, -11, -54, 43);
  pagarArea(26.6, -11, 26.6, 23);
  pagarArea(26.6, 29, 26.6, 43);                                   // bukaan 23..29: jalan ke mushola
  pagarArea(-54, -11, 26.6, -11);
  pagarArea(-54, 43, -10, 43);
  pagarArea(0, 43, 26.6, 43);
  // pilar gerbang dengan lampu, dan papan nama di sampingnya
  [-9.6, -0.4].forEach((x) => {
    blok(x - 0.6, x + 0.6, -0.6, 3.2, 42.4, 43.6, BIRU);
    blok(x - 0.75, x + 0.75, 3.2, 3.5, 42.25, 43.75, ORANYE);
    blok(x - 0.3, x + 0.3, 3.5, 4.1, 42.7, 43.3, 0xfde68a);
  });
  blok(-19, -12.4, -0.6, 3.6, 43.1, 43.7, BIRU);
  papanLogo(-15.7, 1.7, 43.75, 6, 3.2, LOGO.fw);
  // pos satpam
  blok(1.4, 4.6, -0.6, 2.6, 38.6, 41.4, PUTIH);
  blok(1.8, 4.2, 0.8, 2.1, 41.4, 41.48, KACA);
  blok(1.34, 1.42, 0.8, 2.1, 39.1, 40.9, KACA);
  blok(1, 5, 2.6, 2.95, 38.2, 41.8, BIRU);
  // trotoar, jalan umum dua lajur, trotoar seberang
  blok(-300, 300, -0.66, -0.5, 43.8, 46, 0xd9dce1);
  blok(-8.6, -1.4, -0.5, -0.48, 42, 46, 0x969eac);                  // mulut gerbang
  blok(-300, 300, -0.66, -0.55, 46, 55.5, 0x4b5563);
  for (let x = -199; x < 200; x += 5) blok(x, x + 2.6, -0.55, -0.53, 50.65, 50.85, 0xfde047);
  [46.25, 55.1].forEach((z) => blok(-300, 300, -0.55, -0.53, z, z + 0.15, PUTIH));
  for (let i = 0; i < 6; i++) blok(-13.5 + 0, -10.5, -0.55, -0.53, 46.9 + i * 1.45, 47.6 + i * 1.45, PUTIH);   // zebra cross
  blok(-300, 300, -0.66, -0.5, 55.5, 57.8, 0xd9dce1);
  // rumput (rumput.webp) di atas semua area hijau; dicerminkan saat diulang supaya sambungannya tidak terlihat
  const txRumput = new THREE.TextureLoader().load(new URL("rumput.webp", IMG).href,
    () => { mtRumput.visible = true; });
  txRumput.colorSpace = THREE.SRGBColorSpace; txRumput.anisotropy = 8;
  txRumput.wrapS = txRumput.wrapT = THREE.MirroredRepeatWrapping;
  const mtRumput = new THREE.MeshLambertMaterial({ map: txRumput, color: 0xc4d6bc, visible: false });
  buang.push(txRumput, mtRumput);
  [[-31, 25, -11, 28, -0.575], [-50, 44, 57.8, 66, -0.575]].forEach(([x0, x1, z0, z1, y]) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2); buang.push(g);
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 9, -pos.getZ(i) / 9);
    const m = new THREE.Mesh(g, mtRumput); m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true; scene.add(m);
  });


  // semak depan gedung, lis pembatas, pohon samping

  [[-23, -22.6, -11, 22], [24.6, 25, -11, 22], [-23, 25, -11, -10.6]].forEach(([a, b, c, d]) => blok(a, b, -0.6, 0.4, c, d, PUTIH));

  // totem logo di depan: dudukan batu, bingkai timbul, lampu dan tetes air 3D
  const EMAS = 0xd4a843, NAVY = 0x0b2a5b;
  blok(-18.4, -11, -0.6, 0.1, 18.8, 21.4, 0xbfc5cf); blok(-18, -11.4, 0.1, 0.6, 19.1, 21, NAVY);
  blok(-17.7, -11.7, 0.6, 5, 19.4, 20.2, BIRU);
  [-17.9, -11.8].forEach((x) => { blok(x, x + 0.3, 0.6, 5.2, 19.3, 20.75, NAVY); blok(x + 0.11, x + 0.19, 0.9, 4.9, 20.75, 20.79, 0x9fe3ff); });
  blok(-17.6, -11.8, 0.6, 0.9, 20.2, 20.55, EMAS); blok(-17.6, -11.8, 4.7, 4.9, 20.2, 20.55, EMAS);
  blok(-18.1, -11.3, 5, 5.4, 19.1, 21, NAVY); blok(-18.15, -11.25, 5.4, 5.5, 19.05, 21.05, EMAS);
  papanLogo(-14.7, 2.8, 20.23, 5.4, 3.8, LOGO.fw);
  const airMat = new THREE.MeshPhongMaterial({ color: 0x2b9be8, shininess: 100, specular: 0xffffff });
  const bola = new THREE.SphereGeometry(0.6, 20, 14), ujung = new THREE.ConeGeometry(0.52, 0.9, 20);
  buang.push(airMat, bola, ujung);
  [[bola, 6.1], [ujung, 6.85]].forEach(([geo, y]) => { const m = new THREE.Mesh(geo, airMat); m.position.set(-14.7, y, 20.1); m.castShadow = true; scene.add(m); });
  [-17.4, -16, -13.4, -12].forEach((x) => { blok(x - 0.45, x + 0.45, 0.1, 0.55, 21, 21.4, 0x2f9e57); blok(x - 0.1, x + 0.1, 0.55, 0.72, 21.1, 21.3, 0xfbbf24); });
  Object.assign(adg, { mtRumput });
}
