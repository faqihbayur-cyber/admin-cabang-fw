import { getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js";

/* ---------- Panggilan ke server ---------- */
let _panggil = null;
export async function panggil(data) {
  if (!_panggil) _panggil = httpsCallable(getFunctions(getApp(), "asia-southeast2"), "kontenWeb", { timeout: 300000 });
  const r = await _panggil(data);
  return r.data || {};
}
export function bacaFile(file) {            // File -> base64 (tanpa awalan data:)
  return new Promise((ok, gagal) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(",")[1] || "");
    fr.onerror = () => gagal(new Error("File tidak bisa dibaca"));
    fr.readAsDataURL(file);
  });
}
export function kecilkan(file) {            // foto -> JPEG maks 1600px supaya ringan dikirim
  return new Promise((ok, gagal) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k));
      const h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      ok({ mime: "image/jpeg", b64: c.toDataURL("image/jpeg", 0.85).split(",")[1] });
    };
    img.onerror = () => { URL.revokeObjectURL(url); gagal(new Error("Foto tidak bisa dibaca")); };
    img.src = url;
  });
}
const BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export function tglPendek(t) {
  const m = String(t || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Number(m[3]) + " " + BLN[Number(m[2]) - 1] : String(t || "");
}
export function pesanError(err) {
  const kode = String((err && err.code) || "");
  if (kode.includes("not-found")) return "Fungsi kontenWeb belum aktif di server (belum di-deploy).";
  if (kode.includes("permission-denied")) return "Akun ini tidak punya izin untuk Kantor AI.";
  if (kode.includes("unauthenticated")) return "Sesi login habis. Muat ulang halaman lalu login lagi.";
  if (kode.includes("failed-precondition")) return String((err && err.message) || "Gagal diproses.");
  if (kode.includes("unavailable") || kode.includes("deadline")) return "Koneksi ke server bermasalah. Coba lagi sebentar.";
  return "Gagal: " + String((err && err.message) || "tidak diketahui");
}
