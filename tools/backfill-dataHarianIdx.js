// backfill-dataHarianIdx.js
// Jalankan SEKALI (dari komputer lo, bukan dari app) buat isi koleksi dataHarianIdx
// dari dataHarian yang sudah ada.
//
// Setup:
//   npm i firebase-admin
//   Download service account key dari Firebase Console > Project settings > Service accounts
//   export GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json
//   node backfill-dataHarianIdx.js            (default 35 hari ke belakang)
//   node backfill-dataHarianIdx.js 60         (atau tentukan sendiri)
//
// Aman dijalankan ulang: ID dokumen = `${custId}_${tanggal}`, jadi tidak akan dobel.

const admin = require("firebase-admin");
admin.initializeApp();
const db = admin.firestore();

const p2 = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

(async () => {
  const hari = Number(process.argv[2]) || 35;
  const d = new Date();
  d.setDate(d.getDate() - hari);
  const dari = ymd(d);
  console.log(`Backfill dataHarian sejak ${dari} ...`);

  // select() = Admin SDK hanya mengambil field ini, foto base64 TIDAK ikut terunduh
  const snap = await db.collectionGroup("dataHarian")
    .where("tanggal", ">=", dari)
    .select("idCabang", "tanggal")
    .get();

  console.log(`Ditemukan ${snap.size} dokumen dataHarian.`);

  const writer = db.bulkWriter();
  let n = 0, skip = 0;
  snap.forEach((doc) => {
    const custId = doc.ref.parent.parent?.id;
    const { idCabang, tanggal } = doc.data();
    if (!custId || !tanggal || !idCabang) { skip++; return; }
    writer.set(db.collection("dataHarianIdx").doc(`${custId}_${tanggal}`), {
      idCabang: String(idCabang), custId, tanggal: String(tanggal)
    });
    n++;
  });

  await writer.close();
  console.log(`Selesai. Ditulis: ${n}, dilewati (field kurang): ${skip}`);
})().catch((e) => { console.error(e); process.exit(1); });
