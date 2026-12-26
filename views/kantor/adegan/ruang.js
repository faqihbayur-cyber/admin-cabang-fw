export function pasangRuang(adg) {
  const { THREE, host, scene, buang, BIRU, PUTIH, KAYU, ORANYE, GELAP, kubus, blok, pot, panelIkon, GAYA, chibi, stasiun } = adg;
  /* ---------- ruang per divisi ---------- */
  // tempel label: tulisan HTML supaya tetap tajam
  host.style.overflow = "hidden";
  const labels = [], orang = [], papanRuang = [];
  function tempel(html, x, y, z) {
    const el = document.createElement("div");
    el.className = "kt-lab"; el.innerHTML = html; host.appendChild(el);
    const l = { el, p: new THREE.Vector3(x, y, z) }; labels.push(l); return l;
  }
  const JABATAN = {
    direktur: "Direktur", penjadwal: "Penjadwal", editor: "Editor QC", cyber: "Cyber", penulis: "Penulis",
    desainer: "Desainer", sosmed: "Admin Sosmed", ob: "Office Boy", finance: "Finance", arsip: "Arsiparis",
    resepsionis: "Resepsionis", barista: "Barista", peneliti: "Peneliti AI", notulen: "Notulen"
  };
  // label di atas kepala: nama jabatan (muncul saat di-zoom) + bubble tugas
  function daftarkan(id, g, y, tangan) {
    const l = tempel(`<span class="kt-nama">${JABATAN[id]}</span><span class="kt-bub"></span>`, g.position.x, y + 3.8, g.position.z);
    const nm = l.el.firstChild; nm.style.display = "none";
    orang.push({ id, lab: l, i: orang.length, g, y, tangan, nm, bub: l.el.lastChild, kunci: "" });
  }
  const WARNA_MODE = { work: 0x22d3ee, wait: 0xf59e0b, alert: 0xef4444, party: 0x22c55e };
  function indikator(x, y, z) {
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    const bidang = (l, t, warna, opasitas, px, py, pz, induk = g) => {
      const geo = new THREE.PlaneGeometry(l, t);
      const mt = new THREE.MeshBasicMaterial({ color: warna, transparent: true, opacity: opasitas, depthWrite: false, toneMapped: false, fog: false });
      buang.push(geo, mt);
      const m = new THREE.Mesh(geo, mt); m.position.set(px, py, pz); induk.add(m); return m;
    };
    const aktif = new THREE.Group(); g.add(aktif); aktif.visible = false;
    const lantai = bidang(5, 3.6, 0x22d3ee, 0.4, 0, 0.09, 0.2, aktif); lantai.rotation.x = -Math.PI / 2;
    const layar = bidang(1.31, 0.78, 0x22d3ee, 0.95, 1, 2.15, -0.83, aktif); layar.rotation.y = -0.18;
    bidang(1.7, 0.24, 0x0f172a, 0.85, 1, 2.95, -0.84, aktif);
    const isi = bidang(0.6, 0.14, 0x22d3ee, 1, 1, 2.95, -0.82, aktif);
    return { aktif, lantai, layar, isi };
  }
  function nyalakan(m, mode, t) {
    m.aktif.visible = mode !== "idle";
    if (mode === "idle") return;
    [m.lantai, m.layar, m.isi].forEach((x) => x.material.color.setHex(WARNA_MODE[mode]));
    m.layar.material.opacity = mode === "alert" && Math.sin(t * 8) < 0 ? 0.25 : 0.95;
    m.lantai.material.opacity = 0.3 + Math.sin(t * 3) * 0.1;
    m.isi.scale.x = mode === "work" ? 1 : 2.6;
    m.isi.position.x = mode === "work" ? 1 + Math.sin(t * 2.5) * 0.48 : 1;
  }
  function karyawan(id, x, y, z) {
    const { g, tangan, kakiDuduk } = stasiun(x, y, z, id);
    daftarkan(id, g, y, tangan);
    orang[orang.length - 1].meja = indikator(x, y, z);
    orang[orang.length - 1].kakiDuduk = kakiDuduk;
  }
  // staf berdiri (tanpa meja), diberi kaki supaya tidak melayang
  function staf(id, x, y, z, baju) {
    const { g, tangan } = chibi(x, y, z, GAYA[id] || baju);
    [-0.25, 0.25].forEach((d) => {
      kubus(0.3, 0.66, 0.35, GELAP, d, 0.33, 0, g);
      kubus(0.34, 0.16, 0.48, 0x111111, d, 0.08, 0.07, g);
    });
    daftarkan(id, g, y, tangan);
    return g;
  }
  function kursi(x, y, z, arah) {
    kubus(0.9, 0.2, 0.9, GELAP, x, y + 0.75, z);
    kubus(0.9, 1.1, 0.18, GELAP, x, y + 1.35, z + arah * 0.45);
    kubus(0.15, 0.7, 0.15, GELAP, x, y + 0.35, z);
  }
  function lemari(x, y) {
    blok(x - 1.4, x + 1.4, y, y + 1.8, -7.15, -6.2, KAYU);
    for (let i = 0; i < 12; i++) {
      const bx = x - 1.15 + (i % 6) * 0.42, by = y + 0.2 + Math.floor(i / 6) * 0.8;
      blok(bx, bx + 0.3, by, by + 0.6, -6.2, -6.1, [BIRU, ORANYE, PUTIH][i % 3]);
    }
  }
  const KARPET = {
    "Admin Sosmed": 0xbfdbfe, "Penjadwal": 0xfde68a, "Editor QC": 0xddd6fe, "Finance": 0xbbf7d0,
    "Direktur": 0xfecaca, "Cyber": 0xa5f3fc, "Desainer": 0xfbcfe8, "Penulis": 0xfed7aa,
    "Ruang Santai": 0xd9f99d
  };
  const lampu = [];
  function lampuRuang(id, x0, x1, y) {
    const g = new THREE.Group(); g.position.set((x0 + x1) / 2, y, 0); scene.add(g);
    const geo = new THREE.PlaneGeometry(x1 - x0 - 0.6, 6.6);
    const mt = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    buang.push(geo, mt);
    const m = new THREE.Mesh(geo, mt); m.position.set(0, 3.5, -6.95); g.add(m);
    lampu.push({ id, mt });
  }
  // [lantai y, z meja, [x kiri, x kanan, nama ruang, id karyawan]]
  [[-0.6, 1.5, [[-9, -0.7, "Resepsionis"], [-0.7, 7.6, "Ruang Santai"], [7.6, 16, "Cafe"]]],
   [6.4, 1.5, [[-9, -0.7, "Penjadwal", "penjadwal"], [-0.7, 7.6, "Editor QC", "editor"], [7.6, 16, "Finance"]]],
   [13.4, 1.5, [[-9, -0.7, "Admin Sosmed", "sosmed"], [-0.7, 7.6, "Arsip"], [7.6, 16, "Cyber", "cyber"]]],
   [20.4, 0.8, [[-12, -3, "Desainer", "desainer"], [-3, 6, "Penulis", "penulis"], [6, 16, "Lab AI"]]],
   [28.1, -1.5, [[-6, 1.5, "Direktur", "direktur"], [1.5, 14, "Ruang Rapat"]]]          // lantai 5
  ].forEach(([y, zm, daftar]) => daftar.forEach(([x0, x1, nama, id]) => {
    const cx = (x0 + x1) / 2;
    blok(x0 + 0.2, x1 - 0.2, y + 5.1, y + 6.2, -7.2, -7.1, ORANYE);   // pita warna ruang
    if (nama !== "Direktur") panelIkon(nama, cx + 2.1, y + 3.1, -7.02);
    pot(x1 - 1.2, y, -5.6);
    const karpet = KARPET[nama];                                     // warna lantai penanda divisi
    if (karpet) blok(cx - 2.8, cx + 2.8, y, y + 0.04, zm - 2.3, zm + 1.9, karpet);
    papanRuang.push({ nama, x: cx, y });
    if (!["Lab AI", "Ruang Rapat", "Cafe", "Ruang Santai", "Penulis", "Desainer"].includes(nama)) lemari(x1 - 2.4, y);
    lampuRuang(id, x0, x1, y);
    if (id) karyawan(id, cx, y, zm);
    if (nama === "Finance") karyawan("finance", cx, y, zm);
  }));

  Object.assign(adg, { labels, orang, papanRuang, nyalakan, karyawan, staf, kursi, lemari, lampu });
}
