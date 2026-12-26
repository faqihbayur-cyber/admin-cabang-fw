export function pasangLantai(adg) {
  const { THREE, scene, BIRU, blok, papanLogo, labels, orang } = adg;
  /* ---------- tinggi lantai: bagian atas tiap ruangan diregangkan, perabot tetap ---------- */
  const TAMBAH = 2;                                                // tambahan tinggi per lantai
  const tinggi = (y) => {
    const n = Math.max(0, Math.floor((y + 0.61) / 7)), sisa = y + 0.6 - 7 * n;
    return y + TAMBAH * (n + Math.max(0, Math.min(1, (sisa - 4.4) / 1.7)));
  };
  const rata = (y) => -0.6 + (y + 0.6) * (7 + TAMBAH) / 7;         // tangga diregangkan merata
  const titik = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.children.forEach((m) => {
    if (!m.isMesh && !m.isGroup) return;
    const kotak = new THREE.Box3().setFromObject(m);
    if (kotak.min.z >= 19 || kotak.max.x < -19.5 || kotak.min.x > 17.5) return;   // halaman tidak diubah
    if (m.isGroup) { m.position.y = tinggi(m.position.y); return; }
    if (m.userData.logo && (m.position.y < 20 || m.position.y > 29)) { m.position.y = tinggi(m.position.y); return; }   // logo dinding tidak diregangkan
    const papan = m.userData.naik || (kotak.min.y >= 20.3 &&      // papan logo / papan nama fasad: naik utuh
      kotak.min.z > 2.5 && kotak.max.z < 2.9 && kotak.min.x > -0.5 && kotak.max.x < 7.9);
    const geser_ = m.userData.naik || tinggi(20.4) - 20.4, pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      titik.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      titik.y = papan ? titik.y + geser_ : (m.userData.tangga ? rata(titik.y) : tinggi(titik.y));
      m.worldToLocal(titik); pos.setXYZ(i, titik.x, titik.y, titik.z);
    }
    pos.needsUpdate = true; m.geometry.computeBoundingSphere();
  });
  labels.forEach((l) => { l.p.y = tinggi(l.p.y); });
  orang.forEach((o) => { o.y = tinggi(o.y); o.tl = o.lab.p.y - o.y; });

  /* ---------- papan logo di puncak gedung, tengah atap lantai 5 (koordinat sesudah diregangkan) ---------- */
  [1.6, 6].forEach((x) => blok(x, x + 0.4, 45.1, 46.2, -2.2, -1.8, BIRU));
  blok(0.1, 7.9, 46, 50.2, -2.35, -1.7, BIRU);
  papanLogo(4, 48.1, -1.64, 7.4, 3.8);

  Object.assign(adg, { tinggi });
}
