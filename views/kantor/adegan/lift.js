export function pasangLift(adg) {
  const { THREE, scene, BIRU, PUTIH, ORANYE, GELAP, kubus, blok, pagar, orang } = adg;
  /* ---------- lift kaca kiri dan kanan, menyatu dengan badan gedung ---------- */
  const Y = [-0.6, 8.4, 17.4, 26.4, 36.1];                         // tinggi lantai
  const KOR = [6, 6, 5.5, 3, 0.9];                                 // z lorong tiap lantai
  const LZ = 0.9;
  function buatLift(x0, depan) {                                          // x0..x0+3 = poros
    const x1 = x0 + 3, cx = x0 + 1.5;
    blok(x0, x1, -0.6, -0.4, -0.7, 2.5, BIRU);
    [x0, x1 - 0.4].forEach((x) => [-0.7, 2.2].forEach((z) => blok(x, x + 0.4, -0.6, 40.4, z, z + 0.35, BIRU)));
    if (depan) Y.forEach((y, k) => { blok(x0 + 0.4, x1 - 0.4, y + 4, k < 4 ? Y[k + 1] - 0.75 : 40.4, 2.4, 2.45, "kacaLift").castShadow = false; });
    else blok(x0 + 0.2, x1 - 0.2, -0.6, 40.4, 2.4, 2.45, "kacaLift").castShadow = false;
    if (!depan) for (let y = 2.4; y < 40; y += 3) blok(x0 + 0.2, x1 - 0.2, y, y + 0.12, 2.43, 2.5, PUTIH);   // rangka kaca
    const sisi = x0 < 0 ? x0 + 0.05 : x1 - 0.1;                    // kaca sisi luar
    blok(sisi, sisi + 0.05, -0.6, 40.4, -0.5, 2.3, "kacaLift").castShadow = false;
    blok(x0 - 0.2, x1 + 0.2, 40.4, 41, -0.9, 2.7, BIRU);
    Y.forEach((y, k) => {
      blok(x0 - 0.05, x1 + 0.05, y - 0.25, depan ? y : y + 0.35, 2.4, 2.65, PUTIH);    // panel lantai
      if (k) blok(x0, x1, y - 0.75, y - 0.25, 2.45, 2.75, BIRU);       // lis lantai menyambung ke gedung
      if (k && depan) {                                              // teras di depan pintu lift
        blok(x0, x1, y - 0.5, y - 0.01, 2.65, 4.5, PUTIH);
        blok(x0, x1, y - 0.6, y + 0.04, 4.5, 4.7, BIRU);
        pagar(x0 + 0.1, x1 - 0.1, y, 4.45, 4.45);
        pagar(x0 + 0.1, x0 + 0.1, y, 2.7, 4.4);
      }
    });
    // rumah mesin di puncak, senada dengan atap lantai 5
    blok(x0, x1, 41, 43.4, -0.7, 2.5, PUTIH);
    blok(x0 + 0.5, x1 - 0.5, 41.6, 42.8, 2.5, 2.58, adg.KACA);
    blok(x0 - 0.35, x1 + 0.35, 43.4, 44.1, -1.05, 2.85, BIRU);
    blok(x0 - 0.15, x1 + 0.15, 44.1, 44.3, -0.85, 2.65, PUTIH);
    const kabin = new THREE.Group(); kabin.position.set(cx, Y[0], LZ); scene.add(kabin);
    kubus(2.5, 0.2, 2.6, ORANYE, 0, -0.1, 0, kabin); kubus(2.5, 0.25, 2.6, ORANYE, 0, 3.7, 0, kabin);
    kubus(2.3, 3.6, 0.1, PUTIH, 0, 1.8, -1.25, kabin);
    [-1.18, 1.18].forEach((x) => kubus(0.12, 3.6, 0.12, ORANYE, x, 1.8, 1.22, kabin));
    const arah = x0 < 0 ? 1 : -1;                                   // sisi pintu: menghadap gedung
    const bingkaiPintu = new THREE.Group(); kabin.add(bingkaiPintu);
    if (depan) bingkaiPintu.rotation.y = -Math.PI / 2;
    const pintu = [-0.6, 0.6].map((z) => {
      const p = new THREE.Group(); p.position.set(depan ? 1.24 : arah * 1.24, 1.8, z); bingkaiPintu.add(p);
      kubus(0.08, 3.4, 1.18, 0xb8c4d4, 0, 0, 0, p);
      kubus(0.1, 1.5, 0.5, 0x8ecbf0, 0, 0.45, 0, p);
      return p;
    });
    return { x: cx, depan, arah, kabin, pintu, buka: 0, tuju: 0, dipakai: null };
  }
  const liftKiri = buatLift(-18, true), liftKanan = buatLift(16.2);
  // sayap kanan: dinding dan lantai diteruskan sampai belakang lift
  blok(16, 19.4, -0.6, Y[4], -8, -7.2, adg.KREM);
  Y.slice(1).forEach((y) => {
    blok(16.2, 19.2, y - 0.5, y - 0.01, -7.2, -0.7, PUTIH);
    blok(19.4, 19.55, y - 0.75, y + 0.04, -8.05, -0.7, BIRU);
    blok(19.2, 19.55, y - 0.75, y + 0.04, -0.7, 2.7, BIRU);
    blok(16.2, 19.2, y - 0.75, y - 0.25, -0.9, -0.7, BIRU);
  });
  // dinding samping sayap kanan berjendela
  blok(19.2, 19.4, -0.6, Y[4], -7.2, -0.7, adg.KREM);
  Y.slice(0, 4).forEach((y) => [-5.6, -2.5].forEach((z) => {
    blok(19.4, 19.46, y + 2.4, y + 5.8, z - 1.1, z + 1.1, BIRU);
    blok(19.46, 19.5, y + 2.6, y + 5.6, z - 0.9, z + 0.9, adg.KACA);
    blok(19.5, 19.52, y + 2.6, y + 5.6, z - 0.05, z + 0.05, PUTIH);
  }));
  // sayap kiri: dinding kaca bening (sama dengan kaca pembatas lantai) menutup celah di belakang lift
  blok(-18, -15, -0.6, Y[4], -0.8, -0.75, "kaca");                  // bidang depan
  blok(-17.9, -17.85, -0.6, Y[4], -7.2, -0.8, "kaca");              // sisi luar
  [-18, -16.54, -15.08].forEach((x) => blok(x, x + 0.08, -0.6, Y[4], -0.82, -0.72, PUTIH));   // rangka tegak
  [-7.2, -5.1, -3].forEach((z) => blok(-17.92, -17.83, -0.6, Y[4], z, z + 0.08, PUTIH));
  Y.slice(1).forEach((y, k) => {
    [y, (y + Y[k]) / 2].forEach((t, tipis) => {                     // lis lantai biru, garis tengah putih
      const h = tipis ? 0.08 : 0.4, warna = tipis ? PUTIH : BIRU;
      blok(-18, -15, t - h, t, -0.82, -0.7, warna);
      blok(-17.95, -17.82, t - h, t, -7.2, -0.82, warna);
    });
  });
  // kanopi atas: mengikat puncak lift ke lantai 5
  [[-14.8, -5.35], [14, 16]].forEach(([a, b]) => {
    blok(a, b, 40.4, 40.6, -0.9, 1.8, PUTIH);
    blok(a, b, 40.6, 41, -0.9, 1.8, BIRU);
  });

  const P = (x, y, z, lift) => ({ v: new THREE.Vector3(x, y, z), lift });
  const TUJUAN = [[0, -2, 4], [0, 11.7, 5.5], [0, 5.8, 3.5], [4, 3, 0.9], [1, 3, 6], [3, 1, 3]];  // [lantai, x, z]
  function rute(o, [ke, tx, tz], lift) {
    const a = o.asal, n = Math.max(0, Math.min(4, Math.round((a.y + 0.6) / 9)));
    const jalur = [a.clone()].map((v) => ({ v }));
    if (o.duduk) jalur.push(P(a.x + 2.3, a.y, a.z), P(a.x + 2.3, a.y, KOR[n]));
    else jalur.push(P(a.x, a.y, KOR[n]));
    // titik dari lorong lantai k ke area tangga/lift
    const hub = (k) => k === 4
      ? [P(-4.5, Y[4], 0.9), P(-10.6, Y[4], 0.9), P(-10.6, Y[4], 6.2)]
      : [P(-10.6, Y[k], KOR[k])];
    if (ke !== n && lift === liftKanan) {
      jalur.push(P(15, Y[n], KOR[n]), P(lift.x + lift.arah * 1.9, Y[n], LZ), P(lift.x + lift.arah * 1.9, Y[ke], LZ, lift),
        P(15, Y[ke], KOR[ke]));
    } else if (ke !== n) {
      jalur.push(...hub(n));
      if (lift) {
        const dekatLift = (k) => [P(-14.5, Y[k], 3.5)];
        jalur.push(...dekatLift(n), P(lift.x, Y[n], 3.7), P(lift.x, Y[ke], 3.7, lift), ...dekatLift(ke).reverse());
      } else {
        const arah = ke > n ? 1 : -1;
        for (let k = n; k !== ke; k += arah) {
          const b = Math.min(k, k + arah);
          const tengah = Y[b] + (Y[b + 1] - Y[b]) / 4;
          const t = [P(-10.6, Y[b], 6.2), P(-13.95, Y[b], 6.2), P(-13.95, Y[b], -2.2), P(-13.95, tengah, -5.8),
            P(-13.95, tengah, -6.5), P(-12.45, tengah, -6.5), P(-12.45, tengah, -5.8),
            P(-12.45, Y[b + 1], 5.6), P(-12.45, Y[b + 1], 6.2), P(-10.6, Y[b + 1], 6.2)];
          jalur.push(...(arah > 0 ? t : t.reverse()));
        }
      }
      jalur.push(...hub(ke).reverse());
    }
    jalur.push(P(tx + Math.random() * 1.4 - 0.7, Y[ke], tz));
    const pulang = jalur.map((p, i) => ({ v: p.v, lift: jalur[i + 1] && jalur[i + 1].lift })).reverse();
    return [...jalur, { v: jalur[jalur.length - 1].v, diam: 4 + Math.random() * 5 }, ...pulang];
  }
  let jeda = 1, giliran = 0;
  adg.ruteKe = (o, tujuan, diam) => {                              // pergi ke [lantai, x, z], tinggal, lalu kembali
    const r = rute(o, tujuan, [null, liftKiri, liftKanan][giliran++ % 3]);
    r[r.findIndex((p) => p.diam)].diam = diam;
    return r;
  };
  adg.ruteKeluar = (o) => {                                         // meja <-> luar pintu lobi
    if (!pejalan.includes(o)) return null;
    const r = rute(o, [0, -5, 24], [liftKiri, liftKanan][giliran++ % 2]), i = r.findIndex((p) => p.diam);
    const dalam = P(-5, -0.6, 15.5), keluar = r.slice(0, i), masuk = r.slice(i + 1);
    keluar.splice(keluar.length - 1, 0, dalam); masuk.splice(1, 0, dalam);   // wajib lewat tengah pintu kaca
    return { keluar, masuk };
  };
  const pejalan = orang.filter((o) => !["resepsionis", "barista", "peneliti", "notulen"].includes(o.id));
  pejalan.forEach((o) => {
    o.asal = o.g.position.clone(); o.hadap = o.g.rotation.y; o.duduk = o.id !== "ob"; o.jalan = null;
    o.kaki = o.duduk ? [-0.25, 0.25].map((d) => kubus(0.3, 0.66, 0.35, GELAP, d, 0.33, 0, o.g)) : [];
    o.kaki.forEach((k) => { k.visible = false; });
  });
  function selesai(o) {
    const akhir = o.jalan && o.jalan.akhir;
    [liftKiri, liftKanan].forEach((l) => { if (l.dipakai === o) { l.dipakai = null; l.tuju = 0; } });
    o.jalan = o.aksi = o.teman = null; o.v = o.bob = 0; o.melangkah = false; o.g.position.copy(o.asal); o.g.rotation.y = o.hadap;
    o.kaki.forEach((k) => { k.visible = false; });
    if (o.kakiDuduk) o.kakiDuduk.visible = true;
    if (akhir) akhir();
  }
  const dekati = (a, b, d) => a + Math.max(-d, Math.min(d, b - a));
  function putar(o, dx, dz, dt) {                                  // badan berbelok halus
    const beda = Math.atan2(dx, dz) - o.g.rotation.y;
    o.g.rotation.y += Math.atan2(Math.sin(beda), Math.cos(beda)) * Math.min(1, 9 * dt);
  }
  function langkah(o, dt, t) {
    const j = o.jalan, p = j.r[j.i], g = o.g.position;
    if (o.kakiDuduk) o.kakiDuduk.visible = false;
    g.y -= o.bob || 0; o.bob = 0;                                   // ayunan badan tidak ikut hitungan jalur
    o.laju ||= 1.9 + Math.random() * 0.7;                           // tiap orang punya tempo sendiri
    let tempuh = 0;
    if (p.diam && g.distanceTo(p.v) < 0.01) {                       // diam hanya setelah benar-benar sampai
      o.v = 0;
      if (!j.diam) {                                                // sampai tujuan: pilih kegiatan
        o.teman = p.duduk ? null : orang.find((x) => x !== o && x.g.position.distanceTo(g) < 3.2);
        j.aksi = o.teman ? "ngobrol" : Math.random() < 0.5 ? "regang" : "lihat";
      }
      o.aksi = p.aksi || (o.pose ? (o.pose === "rapat" ? "ngobrol" : "minum") : j.aksi); j.diam += dt;
      if (p.hadap !== undefined) putar(o, Math.sin(p.hadap), Math.cos(p.hadap), dt);
      else if (o.teman) putar(o, o.teman.g.position.x - g.x, o.teman.g.position.z - g.z, dt);
      if (j.diam >= p.diam) { j.i++; j.diam = 0; o.aksi = o.teman = null; }
    }
    else if (p.lift) {
      const l = p.lift, kabin = l.kabin, fase = j.fase || 0;
      const diamkanKaki = () => o.kaki.forEach((k) => { k.position.z = 0; k.position.y = 0.33; k.rotation.x = 0; });
      if (l.dipakai && l.dipakai !== o) { diamkanKaki(); return; }  // antre
      l.dipakai = o;
      const masuk = (x, z) => {                                     // melangkah lewat pintu
        if (l.depan) {
          o.g.rotation.y = z > g.z ? 0 : Math.PI;
          g.z = dekati(g.z, z, 3.5 * dt);
          return g.z === z;
        }
        o.g.rotation.y = x > g.x ? Math.PI / 2 : -Math.PI / 2;
        g.x = dekati(g.x, x, 3.5 * dt);
        return g.x === x;
      };
      if (fase !== 1 && fase !== 5) diamkanKaki();
      if (fase === 0) {                                             // kabin menjemput, lalu pintu dibuka
        o.g.rotation.y = l.depan ? Math.PI : -l.arah * Math.PI / 2;
        kabin.position.y = dekati(kabin.position.y, g.y, 7 * dt);
        if (kabin.position.y === g.y) { l.tuju = 1; if (l.buka === 1) j.fase = 1; }
      } else if (fase === 1) { if (masuk(l.x, LZ)) { j.fase = 2; l.tuju = 0; } }
      else if (fase === 2) { o.g.rotation.y = l.depan ? 0 : l.arah * Math.PI / 2; if (l.buka === 0) j.fase = 3; }
      else if (fase === 3) {
        g.y = kabin.position.y = dekati(g.y, p.v.y, 6 * dt);
        if (g.y === p.v.y) { j.fase = 4; l.tuju = 1; }
      } else if (fase === 4) { if (l.buka === 1) j.fase = 5; }
      else if (masuk(p.v.x, p.v.z)) { j.fase = 0; l.tuju = 0; l.dipakai = null; j.i++; }
    } else {
      const d = p.v.clone().sub(g), s = d.length(), berikut = j.r[j.i + 1];
      const rem = !berikut || berikut.diam || berikut.lift ? Math.max(0.3, Math.min(1, s / 1.6)) : 1;
      o.v = dekati(o.v || 0, o.laju * rem, 7 * dt);                 // mulai pelan, mengerem sebelum berhenti
      const maju = o.v * dt;
      if (s <= maju) { g.copy(p.v); if (!p.diam) j.i++; tempuh = s; }
      else { g.addScaledVector(d, maju / s); tempuh = maju; putar(o, d.x, d.z, dt); }
    }
    o.ayun = (o.ayun || 0) + tempuh * 2.4;                          // langkah mengikuti jarak, kaki tidak meluncur
    const jalanKaki = tempuh > 0;
    o.kaki.forEach((k, n) => {
      const ayun = jalanKaki ? Math.sin(o.ayun + n * Math.PI) : 0;
      k.visible = true; k.position.z = ayun * 0.24; k.position.y = 0.33 + Math.max(0, ayun) * 0.14; k.rotation.x = -ayun * 0.3;
      if (o.pose) { k.position.z = 0.3; k.position.y = 0.55; k.rotation.x = -Math.PI / 2; }   // duduk
    });
    o.melangkah = jalanKaki;
    if (jalanKaki) { o.bob = Math.abs(Math.sin(o.ayun)) * 0.09; g.y += o.bob; }
    if (j.i >= j.r.length) selesai(o);
  }
  function aturJalan(dt) {                                          // hanya karakter yang santai yang jalan-jalan
    jeda -= dt;
    if (jeda > 0 || pejalan.filter((o) => o.jalan).length >= (adg.batasJalan ? adg.batasJalan() : 3)) return;
    const santai = pejalan.filter((o) => (!adg.bolehJalan || adg.bolehJalan(o)) && !o.jalan && (!adg.peran || !adg.peran[o.id] || adg.peran[o.id].mode === "idle"));
    if (!santai.length) return;
    const o = santai[Math.floor(Math.random() * santai.length)];
    const n = Math.round((o.asal.y + 0.6) / 9);
    const pilihan = TUJUAN.filter((x) => x[0] !== n);
    o.jalan = { r: rute(o, pilihan[Math.floor(Math.random() * pilihan.length)], [null, liftKiri, liftKanan][giliran++ % 3]), i: 0, diam: 0, naik: false };
    jeda = 1.5 + Math.random() * 4;
  }

  Object.assign(adg, { liftKiri, liftKanan, selesai, dekati, langkah, aturJalan });
}
