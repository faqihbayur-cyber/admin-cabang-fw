import { esc } from "./data.js";
import { panggil, bacaFile, tglPendek, pesanError } from "./server.js";

export function pasangKalender(el, batal) {
  const kalEl = el.querySelector("#ktKal");
  const kalIsi = el.querySelector("#ktKalIsi");
  const kalErr = el.querySelector("#ktKalErr");
  const kalFile = el.querySelector("#ktKalFile");
  let kalDraf = null;                // hasil baca kalender yang menunggu disimpan
  let kalDaftar = null;              // kalender tersimpan (null = belum dimuat)
  let kalSibuk = false;

  /* --- kalender konten --- */
  function gambarKal() {
    if (kalDraf) {
      const baris = kalDraf.map((h) =>
        `<div class="kt-kal-baris"><b>${esc(tglPendek(h.tanggal))}</b><span>${esc(h.tema || "-")}</span><span class="kt-jenis">${esc(h.jenis)}${h.adaCaption ? " · caption ok" : ""}</span></div>`
      ).join("");
      kalIsi.innerHTML = `
        <div class="kt-note">Terbaca ${kalDraf.length} hari. Cek dulu, kalau ada yang salah perbaiki filenya lalu unggah ulang.</div>
        <div class="kt-kal-daftar">${baris}</div>
        <div class="kt-aksi">
          <button type="button" class="kt-btn kt-btn-utama" data-kal="simpan">Simpan kalender</button>
          <button type="button" class="kt-btn kt-btn-bahaya" data-kal="buang">Buang</button>
        </div>`;
    } else if (kalDaftar === null) {
      kalIsi.innerHTML = `<div class="kt-note">Memuat kalender…</div>`;
    } else if (!kalDaftar.length) {
      kalIsi.innerHTML = `<div class="kt-note">Belum ada kalender tersimpan. Unggah file ide bulanan (docx, pdf, atau txt). Tiap pagi jam 07.00 postingan hari itu otomatis disiapkan.</div>`;
    } else {
      const baris = kalDaftar.map((h) => {
        const siap = h.status === "menunggu";
        const st = siap ? "Terjadwal" : (h.nomor ? "Sudah jadi #" + h.nomor : "Sudah dibuat");
        const tombol = siap ? `<button type="button" class="kt-btn kt-btn-kecil" data-kal="hari" data-tgl="${esc(h.tanggal)}">Siapkan sekarang</button>` : "";
        return `<div class="kt-kal-baris"><b>${esc(tglPendek(h.tanggal))}</b><span>${esc(h.tema || "-")}</span><span class="kt-jenis">${esc(h.jenis)} · ${esc(st)}</span>${tombol}</div>`;
      }).join("");
      kalIsi.innerHTML = `<div class="kt-kal-daftar">${baris}</div>`;
    }
    kalIsi.querySelectorAll("button").forEach((b) => { b.disabled = kalSibuk; });
  }

  async function kalJalankan(data, tulisan) {
    if (kalSibuk) return null;
    kalErr.textContent = "";
    kalSibuk = true;
    if (tulisan) kalErr.textContent = tulisan;
    gambarKal();
    try {
      const r = await panggil(data);
      kalErr.textContent = "";
      return r;
    } catch (err) {
      console.error(err);
      kalErr.textContent = pesanError(err);
      return null;
    } finally {
      kalSibuk = false;
      if (!batal()) gambarKal();
    }
  }

  async function kalMuat() {
    const r = await kalJalankan({ aksi: "kalenderDaftar" });
    if (r) kalDaftar = r.daftar || [];
    else if (kalDaftar === null) kalDaftar = [];
    if (!batal()) gambarKal();
  }

  kalFile.addEventListener("change", async () => {
    const f = kalFile.files && kalFile.files[0];
    kalFile.value = "";
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { kalErr.textContent = "File terlalu besar (maksimal 5 MB)."; return; }
    if (!/\.(docx|pdf|txt|md)$/i.test(f.name)) { kalErr.textContent = "Pakai file docx, pdf, txt, atau md."; return; }
    let b64;
    try { b64 = await bacaFile(f); } catch (err) { kalErr.textContent = pesanError(err); return; }
    const r = await kalJalankan({ aksi: "kalenderBaca", nama: f.name, mime: f.type || "", b64 }, "Membaca kalender, tunggu sebentar…");
    if (!r) return;
    if (!r.hari || !r.hari.length) { kalErr.textContent = "Tidak ada tanggal yang terbaca. Pastikan tiap ide ada tanggalnya."; return; }
    kalDraf = r.hari;
    gambarKal();
  });

  kalEl.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-kal]");
    if (!b || kalSibuk) return;
    const aksi = b.dataset.kal;
    if (aksi === "muat") { await kalMuat(); return; }
    if (aksi === "buang") {
      if (await kalJalankan({ aksi: "kalenderBuang" })) { kalDraf = null; gambarKal(); }
      return;
    }
    if (aksi === "simpan") {
      const r = await kalJalankan({ aksi: "kalenderSimpan" });
      if (!r) return;
      kalDraf = null;
      kalErr.textContent = r.kosong ? "Draf sudah tidak ada. Unggah ulang." :
        `Tersimpan ${r.tersimpan} hari.` + (r.dilewati ? ` (${r.dilewati} tanggal dilewati karena sudah dikerjakan)` : "");
      await kalMuat();
      return;
    }
    if (aksi === "hari") {
      const tgl = b.dataset.tgl;
      if (!window.confirm(`Siapkan postingan tanggal ${tglPendek(tgl)} sekarang? Hasilnya muncul di daftar tugas.`)) return;
      const r = await kalJalankan({ aksi: "kalenderHari", tanggal: tgl });
      if (r) {
        kalErr.textContent = r.hasil === "ok" ? `Tugas #${r.nomor} dibuat. Hasilnya menyusul di bawah.` :
          (r.hasil === "sudah" ? "Tanggal itu sudah dibuat." : "Tanggal itu tidak ada di kalender.");
        await kalMuat();
      }
    }
  });
  gambarKal();
  kalMuat();
}
