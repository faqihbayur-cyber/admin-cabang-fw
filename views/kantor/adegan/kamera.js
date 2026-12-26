export function pasangKamera(adg) {
  const { host, panggung, PERSPEKTIF, J, renderer, canvas, cam } = adg;
  /* kamera, geser, cubit */
  const YAW = 0.5, PITCH = 0.22, kam = { x: 2, y: 19.5, z: 5, zoom: 1.13, s: 0 };   // tampilan awal: fokus ke gedung
  const AWAL = { ...kam };
  adg.lebarHost = 1; adg.tinggiHost = 1;                                // disimpan supaya layout tidak dibaca tiap frame
  const luncur = { x: 0, y: 0 };                                    // inersia, piksel per detik
  adg.pulangY = false; adg.sentuhAkhir = 0; let pernahCubit = false; let jarak = 0;
  const jepitKam = (v, a, b) => Math.max(a, Math.min(b, v));
  const perPiksel = (z) => (cam.right - cam.left) / z / adg.lebarHost;
  // s = geseran kiri-kanan di layar, jadi saat mentok tidak berbelok miring
  function taruhKam(s, y) {
    kam.s = jepitKam(s, -30, 26);
    kam.y = jepitKam(y, 0, 40);
    kam.x = AWAL.x + kam.s * Math.cos(YAW);
    kam.z = AWAL.z - kam.s * Math.sin(YAW);
  }
  function geser(dx, dy) {
    const u = perPiksel(kam.zoom);
    taruhKam(kam.s - u * dx, kam.y + u * dy / Math.cos(PITCH));
  }
  function setZoom(z, cx, cy) {                                     // cx, cy = titik yang dipertahankan
    const lama = kam.zoom, baru = jepitKam(z, 0.65, 5);
    if (baru === lama) return;
    kam.zoom = baru;
    panggung.classList.toggle("kt-zoomed", baru > 1.35);
    const r = canvas.getBoundingClientRect(), d = perPiksel(lama) - perPiksel(baru);
    taruhKam(kam.s + (cx - r.left - r.width / 2) * d, kam.y - (cy - r.top - r.height / 2) * d / Math.cos(PITCH));
    adg.pulangY = baru <= 1.35 && (baru < lama || adg.pulangY);             // kembali ke tengah secara halus
  }
  const ptrs = new Map();
  const jarak2 = () => { const a = [...ptrs.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); };
  const tengah = () => { const a = [...ptrs.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; };
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
    luncur.x = luncur.y = 0; adg.pulangY = false; adg.sentuhAkhir = performance.now();
    if (ptrs.size === 2) { jarak = jarak2(); pernahCubit = true; }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, sela = Math.max(8, e.timeStamp - p.t);
    const awalCubit = ptrs.size === 2 ? tengah() : null;
    p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp; adg.sentuhAkhir = performance.now();
    if (ptrs.size === 1) {
      geser(dx, dy);
      if (!pernahCubit) {
        luncur.x = luncur.x * 0.3 + (dx * 1000 / sela) * 0.7;
        luncur.y = luncur.y * 0.3 + (dy * 1000 / sela) * 0.7;
      }
    } else if (awalCubit) {
      const m = tengah(), d = jarak2();
      geser(m.x - awalCubit.x, m.y - awalCubit.y);
      if (jarak) setZoom(kam.zoom * d / jarak, m.x, m.y);
      jarak = d;
    }
  });
  const lepas = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId); adg.sentuhAkhir = performance.now();
    jarak = ptrs.size === 2 ? jarak2() : 0;
    if (!ptrs.size) {
      if (pernahCubit || e.type !== "pointerup" || e.timeStamp - p.t > 80) luncur.x = luncur.y = 0;
      pernahCubit = false;
    }
  };
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((n) => canvas.addEventListener(n, lepas));
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault(); adg.sentuhAkhir = performance.now();
    setZoom(kam.zoom * Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener("webglcontextrestored", () => { renderer.shadowMap.needsUpdate = true; adg.perluGambar = true; });
  const bangun = () => { if (!document.hidden) adg.perluGambar = true; };   // balik ke aplikasi
  document.addEventListener("visibilitychange", bangun);
  function gerakKamera(dt) {
    if (ptrs.size) return;
    if (Math.hypot(luncur.x, luncur.y) > 8) {
      geser(luncur.x * dt, luncur.y * dt);
      const redam = Math.exp(-5 * dt); luncur.x *= redam; luncur.y *= redam;
    } else luncur.x = luncur.y = 0;
    if (adg.pulangY) {
      taruhKam(kam.s, kam.y + (19.5 - kam.y) * Math.min(1, 7 * dt));
      if (Math.abs(kam.y - 19.5) < 0.05) adg.pulangY = false;
    }
  }

  function ukur() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), a = w / h;
    adg.lebarHost = w; adg.tinggiHost = h;
    renderer.setSize(w, h, false);
    adg.perluGambar = true;                                  // ukuran berubah = kanvas kosong, gambar lagi
    const t = Math.max(29.5, 29.5 / a);
    cam.left = -t * a; cam.right = t * a; cam.top = t; cam.bottom = -t;   // dipakai juga sebagai acuan di mode perspektif
    if (PERSPEKTIF) { cam.aspect = a; cam.fov = 2 * Math.atan(t / J) * 180 / Math.PI; }
  }
  const ro = new ResizeObserver(ukur); ro.observe(host); ukur();

  Object.assign(adg, { YAW, PITCH, kam, AWAL, luncur, ptrs, gerakKamera, ro });
}
