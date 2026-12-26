// kantor.js — view Kantor AI: kantor 3D (voxel) yang bergerak sesuai tugas konten ASLI dari bot WA
// Data: konten_tugas dan konten_log dibaca langsung. Semua aksi (buat, setujui, koreksi, batal) lewat Cloud Function kontenWeb.
// Karakter hanya "bekerja" kalau memang ada tugas di tahap itu. Kalau tidak ada tugas, mereka santai.
import {
  collection, query, orderBy, limit, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { esc, relatif, tahapDari, hitungPeran, labelStatus, LABEL_JENIS, jam } from "./data.js";
import { panggil, kecilkan, pesanError } from "./server.js";
import { pasangKalender } from "./kalender.js";
import { buatAdegan } from "./adegan/index.js";
import { THREE_URL } from "./adegan/aset.js";

export const css = new URL("./kantor.css", import.meta.url).href;
export { tahapDari, hitungPeran, _test } from "./data.js";

const JENIS_BARU = [
  { id: "gambar", label: "Foto", hint: "Contoh: postingan air godogan buat ibu-ibu, hook soal capek godog air sendiri" },
  { id: "poster", label: "Poster", hint: "Contoh: poster promo galon, tulisan besar dan mencolok" },
  { id: "teks", label: "Teks saja", hint: "Contoh: caption singkat ajakan pesan air hari Senin" }
];
/* ---------- View ---------- */
export async function mount(el, ctx) {
  const db = ctx.db;
  el.innerHTML = `
    <div class="v-kt">
      <div class="kt-head">
        <span class="kt-dot" id="ktDot"></span>
        <span id="ktInfo">Menghubungkan ke bot…</span>
      </div>
      <div class="kt-overview"><b>Kantor AI Famili Water</b><span>5 lantai · pusat komando digital</span></div>
      <div class="kt-stage" id="ktStage"><div class="kt-loading">Memuat kantor…</div></div>
      <p class="kt-note">Geser untuk melihat seluruh kantor, cubit untuk zoom. Gerak karakter mengikuti data tugas asli; kalau tidak ada tugas, mereka santai.</p>

      <div class="kt-panel"><h2>Konten</h2>
      <h3 class="kt-h">Tugas</h3>
      <div class="kt-list" id="ktList"></div>
      <h3 class="kt-h">Chat konten</h3>
      <div class="kt-chat">
        <div class="kt-msgs" id="ktMsgs"><div class="kt-empty">Belum ada obrolan. Tulis tugas pertamamu di bawah.</div></div>
        <div class="kt-jenis-pilih" id="ktJenis"></div>
        <textarea class="kt-input" id="ktInput" rows="3" maxlength="1000"></textarea>
        <div class="kt-foto-row" id="ktFotoRow">
          <label class="kt-btn kt-btn-kecil" for="ktFile">+ Foto acuan</label>
          <input type="file" id="ktFile" accept="image/*" hidden>
          <span class="kt-foto-nama" id="ktFotoNama"></span>
          <button type="button" class="kt-btn kt-btn-kecil" id="ktFotoHapus" hidden>Hapus</button>
        </div>
        <div class="kt-kirim-row">
          <span class="kt-err" id="ktErr"></span>
          <button type="button" class="kt-btn kt-btn-utama" id="ktKirim">Kirim ke tim</button>
        </div>
        <p class="kt-note">Video belum otomatis: rekam dan unggah sendiri ke Facebook. Tayang ke fanspage hanya setelah kamu menekan Setujui.</p>
      </div>

      <details><summary class="kt-h">Kalender konten</summary>
      <div class="kt-chat" id="ktKal">
        <div class="kt-aksi">
          <label class="kt-btn kt-btn-utama" for="ktKalFile">Unggah kalender</label>
          <input type="file" id="ktKalFile" accept=".docx,.pdf,.txt,.md" hidden>
          <button type="button" class="kt-btn" data-kal="muat">Muat ulang</button>
        </div>
        <div id="ktKalIsi"></div>
        <span class="kt-err" id="ktKalErr"></span>
      </div>

    </details>
      </div>
    </div>`;

  const stage = el.querySelector("#ktStage");
  const dot = el.querySelector("#ktDot");
  const info = el.querySelector("#ktInfo");
  const listEl = el.querySelector("#ktList");
  const msgsEl = el.querySelector("#ktMsgs");
  const jenisEl = el.querySelector("#ktJenis");
  const inputEl = el.querySelector("#ktInput");
  const kirimBtn = el.querySelector("#ktKirim");
  const errEl = el.querySelector("#ktErr");
  const fotoRow = el.querySelector("#ktFotoRow");
  const fileEl = el.querySelector("#ktFile");
  const fotoNama = el.querySelector("#ktFotoNama");
  const fotoHapus = el.querySelector("#ktFotoHapus");

  let online = true;
  let tugas = [];
  let chat = [];
  let adegan = null;
  let peran = null;
  let batal = false;
  let jenis = "gambar";
  let sibuk = false;                 // sedang menunggu server
  let fotoAcuan = null;              // { mime, b64 } foto acuan yang dilampirkan
  const koreksiBuka = new Set();     // id tugas yang kotak koreksinya terbuka
  const draft = {};                  // catatan koreksi yang sedang diketik
  const gambarCache = new Map();     // "id:path" -> dataURL | "gagal" | "memuat"

  /* --- pilihan jenis --- */
  function gambarJenis() {
    jenisEl.innerHTML = JENIS_BARU.map((j) =>
      `<button type="button" class="kt-chip${j.id === jenis ? " on" : ""}" data-jenis="${j.id}">${esc(j.label)}</button>`
    ).join("");
    inputEl.placeholder = JENIS_BARU.find((j) => j.id === jenis).hint;
    fotoRow.hidden = jenis === "teks";
  }
  jenisEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-jenis]");
    if (!b) return;
    jenis = b.dataset.jenis;
    gambarJenis();
  });
  gambarJenis();

  function setErr(teks) { errEl.textContent = teks || ""; }
  function setSibuk(v) {
    sibuk = v;
    kirimBtn.disabled = v;
    kirimBtn.textContent = v ? "Mengirim…" : "Kirim ke tim";
    listEl.querySelectorAll("button").forEach((b) => { b.disabled = v; });
  }

  async function jalankan(data) {
    if (sibuk) return false;
    setErr("");
    setSibuk(true);
    try {
      await panggil(data);
      return true;
    } catch (err) {
      console.error(err);
      setErr(pesanError(err));
      return false;
    } finally {
      setSibuk(false);
    }
  }

  kirimBtn.addEventListener("click", async () => {
    const teks = inputEl.value.trim();
    if (teks.length < 5) { setErr("Tulis dulu maunya apa (minimal 5 huruf)."); return; }
    const data = { aksi: "buat", jenis, teks };
    if (fotoAcuan && jenis !== "teks") data.foto = fotoAcuan;
    if (await jalankan(data)) { inputEl.value = ""; hapusFoto(); }
  });

  function hapusFoto() {
    fotoAcuan = null;
    fileEl.value = "";
    fotoNama.textContent = "";
    fotoHapus.hidden = true;
  }
  fotoHapus.addEventListener("click", hapusFoto);
  fileEl.addEventListener("change", async () => {
    const f = fileEl.files && fileEl.files[0];
    if (!f) return;
    setErr("");
    try {
      fotoAcuan = await kecilkan(f);
      fotoNama.textContent = f.name;
      fotoHapus.hidden = false;
    } catch (err) {
      hapusFoto();
      setErr(pesanError(err));
    }
  });

  /* --- chat --- */
  function gambarChat() {
    if (!chat.length) return;
    const dasar = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 60;
    msgsEl.innerHTML = chat.map((m) =>
      `<div class="kt-msg ${m.dari === "saya" ? "me" : "bot"}">
         <div class="kt-msg-isi">${esc(m.detail)}</div>
         <div class="kt-msg-jam">${esc(jam(m.ms))}</div>
       </div>`
    ).join("");
    if (dasar) msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  /* --- gambar preview (diambil lewat server, tanpa ubah rules Storage) --- */
  function muatGambar(t) {
    const kunci = t.id + ":" + (t.gambarPath || "");
    if (!t.gambarPath || gambarCache.has(kunci)) return kunci;
    gambarCache.set(kunci, "memuat");
    panggil({ aksi: "gambar", nomor: t.id }).then((r) => {
      gambarCache.set(kunci, r && r.ada ? `data:${r.mime};base64,${r.b64}` : "gagal");
    }).catch((err) => {
      console.error(err);
      gambarCache.set(kunci, "gagal");
    }).finally(() => { if (!batal) gambarDaftar(); });
    return kunci;
  }

  /* --- kartu tugas --- */
  function tombolTugas(t) {
    if (t.adminPhone !== "web") return "";
    const id = esc(t.id);
    const video = t.jenis === "video";
    const b = [];
    if (t.status === "menunggu_approval") {
      b.push(`<button type="button" class="kt-btn kt-btn-utama" data-aksi="setuju" data-id="${id}">${video ? "Sudah ditangani" : "Setujui & tayangkan"}</button>`);
      b.push(`<button type="button" class="kt-btn" data-aksi="koreksi-buka" data-id="${id}">Koreksi</button>`);
      b.push(`<button type="button" class="kt-btn kt-btn-bahaya" data-aksi="batal" data-id="${id}">Batal</button>`);
    } else if (t.status === "gagal") {
      b.push(`<button type="button" class="kt-btn kt-btn-utama" data-aksi="koreksi-buka" data-id="${id}">Coba lagi</button>`);
      b.push(`<button type="button" class="kt-btn kt-btn-bahaya" data-aksi="batal" data-id="${id}">Batal</button>`);
    } else if (t.status === "dikerjakan" || t.status === "memproses") {
      b.push(`<button type="button" class="kt-btn kt-btn-bahaya" data-aksi="batal" data-id="${id}">Batal</button>`);
    }
    if (!b.length) return "";
    const kotak = koreksiBuka.has(t.id) ? `
      <div class="kt-kor">
        <textarea class="kt-input kt-kor-txt" data-id="${id}" rows="2" maxlength="500" placeholder="Apa yang mau diubah? (boleh kosong, bikin versi baru)"></textarea>
        <div class="kt-aksi">
          <button type="button" class="kt-btn kt-btn-utama" data-aksi="koreksi-kirim" data-id="${id}">Kirim koreksi</button>
          <button type="button" class="kt-btn" data-aksi="koreksi-tutup" data-id="${id}">Tutup</button>
        </div>
      </div>` : "";
    return `<div class="kt-aksi">${b.join("")}</div>${kotak}`;
  }

  function kartu(t) {
    const tahap = tahapDari(t);
    const kls = tahap === "gagal" ? "bad" : (t.status === "tayang" ? "ok" : (tahap === "menunggu" ? "wait" : "run"));
    const punyaIsi = t.caption && ["menunggu_approval", "tayang", "disetujui", "gagal"].includes(t.status);
    let isi = "";
    if (punyaIsi) {
      isi += `<div class="kt-caption">${esc(t.caption)}</div>`;
      if (t.gambarPath) {
        const g = gambarCache.get(muatGambar(t));
        isi += g && g.startsWith("data:")
          ? `<img class="kt-foto" alt="Gambar tugas #${esc(t.id)}" src="${g}">`
          : `<div class="kt-foto-ket">${g === "gagal" ? "Gambar tidak bisa dimuat." : "Memuat gambar…"}</div>`;
      }
    } else {
      const brief = String(t.brief || "").replace(/\s+/g, " ").slice(0, 120);
      isi += `<div class="kt-item-brief">${esc(brief) || "-"}</div>`;
    }
    if (t.status === "menunggu_approval" && t.fbError) isi += `<div class="kt-warn">Facebook menolak: ${esc(t.fbError)}</div>`;
    if (t.status === "gagal" && t.error) isi += `<div class="kt-warn">${esc(t.error)}</div>`;
    if (Array.isArray(t.peringatan) && t.peringatan.length && t.status === "menunggu_approval") {
      isi += `<div class="kt-warn">Ada kata sensitif: ${esc(t.peringatan.join(", "))}. Cek dulu sebelum disetujui.</div>`;
    }
    const fb = t.status === "tayang" && t.fbPostId
      ? `<a class="kt-link" href="https://www.facebook.com/${encodeURIComponent(t.fbPostId)}" target="_blank" rel="noopener">Lihat di Facebook</a>` : "";
    return `
      <div class="kt-item">
        <div class="kt-item-top">
          <b>#${esc(t.id)}</b>
          <span class="kt-jenis">${esc(LABEL_JENIS[t.jenis] || t.jenis || "")}${t.revisi ? " · revisi " + esc(t.revisi) : ""}</span>
          <span class="kt-st ${kls}">${esc(labelStatus(t))}</span>
        </div>
        ${isi}
        <div class="kt-item-time">${esc(relatif(t.ms))} ${fb}</div>
        ${tombolTugas(t)}
      </div>`;
  }

  function gambarDaftar() {
    // simpan ketikan & fokus supaya tidak hilang saat daftar digambar ulang
    listEl.querySelectorAll(".kt-kor-txt").forEach((x) => { draft[x.dataset.id] = x.value; });
    const aktif = document.activeElement;
    const idFokus = aktif && aktif.classList && aktif.classList.contains("kt-kor-txt") && listEl.contains(aktif) ? aktif.dataset.id : null;

    if (!tugas.length) {
      listEl.innerHTML = `<div class="kt-empty">Belum ada tugas.</div>`;
      return;
    }
    listEl.innerHTML = tugas.map(kartu).join("");
    listEl.querySelectorAll(".kt-kor-txt").forEach((x) => {
      if (draft[x.dataset.id]) x.value = draft[x.dataset.id];
      if (x.dataset.id === idFokus) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); }
    });
    if (sibuk) listEl.querySelectorAll("button").forEach((b) => { b.disabled = true; });
  }

  listEl.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-aksi]");
    if (!b || sibuk) return;
    const id = b.dataset.id;
    const aksi = b.dataset.aksi;
    if (aksi === "koreksi-buka") { koreksiBuka.add(id); gambarDaftar(); return; }
    if (aksi === "koreksi-tutup") { koreksiBuka.delete(id); gambarDaftar(); return; }
    if (aksi === "koreksi-kirim") {
      const box = listEl.querySelector(`.kt-kor-txt[data-id="${CSS.escape(id)}"]`);
      const catatan = box ? box.value.trim() : "";
      if (await jalankan({ aksi: "koreksi", nomor: id, catatan })) { koreksiBuka.delete(id); delete draft[id]; gambarDaftar(); }
      return;
    }
    if (aksi === "setuju") {
      const t = tugas.find((x) => x.id === id);
      const tanya = t && t.jenis === "video"
        ? `Tandai tugas #${id} sudah ditangani? (Video diunggah manual.)`
        : `Tayangkan tugas #${id} ke fanspage Facebook sekarang?`;
      if (!window.confirm(tanya)) return;
      await jalankan({ aksi: "setuju", nomor: id });
      return;
    }
    if (aksi === "batal") {
      if (!window.confirm(`Batalkan tugas #${id}?`)) return;
      await jalankan({ aksi: "batal", nomor: id });
    }
  });

  pasangKalender(el, () => batal);

  function segarkanPeran() {
    peran = hitungPeran(tugas, Date.now(), { online });
    if (adegan) adegan.setPeran(peran);
  }
  function segarkan() { segarkanPeran(); gambarDaftar(); }

  // 3D dimuat terpisah: kalau gagal (offline / WebGL tidak ada), chat dan daftar tugas tetap jalan
  (async () => {
    try {
      const THREE = await import(THREE_URL);
      if (batal) return;
      stage.innerHTML = "";
      const gulir = document.createElement("div");
      gulir.className = "kt-gulir";
      const lantai = document.createElement("div");
      lantai.className = "kt-lantai";
      gulir.appendChild(lantai);
      stage.appendChild(gulir);
      const lebarkan = () => { lantai.style.width = "100%"; };
      lebarkan();
      new ResizeObserver(lebarkan).observe(gulir);
      adegan = buatAdegan(THREE, lantai, stage);
      gulir.scrollLeft = (lantai.clientWidth - gulir.clientWidth) / 2;
      if (peran) adegan.setPeran(peran);
    } catch (err) {
      console.error(err);
      if (!batal) stage.innerHTML = `<div class="kt-loading">Tampilan 3D tidak bisa dimuat di perangkat ini. Chat dan daftar tugas tetap berjalan.</div>`;
    }
  })();

  // Data tugas langsung (realtime)
  const q = query(collection(db, "konten_tugas"), orderBy("updatedAt", "desc"), limit(15));
  const stop = onSnapshot(q, (snap) => {
    tugas = snap.docs.map((d) => {
      const x = d.data();
      return { id: d.id, ...x, ms: x.updatedAt && x.updatedAt.toMillis ? x.updatedAt.toMillis() : 0 };
    });
    online = true;
    dot.className = "kt-dot on";
    info.textContent = "Terhubung langsung ke bot";
    segarkan();
  }, (err) => {
    console.error(err);
    online = false;
    dot.className = "kt-dot off";
    info.textContent = "Tidak bisa membaca data tugas (cek izin / internet)";
    segarkanPeran();
  });

  // Obrolan: konten_log yang aksinya 'chat'
  const qc = query(collection(db, "konten_log"), orderBy("createdAt", "desc"), limit(80));
  const stopChat = onSnapshot(qc, (snap) => {
    chat = snap.docs.map((d) => d.data())
      .filter((x) => x.aksi === "chat")
      .map((x) => ({ ...x, ms: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : Date.now() }))
      .reverse();
    gambarChat();
  }, (err) => console.error(err));

  // Hanya untuk hal yang bergantung waktu (macet, perayaan). Daftar tugas tidak digambar ulang supaya ketikan aman.
  const tick = setInterval(segarkanPeran, 5000);
  const tickWaktu = setInterval(() => {
    if (!listEl.contains(document.activeElement)) gambarDaftar();
  }, 30000);

  return () => {
    batal = true;
    clearInterval(tick);
    clearInterval(tickWaktu);
    stop();
    stopChat();
    if (adegan) adegan.dispose();
  };
}
