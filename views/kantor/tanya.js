// Meja kerja Kantor AI: Direktur + Finance. Tanpa Cloud Function.
// Data dibaca pakai login adminCabang (rules Firestore tetap berlaku), AI lewat Firebase AI Logic.
import { auth, db } from "../../js/firebase.js";
import { collection, query, where, getDocs, getDoc, doc, setDoc, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const RECAPTCHA_KEY = "";   // isi site key reCAPTCHA Enterprise saat web sudah online
const MODEL = "gemini-3.8-flash";
const SDK = "https://www.gstatic.com/firebasejs/12.19.0/";
const num = (v) => Number(v) || 0;
const rp = (v) => "Rp" + num(v).toLocaleString("id-ID");
const tgl = (mundur = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(Date.now() - mundur * 864e5);
const KOLOM = ["closing", "pelangganRepeat", "omset", "bonus", "potongan", "kasbon"];
const idCabang = async () => String((await getDoc(doc(db, "users", auth.currentUser.uid))).data()?.idCabang || "");

async function rekap({ dari, sampai }) {
  const uid = auth.currentUser.uid;
  const ambil = (n) => getDocs(query(collection(db, "users", uid, n), where("tanggal", ">=", dari), where("tanggal", "<=", sampai)));
  const cabang = await idCabang();
  const [laporan, cost, tim] = await Promise.all([ambil("laporanAdmin"), ambil("cost"),
    getDocs(query(collection(db, "users"), where("idCabang", "==", cabang), where("role", "in", ["kurir", "sales", "konsumen"])))]);
  const nama = Object.fromEntries(tim.docs.map((d) => [d.id, d.data().nama || d.id]));
  const total = { ...Object.fromEntries(KOLOM.map((k) => [k, 0])), pengeluaran: 0 };
  const perOrang = {}, harian = {}, item = {};
  const hari = (t) => (harian[t] ||= { closing: 0, omset: 0, pengeluaran: 0 });
  laporan.forEach((d) => Object.entries(d.data()).forEach(([id, v]) => {
    if (!v || typeof v !== "object" || !("closing" in v)) return;
    const o = (perOrang[nama[id] || id] ||= {}), h = hari(d.data().tanggal || d.id);
    KOLOM.forEach((k) => { total[k] += num(v[k]); o[k] = (o[k] || 0) + num(v[k]); });
    h.closing += num(v.closing); h.omset += num(v.omset);
  }));
  cost.forEach((d) => {
    total.pengeluaran += num(d.data().total); hari(d.data().tanggal || d.id).pengeluaran += num(d.data().total);
    (d.data().items || []).forEach((i) => { item[i.nama] = (item[i.nama] || 0) + num(i.total); });
  });
  return { dari, sampai, hariAdaLaporan: laporan.size, total, perOrang, harian, itemPengeluaran: item };
}

async function simpanPengeluaran(tanggal, baru) {
  const uid = auth.currentUser.uid, ref = doc(db, "users", uid, "cost", tanggal);
  const lama = await getDoc(ref);
  const items = [...(lama.data()?.items || []), ...baru];
  if (items.length > 150) throw new Error("Maksimal 150 baris per hari.");
  await setDoc(ref, { tanggal, items, total: items.reduce((s, i) => s + num(i.total), 0), adminUid: uid, idCabang: await idCabang(),
    updatedAt: serverTimestamp(), ...(lama.exists() ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
}

function tokenDebug() {
  let t = localStorage.getItem("kantorAiDebug");
  if (!t) { t = crypto.randomUUID(); localStorage.setItem("kantorAiDebug", t); }
  return t;
}

async function buatChat(catat) {
  const [A, K, I] = await Promise.all(["firebase-app.js", "firebase-app-check.js", "firebase-ai.js"].map((f) => import(SDK + f)));
  let app = A.getApps().find((a) => a.name === "kantorAI");
  if (!app) {
    app = A.initializeApp(auth.app.options, "kantorAI");
    if (!RECAPTCHA_KEY) self.FIREBASE_APPCHECK_DEBUG_TOKEN = tokenDebug();
    K.initializeAppCheck(app, { provider: new K.ReCaptchaEnterpriseProvider(RECAPTCHA_KEY || "debug"), isTokenAutoRefreshEnabled: true });
  }
  const S = I.Schema;
  const model = I.getGenerativeModel(I.getAI(app, { backend: new I.GoogleAIBackend() }), {
    model: MODEL,
    systemInstruction: `Kamu Direktur kantor FAMILI WATER, dibantu staf Finance. Hari ini ${tgl()} (WIB). Jawab bahasa Indonesia santai, singkat, teks biasa tanpa markdown. ` +
      "Angka hanya dari alat, jangan mengarang. Sebut periodenya. Omset dikurangi pengeluaran cuma perkiraan kasar. " +
      "Untuk mencatat pengeluaran panggil catat; data belum tersimpan sebelum user menekan Simpan. Kalau nominal kurang jelas, tanya. " +
      "Kamu belum bisa mengurus hal selain closing dan pengeluaran, katakan terus terang.",
    tools: [{ functionDeclarations: [
      { name: "rekap", description: "Rekap closing, omset, kasbon, dan pengeluaran per rentang tanggal",
        parameters: S.object({ properties: { dari: S.string({ description: "YYYY-MM-DD" }), sampai: S.string({ description: "YYYY-MM-DD" }) } }) },
      { name: "catat", description: "Siapkan catatan pengeluaran. Tanggal hanya hari ini atau kemarin",
        parameters: S.object({ properties: { tanggal: S.string(), items: S.array({ items: S.object({ properties: {
          nama: S.string(), qty: S.number(), harga: S.number({ description: "harga satuan rupiah" }) } }) }) } }) }
    ] }]
  });
  const chat = model.startChat();
  return async (teks) => {
    let { response } = await chat.sendMessage(teks);
    for (let i = 0; i < 4; i++) {
      const panggilan = response.functionCalls();
      if (!panggilan?.length) break;
      const balasan = await Promise.all(panggilan.map(async (c) => ({ functionResponse: { id: c.id, name: c.name,
        response: c.name === "rekap" ? await rekap(c.args) : catat(c.args) } })));
      ({ response } = await chat.sendMessage(balasan));
    }
    return response.text() || "Belum bisa jawab, coba ulangi.";
  };
}

export function pasangTanya(host) {
  const el = (tag, css, teks = "", induk) => { const e = document.createElement(tag); e.style.cssText = css; e.textContent = teks; induk?.appendChild(e); return e; };
  const PIL = "flex:none;border:1px solid #cbd5e1;border-radius:999px;padding:8px 14px;background:#fff;color:#0b2a5b;font:600 13px sans-serif;cursor:pointer";
  const AKTIF = ";background:#0b2a5b;color:#fff;border-color:#0b2a5b";
  const panggung = host.closest("#ktStage") || host;
  const lain = [];                                             // isi halaman lama = tab Konten
  for (let e = panggung.nextElementSibling; e; e = e.nextElementSibling) lain.push(e);
  const tab = el("div", "display:flex;gap:8px;margin:10px 0"), meja = el("div", "background:#fff;border:1px solid #dbe4f0;border-radius:16px;padding:12px;margin-bottom:12px;color:#1f2937;font:14px/1.45 sans-serif");
  panggung.after(tab, meja);
  const tKantor = el("button", PIL, "🏢 Meja Kantor", tab), tKonten = el("button", PIL, "📣 Konten", tab);
  const buka = (kantor) => {
    meja.style.display = kantor ? "" : "none"; lain.forEach((e) => { e.style.display = kantor ? "none" : ""; });
    tKantor.style.cssText = PIL + (kantor ? AKTIF : ""); tKonten.style.cssText = PIL + (kantor ? "" : AKTIF);
  };
  tKantor.onclick = () => buka(true); tKonten.onclick = () => buka(false); buka(true);

  el("b", "color:#0b2a5b", "👔 Direktur & 💰 Finance", meja);
  const isi = el("div", "max-height:340px;overflow:auto;margin:8px 0", "", meja);
  const cepat = el("div", "display:flex;gap:6px;overflow-x:auto;padding-bottom:8px", "", meja);
  const baris = el("div", "display:flex;gap:6px", "", meja);
  const input = el("input", "flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:999px;padding:9px 13px;font-size:16px", "", baris);
  input.placeholder = "Suruh atau tanya apa?";
  const kirim = el("button", PIL + AKTIF, "Kirim", baris);
  const balon = (teks, saya) => {
    const b = el("div", "margin:6px 0;padding:8px 11px;border-radius:12px;white-space:pre-wrap;width:fit-content;max-width:92%;" +
      (saya ? "margin-left:auto;background:#0b2a5b;color:#fff" : "background:#eef2f7"), teks, isi);
    isi.scrollTop = isi.scrollHeight; return b;
  };
  function catat({ tanggal, items }) {                          // tampilkan kartu, simpan hanya kalau ditekan
    const t = tanggal || tgl(), rapi = (items || []).map((i) => ({ tab: "Marginal", nama: String(i.nama || "").slice(0, 60),
      qty: num(i.qty) || 1, harga: num(i.harga), total: (num(i.qty) || 1) * num(i.harga) })).filter((i) => i.nama && i.total > 0);
    if (![tgl(), tgl(1)].includes(t) || !rapi.length) return { error: "Hanya hari ini atau kemarin, nama dan nominal harus jelas" };
    const k = balon(`Catat pengeluaran ${t}\n` + rapi.map((i) => `• ${i.nama}: ${i.qty} × ${rp(i.harga)} = ${rp(i.total)}`).join("\n") + "\n");
    const ya = el("button", PIL + AKTIF, "Simpan", k), batal = el("button", PIL + ";margin-left:6px", "Batal", k);
    batal.onclick = () => { ya.remove(); batal.remove(); k.append("\nDibatalkan."); };
    ya.onclick = async () => {
      ya.disabled = batal.disabled = true;
      try { await simpanPengeluaran(t, rapi); ya.remove(); batal.remove(); k.append("\n✅ Tersimpan."); }
      catch (e) { ya.disabled = batal.disabled = false; k.append("\nGagal: " + e.message); }
    };
    return { status: "menunggu user menekan Simpan" };
  }
  let tanyaAI = null, sibuk = false;
  async function tanya(teks) {
    if (!teks || sibuk) return;
    sibuk = true; input.value = ""; balon(teks, true);
    const tunggu = balon("Lagi dikerjakan…");
    try {
      tanyaAI ||= await buatChat(catat);
      tunggu.textContent = await tanyaAI(teks); isi.appendChild(tunggu);
    } catch (e) {
      tunggu.textContent = "Gagal: " + e.message +
        (RECAPTCHA_KEY || !/app.?check|401|403/i.test(e.message) ? "" : "\n\nDaftarkan token debug ini di Console > App Check:\n" + tokenDebug());
      tunggu.style.userSelect = "text";
    }
    sibuk = false; isi.scrollTop = isi.scrollHeight;
  }
  ["Closing hari ini", "Closing minggu ini per orang", "Pengeluaran bulan ini"].forEach((q) => { el("button", PIL, q, cepat).onclick = () => tanya(q); });
  kirim.onclick = () => tanya(input.value.trim());
  input.onkeydown = (e) => { if (e.key === "Enter") tanya(input.value.trim()); };

  const lapor = balon("Direktur lagi nyiapin laporan…");       // laporan pembuka, dihitung tanpa AI
  rekap({ dari: tgl(1), sampai: tgl() }).then((r) => {
    const h = (t) => r.harian[t] || { closing: 0, omset: 0, pengeluaran: 0 }, a = h(tgl()), b = h(tgl(1));
    lapor.textContent = `Lapor Bos.\nHari ini: closing ${a.closing}, omset ${rp(a.omset)}, pengeluaran ${rp(a.pengeluaran)}.\nKemarin: closing ${b.closing}, omset ${rp(b.omset)}, pengeluaran ${rp(b.pengeluaran)}.`;
  }).catch((e) => { lapor.textContent = "Data belum bisa dibaca: " + e.message; });

  return () => { tab.remove(); meja.remove(); lain.forEach((e) => { e.style.display = ""; }); };
}
