// Jam kantor, kerja 08.00-21.00, sholat bergantian di mushola. Tidak ada yang pulang.
const KOTA = { lintang: -6.2, bujur: 106.82 };                          // ganti sesuai lokasi (bawaan: Jakarta)
function jadwalSholat(d) {                                              // hitungan astronomi, menit sejak 00.00
  const R = Math.PI / 180, hari = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const B = 2 * Math.PI * (hari - 81) / 364, dek = 23.45 * Math.sin(B) * R, l = KOTA.lintang * R;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const siang = 720 - 4 * KOTA.bujur - eot - d.getTimezoneOffset();
  const sudut = (h) => 4 / R * Math.acos((Math.sin(h) - Math.sin(l) * Math.sin(dek)) / (Math.cos(l) * Math.cos(dek)));
  return [["Subuh", siang - sudut(-20 * R)], [d.getDay() === 5 ? "Jumatan" : "Dzuhur", siang],
    ["Ashar", siang + sudut(Math.atan(1 / (1 + Math.tan(Math.abs(l - dek)))))], ["Maghrib", siang + sudut(-0.83 * R)],
    ["Isya", siang + sudut(-18 * R)]].map(([n, m]) => [n, Math.round(m) + 2]);
}
export function pasangJadwal(adg) {
  const { orang, panggung, hidup } = adg;
  adg.jam = () => new Date();                                        // jam HP
  const menit = () => { const d = adg.jam(); return d.getHours() * 60 + d.getMinutes(); };
  const bebas = () => menit() < 480 || menit() >= 1260;              // di luar 08.00-21.00
  const antre = [], tempat = Array(6).fill(null);
  let sholatKe = "", jedaBerangkat = 0, namaSholat = "";
  adg.bolehJalan = (o) => !antre.includes(o) && !agenda.some((a) => a.o === o);
  adg.batasJalan = () => (menit() >= 420 && menit() < 500 ? 0 : bebas() ? 6 : 2);   // pagi ikut acara
  const tugas = (o) => adg.peran && adg.peran[o.id] && adg.peran[o.id].mode !== "idle";
  const status = (o) => tugas(o) ? "ada tugas" : o.diMushola ? "sholat" : o.jalan && o.jalan.sholat ? "ke/dari mushola"
    : antre.includes(o) ? "antre sholat" : o.jalan && o.jalan.acara ? { kopi: "ngopi", rapat: "briefing", santai: "santai", bersih: "bersih-bersih", antar: "antar kopi" }[o.jalan.acara]
    : o.jalan ? "jalan-jalan" : bebas() ? "istirahat" : "di meja";
  const P = (x, y, z) => ({ v: new adg.THREE.Vector3(x, y, z) });

  function berangkat(o, nomor) {
    const r = adg.ruteKeluar(o);
    const luar = [P(22, -0.6, 24.5), P(26.6, -0.5, 26), P(31.7, -0.5, 26), P(31.7, 0, 19.5), P(31.7, 0, 15.2)];
    const pulang = [...luar].reverse().slice(1);
    tempat[nomor] = o;
    if (o.kakiDuduk) o.kakiDuduk.visible = false;
    o.jalan = { r: [...r.keluar, ...luar, { ...P(31.7, 0, 15.2), diam: namaSholat === "Jumatan" ? 35 : 20, sholat: true }, ...pulang, ...r.masuk],
      i: 0, diam: 0, sholat: true, akhir: () => { tempat[nomor] = null; } };
  }

  function periksa(dt) {
    const m = menit(), kini = jadwalSholat(adg.jam()).find(([, w]) => m >= w && m < w + 30);
    const kunci = kini ? adg.jam().toDateString() + kini[0] : "";
    namaSholat = kini ? kini[0] : namaSholat;
    if (kunci && kunci !== sholatKe) {                               // masuk waktu sholat: semua karyawan antre
      sholatKe = kunci; antre.length = 0;
      orang.forEach((o) => { if (o.asal && adg.ruteKeluar(o)) antre.push(o); });
    }
    jedaBerangkat -= dt;
    const nomor = tempat.indexOf(null), i = antre.findIndex((o) => !o.jalan && !tugas(o));
    if (jedaBerangkat <= 0 && nomor >= 0 && i >= 0) { berangkat(antre.splice(i, 1)[0], nomor); jedaBerangkat = 1.5; }
    orang.forEach((o) => {                                           // tukar karakter jalan <-> sosok sholat
      const langkahKini = o.jalan && o.jalan.r[o.jalan.i], sedang = !!(langkahKini && langkahKini.sholat);
      if (sedang === !!o.diMushola) return;
      if (sedang) o.diMushola = adg.jamaah(o.id, tempat.indexOf(o));
      o.diMushola.visible = sedang; o.g.visible = !sedang; o.lab.el.style.visibility = sedang ? "hidden" : "";
      if (!sedang) o.diMushola = null;
    });
  }
  /* ---------- rutinitas pagi: bersih-bersih, ngopi, briefing ---------- */
  const ACARA = {                                                    // [mulai, selesai, lama diam (detik), tempat]
    kopi: [435, 470, 7, [0, 1, 2, 3]],                               // tempat = 4 kursi cafe asli
    rapat: [480, 495, 20, [-2, -0.5, 1, 2.5, 4, 5.5, 7, 8.5, 10].map((x) => [4, x, 0.9])],
  };
  ACARA.santai = [1260, 1320, 25, [[0, 2, 3.5], [0, 3.5, 3.5], [0, 5, 3.5], [4, -12, -0.5], [4, -9.5, -0.5]]];
  const terisi = { kopi: [], rapat: [], santai: [] }, agenda = [];
  let acaraKe = "", sapu = null;
  // [x kursi, z kursi, arah hadap ke meja, jalur dari depan bar]
  const KURSI = [[8.4, 7.8, Math.PI / 2, [[7, 4], [7.3, 9.2], [8.4, 9.1]]], [11.6, 7.8, -Math.PI / 2, [[12.6, 4], [12.6, 9.1], [11.6, 9.1]]],
    [11.8, 11, Math.PI / 2, [[12.6, 4], [11.8, 12.3]]], [15, 11, -Math.PI / 2, [[15.7, 4], [15.7, 12.3], [15, 12.3]]]];
  function ruteCafe(o, n) {                                          // pesan di bar, duduk di kursi, pamit
    const [x, z, hadap, lewat] = KURSI[n], r = adg.ruteKe(o, [0, 11.6, 0], 1), i = r.findIndex((p) => p.diam);
    const bar = P(11.6, -0.4, -0.2), jalan = lewat.map(([a, b]) => P(a, -0.4, b));
    const pesan = { ...bar, diam: 9, hadap: Math.PI, aksi: "ngobrol", adegan: (o2, d) => {
      const barista = staf("barista");
      if (barista) barista.ucap = d < 2 ? "Pagi! Mau apa? 😊" : d < 4 ? "" : d < 7 ? "Siap, ditunggu ☕" : "Silakan 😊";
      if (d > 7) o2.bawa = true;
      return d < 2 ? "Pagi! 👋" : d < 4 ? "Kopi satu ya" : d < 7 ? "⏳" : "Makasih!";
    } };
    const teman = () => terisi.kopi[n ^ 1];                          // kursi seberang di meja yang sama
    const duduk = { ...P(x, -0.06, z), diam: 28, hadap, duduk: true, adegan: (o2, d) => {
      const t = teman(), ada = t && t.pose === "kopi";
      if (d > 25) return "Duluan ya 👋";
      if (d < 3) return ada ? "Halo! 👋" : "☕";
      if (!ada) return d % 8 < 3 ? "☕ hmm, enak" : "";
      const giliran = Math.floor(d / 3.5) % 2 === n % 2;
      return giliran ? ["Gimana kerjaan?", "Aman, lancar", "Orderan galon rame ya", "Semangat! 💪"][Math.floor(d / 7 + n) % 4] : "";
    } };
    return [...r.slice(0, i), pesan, ...jalan, duduk, ...[...jalan].reverse(), bar, ...r.slice(i + 1)];
  }
  let jedaNgopi = 20;
  function pagi(dt) {
    const m = menit(), jenis = Object.keys(ACARA).find((k) => m >= ACARA[k][0] && m < ACARA[k][1]);
    const kunci = jenis ? adg.jam().toDateString() + jenis : "";
    if (kunci !== acaraKe) {                                         // acara ganti: susun antrean baru
      acaraKe = kunci; agenda.length = 0;
      if (jenis) orang.forEach((o) => { if (o.asal && o.id !== "ob") agenda.push({ o, jenis }); });
    }
    if (!jenis && !bebas() && !antre.length && (jedaNgopi -= dt) <= 0) {   // jam kerja: sesekali ada yang ngopi
      jedaNgopi = 40;
      const calon = orang.filter((o) => o.asal && o.id !== "ob" && !o.jalan && !tugas(o));
      if (calon.length) agenda.push({ o: calon[Math.floor(Math.random() * calon.length)], jenis: "kopi" });
    }
    const i = agenda.findIndex((a) => !a.o.jalan && !tugas(a.o));
    if (i >= 0 && jedaBerangkat <= 0) {
      const { o, jenis: k } = agenda[i], [, , lama, titik] = ACARA[k];
      const n = titik.findIndex((_, x) => !terisi[k][x]);
      if (n >= 0) {
        agenda.splice(i, 1); terisi[k][n] = o; jedaBerangkat = k === "kopi" ? 9 : 1.2;
        if (o.kakiDuduk) o.kakiDuduk.visible = false;
        o.jalan = { r: k === "kopi" ? ruteCafe(o, n) : adg.ruteKe(o, titik[n], lama), i: 0, diam: 0, acara: k, akhir: () => { terisi[k][n] = null; } };
      }
    }
    const ob = orang.find((o) => o.id === "ob");
    if (!ob || !ob.asal) return;
    if (!sapu) {                                                     // sapu Office Boy
      sapu = new adg.THREE.Group(); sapu.position.set(0.6, 0, 0.45); sapu.rotation.z = 0.25; ob.g.add(sapu);
      adg.kubus(0.08, 1.5, 0.08, 0x8b5a2b, 0, 0.85, 0, sapu); adg.kubus(0.5, 0.25, 0.2, 0xd9a400, 0, 0.12, 0, sapu);
      sapu.children.forEach((c) => { c.userData.gerak = true; c.castShadow = false; });
    }
    if (m >= 420 && m < 480 && !ob.jalan && !tugas(ob)) {
      const titik = [[0, 0, 5], [1, 3, 6], [2, -2, 5.5], [3, 1, 3]][Math.floor(Math.random() * 4)];
      ob.jalan = { r: adg.ruteKe(ob, titik, 6), i: 0, diam: 0, acara: "bersih" };
    }
    sapu.visible = !!(ob.jalan && ob.jalan.acara === "bersih");
    if (sapu.visible) sapu.rotation.x = Math.sin(performance.now() / 160) * 0.35;
  }
  /* ---------- kopi Direktur di teras, diantar Office Boy (09.00 dan 15.45) ---------- */
  let mauKopi = false, kopiKe = "";
  function kopiDirektur() {
    const d = adg.jam(), m = menit(), jam = [540, 945].find((w) => m >= w && m < w + 10);
    if (jam && kopiKe !== d.toDateString() + jam) { kopiKe = d.toDateString() + jam; mauKopi = true; }
    const bos = staf("direktur"), ob = staf("ob");
    if (!mauKopi || !bos || !ob || bos.jalan || ob.jalan || tugas(bos) || tugas(ob)) return;
    mauKopi = false;
    const potong = (r) => { const i = r.findIndex((p) => p.diam); return [r.slice(0, i), r.slice(i + 1)]; };
    const [bosPergi, bosPulang] = potong(adg.ruteKe(bos, [4, -8.6, 0.9], 1));
    const lantai = bosPergi[bosPergi.length - 1].v.y;
    const sudut = P(-8.8, lantai, 0.9), samping = P(-8.8, lantai, -4.6);
    const duduk = { ...P(-10.6, lantai + 0.19, -4.6), diam: 120, hadap: 0, duduk: true, aksi: "lihat", adegan: (o, t) =>
      o.bawa ? (t > duduk.diam - 3 ? "Mantap, lanjut kerja 👍" : t % 10 < 4 ? "☕ Nikmat..." : "") : t < 5 ? "Pak OB, kopi satu ya ☕" : "" };
    bos.jalan = { r: [...bosPergi, sudut, samping, duduk, samping, sudut, ...bosPulang], i: 0, diam: 0, acara: "kopi" };

    const bar = P(11.6, -0.6, -0.2);
    const [keBar, dariBar] = potong(adg.ruteKe(ob, [0, 11.6, 0], 1));
    const [naik, turun] = potong(adg.ruteKe({ asal: bar.v.clone(), duduk: false }, [4, -8.6, 0.9], 1));
    const ambil = { ...bar, diam: 6, hadap: Math.PI, aksi: "ngobrol", adegan: (o, t) => {
      const barista = staf("barista");
      if (barista) barista.ucap = t < 2 ? "" : "Siap, buat Bapak ☕";
      if (t > 4) o.bawa = true;
      return t < 3 ? "Kopi Pak Direktur ya" : "Makasih!";
    } };
    const antar = { ...P(-9.2, lantai, -3.6), diam: 7, hadap: -Math.PI / 2, aksi: "ngobrol", adegan: (o, t) => {
      const b = bos.jalan, siap = b && b.r[b.i] === duduk && b.diam > 0;
      if (t > 3 && siap && o.bawa) { o.bawa = false; bos.bawa = true; duduk.aksi = "minum"; duduk.diam = b.diam + 30; }
      return t < 3 ? "Kopinya, Pak ☕" : "Sama-sama, Pak 🙏";
    } };
    ob.jalan = { r: [...keBar, ambil, ...naik, sudut, antar, sudut, ...turun, ...dariBar], i: 0, diam: 0, acara: "antar" };
  }

  /* ---------- balon status, bangku dan cangkir, staf tetap, truk galon ---------- */
  const { THREE, scene, buang, kubus } = adg;
  const BALON = { "sholat": "🕌 sholat", "ke/dari mushola": "🕌 ke mushola", "ngopi": "☕ ngopi", "briefing": "📋 briefing",
    "santai": "🛋️ santai", "bersih-bersih": "🧹 bersih-bersih", "antar kopi": "☕ antar kopi" };
  adg.balon = (o) => (tugas(o) ? "" : o.ucap || (o.pose === "kopi" || status(o) === "ngopi" ? "" : BALON[status(o)] || ""));
  const diam = (w, h, d, warna, x, y, z, induk) => { const m = kubus(w, h, d, warna, x, y, z, induk); m.userData.gerak = true; m.castShadow = false; return m; };
  function buatAlat(o) {
    const bangku = new THREE.Group(), cangkir = new THREE.Group(); o.g.add(bangku, cangkir);
    diam(0.75, 0.12, 0.6, 0x8b5a2b, 0, 0.5, -0.05, bangku); diam(0.15, 0.45, 0.15, 0x374151, 0, 0.23, -0.05, bangku);
    diam(0.18, 0.22, 0.18, 0xffffff, -0.42, 1.2, 0.55, cangkir);
    o.alat = { bangku, cangkir };
  }
  function pose() {
    orang.forEach((o) => {
      const q = o.jalan && o.jalan.r[o.jalan.i], p = q && q.diam && o.jalan.diam > 0 ? q : null;   // sudah sampai
      const acara = p && !p.sholat ? o.jalan.acara : "";
      o.pose = p && p.duduk ? "kopi" : acara === "rapat" || acara === "santai" ? acara : "";
      o.ucap = p && p.adegan ? p.adegan(o, o.jalan.diam) : o.id === "barista" ? o.ucap : "";
      if (!o.jalan) o.bawa = false;
      if (o.bawa && !o.alat) buatAlat(o);
      if (o.pose && !o.alat) buatAlat(o);
      if (o.alat) { o.alat.bangku.visible = o.pose === "rapat" || o.pose === "santai"; o.alat.cangkir.visible = !!o.bawa || o.pose === "santai"; }
    });
  }
  const staf = (id) => orang.find((o) => o.id === id);
  let asalPeneliti = null;
  function stafTetap(t) {
    const barista = staf("barista"), resepsionis = staf("resepsionis"), peneliti = staf("peneliti");
    if (barista && !terisi.kopi.some(Boolean)) barista.ucap = "";
    if (barista) barista.aksi = t % 9 < 5 ? "ngobrol" : null;                               // menyeduh
    if (resepsionis) resepsionis.aksi = adg.pk && adg.pk.visible ? "ngobrol" : null;        // menyambut kurir
    if (peneliti) {                                                                          // mondar-mandir
      asalPeneliti ??= peneliti.g.position.x;
      peneliti.g.position.x = asalPeneliti + Math.sin(t * 0.35) * 1.3;
      peneliti.g.rotation.y = Math.cos(t * 0.35) > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  }
  hidup.push((t, dt) => {
    periksa(dt);
    pagi(dt);
    kopiDirektur(); pose(); stafTetap(t);
  });
}
