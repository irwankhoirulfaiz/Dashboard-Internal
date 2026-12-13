// (dikonversi otomatis dari assets/js/report-agent/ask-agent.js — skrip global lama jadi ES module; logika tidak diubah)
import { S } from './state.js';
import { addMessage, addTyping, getPreferredModel, removeTyping } from './ui.js';
import { scheduleSaveSession } from './sessions.js';
import { computeConvoyGroups } from './inbound-logic.js';
import { detectTopics, resolveMatchedModules } from './agent-topics.js';
import { buildSystemPrompt } from './agent-prompt-assemble.js';
import { buildContentsForApi, buildRequestBodyBase, requestModelReply } from './agent-api.js';
import { renderAgentReply } from './agent-reply.js';
import { simplifyErrorMessage } from './agent-helpers.js';
/**
 * assets/js/report-agent/ask-agent.js — askAgent(): alur utama tanya jawab dengan AI (orkestrator tipis)
 * Sisa dari askAgent() yang dulu satu fungsi ±930 baris di file ini; tahapnya dipindah ke agent-*.js. Perilaku tidak berubah;
 * dijaga tes karakterisasi tools/tests/ask-agent.test.mjs. Cari fungsi lewat docs/CODE-MAP.md.
 */

// Alur: catat pesan user -> deteksi topik & modul -> susun system prompt -> panggil AI (retry) -> tampilkan.
// Tiap tahap ada di file sendiri: agent-topics, agent-prompt-*, agent-api, agent-reply.
// Penyusunan prompt sengaja di LUAR try (error di sana tetap melempar, seperti dulu).
export async function askAgent(question, imageDataUrl){
  addMessage("user", question, null, imageDataUrl);
  // Kalau ada gambar, isi content jadi array format vision (OpenAI-compatible)
  // biar bisa dikirim ke model yang bisa "lihat" gambar lewat proxy.
  const userContent = imageDataUrl
    ? [
        { type:"text", text: question || "Tolong lihat & jelasin gambar ini bro." },
        { type:"image_url", image_url:{ url: imageDataUrl } }
      ]
    : question;
  S.chatHistory.push({role:"user", content: userContent, hasImage: !!imageDataUrl});
  scheduleSaveSession();
  addTyping();

  const lateCount = S.currentTrips.filter(t => t.status === "Late Arrival").length;
  const convoyGroups = computeConvoyGroups(S.currentTrips);

  const topics = detectTopics(question, imageDataUrl);
  const matchedModules = await resolveMatchedModules(topics, question, imageDataUrl);
  const systemPrompt = buildSystemPrompt(topics, matchedModules, lateCount, convoyGroups, question);
  const contentsForApi = buildContentsForApi(S.chatHistory);

  try{
    // Panggil lewat Netlify Function proxy (bukan langsung ke Gemini) supaya
    // API key gak pernah ke-expose di browser. Lihat netlify/functions/gemini-proxy.js
    // Model (termasuk dukungan vision buat gambar) udah ditentuin di sisi proxy
    // (GEMINI_MODEL_CHAIN) — model Gemini flash-nya udah multimodal jadi gak
    // perlu ganti model/parameter khusus kalau ada gambar terlampir. Kalau
    // user milih model tertentu di dropdown (bukan "Auto"), kirim sebagai
    // preferred_model — proxy bakal nyoba model itu duluan, tapi tetep
    // fallback ke chain default kalau model itu kena rate limit.
    const preferredModel = getPreferredModel();
    const requestBodyBase = buildRequestBodyBase(topics.isDataQuery, systemPrompt, contentsForApi);
    const { parsed, rawModelUsed } = await requestModelReply(requestBodyBase, preferredModel);
    renderAgentReply(parsed, rawModelUsed, preferredModel);
  }catch(e){
    console.error(e);
    removeTyping();
    addMessage("agent", simplifyErrorMessage(e.message));
  }
}
