import { jam } from "../data.js";

export function pasangLampu(adg) {
  const { THREE, panggung, renderer, scene, langit, sun, buang, mtBayang, LANTAI, DEPAN, mtRumput, hidup, bohlamLampu, tinggi, liftKiri, liftKanan, papanNama, sebar, lampuMalam, bahanNyala, txPendar, mtPendar, WAKTU, mtSorot, bulan, bintang } = adg;
  /* ---------- lampu hias malam: kelip di papan nama, logo, lift, teras, dan cafe ---------- */
  const geoBohlam = new THREE.SphereGeometry(1, 6, 5); buang.push(geoBohlam);
  const WARNA_KELIP = { kuning: 0xffd45a, oranye: 0xff8a2a, biru: 0x4fe0ff, pink: 0xff5fa2, hijau: 0x6dff9a };
  const titikKelip = {};                                            // "warna|giliran" -> daftar bohlam
  const bohlam = (warna, giliran, x, y, z, r = 0.11) => (titikKelip[warna + "|" + (giliran % 3)] ||= []).push([x, y, z, 0, r]);
  function bingkai(x0, x1, y0, y1, z, jarak, warna, r = 0.11) {               // deretan bohlam mengelilingi papan
    const nx = Math.round((x1 - x0) / jarak), ny = Math.max(1, Math.round((y1 - y0) / jarak));
    let n = 0;
    for (let i = 0; i < nx; i++) bohlam(warna, n++, x0 + (x1 - x0) * i / nx, y1, z, r);
    for (let i = 0; i < ny; i++) bohlam(warna, n++, x1, y1 - (y1 - y0) * i / ny, z, r);
    for (let i = 0; i < nx; i++) bohlam(warna, n++, x1 - (x1 - x0) * i / nx, y0, z, r);
    for (let i = 0; i < ny; i++) bohlam(warna, n++, x0, y0 + (y1 - y0) * i / ny, z, r);
  }
  // lift: garis lampu yang berjalan ke atas
  [-18, 16.2].forEach((x0) => {
    [x0 + 0.1, x0 + 2.9].forEach((x) => {                          // garis LED tipis, diam
      const g = new THREE.BoxGeometry(0.07, 40, 0.07), mt = new THREE.MeshBasicMaterial({ color: 0x9fdcff, toneMapped: false, fog: false });
      buang.push(g, mt); const m = new THREE.Mesh(g, mt); m.position.set(x, 19.8, 2.75); scene.add(m); lampuMalam.push(m);
    });
  });
  // cafe: dua untai lampu gantung warna-warni
  const WARNA_UNTAI = ["kuning", "oranye", "pink", "hijau", "biru"];
  [5.5, 10.5].forEach((z, n) => {
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      bohlam(WARNA_UNTAI[(i + n * 2) % 5], i, 7.9 + u * 7.9, 6.9 - Math.sin(u * Math.PI) * 1.1, z, 0.15);
    }
  });
  const kelip = Object.entries(titikKelip).map(([kunci, daftar]) => {
    const [warna, giliran] = kunci.split("|");
    const mt = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }); buang.push(mt);
    lampuMalam.push(sebar(geoBohlam, mt, daftar));
    return { mt, giliran: +giliran, warna: new THREE.Color(WARNA_KELIP[warna]) };
  });
  kelip.forEach((k) => { k.mt.color.set(0xffe6b0); });              // satu warna hangat, tidak berkedip
  // lis LED hangat di tepi tiap lantai, supaya gedung tidak terlihat mati lampu
  const mtLed = new THREE.MeshBasicMaterial({ color: 0xffd98a, toneMapped: false, fog: false }); buang.push(mtLed);
  LANTAI.forEach(([y], i) => {
    const geo = new THREE.BoxGeometry(31, 0.14, 0.08); buang.push(geo);
    const led = new THREE.Mesh(geo, mtLed); led.position.set(0.5, tinggi(y + 6.3) - 0.42, DEPAN[i] + 0.58);
    scene.add(led); lampuMalam.push(led);
  });
  // pendar hangat di cafe, pintu masuk, dan puncak lift
  [[11.8, 4.5, 9, 7], [-5, 4, 19.9, 5], [-16.5, 41.3, 2.9, 4], [17.7, 41.3, 2.9, 4]].forEach(([x, y, z, l]) => {
    const mt = new THREE.SpriteMaterial({ map: txPendar, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });
    mt.userData.nyala = true; buang.push(mt);
    const p = new THREE.Sprite(mt); p.scale.set(l, l * 0.7, 1); p.position.set(x, y, z); scene.add(p); lampuMalam.push(p);
  });
  // jendela samping sayap kanan dan rumah mesin lift menyala
  const mtJendelaSamping = new THREE.MeshBasicMaterial({ color: 0xffdc8a, toneMapped: false, fog: false }); buang.push(mtJendelaSamping);
  const nyalakanKotak = (l, t, d, x, y, z) => {
    const geo = new THREE.BoxGeometry(l, t, d); buang.push(geo);
    const m = new THREE.Mesh(geo, mtJendelaSamping); m.position.set(x, y, z); scene.add(m); lampuMalam.push(m);
  };
  [-0.6, 8.4, 17.4, 26.4].forEach((y) => [-5.6, -2.5].forEach((z) => [-0.47, 0.47].forEach((d) => nyalakanKotak(0.02, 2.9, 0.8, 19.51, y + 4.1, z + d))));
  [-16.5, 17.7].forEach((x) => nyalakanKotak(1.9, 1.1, 0.02, x, 42.2, 2.6));
  // lampu di dalam kabin lift: dinding belakang terang, lampu plafon, dan pendar hangat (ikut naik turun)
  [liftKiri, liftKanan].forEach((l) => {
    const dasar = (warna, opsi) => {
      const mt = new THREE.MeshBasicMaterial({ color: warna, toneMapped: false, fog: false, ...opsi }); buang.push(mt); return mt;
    };
    const tempel = (geo, mt, x, y, z) => {
      buang.push(geo);
      const m = new THREE.Mesh(geo, mt); m.position.set(x, y, z); l.kabin.add(m); lampuMalam.push(m);
    };
    tempel(new THREE.PlaneGeometry(2.1, 3.3), dasar(0xffe6ae), 0, 1.8, -1.19);
    tempel(new THREE.BoxGeometry(1.5, 0.1, 1.2), dasar(0xfffbe8), 0, 3.52, 0);
    const mt = new THREE.SpriteMaterial({ map: txPendar, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });
    mt.userData.nyala = true; buang.push(mt);
    const p = new THREE.Sprite(mt); p.scale.set(4, 4.6, 1); p.position.set(0, 2.1, 0.9); l.kabin.add(p); lampuMalam.push(p);
  });
  const mtPadam = new THREE.MeshBasicMaterial({ color: 0xc9ced6 }); buang.push(mtPadam);
  const tintGambar = new THREE.Color();
  function warnaiSuasana() {
    // gambar PNG/WebP tidak kena lampu 3D, jadi diwarnai sendiri supaya ikut waktu
    tintGambar.setHex(adg.waktu.gambar);
    scene.traverse((o) => {
      const mt = o.material;
      if (!mt || !mt.map || mt.userData.nyala || mt === mtSorot || mt === mtPendar || mt === mtBayang) return;
      if (!mt.isSpriteMaterial && !mt.isMeshBasicMaterial) return;
      if (!mt.userData.dasar) mt.userData.dasar = mt.color.clone();
      mt.color.copy(mt.userData.dasar);
      if (!o.userData.logo) mt.color.multiply(tintGambar);
      else if (adg.waktu === WAKTU.malam) mt.color.multiplyScalar(0.62);   // papan logo diredam supaya tidak silau
    });
    mtSorot.opacity = adg.waktu.sorot;
    const gelap = adg.waktu.sorot > 0;
    lampuMalam.forEach((o) => { o.visible = gelap; });
    Object.values(bahanNyala).forEach((mt) => { mt.opacity = adg.waktu === WAKTU.malam ? 1 : 0.55; });
    mtRumput.color.setHex(adg.waktu === WAKTU.malam ? 0x86a6b4 : 0xc4d6bc);
    mtPendar.opacity = adg.waktu.sorot ? 1 : 0;
    bohlamLampu.forEach((m) => {
      m.userData.asli ||= m.material;
      m.material = gelap ? m.userData.asli : mtPadam;
    });
    // langit: warnanya sama dengan kabut supaya tidak terlihat terpotong
    const tx = scene.background, k = tx.image.getContext("2d", { willReadFrequently: true });
    k.fillStyle = "#" + adg.waktu.latar.toString(16).padStart(6, "0"); k.fillRect(0, 0, 256, 512);
    bulan.visible = bintang.visible = adg.waktu === WAKTU.malam;
    tx.needsUpdate = true;
  }
  const SIANG_MALAM = true;
  const URUTAN = [null, "pagi", "siang", "sore", "malam"];
  let pilihan = 0; adg.waktu = WAKTU.siang; adg.cekWaktu = "";
  const chip = document.createElement("button");
  chip.type = "button"; chip.className = "kt-jam"; 
  chip.addEventListener("click", () => { pilihan = (pilihan + 1) % URUTAN.length; aturWaktu(); });

  // jam digital 24 jam di muka kanopi pintu masuk
  const cj = document.createElement("canvas"); cj.width = 512; cj.height = 200;
  const gj = cj.getContext("2d"), txJam = new adg.THREE.CanvasTexture(cj); txJam.colorSpace = adg.THREE.SRGBColorSpace;
  const geoJam = new adg.THREE.PlaneGeometry(3.6, 1.4), mtJam = new adg.THREE.MeshBasicMaterial({ map: txJam, toneMapped: false, fog: false });
  adg.buang.push(txJam, geoJam, mtJam);
  const papanJam = new adg.THREE.Mesh(geoJam, mtJam); papanJam.position.set(-5, adg.tinggi(5.45), 20.15); adg.scene.add(papanJam);
  function tulisJam(d) {
    const teks = [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, "0")).join(".");
    gj.fillStyle = "#d4a843"; gj.fillRect(0, 0, 512, 200); gj.fillStyle = "#06142f"; gj.fillRect(12, 12, 488, 176);
    gj.font = "bold 140px monospace"; gj.textAlign = "center"; gj.textBaseline = "middle";
    gj.shadowColor = "#38bdf8"; gj.shadowBlur = 24; gj.fillStyle = "#d6f4ff"; gj.fillText(teks, 256, 108); gj.shadowBlur = 0;
    txJam.needsUpdate = true;
  }

  lampuMalam.push(adg.grupSorot);                                  // sorot papan ikut saklar siang/malam
  function aturWaktu() {
    const d = adg.jam ? adg.jam() : new Date(), j = d.getHours() + d.getMinutes() / 60;
    adg.cekWaktu = d.getHours() + ":" + d.getMinutes();
    tulisJam(d);
    if (!SIANG_MALAM) return;
    const asli = j >= 5 && j < 11 ? "pagi" : j >= 11 && j < 15 ? "siang" : j >= 15 && j < 18.5 ? "sore" : "malam";
    const kunci = URUTAN[pilihan] || asli;
    adg.waktu = WAKTU[kunci];
    renderer.setClearColor(adg.waktu.latar, 1); scene.fog.color.setHex(adg.waktu.latar);
    langit.color.setHex(adg.waktu.atas); langit.intensity = adg.waktu.kuat;
    sun.color.setHex(adg.waktu.matahari); sun.intensity = adg.waktu.terang;
    warnaiSuasana();
    chip.textContent = `${adg.waktu.ikon} ${jam(d.getTime())} ${adg.waktu.nama}${pilihan ? " (pratinjau)" : ""}`;
  }
  aturWaktu();

  Object.assign(adg, { tintGambar, aturWaktu, chip });
}
