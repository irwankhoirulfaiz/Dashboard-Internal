// Jembatan engine -> tampilan. Engine (ask-agent, agent-reply, load-data) memanggil fungsi ini; komponen React
// mendaftarkan implementasinya lewat registerUi() saat ter-mount. Sebelum terdaftar, semua panggilan diabaikan.
const H = {};
export function registerUi(handlers) { Object.assign(H, handlers); return () => { Object.keys(handlers).forEach((k) => { if (H[k] === handlers[k]) delete H[k]; }); }; }

export const addMessage = (...a) => (H.addMessage ? H.addMessage(...a) : undefined);               // (role, text, attachUnits, imageDataUrl, modelLabel, instant)
export const addTyping = () => (H.addTyping ? H.addTyping() : undefined);
export const removeTyping = () => (H.removeTyping ? H.removeTyping() : undefined);
export const renderInventoryActionConfirmCard = (action) => (H.renderInventoryActionConfirmCard ? H.renderInventoryActionConfirmCard(action) : undefined);
export const renderRestActionConfirmCard = (action) => (H.renderRestActionConfirmCard ? H.renderRestActionConfirmCard(action) : undefined);
export const getPreferredModel = () => (H.getPreferredModel ? H.getPreferredModel() : '');
export const setLoadStatus = (text) => (H.setLoadStatus ? H.setLoadStatus(text) : undefined);
