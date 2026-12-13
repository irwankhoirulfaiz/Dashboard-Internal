// Verifikasi token login Firebase (ID token) di sisi server.
// Dipakai function yang dipanggil dari browser (mis. gemini-proxy) supaya tidak jadi endpoint publik.
//
// Cukup butuh PROJECT ID (bukan service account): ID token diverifikasi pakai kunci publik Google.
// Project ID harus sama dengan projectId di src/lib/firebase.js. Bisa di-override lewat env
// FIREBASE_PROJECT_ID di Netlify; kalau env kosong, dipakai nilai default di bawah.
const admin = require("firebase-admin");

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "pr-dc-rest-monitoring";
const VERIFIER_APP_NAME = "auth-verifier";

// Akun yang TIDAK boleh pakai Odyssey/AI (sama dengan ACCESS_MAP di src/lib/access.js:
// akun yang tab-nya dibatasi). Kalau ACCESS_MAP berubah, ubah daftar ini juga.
const DENIED_EMAILS = [
  "securty-swat@spx-external.com",
  "mmpalangkarayadc@gmail.com",
];

// App terpisah (nama sendiri) supaya tidak bentrok dengan app default milik _seatalk-common.js.
function getVerifierApp() {
  const existing = admin.apps.find((a) => a && a.name === VERIFIER_APP_NAME);
  return existing || admin.initializeApp({ projectId: PROJECT_ID }, VERIFIER_APP_NAME);
}

async function requireFirebaseUser(event) {
  const headers = (event && event.headers) || {};
  const authz = headers.authorization || headers.Authorization || "";
  const match = authz.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, message: "Perlu login dulu (token tidak ada)." };
  }

  let decoded;
  try {
    decoded = await admin.auth(getVerifierApp()).verifyIdToken(match[1]);
  } catch (e) {
    console.warn("[auth] token ditolak (project=" + PROJECT_ID + "):", e && (e.code || e.message));
    return { ok: false, status: 401, message: "Sesi login tidak valid / kedaluwarsa. Login ulang." };
  }

  const email = String(decoded.email || "").toLowerCase();
  if (!email) {
    return { ok: false, status: 401, message: "Token tidak punya email." };
  }
  if (DENIED_EMAILS.includes(email)) {
    return { ok: false, status: 403, message: "Akun ini tidak punya akses ke fitur AI." };
  }
  return { ok: true, uid: decoded.uid, email };
}

module.exports = { requireFirebaseUser, DENIED_EMAILS };
