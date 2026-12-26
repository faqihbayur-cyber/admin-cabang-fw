import { IMG } from "./aset.js";

export function pasangTanaman(adg) {
  const { THREE, scene, buang, bayang, tanaman, LANTAI, DEPAN, papanRuang, tinggi } = adg;
  /* ---------- papan nama ruang: satu papan panjang per lantai, menggantung di bawah lis ---------- */
  // isi: [tulisan, posisi x]; papan membentang dari x0 sampai x1 dan tiap nama berada di atas ruangannya
  const papanNama = [];                                             // posisi papan, dipakai lampu kelip
  function papanDivisi(isi, x0, x1, y, z) {
    papanNama.push({ x0, x1, y, z });
    const T = 1.2, px = 128 / T, L = x1 - x0;                       // T = tinggi papan
    const c = document.createElement("canvas"), k = c.getContext("2d", { willReadFrequently: true });
    c.width = Math.round(L * px); c.height = 128;
    k.fillStyle = "#ffffff"; k.fillRect(0, 0, c.width, 128);
    k.fillStyle = "#0b3a7e"; k.fillRect(7, 7, c.width - 14, 114);
    k.fillStyle = "#ffffff"; k.font = "800 94px sans-serif"; k.textAlign = "center"; k.textBaseline = "middle";
    isi.forEach(([teks, x], i) => {
      k.fillText(teks, (x - x0) * px, 70, 7.4 * px);
      if (i) k.fillRect(((x + isi[i - 1][1]) / 2 - x0) * px - 3, 30, 6, 68);   // garis pemisah
    });
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const g = new THREE.PlaneGeometry(L, T), mt = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, fog: false });
    buang.push(g, tx, mt);
    const m = new THREE.Mesh(g, mt); m.position.set((x0 + x1) / 2, y, z); scene.add(m);
  }
  [...new Set(papanRuang.map((r) => r.y))].forEach((y) => {
    const ruang = papanRuang.filter((r) => r.y === y && r.nama !== "Resepsionis");   // resepsionis punya papan sendiri
    const n = LANTAI.findIndex(([ly]) => ly === y);                 // n < 0 = lantai 5
    papanDivisi(ruang.map((r) => [r.nama, r.x]), ruang[0].x - 3.8, ruang[ruang.length - 1].x + 3.8,
      tinggi(y) + (n < 0 ? 7.75 : 7.5), (n < 0 ? 1.8 : DEPAN[n]) + 0.55);
  });

  /* ---------- jendela (jendela.png) di dinding belakang, di sebelah ikon; dipasang setelah lantai diregangkan ---------- */
  const texJendela = new THREE.TextureLoader().load(new URL("jendela.png", IMG).href,
    () => { mtJendela.visible = true; });
  texJendela.colorSpace = THREE.SRGBColorSpace; texJendela.anisotropy = 8;
  const geoJendela = new THREE.PlaneGeometry(3.6, 3.6 * 327 / 768);
  const mtJendela = new THREE.MeshBasicMaterial({ map: texJendela, transparent: true, toneMapped: false, fog: false, visible: false });
  buang.push(texJendela, geoJendela, mtJendela);
  papanRuang.forEach(({ nama, x, y }) => {
    if (nama === "Cafe" || nama === "Resepsionis") return;
    const m = new THREE.Mesh(geoJendela, mtJendela); m.position.set(x - 1.1, tinggi(y) + 3.1, -7.04); scene.add(m);
  });

  /* ---------- tanaman (tanaman1-5.webp): selalu menghadap kamera, alas pot menempel di lantai ---------- */
  const bahanTanaman = [1, 2, 3, 4, 5].map((n) => {
    const mt = new THREE.SpriteMaterial({ alphaTest: 0.5, toneMapped: false, fog: false, visible: false });
    const tx = new THREE.TextureLoader().load(new URL(`tanaman${n}.webp`, IMG).href, () => {
      mt.visible = true;
    });
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    mt.map = tx; buang.push(tx, mt);
    return mt;
  });
  // [lebar, tinggi] piksel tiap gambar, supaya perbandingan ukuran antar tanaman tetap asli
  const UKURAN = [[228, 312], [129, 341], [210, 322], [195, 254], [118, 301]];
  tanaman.forEach(({ x, y, z }, i) => {
    const n = i % 5, [l, t] = UKURAN[n], skala = 3.1 / Math.max(...UKURAN.map((u) => u[1]));
    const s = new THREE.Sprite(bahanTanaman[n]);
    s.center.set(0.5, 0); s.scale.set(l * skala, t * skala, 1);
    s.position.set(x - 0.2, tinggi(y) + 0.04, z); scene.add(s);
  });

  /* ---------- pohon taman (pohon1-5.webp): selalu menghadap kamera ---------- */
  const UKURAN_POHON = [[305, 391], [221, 326], [240, 336], [146, 396], [167, 190]];
  const bahanPohon = UKURAN_POHON.map((_, i) => {
    const mt = new THREE.SpriteMaterial({ alphaTest: 0.5, toneMapped: false, fog: false, visible: false });
    const tx = new THREE.TextureLoader().load(new URL(`pohon${i + 1}.webp`, IMG).href, () => { mt.visible = true; });
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    mt.map = tx; buang.push(tx, mt);
    return mt;
  });
  // [x, z, nomor gambar 1-5, besar]
  [
    // hutan kecil sebelah kiri
    [-29.5, -9, 4, 1], [-25.5, -8, 2, 0.9], [-28, -4, 1, 1], [-24.5, -2, 3, 0.75], [-29.5, 1, 3, 0.95],
    [-25.5, 3, 1, 0.85], [-28.5, 6.5, 4, 0.9], [-24.5, 8, 2, 0.75], [-29, 11, 1, 1], [-25, 13, 4, 0.7],
    [-28, 15.5, 2, 0.85], [-24, 17, 5, 0.95], [-29.5, 19.5, 3, 0.75], [-26, 20.5, 5, 0.8],
    // dekat lift kiri dan sudut belakang
    [-22, -8, 2, 0.8], [-22, 1, 5, 0.8], [-22, 10, 5, 0.9], [-22, 15, 2, 0.55],
    // sebelah kanan
    [23.5, -9, 4, 0.9], [23.5, -4.5, 1, 0.7], [23.5, 0, 3, 0.65], [23.5, 5, 2, 0.65], [23.5, 10, 5, 0.85],
    [23.5, 15, 3, 0.55], [23.5, 20, 2, 0.5],
    // depan kiri saja; di depan parkiran dibiarkan kosong supaya mobil kelihatan
    [-21, 20.5, 5, 0.7]
  ].filter(([x]) => x > -22).forEach(([x, z, n, besar]) => {         // sisi kiri sekarang lahan pabrik
    const [l, t] = UKURAN_POHON[n - 1], skala = 0.028 * besar;
    const s = new THREE.Sprite(bahanPohon[n - 1]);
    s.center.set(0.5, 0.01); s.scale.set(l * skala, t * skala, 1);
    s.position.set(x, -0.55, z); scene.add(s);
    bayang(x, -0.49, z, l * skala * 0.8, l * skala * 0.6);
  });

  /* ---------- semak taman (semak1-5.webp): 1 bulat, 2 kecil, 3 pagar, 4 gerombol, 5 berbunga ---------- */
  const UKURAN_SEMAK = [[202, 157], [143, 132], [289, 108], [202, 146], [150, 114]];
  const bahanSemak = UKURAN_SEMAK.map((_, i) => {
    const mt = new THREE.SpriteMaterial({ alphaTest: 0.5, toneMapped: false, fog: false, visible: false });
    const tx = new THREE.TextureLoader().load(new URL(`semak${i + 1}.webp`, IMG).href, () => { mt.visible = true; });
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    mt.map = tx; buang.push(tx, mt);
    return mt;
  });
  // [x, z, nomor gambar 1-5, besar]
  const semak = [];
  // barisan depan gedung
  [1, 5, 2, 1, 5, 4, 2, 5, 1, 2, 5].forEach((n, i) => semak.push([0.2 + i * 1.5, 15.6, n, 0.85]));
  [2, 5, 1, 2, 5, 4].forEach((n, i) => semak.push([-18 + i * 1.6, 15.6, n, 0.85]));
  // seberang jalan
  for (let i = 0; i < 20; i++) semak.push([-30 + i * 2.7, 59.4, [2, 5][i % 2], 0.6]);       // kecil saja
  // sela-sela pohon kiri dan kanan
  semak.push(
    [-27.5, -6, 4, 1.1], [-23.5, -5, 5, 1], [-26.5, 0, 1, 1], [-24, 5.5, 4, 1], [-27, 9, 5, 1.1],
    [-24.5, 11, 2, 1], [-27, 14, 1, 1.1], [-23.5, 20.5, 5, 0.9], [-19.5, 18, 4, 0.8],
    [23.5, -7, 1, 0.8], [23.5, -2, 5, 0.9], [23.5, 2.5, 2, 1], [23.5, 7.5, 4, 0.8], [23.5, 12.5, 5, 1],
    [23.5, 17.5, 1, 0.8]
  );
  semak.filter(([x, z]) => x > -22 || z > 30).forEach(([x, z, n, besar]) => {
    const [l, t] = UKURAN_SEMAK[n - 1], skala = 0.01 * besar;
    const s = new THREE.Sprite(bahanSemak[n - 1]);
    s.center.set(0.5, 0.04); s.scale.set(l * skala, t * skala, 1);
    s.position.set(x, -0.52, z); scene.add(s);
    bayang(x, -0.49, z, l * skala, l * skala * 0.6);
  });

  /* ---------- taman teras lantai 2: bak tanaman, rumput, dan semak di tepi depan ---------- */
  const taruhSemak = (x, y, z, n, besar) => {
    const [l, t] = UKURAN_SEMAK[n - 1], skala = 0.01 * besar, s = new THREE.Sprite(bahanSemak[n - 1]);
    s.center.set(0.5, 0.04); s.scale.set(l * skala, t * skala, 1); s.position.set(x, y, z); scene.add(s);
  };
  const lt2 = tinggi(6.4);
  [-8.5, -2.5, 3.5, 9.5].forEach((x) => {
    adg.blok(x, x + 5, lt2, lt2 + 0.45, 12.6, 13.7, 0x0b2a5b); adg.blok(x + 0.1, x + 4.9, lt2 + 0.45, lt2 + 0.6, 12.7, 13.6, 0x3f9b4f);
    [1, 5, 2, 5].forEach((n, i) => taruhSemak(x + 0.7 + i * 1.2, lt2 + 0.55, 13.2, n, 0.8));
  });
  /* ---------- belakang lift kanan (atas): pagar kaca dan tanaman ---------- */
  const atap = tinggi(28.1);
  adg.pagar(19.25, 19.25, atap, -7.1, -0.8); adg.pagar(16.2, 19.25, atap, -7.1, -7.1);
  [[17, -6, 1], [18.3, -6.2, 5], [18.3, -4.2, 4], [18.3, -2.2, 5], [17, -3.2, 2]].forEach(([x, z, n]) => {
    adg.blok(x - 0.55, x + 0.55, atap, atap + 0.4, z - 0.45, z + 0.45, 0x0b2a5b); taruhSemak(x, atap + 0.35, z, n, 0.9);
  });
  /* ---------- lampu sorot segitiga yang menyinari muka semua papan logo ---------- */
  const cs = document.createElement("canvas"); cs.width = 4; cs.height = 128;
  const gs = cs.getContext("2d"), pudar = gs.createLinearGradient(0, 0, 0, 128);
  pudar.addColorStop(0, "#ffffff"); pudar.addColorStop(1, "#000000"); gs.fillStyle = pudar; gs.fillRect(0, 0, 4, 128);
  const txSorot = new THREE.CanvasTexture(cs);
  const mtSorot = new THREE.MeshBasicMaterial({ map: txSorot, color: 0xffe7a3, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  buang.push(txSorot, mtSorot);
  const atas = new THREE.Vector3(0, 1, 0);
  const grupSorot = new THREE.Group(); scene.add(grupSorot); adg.grupSorot = grupSorot;   // dimatikan siang hari
  const sorot = (lampu, sasaran) => {
    const asal = new THREE.Vector3(...lampu), arah = new THREE.Vector3(...sasaran).sub(asal), panjang = arah.length();
    const g = new THREE.ConeGeometry(1.5, panjang, 24, 1, true); g.rotateX(Math.PI); g.translate(0, panjang / 2, 0); buang.push(g);
    const m = new THREE.Mesh(g, mtSorot); m.position.copy(asal); m.quaternion.setFromUnitVectors(atas, arah.normalize()); grupSorot.add(m);
    const [x, y, z] = lampu; adg.blok(x - 0.25, x + 0.25, y - 0.3, y, z - 0.2, z + 0.25, 0x111827);   // rumah lampu
  };
  [-1, 1].forEach((s) => {
    sorot([-14.7 + s * 2.2, 0.2, 23], [-14.7 + s * 1.2, 3.2, 20.3]);        // totem pintu
    sorot([-15.7 + s * 2.4, -0.2, 46.4], [-15.7 + s * 1.3, 2, 43.8]);       // papan tepi jalan
    sorot([4 + s * 2.8, 45.9, 0.8], [4 + s * 1.6, 48.6, -1.6]);             // papan puncak
  });
  /* ---------- pagar kaca sisi kiri tiap lantai dan keliling teras paling atas ---------- */
  [[6.4, 14], [13.4, 8.5], [20.4, 7.4], [28.1, 7]].forEach(([y, depan]) => {
    const dasar = tinggi(y);
    adg.pagar(-14.9, -14.9, dasar, -7.9, 2.5); adg.pagar(-14.9, -14.9, dasar, 4.6, depan);   // celah untuk ke lift
  });
  adg.pagar(-14.9, -9, atap, 7, 7); adg.pagar(-9, -9, atap, 2.5, 7); adg.pagar(-9, -5.4, atap, 2.5, 2.5);
  adg.pagar(-14.9, -6, atap, -7.9, -7.9);

  Object.assign(adg, { papanNama, UKURAN_POHON, UKURAN_SEMAK });
}
