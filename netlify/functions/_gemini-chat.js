// netlify/functions/_gemini-chat.js
// Dipakai seatalk-webhook.js: askGemini(question) -> string (teks biasa, bukan JSON).
// Beda dengan gemini-proxy.js yang memaksa output JSON untuk Odyssey.
// Dipanggil langsung dari server (bukan lewat proxy), jadi tidak ada endpoint publik baru.

const MODEL_CHAIN = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
];

// Sisakan margin dari batas 10 detik sync function Netlify.
const TIME_BUDGET_MS = parseInt(process.env.PROXY_TIME_BUDGET_MS || "8500", 10);
const MAX_QUESTION_CHARS = 1500;

const SYSTEM_PROMPT =
  "Kamu adalah Smith, asisten bot SeaTalk untuk tim operasional Sortation Center " +
  "(SOC) Palangka Raya DC. Jawab singkat, jelas, dan sopan dalam Bahasa Indonesia " +
  "santai-profesional, maksimal sekitar 6 kalimat. Kamu TIDAK punya akses ke data " +
  "live dashboard di jawaban ini; kalau ditanya angka/status terkini, sarankan " +
  "pakai kata kunci: late/transit (Inbound), aging/backlog (Outbound), " +
  "stock/consumable (Inventory), performa/packing (Performance Bagger). " +
  "Jangan mengarang data, nama, atau angka. Kalau tidak tahu, bilang tidak tahu.";

function extractText(data) {
  const parts =
    data && data.candidates && data.candidates[0] &&
    data.candidates[0].content && data.candidates[0].content.parts;
  if (!Array.isArray(parts)) return "";
  return parts.map((p) => (p && p.text) || "").join("").trim();
}

async function callModel(model, question, apiKey, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: question }] }],
          generationConfig: { maxOutputTokens: 600 },
        }),
        signal: controller.signal,
      }
    );
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function askGemini(question) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY belum di-set di Environment Variables Netlify");

  const q = String(question || "").trim().slice(0, MAX_QUESTION_CHARS);
  if (!q) throw new Error("Pertanyaan kosong");

  const startedAt = Date.now();
  let lastError = "tidak ada model yang dicoba";

  for (const model of MODEL_CHAIN) {
    const remaining = TIME_BUDGET_MS - (Date.now() - startedAt);
    if (remaining < 1500) {
      lastError = "waktu habis";
      break;
    }
    try {
      const { status, data } = await callModel(model, q, apiKey, remaining);
      console.log("[gemini-chat]", model, "->", status);
      if (status === 200) {
        const text = extractText(data);
        if (text) return text;
        lastError = model + ": respons kosong";
        continue;
      }
      // 404 (model hilang), 429 (limit), 5xx (overload) -> coba model berikutnya
      lastError = model + ": HTTP " + status;
    } catch (e) {
      lastError = model + ": " + (e && e.name === "AbortError" ? "timeout" : e.message);
    }
  }

  throw new Error("Semua model gagal (" + lastError + ")");
}

module.exports = { askGemini };
