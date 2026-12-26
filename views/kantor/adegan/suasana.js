export function pasangSuasana(adg) {
  const { THREE, scene, buang, geoBulat, hidup, acak, kelompok, rakit, tabung, lampuPadam, menyala } = adg;
  /* ---------- suasana: langit, awan, burung, lampu jalan, kurir galon ---------- */
  function kanvas(w, h, gambar) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    gambar(c.getContext("2d", { willReadFrequently: true }));
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; buang.push(tx); return tx;
  }
  function bulatan(k, x, y, r, warna, pudar) {
    const g = k.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, warna); g.addColorStop(1, pudar);
    k.fillStyle = g; k.beginPath(); k.arc(x, y, r, 0, Math.PI * 2); k.fill();
  }
  scene.background = kanvas(256, 512, (k) => {
    const g = k.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#cfeaff"); g.addColorStop(1, "#cfeaff");     // sama dengan warna kabut, supaya tepi tanah tidak bergaris
    k.fillStyle = g; k.fillRect(0, 0, 256, 512);
  });
  // awan: empat bentuk acak berpinggir lembut; setiap lewat, ukuran, tinggi, dan lajunya diundi ulang
  const bentukAwan = [0, 1, 2, 3].map(() => kanvas(512, 256, (k) => {
    for (let i = 0; i < 34; i++) {
      const x = acak(100, 412), puncak = 90 * Math.max(0, 1 - Math.abs(x - 256) / 180);
      bulatan(k, x, 176 - acak(0, puncak), acak(26, 60), "rgba(255,255,255,0.8)", "rgba(255,255,255,0)");
    }
  }));
  const daftarAwan = [];
  for (let i = 0; i < 7; i++) {
    const mt = new THREE.SpriteMaterial({ map: bentukAwan[i % 4], transparent: true, depthWrite: false, toneMapped: false, fog: false });
    buang.push(mt);
    const s = new THREE.Sprite(mt); s.renderOrder = -1; scene.add(s);
    const a = { s, x: 0, y: 0, besar: 0, tipis: 0 }; daftarAwan.push(a);
    let laju = 0;
    const undi = (x) => {
      a.besar = acak(0.25, 0.64); a.tipis = acak(0.4, 0.55);
      mt.map = bentukAwan[Math.floor(Math.random() * 4)]; mt.opacity = acak(0.55, 0.95);
      a.x = x; a.y = acak(0.36, 0.92); laju = acak(0.008, 0.03);
    };
    undi(-1.1 + i * 0.36 + acak(-0.1, 0.1));
    hidup.push((t, dt) => { a.x += laju * dt; if (a.x > 1.4) undi(-1.4); });
  }
  // burung: kawanan muncul sesekali, jumlah, arah, dan tingginya acak; mengepak lalu melayang
  const mtBurung = new THREE.MeshBasicMaterial({ color: 0x3b4a63, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const geoBadan = new THREE.SphereGeometry(1, 10, 8).scale(0.14, 0.13, 0.42);
  buang.push(mtBurung, geoBadan);
  const burung = Array.from({ length: 7 }, () => {
    const b = new THREE.Group(); scene.add(b); b.visible = false;
    b.add(new THREE.Mesh(geoBadan, mtBurung));
    const sayap = [-1, 1].map((s) => {
      const g = new THREE.BufferGeometry(); buang.push(g);
      g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.24, 0, 0, -0.18, s * 0.6, 0, 0.02,
        0, 0, -0.18, s * 1.15, 0, -0.34, s * 0.6, 0, 0.02], 3));
      const m = new THREE.Mesh(g, mtBurung); b.add(m); return m;
    });
    return { b, sayap, x: 0, y: 0, z: 0, fase: 0 };
  });
  const kawanan = { tunggu: 2, ikut: 0, x: 0, arah: 1, laju: 5 };
  hidup.push((t, dt) => {
    const k = kawanan;
    if (!k.ikut) {
      k.tunggu -= dt;
      if (k.tunggu > 0) return;
      k.ikut = 2 + Math.floor(Math.random() * 6); k.arah = Math.random() < 0.5 ? -1 : 1;
      k.x = k.arah > 0 ? -60 : 42; k.laju = acak(4, 7.5);
      const tinggiTerbang = acak(38, 52);
      burung.forEach((u, i) => {
        const baris = Math.ceil(i / 2), sisi = i % 2 ? 1 : -1;
        u.x = -baris * acak(1.7, 2.5); u.y = tinggiTerbang + sisi * baris * acak(0.5, 1); u.z = -15 + sisi * baris * 0.8;
        u.fase = acak(0, 6.3); u.b.visible = i < k.ikut;
      });
    }
    k.x += k.arah * k.laju * dt;
    burung.forEach((u) => {
      u.b.position.set(k.x + u.x * k.arah, u.y + Math.sin(t * 1.3 + u.fase) * 0.5, u.z);
      u.b.rotation.y = k.arah * Math.PI / 2;
      const kepak = Math.sin(t * 9 + u.fase) * (Math.sin(t * 0.9 + u.fase) > 0.3 ? 0.1 : 0.65);
      u.sayap.forEach((s, n) => { s.rotation.z = (n ? 1 : -1) * kepak; });
    });
    if (k.x * k.arah > (k.arah > 0 ? 55 : 75)) { k.ikut = 0; k.tunggu = acak(6, 22); burung.forEach((u) => { u.b.visible = false; }); }
  });
  // lampu jalan: tiang meruncing, lengan melengkung, kepala lampu dengan pendar
  const txPendar = kanvas(128, 128, (k) => bulatan(k, 64, 64, 62, "rgba(255,226,140,0.75)", "rgba(255,226,140,0)"));
  const mtPendar = new THREE.SpriteMaterial({ map: txPendar, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  buang.push(mtPendar);
  [-26, -12, 2, 16].forEach((x) => {
    const g = kelompok(x, -0.5, 57.2);
    tabung(g, 0.3, 0.36, 0.45, 0x334155, 0, 0.22, 0);
    tabung(g, 0.09, 0.17, 5.4, 0x475569, 0, 3, 0);
    const lengkung = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 5.6, 0), new THREE.Vector3(0, 6.7, 0), new THREE.Vector3(0, 6.35, -1.5));
    rakit(g, new THREE.TubeGeometry(lengkung, 18, 0.085, 8), 0x475569, 0, 0, 0);
    rakit(g, geoBulat(0.5, 0.26, 0.9, 0.12), 0x334155, 0, 6.3, -1.75);
    lampuPadam(menyala(g, new THREE.BoxGeometry(0.34, 0.06, 0.6), 0xfff3c4, 0, 6.15, -1.75));
    const s = new THREE.Sprite(mtPendar); s.scale.set(1.8, 1.8, 1); s.position.set(0, 6.05, -1.75); g.add(s);
  });

  Object.assign(adg, { kanvas, bulatan, daftarAwan, burung, txPendar, mtPendar });
}
