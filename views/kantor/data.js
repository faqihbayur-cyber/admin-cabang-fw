export const MACET_MS = 10 * 60 * 1000;      // tugas "bekerja" lebih dari 10 menit tanpa perubahan = dianggap macet
export const GAGAL_MS = 60 * 60 * 1000;      // tugas gagal ditampilkan selama 1 jam
export const PARTY_MS = 60 * 1000;           // perayaan setelah tayang selama 1 menit

/* ---------- Helper ---------- */
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}
export function relatif(ms) {
  if (!ms) return "-";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}

/* ---------- Logika data (murni, bisa diuji) ---------- */
export const ROLES = ["direktur", "penjadwal", "editor", "cyber", "penulis", "desainer", "sosmed", "ob"];
const PRI = { idle: 0, wait: 1, party: 2, work: 3, alert: 4 };

// Tahap sebuah tugas. Tugas lama (sebelum field "tahap" ada) diturunkan dari status.
export function tahapDari(t) {
  switch (t.status) {
    case "gagal": return "gagal";
    case "menunggu_approval": return "menunggu";
    case "tayang": return "selesai";
    case "dibatalkan": return "selesai";
    case "disetujui": return t.tahap || "selesai";
    case "memproses": return t.tahap || "menulis";
    case "dikerjakan": return t.tahap || "menerima";
    default: return t.tahap || "menerima";
  }
}

// Peta peran -> { mode: idle|work|wait|alert|party, teks }
export function hitungPeran(tugas, now, opsi) {
  const out = {};
  ROLES.forEach((id) => { out[id] = { mode: "idle", teks: "" }; });
  const set = (id, mode, teks) => {
    if (PRI[mode] > PRI[out[id].mode]) out[id] = { ...out[id], mode, teks };
  };
  const online = !(opsi && opsi.online === false);
  let menunggu = 0, aktif = 0, gagalN = 0, macetN = 0;
  let noMenunggu = "";

  for (const t of tugas) {
    const tahap = tahapDari(t);
    const umur = now - (t.ms || 0);
    const no = "#" + t.id;

    if (tahap === "menunggu") {
      menunggu++; noMenunggu = no;
      if (Array.isArray(t.peringatan) && t.peringatan.length) set("editor", "work", `Cek kata sensitif ${no}`);
      if (t.fbError) set("cyber", "alert", `Facebook menolak ${no}`);
      continue;
    }
    if (tahap === "gagal") {
      if (umur < GAGAL_MS) { gagalN++; set("direktur", "alert", `Tugas ${no} gagal`); set("cyber", "alert", `Tugas ${no} gagal, cek log`); }
      continue;
    }
    if (tahap === "selesai") {
      if (t.status === "tayang" && umur < PARTY_MS) set("sosmed", "party", `Tayang! ${no}`);
      continue;
    }

    let peran = null, teks = "";
    if (tahap === "menerima") {
      peran = t.sumber === "kalender" ? "penjadwal" : "direktur";
      teks = (t.sumber === "kalender" ? "Menyiapkan tugas harian " : "Menerima perintah ") + no;
    } else if (tahap === "menulis") { peran = "penulis"; teks = "Menulis caption " + no; }
    else if (tahap === "mendesain") { peran = "desainer"; teks = "Membuat gambar " + no; }
    else if (tahap === "memposting") { peran = "sosmed"; teks = "Memposting ke fanspage " + no; }
    if (!peran) continue;
    aktif++;

    if (umur > MACET_MS) { macetN++; set(peran, "alert", `Tugas ${no} macet?`); set("cyber", "alert", `Tugas ${no} macet?`); }
    else set(peran, "work", teks);
  }

  if (menunggu > 0) {
    set("direktur", "wait", menunggu === 1
      ? `Menunggu persetujuanmu ${noMenunggu}`
      : `Menunggu persetujuanmu (${menunggu} tugas)`);
  }
  if (!online) set("cyber", "alert", "Koneksi ke bot terputus");
  out.cyber.info = { aktif, gagal: gagalN, macet: macetN, online };
  return out;
}

const LABEL_TAHAP = {
  menerima: "Diterima", menulis: "Menulis caption", mendesain: "Membuat gambar",
  menunggu: "Menunggu persetujuan", memposting: "Memposting"
};
export function labelStatus(t) {
  if (t.status === "tayang") return "Tayang di fanspage";
  if (t.status === "dibatalkan") return "Dibatalkan";
  if (t.status === "gagal") return "Gagal";
  if (t.status === "disetujui" && tahapDari(t) === "selesai") return "Disetujui";
  return LABEL_TAHAP[tahapDari(t)] || t.status || "-";
}
export const LABEL_JENIS = { gambar: "Gambar", caption: "Teks", video: "Video" };

export const jam = (ms) => {
  if (!ms) return "";
  const d = new Date(ms);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
};

export const _test = { tahapDari, hitungPeran };
