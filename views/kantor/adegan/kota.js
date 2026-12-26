import { IMG } from "./aset.js";

export function pasangKota(adg) {
  const { THREE, PERSPEKTIF, J, renderer, scene, cam, buang, bahan, PUTIH, GELAP, kubus, blok, bayang, chibi, hidup, acak, liftKiri, liftKanan, dekati, UKURAN_POHON, undian, sebar, RUMAH, GEDUNG, lampuMalam, jendelaMenyala } = adg;
  /* ---------- kota di kejauhan: 5 lapis parallax, makin jauh makin kecil, pudar, dan pelan saat di-zoom ---------- */
  // Tiap lapis menempel pada kamera. Jaraknya 318-324 dari kamera: di belakang semua benda dekat,
  // tapi di depan tanah yang jauh. Satuan isi lapis = satuan layar pada tampilan awal (tinggi setengah layar 32.6).
  const ACUAN = 32.6;
  const loaderJauh = new THREE.TextureLoader(), bahanMenunggu = new Map();
  const muatJauh = (berkas) => {
    const tx = loaderJauh.load(new URL(berkas, IMG).href, () => { tx.userData.siap = true; bahanMenunggu.get(tx).forEach((mt) => { mt.visible = true; }); });
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; buang.push(tx); bahanMenunggu.set(tx, []);
    return tx;
  };
  function bahanJauh(tx, pudar) {
    const mt = new THREE.MeshBasicMaterial({ map: tx, alphaTest: 0.5, toneMapped: false, fog: false, visible: !!tx.userData.siap });
    mt.onBeforeCompile = (sh) => {
      sh.uniforms.uKabut = { value: scene.fog.color };             // warna langit, ikut waktu
      sh.uniforms.uPudar = { value: pudar };
      sh.fragmentShader = "uniform vec3 uKabut;\nuniform float uPudar;\n" + sh.fragmentShader.replace("#include <opaque_fragment>",
        "#include <opaque_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, uKabut, uPudar);");
    };
    bahanMenunggu.get(tx).push(mt); buang.push(mt);
    return mt;
  }
  const txRumahJauh = muatJauh("rumah.webp"), txGedungJauh = muatJauh("gedung.webp");
  const jenisJauh = [
    ...RUMAH.map((k) => ({ grup: "rumah", tx: txRumahJauh, k, skala: 0.011 })),
    ...GEDUNG.map((k) => ({ grup: "gedung", tx: txGedungJauh, k, skala: 0.014 })),
    ...UKURAN_POHON.map(([l, t], i) => ({ grup: "pohon", tx: muatJauh(`pohon${i + 1}.webp`), l, t, skala: 0.01 }))
  ];
  const kelompokJenis = (grup) => jenisJauh.map((j, i) => (j.grup === grup ? i : -1)).filter((i) => i >= 0);
  const PILIHAN_JAUH = ["pohon", "rumah", "gedung"].map(kelompokJenis);
  const pilihJenis = () => {                                        // banyak pohon dan rumah, sesekali gedung
    const u = undian(0, 1), calon = PILIHAN_JAUH[u < 0.45 ? 0 : u < 0.8 ? 1 : 2];
    return calon[Math.floor(undian(0, calon.length - 0.001))];
  };
  // dari yang paling jauh ke paling dekat: [tinggi garis tanah, kecepatan zoom/geser, ukuran, pudar]
  const LAPIS_KOTA = [[0.43, 0.08, 0.36, 0.66], [0.34, 0.15, 0.47, 0.52], [0.25, 0.25, 0.6, 0.38], [0.16, 0.38, 0.76, 0.24], [0.07, 0.52, 0.95, 0.1]];
  const lapisKota = LAPIS_KOTA.map(([garis, f, ukuran, pudar], n) => {
    const g = new THREE.Group(); scene.add(g);
    const bukit = (x) => Math.sin(x * 0.065 + n * 2.1) * 1.1 + Math.sin(x * 0.17 + n) * 0.5;
    // tanah berbukit di bawah barisan bangunan
    const bentuk = new THREE.Shape(); bentuk.moveTo(-110, -45);
    for (let x = -110; x <= 110; x += 3) bentuk.lineTo(x, bukit(x));
    bentuk.lineTo(110, -45);
    const geoTanah = new THREE.ShapeGeometry(bentuk), mtTanah = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    buang.push(geoTanah, mtTanah);
    const tanah = new THREE.Mesh(geoTanah, mtTanah); tanah.position.z = -0.4; g.add(tanah);
    const isi = jenisJauh.map(() => []);
    for (let x = -100; x < 100; x += undian(1.8, 3.6) * ukuran) {
      isi[pilihJenis()].push([x, bukit(x) - 0.3, undian(0, 0.3), 0, ukuran * undian(0.75, 1.2)]);
      if (undian(0, 1) < 0.6) {                                     // pohon kecil di sela bangunan, sedikit di depan
        const sx = x + undian(-1.5, 1.5);
        isi[PILIHAN_JAUH[0][Math.floor(undian(0, 4.999))]].push([sx, bukit(sx) - 0.7, 0.45, 0, ukuran * undian(0.45, 0.7)]);
      }
    }
    jenisJauh.forEach((j, i) => {
      if (!isi[i].length) return;
      let geo;
      if (j.k) {
        const [x0, y0, x1, y1] = j.k, t = (y1 - y0) * j.skala;
        geo = new THREE.PlaneGeometry((x1 - x0) * j.skala, t).translate(0, t / 2, 0);
        const uv = geo.attributes.uv;
        for (let q = 0; q < uv.count; q++) uv.setXY(q, (x0 + uv.getX(q) * (x1 - x0)) / 1536, 1 - (y1 - uv.getY(q) * (y1 - y0)) / 1024);
      } else geo = new THREE.PlaneGeometry(j.l * j.skala, j.t * j.skala).translate(0, j.t * j.skala / 2, 0);
      buang.push(geo);
      g.add(sebar(geo, bahanJauh(j.tx, pudar), isi[i]));
      if (j.k && n > 1) {                                           // jendela menyala sore/malam
        const nyala = sebar(geo, jendelaMenyala(j.grup + ".webp", 1536, 1024, true), isi[i].map(([x, y, z, r, sk]) => [x, y, z + 0.05, r, sk]));
        g.add(nyala); lampuMalam.push(nyala);
      }
    });
    return { g, garis, f, pudar, mtTanah, jarak: 324 - n * 1.5 };
  });
  const sumbuX = new THREE.Vector3(), sumbuY = new THREE.Vector3(), sumbuZ = new THREE.Vector3(), geserKota = new THREE.Vector3();
  hidup.push(() => {
    cam.matrixWorld.extractBasis(sumbuX, sumbuY, sumbuZ);
    const tinggiLayar = cam.top / cam.zoom;
    geserKota.set(adg.kam.x - adg.AWAL.x, adg.kam.y - adg.AWAL.y, adg.kam.z - adg.AWAL.z);
    const gx = geserKota.dot(sumbuX), gy = geserKota.dot(sumbuY);
    lapisKota.forEach((l) => {
      const z = Math.pow(cam.zoom / adg.AWAL.zoom, l.f);                // lapis jauh membesar lebih pelan
      const jauh = PERSPEKTIF ? l.jarak / J : 1;                   // kompensasi ukuran di kamera perspektif
      const skala = tinggiLayar / ACUAN * z * jauh;
      l.g.quaternion.copy(cam.quaternion); l.g.scale.set(skala, skala, 1);
      l.g.position.copy(cam.position).addScaledVector(sumbuZ, -l.jarak)
        .addScaledVector(sumbuX, -gx * l.f * jauh)                 // kecepatan geser selalu f kali tanah
        .addScaledVector(sumbuY, (l.garis * tinggiLayar * z - gy * l.f) * jauh);
      l.mtTanah.color.setHex(0x3f7a45).multiply(adg.tintGambar).lerp(scene.fog.color, l.pudar);
    });
  });

  /* ---------- taman kota di seberang jalan (taman.webp), air mancur bergerak ---------- */
  const ADA_TAMAN = false;                                          // false = lahan hijau polos
  if (ADA_TAMAN) {
  const mtTaman = new THREE.MeshBasicMaterial({ alphaTest: 0.5, toneMapped: false, visible: false });
  const txTaman = new THREE.TextureLoader().load(new URL("taman.webp", IMG).href, () => { mtTaman.visible = true; });
  txTaman.colorSpace = THREE.SRGBColorSpace; txTaman.anisotropy = 8; mtTaman.map = txTaman; buang.push(txTaman, mtTaman);
  // pelataran batu di sekitar air mancur dan jalan setapak ke trotoar
  const geoPlaza = new THREE.CircleGeometry(10.5, 40).rotateX(-Math.PI / 2); buang.push(geoPlaza);
  const plaza = new THREE.Mesh(geoPlaza, bahan(0xc2b59c)); plaza.position.set(30, -0.53, 84); plaza.receiveShadow = true; scene.add(plaza);
  // alun-alun berpaving penuh, ada jarak rumput dari jalan raya
  blok(8, 52, -0.66, -0.54, 72, 96, 0xd8cdb8);
  blok(28.4, 31.6, -0.66, -0.545, 57.8, 72, 0xd8cdb8);            // jalan masuk dari trotoar
  [[7.2, 52.8, 71.2, 72], [7.2, 52.8, 96, 96.8], [7.2, 8, 72, 96], [52, 52.8, 72, 96]]
    .forEach(([a, b, c, d]) => blok(a, b, -0.66, -0.42, c, d, PUTIH));
  const BENDA_TAMAN = {                                            // kotak gambar [x0, y0, x1, y1] dan skala dunia per piksel
    mancur: [[56, 159, 497, 477], 0.03], gazebo: [[536, 39, 1003, 477], 0.022], bangku: [[1102, 84, 1480, 466], 0.015],
    bunga: [[33, 633, 504, 893], 0.013], mainan: [[525, 561, 1055, 929], 0.022], gerobak: [[1161, 555, 1470, 904], 0.019]
  };
  // [benda, geser x (sejajar jalan), geser z (ke depan)] dari air mancur: kiri dan kanan seimbang
  [["mancur", 0, 0], ["gazebo", -14, -4], ["mainan", 14, -4], ["bangku", -10, 7], ["bangku", 10, 7]].forEach(([nama, dx, dz]) => {
    const [[x0, y0, x1, y1], skala] = BENDA_TAMAN[nama], l = (x1 - x0) * skala, t = (y1 - y0) * skala;
    const g = new THREE.PlaneGeometry(l, t).translate(0, t / 2, 0), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0)) / 1536, 1 - (y1 - uv.getY(i) * (y1 - y0)) / 1024);
    const x = 30 + dx, z = 84 + dz;
    buang.push(g);
    const m = new THREE.Mesh(g, mtTaman); m.position.set(x, -0.51, z); m.rotation.y = 0.502; scene.add(m);
    bayang(x, -0.515, z, l, l * 0.5);
  });
  // air mancur: butiran air menyembur dari puncak dan jatuh bertingkat
  const cvTetes = adg.kanvas(32, 32, (k) => adg.bulatan(k, 16, 16, 15, "rgba(255,255,255,1)", "rgba(190,235,255,0)"));
  // [jumlah, lebar asal, tinggi asal, laju naik, sebar samping, tinggi jatuh]
  const PANCURAN = [[110, 0, 8.8, 5.2, 1.5, 6.8], [70, 3.3, 6.7, 1.4, 0.9, 4.1], [50, 1.1, 8.7, 1, 1.2, 6.8]];
  const butir = [];
  PANCURAN.forEach(([jumlah, asal, y, naik, sebarX, jatuh]) => {
    for (let i = 0; i < jumlah; i++) {
      const vy = naik * acak(0.75, 1), g = 11;
      butir.push({ x0: asal ? (i % 2 ? 1 : -1) * asal + acak(-0.15, 0.15) : acak(-0.1, 0.1), y0: y,
        vx: (asal ? (i % 2 ? 1 : -1) * acak(0.2, 1) : acak(-1, 1)) * sebarX, vy, lama: (vy + Math.sqrt(vy * vy + 2 * g * (y - jatuh))) / g, fase: acak(0, 1) });
    }
  });
  const geoAir = new THREE.BufferGeometry();
  geoAir.setAttribute("position", new THREE.BufferAttribute(new Float32Array(butir.length * 3), 3));
  const mtAir = new THREE.PointsMaterial({ map: cvTetes, color: 0xe8f8ff, transparent: true, depthWrite: false, toneMapped: false });
  buang.push(geoAir, mtAir);
  const air = new THREE.Points(geoAir, mtAir); air.position.set(30, -0.51, 84); air.rotation.y = 0.502; air.frustumCulled = false; scene.add(air);
  hidup.push((t) => {
    const p = geoAir.attributes.position;
    butir.forEach((b, i) => {
      const u = ((t / b.lama + b.fase) % 1) * b.lama;
      p.setXYZ(i, b.x0 + b.vx * u, b.y0 + b.vy * u - 5.5 * u * u, 0.5);
    });
    p.needsUpdate = true;
    mtAir.size = 0.4 * renderer.domElement.height / (cam.top - cam.bottom) * cam.zoom;   // ukuran ikut zoom
  });
  // warga santai berkeliling air mancur
  [[0xef4444, 0], [0x22c55e, 2.1], [0xf59e0b, 4.2]].forEach(([baju, awal], i) => {
    const orangTaman = chibi(30, -0.52, 84, { baju, rambut: 0x2b1a12 }), g = orangTaman.g;
    g.scale.setScalar(0.75);
    orangTaman.tangan.forEach((a) => { a.rotation.x = 1.4; });
    const kakiW = [-0.25, 0.25].map((x) => kubus(0.3, 0.66, 0.35, GELAP, x, 0.33, 0, g));
    kakiW.forEach((k) => { k.userData.gerak = true; });              // kaki melangkah: jangan digabung
    hidup.push((t) => {
      const arah = i % 2 ? -1 : 1, a = awal + arah * t * 0.16, r = 8.8;
      g.position.set(30 + Math.cos(a) * r, -0.53, 84 + Math.sin(a) * r);
      g.rotation.y = Math.atan2(-Math.sin(a) * arah, Math.cos(a) * arah);
      kakiW.forEach((k, n) => { k.position.z = Math.sin(t * 6 + n * Math.PI + i) * 0.22; });
    });
  });

  }   // akhir taman

  /* ---------- pintu lift ---------- */
  hidup.push((t, dt) => [liftKiri, liftKanan].forEach((l) => {
    l.buka = dekati(l.buka, l.tuju, 1.8 * dt);
    const lebar = 1 - 0.85 * l.buka;
    l.pintu.forEach((p, i) => { p.scale.z = lebar; p.position.z = (i ? 1 : -1) * (1.2 - 0.6 * lebar); });
  }));
}
