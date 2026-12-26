import { IMG } from "./aset.js";

export function pasangLingkungan(adg) {
  const { THREE, PERSPEKTIF, scene, buang, PUTIH, blok, mtRumput, UKURAN_POHON, UKURAN_SEMAK } = adg;
  // diTaman: true kalau titik ada di area taman. Arah mengikuti layar: samping (kiri-kanan) dan depan (ke kamera).
  function diTaman(x, z, lebar, depan) {
    const dx = x - 24, dz = z - 75, samping = dx * 0.877 - dz * 0.479, maju = dx * 0.479 + dz * 0.877;
    return Math.abs(samping) < 23 + lebar && maju > -18 && maju < depan;
  }
  const diLayar = (samping, maju) => [24 + samping * 0.877 + maju * 0.479, 75 - samping * 0.479 + maju * 0.877];
  /* ---------- lingkungan sekitar: jalan kampung, rumah, pepohonan, rumput ---------- */
  // Memakai InstancedMesh: ratusan benda tetap ringan di HP. Dipasang setelah lantai diregangkan.
  let benih = 7;
  const undian = (a, b) => { benih = (benih * 16807) % 2147483647; return a + (benih / 2147483647) * (b - a); };
  const boneka = new THREE.Object3D();
  function sebar(geo, mt, daftar, warna) {                         // daftar: [x, y, z, putarY, skala]
    const m = new THREE.InstancedMesh(geo, mt, daftar.length);
    const c = new THREE.Color();
    daftar.forEach(([x, y, z, r, s], i) => {
      boneka.position.set(x, y, z); boneka.rotation.set(0, r, 0); boneka.scale.setScalar(s); boneka.updateMatrix();
      m.setMatrixAt(i, boneka.matrix);
      if (warna) m.setColorAt(i, c.setHex(warna[i]));
    });
    m.frustumCulled = false; scene.add(m); return m;
  }
  // hamparan rumput luas (tekstur rumput.webp yang sama dengan halaman)
  const geoHampar = new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2); buang.push(geoHampar);
  const uvH = geoHampar.attributes.uv, posH = geoHampar.attributes.position;
  for (let i = 0; i < uvH.count; i++) uvH.setXY(i, posH.getX(i) / 9, -posH.getZ(i) / 9);
  const hampar = new THREE.Mesh(geoHampar, mtRumput); hampar.position.set(0, -0.645, 20); hampar.receiveShadow = true; scene.add(hampar);
  // jalan belakang dan dua jalan samping yang menyambung ke jalan utama
  const aspal = (x0, x1, z0, z1) => blok(x0, x1, -0.66, -0.56, z0, z1, 0x4b5563);
  aspal(-300, 300, -36, -28);
  aspal(-65, -58, -28, 43.8);
  /* ---------- pabrik Famili Water (pabrik.webp) di sisi kiri area ---------- */
  blok(-52, -23, -0.58, -0.53, -6, 17, 0xb6bcc6);                   // pelataran pabrik
  const mtPabrik = new THREE.SpriteMaterial({ alphaTest: 0.5, toneMapped: false, fog: false, visible: false });
  const txPabrik = new THREE.TextureLoader().load(new URL("pabrik.webp", IMG).href, () => { mtPabrik.visible = true; });
  txPabrik.colorSpace = THREE.SRGBColorSpace; txPabrik.anisotropy = 8;
  mtPabrik.map = txPabrik; buang.push(txPabrik, mtPabrik);
  const pabrik = new THREE.Sprite(mtPabrik);
  pabrik.center.set(0.5, 0.02); pabrik.scale.set(30, 30 * 698 / 1100, 1);   // ubah angka 30 untuk memperbesar/mengecilkan
  pabrik.position.set(-37, -0.5, 4); scene.add(pabrik);
  aspal(37, 44, -28, 43.8);
  for (let x = -198; x < 200; x += 5) blok(x, x + 2.6, -0.56, -0.54, -32.1, -31.9, PUTIH);
  for (let z = -26; z < 42; z += 5) [-61.5, 40.5].forEach((x) => blok(x - 0.1, x + 0.1, -0.56, -0.54, z, z + 2.6, PUTIH));
  // rumah: [x, z, arah hadap]
  const rumah = [];
  const diJalanSamping = (x) => (x > -72 && x < -51) || (x > 31 && x < 50);
  for (let x = -150; x <= 150; x += 16) {
    if (diJalanSamping(x)) continue;
    const lahanSamping = (x > 46 && x < 92) || (x > -110 && x < -66);   // lahan ruko (kanan) dan perumahan (kiri)
    if (!lahanSamping) rumah.push([x, -20, Math.PI]);
    rumah.push([x + 2, -45, 0], [x - 3, -66, 0]);                 // depan sengaja tanpa rumah
  }
  // kanan: satu deret ruko menghadap jalan. kiri: dua baris rumah dengan gang di tengahnya
  const ruko = [-18, 1, 20, 39].map((z) => [54, z]);
  const perumahan = [...[-16, 3, 22, 41].map((z) => [-73, z]), ...[-7, 13, 33].map((z) => [-96, z])];
  const belakangRuko = [-6, 18, 40].map((z) => [80, z]);
  // gambar bangunan: rumah.webp dan gedung.webp, tiap berkas berisi 6 bangunan. Kotak = [x0, y0, x1, y1] dalam piksel.
  const RUMAH = [[10, 103, 497, 449], [525, 33, 1011, 462], [1056, 98, 1527, 463], [17, 503, 484, 968], [521, 591, 1018, 962], [1057, 534, 1531, 968]];
  const GEDUNG = [[12, 18, 470, 459], [524, 121, 1035, 445], [1064, 41, 1525, 449], [13, 590, 514, 980],   // ruko, minimarket, kafe, klinik
    [588, 476, 997, 993], [1093, 484, 1513, 1005]];                                                        // kantor, apartemen
  const data = [];                                                  // semua bangunan: { x, z }
  // Bangunan/pohon jauh tidak kena kabut, dan kedalamannya dimampatkan supaya selalu di depan
  // awan/bintang/bulan (yang ditaruh 340 unit dari kamera). Urutan jauh-dekat antar benda tetap.
  const padat = (mt) => {
    mt.fog = false;
    mt.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <project_vertex>", PERSPEKTIF
        ? "#include <project_vertex>\n if (gl_Position.w > 305.0) { float d = 305.0 + (gl_Position.w - 305.0) * 0.03; gl_Position.z = (projectionMatrix[3][2] / d - projectionMatrix[2][2]) * gl_Position.w; }"
        : "#include <project_vertex>\n if (gl_Position.z > -0.13) gl_Position.z = -0.13 + (gl_Position.z + 0.13) * 0.03;");
    };
    return mt;
  };
  /* ---------- jendela menyala: lapisan kuning yang dibuat dari kaca biru di gambar aslinya ---------- */
  const lampuMalam = [], bahanNyala = {};                           // benda yang hanya tampil sore/malam
  const ARAH_KAMERA = [0.047, 0.022, 0.086];                        // geser sedikit ke depan supaya tidak berebut dengan gambar asli
  // jauh = true untuk kota latar: kedalamannya TIDAK dimampatkan, supaya lampunya tetap di belakang gedung
  function jendelaMenyala(berkas, w, h, jauh) {
    const kunciNyala = jauh ? berkas + "|jauh" : berkas;
    if (bahanNyala[kunciNyala]) return bahanNyala[kunciNyala];
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const opsi = { map: tx, transparent: true, depthWrite: false, toneMapped: false, fog: false, visible: false };
    const img = new Image();
    img.onload = () => {
      const k = c.getContext("2d", { willReadFrequently: true }); k.drawImage(img, 0, 0, w, h);
      const asal = k.getImageData(0, 0, w, h).data, hasil = k.createImageData(w, h), kaca = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const r = asal[i * 4], g = asal[i * 4 + 1], b = asal[i * 4 + 2];
        kaca[i] = asal[i * 4 + 3] > 200 && b > 150 && g > 95 && g < 225 && r < 150 && b - r > 80 && g - r > 35 && b - g > 30 ? 1 : 0;
      }
      for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        if (!(kaca[i] && kaca[i - 2] && kaca[i + 2] && kaca[i - 2 * w] && kaca[i + 2 * w])) continue;   // buang garis tipis (atap, tepi)
        const petak = Math.floor(x / 46) * 37 + Math.floor(y / 40) * 91;
        if (petak % 10 < 3) continue;                                // sebagian jendela dibiarkan gelap
        hasil.data.set([255, petak % 3 ? 206 : 232, petak % 3 ? 100 : 160, 235], i * 4);
      }
      k.putImageData(hasil, 0, 0); tx.needsUpdate = true; mt.userData.siap = true; mt.visible = true;
    };
    const mt = bahanNyala[kunciNyala] = berkas === "pabrik.webp" ? new THREE.SpriteMaterial({ ...opsi })
      : jauh ? new THREE.MeshBasicMaterial({ ...opsi }) : padat(new THREE.MeshBasicMaterial({ ...opsi }));
    mt.userData.nyala = true; buang.push(tx, mt);
    img.src = new URL(berkas, IMG).href;
    return mt;
  }
  function deret(berkas, kotak, pilihanGambar, posisi, skala, induk = scene) {
    const mt = padat(new THREE.MeshBasicMaterial({ alphaTest: 0.5, toneMapped: false, visible: false }));
    const tx = new THREE.TextureLoader().load(new URL(berkas, IMG).href, () => { mt.visible = true; });
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; mt.map = tx; buang.push(tx, mt);
    pilihanGambar.forEach((nomor, n) => {
      const titikIni = posisi.filter((_, i) => i % pilihanGambar.length === n);
      if (!titikIni.length) return;
      const [x0, y0, x1, y1] = kotak[nomor], l = (x1 - x0) * skala, t = (y1 - y0) * skala;
      const g = new THREE.PlaneGeometry(l, t).translate(0, t / 2, 0), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0)) / 1536, 1 - (y1 - uv.getY(i) * (y1 - y0)) / 1024);
      buang.push(g);
      induk.add(sebar(g, mt, titikIni.map(([x, z]) => [x, -0.55, z, 0.502, 1])));
      const [ax, ay, az] = ARAH_KAMERA;
      const nyala = sebar(g, jendelaMenyala(berkas, 1536, 1024), titikIni.map(([x, z]) => [x + ax, -0.55 + ay, z + az, 0.502, 1]));
      induk.add(nyala); lampuMalam.push(nyala);
    });
    posisi.forEach(([x, z]) => data.push({ x, z }));
  }
  const baris = (z) => rumah.filter((r) => r[1] === z);
  const rumahBiasa = rumah.filter((r) => r[1] !== -20 && r[1] !== -66 && !diTaman(r[0], r[1], 6, 40));
  const toko = baris(-20);
  const menara = [...baris(-66)];
  for (let x = -145; x <= 150; x += 15) if (!diJalanSamping(x)) menara.push([x, -90]);
  deret("rumah.webp", RUMAH, [0, 1, 2, 3, 4, 5], rumahBiasa, 0.022);
  deret("gedung.webp", GEDUNG, [0, 1, 2], toko, 0.022);        // tanpa klinik di belakang kantor
  const lapisBelakang = new THREE.Group(), lapisJauh = new THREE.Group(); scene.add(lapisBelakang, lapisJauh);
  // benda yang berdiri di tanah tidak digeser sendiri (supaya tidak "licin"); kesan jauhnya dari warna yang memudar
  function pudarkan(grup, pudar) {
    grup.traverse((o) => {
      const mt = o.material;
      if (!mt || !mt.map || mt.userData.nyala) return;
      const sebelum = mt.onBeforeCompile;
      mt.onBeforeCompile = (sh, r) => {
        sebelum.call(mt, sh, r);
        sh.uniforms.uKabut = { value: scene.fog.color };
        sh.uniforms.uPudar = { value: pudar };
        sh.fragmentShader = "uniform vec3 uKabut;\nuniform float uPudar;\n" + sh.fragmentShader.replace("#include <opaque_fragment>",
          "#include <opaque_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, uKabut, uPudar);");
      };
      mt.customProgramCacheKey = () => "kt-pudar";
    });
  }
  deret("gedung.webp", GEDUNG, [4, 5], menara.filter((m) => m[1] === -66), 0.034, lapisBelakang);
  deret("gedung.webp", GEDUNG, [5, 4], menara.filter((m) => m[1] === -90), 0.034, lapisJauh);
  deret("gedung.webp", GEDUNG, [0, 1, 2, 3], ruko, 0.019);
  deret("rumah.webp", RUMAH, [0, 1, 2, 3, 4, 5], perumahan, 0.019);
  deret("rumah.webp", RUMAH, [1, 4, 2], belakangRuko, 0.019);

  // pohon dan semak: gambar yang sudah ada, menghadap kamera (sudut putar 0.502)
  const bebas = (x, z, jauh) => {
    if (x > -57 && x < 30 && z > -14 && z < 45) return false;       // area kantor
    if (z > 42) return false;                                       // depan: jalan dan taman, tanpa pohon/semak acak
    if (diTaman(x, z, 0, 20)) return false;                         // taman kota
    if (z > -38 && z < -26) return false;                           // jalan belakang
    // jalan samping, deret ruko, dan perumahan dibiarkan bersih dari taburan pohon/semak
    if (z > -32 && z < 46 && ((x > 30 && x < 92) || (x > -110 && x < -56))) return false;
    return !data.some((d) => {                                      // jangan menutupi muka bangunan
      const dx = x - d.x, dz = z - d.z, samping = dx * 0.877 - dz * 0.479, depanCam = dx * 0.479 + dz * 0.877;
      return Math.abs(samping) < jauh + 1 && depanCam > -4 && depanCam < jauh * 2;
    });
  };
  function taburan(jumlah, jauh) {
    const hasil = [];
    for (let coba = 0; hasil.length < jumlah && coba < jumlah * 6; coba++) {
      const dekat = coba % 3 !== 0;                                 // lebih rapat di sekitar kantor
      const x = undian(dekat ? -100 : -190, dekat ? 95 : 190), z = undian(dekat ? -80 : -190, dekat ? 120 : 220);
      if (bebas(x, z, jauh)) hasil.push([x, z]);
    }
    return hasil;
  }
  function kebun(nama, ukuran, skalaDasar, titik2, kecil, besar, induk = scene) {
    ukuran.forEach(([l, t], n) => {
      const g = new THREE.PlaneGeometry(l * skalaDasar, t * skalaDasar).translate(0, t * skalaDasar / 2, 0);
      const mt = padat(new THREE.MeshBasicMaterial({ alphaTest: 0.5, toneMapped: false, visible: false }));
      const tx = new THREE.TextureLoader().load(new URL(`${nama}${n + 1}.webp`, IMG).href, () => { mt.visible = true; });
      tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; mt.map = tx;
      buang.push(g, tx, mt);
      induk.add(sebar(g, mt, titik2.filter((_, i) => i % ukuran.length === n).map(([x, z]) => [x, -0.62, z, 0.502, undian(kecil, besar)])));
    });
  }
  const pohonAcak = taburan(750, 6.5).filter(([x, z]) => !(z > 44 && z < 110 && x > -90 && x < 70) && !(z > -30 && z < 44 && ((x > 28 && x < 85) || (x > -100 && x < -66))));
  const semakAcak = taburan(650, 4.8);
  const jauhKah = ([, z]) => z < -45 && z > -105, dekatKah = ([, z]) => z >= -45;
  kebun("pohon", UKURAN_POHON, 0.028, pohonAcak.filter(dekatKah), 0.6, 1.05);
  kebun("pohon", UKURAN_POHON, 0.028, pohonAcak.filter(jauhKah), 0.6, 1.05, lapisBelakang);
  kebun("semak", UKURAN_SEMAK, 0.01, semakAcak.filter(dekatKah), 0.7, 1.4);
  kebun("semak", UKURAN_SEMAK, 0.01, semakAcak.filter(jauhKah), 0.7, 1.4, lapisBelakang);
  pudarkan(lapisBelakang, 0.16);
  pudarkan(lapisJauh, 0.32);
  // deretan pohon kecil di tepi jalan utama
  const tepiJalan = [];
  for (let x = -150; x <= 150; x += 11) if (!diJalanSamping(x) && Math.abs(x + 5) > 14) tepiJalan.push([x, 59.8]);
  kebun("semak", UKURAN_SEMAK, 0.01, tepiJalan, 0.8, 1);

  // lahan depan seberang jalan: semak di dekat jalan, pohon lebih jauh supaya gedung tidak tertutup
  const semakDepan = [], pohonDepan = [];
  for (let x = -90; x <= 90; x += 5) {
    [[66, 75], [78, 89]].forEach(([a, b]) => semakDepan.push([x + undian(-2, 2), undian(a, b)]));
    [[95, 110], [115, 136]].forEach(([a, b]) => pohonDepan.push([x + undian(-2, 2), undian(a, b)]));
  }
  kebun("semak", UKURAN_SEMAK, 0.01, semakDepan, 0.8, 1.4);
  kebun("pohon", UKURAN_POHON, 0.028, pohonDepan, 0.6, 0.95);

  // trotoar sisi kanan, pelataran ruko, dan gang perumahan kiri
  blok(44, 46.6, -0.66, -0.52, -28, 43.8, 0xd9dce1);
  blok(46.6, 61, -0.66, -0.58, -28, 43.8, 0xc7ccd4);
  blok(-86.5, -82.5, -0.66, -0.56, -28, 43.8, 0x6b7280);
  // pohon kecil di sela ruko dan sela rumah
  kebun("pohon", UKURAN_POHON, 0.016, [-8.5, 10.5, 29.5].flatMap((z) => [[49, z], [-69, z]]), 0.9, 1.1);

  Object.assign(adg, { undian, sebar, pabrik, RUMAH, GEDUNG, lampuMalam, bahanNyala, ARAH_KAMERA, jendelaMenyala });
}
