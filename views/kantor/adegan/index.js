import { pasangJadwal } from "./jadwal.js";
import { pasangSorot } from "./sorot.js";
import { pasangWarga } from "./warga.js";
import { pasangMushola } from "./mushola.js";
import { pasangAlat } from "./alat.js";
import { pasangGedung } from "./gedung.js";
import { pasangHalaman } from "./halaman.js";
import { pasangKarakter } from "./karakter.js";
import { pasangRuang } from "./ruang.js";
import { pasangPerabot } from "./perabot.js";
import { pasangProperti } from "./properti.js";
import { pasangLantai } from "./lantai.js";
import { pasangLift } from "./lift.js";
import { pasangTanaman } from "./tanaman.js";
import { pasangLingkungan } from "./lingkungan.js";
import { pasangKota } from "./kota.js";
import { pasangSuasana } from "./suasana.js";
import { pasangKurir } from "./kurir.js";
import { pasangWaktu } from "./waktu.js";
import { pasangLampu } from "./lampu.js";
import { pasangKamera } from "./kamera.js";
import { pasangAnimasi } from "./animasi.js";

export function buatAdegan(THREE, host) {
  const adg = { THREE, host };
  // urutan ini penting: bagian bawah memakai hasil bagian di atasnya
  pasangAlat(adg);
  pasangGedung(adg);
  pasangHalaman(adg);
  pasangKarakter(adg);
  pasangRuang(adg);
  pasangPerabot(adg);
  pasangProperti(adg);
  pasangLantai(adg);
  pasangLift(adg);
  pasangTanaman(adg);
  pasangMushola(adg);
  pasangLingkungan(adg);
  pasangKota(adg);
  pasangSuasana(adg);
  pasangKurir(adg);
  pasangWaktu(adg);
  pasangLampu(adg);
  pasangKamera(adg);
  pasangJadwal(adg);
  pasangWarga(adg);
  pasangSorot(adg);
  pasangAnimasi(adg);

  return {
    setPeran(map) { adg.peran = map; },
    dispose() {
      const { ro, io, buang, mats, renderer, labels, canvas, chip, panggung } = adg;
      adg.berhenti(); adg.hapusSorot(); ro.disconnect(); io.disconnect();
      buang.forEach((x) => x.dispose()); Object.values(mats).forEach((m) => m.dispose());
      renderer.dispose(); renderer.forceContextLoss();
      labels.forEach((l) => l.el.remove()); canvas.remove(); chip.remove();
      panggung.classList.remove("kt-zoomed");
    }
  };
}
