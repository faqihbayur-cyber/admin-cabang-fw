export function pasangGedung(adg) {
  const { BIRU, KREM, PUTIH, KAYU, ORANYE, GELAP, kubus, blok, pelat, pagar } = adg;
  // tangga U: jalur 1 pendek (1/4 tinggi) ke belakang, bordes, jalur 2 panjang (3/4 tinggi) ke depan
  function tanggaMiring(y, naik) {
    const MARMER = 0xf6f3ec, EMAS = 0xd4a843, NAVY = 0x0b2a5b;
    const tandai = (m) => { m.userData.tangga = true; return m; };
    const kotak = (...a) => tandai(blok(...a));
    const tengah = y + naik / 4;
    // [x0, x1, tepi pagar, z awal, z akhir, y dasar, tinggi naik, jumlah anak tangga]
    [[-14.55, -13.3, -14.55, -2.2, -5.8, y, naik / 4, 6],
      [-13.1, -11.85, -11.85, -5.8, 5.6, tengah, naik * 3 / 4, 18]].forEach(([x0, x1, tepi, awal, akhir, dasar, tinggiJalur, n]) => {
      const lari = Math.abs(akhir - awal), arah = Math.sign(akhir - awal), h = tinggiJalur / n, l = lari / n;
      for (let i = 0; i < n; i++) {
        const za = awal + arah * i * l, zb = za + arah * l, atas = dasar + (i + 1) * h;
        kotak(x0, x1, atas - 0.22, atas, Math.min(za, zb), Math.max(za, zb), MARMER);
        kotak(x0, x1, atas, atas + 0.04, za - 0.05, za + 0.05, EMAS);
      }
      const panjang = Math.hypot(lari, tinggiJalur), sudut = Math.atan2(tinggiJalur, lari);
      const miring = (lebar, tebal, warna, x, naikY) =>
        (tandai(kubus(lebar, tebal, panjang, warna, x, dasar + tinggiJalur / 2 + naikY, (awal + akhir) / 2)).rotation.x = -arah * sudut);
      miring(x1 - x0, 0.22, NAVY, (x0 + x1) / 2, -0.3);                   // alas bawah rata
      miring(0.05, 0.9, "kaca", tepi, 0.75);
      miring(0.14, 0.12, EMAS, tepi, 1.3);                                // pegangan
      [[awal, dasar], [akhir, dasar + tinggiJalur]].forEach(([z, dy]) =>
        kotak(tepi - 0.07, tepi + 0.07, dy, dy + 1.36, z - 0.07, z + 0.07, EMAS));
    });
    kotak(-14.55, -11.85, tengah - 0.3, tengah, -7.1, -5.8, MARMER);      // bordes
    kotak(-14.55, -11.85, tengah - 0.42, tengah - 0.3, -7.1, -5.8, NAVY);
    kotak(-14.55, -11.85, tengah, tengah + 1.1, -7.08, -7.03, "kaca");
    kotak(-14.6, -11.8, tengah + 1.1, tengah + 1.22, -7.12, -6.98, EMAS);
    [-14.45, -11.95].forEach((x) => kotak(x - 0.09, x + 0.09, y, tengah - 0.42, -7, -6.82, NAVY));
  }
  // empat lantai: [lantai y, tepi depan]; lantai paling atas mundur
  const LANTAI = [[-0.6, 14], [6.4, 8.5], [13.4, 7.2], [20.4, 4]];
  LANTAI.forEach(([y, d], n) => {
    const x1 = 16;
    blok(-18, x1, y, y + 7, -8, -7.2, KREM);                      // dinding belakang
    blok(x1 - 0.7, x1, y, y + 6.3, -7.2, -6.5, KREM);             // sudut tembok kanan
    if (n < 3) {
      const depan = d + 0.3;                                      // pelat atas penuh, tangga sudah di menara
      pelat(-11.7, 16, y + 6.3, y + 7, -8, depan);
      blok(-15, -13.2, y + 6.3, y + 7, -8, depan, PUTIH);              // jalur 1 dan bordes tertutup
      blok(-13.2, -11.7, y + 6.3, y + 7, -8, -1.2, PUTIH);
      blok(-13.2, -11.7, y + 6.3, y + 7, 5.6, depan, PUTIH);
      // penghalang kaca keliling bukaan; sisi depan terbuka untuk keluar tangga
      pagar(-13.2, -13.2, y + 7, -1.2, 5.6);
      pagar(-11.7, -11.7, y + 7, -1.2, 5.6);
      pagar(-13.2, -11.7, y + 7, -1.2, -1.2);
      blok(-15, -11.7, y + 6.15, y + 7.05, depan, depan + 0.2, BIRU);
    }
    if (n > 0) {
      const tepi = n === 1 ? 14 : n === 2 ? 8.5 : 7.4;
      pagar(-15, 16.1, y, tepi, tepi);
      pagar(16.1, 16.1, y, -7.2, -0.7);
      pagar(16.1, 16.1, y, 2.5, tepi);
    }
  });
  /* ---------- fasad depan: kolom, lis lantai, kaca dan identitas gedung ---------- */
  // Kolom struktur putih-biru membuat gedung tampak lebih kokoh dan berlapis.
  const DEPAN = [14, 8.5, 7.2, 4];
  LANTAI.forEach(([y], i) => {
    const z = DEPAN[i];
    // lis balkon biru tebal dan garis putih di atasnya
    blok(-15, 16.15, y + 6.05, y + 6.42, z + 0.12, z + 0.52, BIRU);
    blok(-15, 16.15, y + 6.42, y + 6.58, z + 0.12, z + 0.52, PUTIH);
    if (i > 0) {
      const tepi = [14, 8.5, 7.4][i - 1], lebar = 31.1 / 11;
      for (let n = 0; n < 11; n++) {
        const x = -15 + n * lebar;
        blok(x + 0.14, x + lebar - 0.14, y + 0.12, y + 1.04, tepi - 0.02, tepi + 0.02, "kacaBiru").castShadow = false;
      }
    }
  });
  // atap hanya di belakang
  pelat(-11.7, 16, 27.4, 28.1, -8, 2.5);
  blok(-15, -13.2, 27.4, 28.1, -8, 5.6, PUTIH); blok(-13.2, -11.7, 27.4, 28.1, -8, -1.2, PUTIH);
  pagar(-13.2, -13.2, 28.1, -1.2, 5.6); pagar(-11.7, -11.7, 28.1, -1.2, 5.6); pagar(-13.2, -11.7, 28.1, -1.2, -1.2);
  blok(-15, -9, 27.4, 28.1, 5.6, 7, PUTIH); blok(-11.7, -9, 27.4, 28.1, 2.5, 5.6, PUTIH);
  blok(-18, -15, 27.4, 28.1, -8, -0.7, PUTIH);
  blok(-18, 16, 28.1, 28.8, -8, -7.3, BIRU);
  blok(-9, 16, 28.1, 28.8, 1.8, 2.5, BIRU);
  blok(-18, -17.3, 28.1, 28.8, -7.3, -0.8, BIRU);
  blok(15.3, 16.2, 28.1, 28.8, -7.3, -0.7, BIRU);
  blok(-18.2, -18, 27.25, 28.15, -8, -0.7, BIRU);

  blok(15.3, 16, 20.4, 27.4, -6.5, -3.5, KREM);                   // dinding pojok kanan
  /* ---------- lantai 5: lebih kecil, berdiri di atas atap lantai 4 (atap tetap) ---------- */
  const L5 = 28.1;
  blok(-6, 14, L5, L5 + 6.3, -8, -7.2, KREM);                     // dinding belakang
  blok(-6, -5.3, L5, L5 + 6.3, -7.2, 1.2, KREM);                  // dinding kiri penuh
  blok(-5.3, -5.22, L5, L5 + 4, -2.2, -0.2, KAYU);                // pintu dari atap / tangga
  blok(13.3, 14, L5, L5 + 6.3, -7.2, -3.5, KREM);                 // dinding kanan
  pagar(-5.4, 13.4, L5, 1.6, 1.6);
  pelat(-6.3, 14.3, L5 + 6.3, L5 + 7, -8, 1.8);                   // atap lantai 5
  blok(-6.3, 14.3, L5 + 7, L5 + 7.6, -8, -7.3, BIRU);
  blok(-6.3, 14.3, L5 + 7, L5 + 7.6, 1.1, 1.8, BIRU);
  blok(-6.3, -5.6, L5 + 7, L5 + 7.6, -7.3, 1.1, BIRU);
  blok(13.6, 14.3, L5 + 7, L5 + 7.6, -7.3, 1.1, BIRU);

  // tangga miring tiap lantai (menara tangga lama dibuang)
  [[-0.6, 7], [6.4, 7], [13.4, 7], [20.4, 7.7]].forEach(([y, naik]) => tanggaMiring(y, naik));
  blok(-18, -12, -0.6, -0.5, -7.2, 14.3, PUTIH);
  // pintu masuk: portal batu berlis emas, kanopi berlapis, pintu kaca geser, anak tangga dan karpet
  const EMAS = 0xd4a843, BATU = 0xe9e4da, NAVY = 0x0b2a5b, PERAK = 0xc7d0dc;
  blok(-8.9, -1.1, -0.6, -0.48, 14, 19.4, BATU); blok(-8.4, -1.6, -0.6, -0.54, 19.4, 20.2, PERAK);   // teras dan undakan
  blok(-6.2, -3.8, -0.48, -0.45, 14, 20.2, 0x9f1d2d);                                                 // karpet merah
  [-6.3, -3.8].forEach((x) => blok(x, x + 0.1, -0.45, -0.43, 14, 20.2, EMAS));
  [-8.2, -2.7].forEach((x) => {
    [14.3, 18.4].forEach((z) => {
      blok(x - 0.15, x + 1.05, -0.6, 0.1, z - 0.15, z + 0.85, NAVY);                                   // umpak
      blok(x, x + 0.9, 0.1, 4.6, z, z + 0.7, BATU);                                                    // tiang
      [0.35, 4.25].forEach((y) => blok(x - 0.06, x + 0.96, y, y + 0.14, z - 0.06, z + 0.76, EMAS));
      blok(x - 0.12, x + 1.02, 4.6, 4.9, z - 0.12, z + 0.82, NAVY);
    });
    blok(x + 0.42, x + 0.48, -0.5, 4.4, 15, 18.4, "kaca");                                            // dinding kaca lorong
    blok(x + 0.36, x + 0.54, 2.2, 2.3, 15, 18.4, PERAK);
    blok(x + 0.3, x + 0.6, 2.7, 3.4, 19.1, 19.2, 0xffe9a8); blok(x + 0.25, x + 0.65, 3.4, 3.55, 19.1, 19.25, NAVY);   // lampu dinding
  });
  blok(-9, -1, 4.9, 5.15, 14.3, 19.8, PUTIH); blok(-9.2, -0.8, 5.15, 5.55, 14.3, 20, NAVY);           // kanopi
  blok(-9.25, -0.75, 5.55, 5.65, 14.3, 20.05, EMAS); blok(-8.4, -1.6, 5.65, 5.95, 14.6, 19.3, BIRU);
  [-7, -5.1, -3.2].forEach((x) => blok(x, x + 0.3, 4.84, 4.9, 19.1, 19.4, 0xfff3c4));                 // lampu bawah kanopi
  // daun pintu geser otomatis (tertutup; digerakkan di kurir.js)
  const pintuMasuk = [-1, 1].map((s) => {
    const g = new adg.THREE.Group(); g.position.set(-5 + s * 1.15, -0.6, 18.73); adg.scene.add(g);
    const bagian = (w, h, d, warna, x, y, z = 0) => { adg.kubus(w, h, d, warna, x, y, z, g).castShadow = false; };
    bagian(2.3, 4.4, 0.06, "kaca", 0, 2.32);
    [-1.11, 1.11].forEach((x) => bagian(0.08, 4.4, 0.12, PERAK, x, 2.32));
    [0.19, 4.45].forEach((y) => bagian(2.3, 0.14, 0.12, PERAK, 0, y));
    bagian(0.08, 1.2, 0.1, EMAS, -s * 0.85, 2.3, 0.11);             // gagang dekat tengah
    return { g, s };
  });
  adg.pintuMasuk = pintuMasuk;
  blok(-7.3, -2.7, 3.96, 4.5, 18.62, 18.9, NAVY); blok(-7.3, -2.7, 4.5, 4.9, 18.73, 18.77, "kaca");   // ambang atas
  // lorong: lantai, karpet, dan sekat kaca sebelum ruang kerja
  blok(-12, 16, -0.6, -0.5, 5.2, 14.3, PUTIH);
  // keramik lantai dasar bagian dalam (menutup rumput), garis nat, dan karpet Ruang Santai
  blok(-12, 16, -0.6, -0.5, -7.2, 5.2, 0xeef1f5);
  for (let x = -9.2; x < 16; x += 2.8) blok(x, x + 0.08, -0.5, -0.495, -7.2, 14.3, 0xd5dde6);
  for (let z = -4.4; z < 14; z += 2.8) blok(-12, 16, -0.5, -0.495, z, z + 0.08, 0xd5dde6);
  blok(0.6, 6.3, -0.495, -0.47, -1.9, 2.6, 0xd9f99d);
  blok(-7, 15, -0.5, -0.45, 6.8, 9, 0x8fb8e8);
  blok(-6, -4, -0.48, -0.43, 5, 14, 0x8fb8e8);
  pagar(-1, 5, -0.6, 5.2, 5.2);

  Object.assign(adg, { LANTAI, DEPAN });
}
