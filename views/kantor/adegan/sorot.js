// Sorot karakter: mouse diarahkan (HP: tap) -> berhenti, menengok, melambai, dan bicara.
const KALIMAT = [
  [/editor/i, "Cek konten dulu sebelum tayang."],
  [/direktur|owner|ceo|manajer|manager/i, "Pantau terus, jangan kendor!"],
  [/keuangan|finance|akun|kasir/i, "Lagi cocokkan setoran nih."],
  [/marketing|konten|desain|kreatif/i, "Konten hari ini harus naik!"],
  [/admin|cs|customer|resepsionis/i, "Lagi rekap orderan nih."],
  [/barista|kopi/i, "Mau kopi, Bos?"],
  [/peneliti|lab|quality|qc/i, "Cek kualitas air dulu ya."],
];

export function pasangSorot(adg) {
  const { THREE, cam, canvas, orang } = adg;
  const ray = new THREE.Raycaster(), titik = new THREE.Vector2(), v = new THREE.Vector3();
  const balon = document.createElement("div");
  balon.style.cssText = "position:absolute;left:0;top:0;display:none;pointer-events:none;z-index:9";
  const nama = document.createElement("b"), isi = document.createElement("div");
  const kotak = document.createElement("div"), sinar = document.createElement("div");
  kotak.style.cssText = "position:relative;padding:3px 8px 4px;font:9px/1.35 ui-monospace,monospace;color:#d8fbff;white-space:nowrap;" +
    "text-align:center;text-shadow:0 0 4px #22d3ee;border-radius:6px;" +
    "background:rgba(4,22,40,.72);" +
    "box-shadow:0 0 8px rgba(34,211,238,.7),inset 0 0 8px rgba(34,211,238,.35)";
  nama.style.cssText = "display:block;font-size:8px;letter-spacing:1.5px;text-transform:uppercase;color:#67e8f9";
  sinar.style.cssText = "width:22px;height:14px;margin:0 auto;clip-path:polygon(0 0,100% 0,50% 100%);" +
    "background:linear-gradient(rgba(34,211,238,.55),rgba(34,211,238,0))";
  kotak.append(nama, isi); balon.append(kotak, sinar); canvas.parentElement.appendChild(balon);
  function munculkan() {                                         // efek proyeksi hologram
    if (!kotak.animate) return;
    kotak.animate([{ opacity: 0, transform: "scaleY(.05)" }, { opacity: 1, transform: "scaleY(1.1)", offset: 0.6 },
      { opacity: 0.5, offset: 0.75 }, { opacity: 1, transform: "scaleY(1)" }], { duration: 260 });
  }
  let aktif = null, sampai = 0, hadapAwal = 0, turun = null;

  function daftarSasaran() {
    const kantor = orang.map((o) => {
      const jabatan = o.nm.textContent.trim() || o.id;
      const peran = adg.peran && adg.peran[o.id];
      const cocok = KALIMAT.find(([pola]) => pola.test(jabatan + " " + o.id));
      return { g: o.g, o, nama: jabatan, teks: (peran && peran.teks) || (cocok ? cocok[1] : "Lagi kerja nih, Bos!") };
    });
    return [...kantor, ...adg.sasaranPabrik,
      { g: adg.satpam.g, nama: "Satpam", teks: "Siap, area aman!" },
      { g: adg.pk, nama: "Kurir Galon", teks: "Galon datang, Bos!" },
      { g: adg.motor, nama: "Kurir Galon", teks: "Otw antar, Bos!" }];
  }
  const tampak = (g) => { for (let x = g; x; x = x.parent) if (!x.visible) return false; return true; };
  function cari(e) {
    const r = canvas.getBoundingClientRect();
    titik.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(titik, cam);
    let kena = null, dekat = Infinity;
    daftarSasaran().forEach((s) => {
      if (!tampak(s.g)) return;
      const h = ray.intersectObject(s.g, true).find((x) => x.object.isMesh);
      if (h && h.distance < dekat) { dekat = h.distance; kena = s; }
    });
    return kena;
  }
  function pilih(s, lama) {
    sampai = lama ? performance.now() + lama : 0;
    if ((s && s.g) === (aktif && aktif.g)) return;
    if (aktif) {
      aktif.g.rotation.y = hadapAwal;
      if (aktif.o) aktif.o.tangan.forEach((a) => { a.rotation.z = 0; });
    }
    aktif = s; adg.sorot = s ? s.g : null;
    canvas.style.cursor = s ? "pointer" : "";
    balon.style.display = s ? "" : "none";
    if (s) { hadapAwal = s.g.rotation.y; nama.textContent = s.nama; isi.textContent = s.teks; munculkan(); }
  }
  const gerakMouse = (e) => { if (e.pointerType === "mouse" && !e.buttons) pilih(cari(e)); };
  canvas.addEventListener("pointermove", gerakMouse);
  canvas.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") pilih(null); });
  canvas.addEventListener("pointerdown", (e) => { turun = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse" && turun && Math.hypot(e.clientX - turun[0], e.clientY - turun[1]) < 8) pilih(cari(e), 3000);
  });

  adg.gambarSorot = (t) => {                                     // dipanggil setelah semua gerakan lain
    if (!aktif) return;
    if ((sampai && performance.now() > sampai) || !tampak(aktif.g)) return pilih(null);
    const { g, o } = aktif;
    if (g !== adg.motor) {
      g.rotation.y = 0.5;                                        // menengok ke kamera
      if (o) { const a = o.tangan[1]; a.position.y = 1.75; a.rotation.x = 0; a.rotation.z = 2.5 + Math.sin(t * 9) * 0.35; }
    }
    g.getWorldPosition(v); v.y += 2.8; v.project(cam);
    const x = canvas.offsetLeft + (v.x + 1) / 2 * canvas.clientWidth, y = canvas.offsetTop + (1 - v.y) / 2 * canvas.clientHeight;
    balon.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  };
  adg.hapusSorot = () => balon.remove();
}
