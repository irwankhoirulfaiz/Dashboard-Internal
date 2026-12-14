const admin = require("firebase-admin");

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "pr-dc-rest-monitoring";
const VERIFIER_APP_NAME = "auth-verifier";

const DENIED_EMAILS = [
  "securty-swat@spx-external.com",
  "mmpalangkarayadc@gmail.com",
];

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
