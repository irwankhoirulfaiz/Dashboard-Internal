// Keadaan bersama Odyssey (dulu variabel global let/var di banyak file). Semua modul membaca/menulis lewat S.<nama>.
export const S = {
  currentTrips: [],  // state-and-config
  currentRestLogs: [],  // state-and-config
  currentAssetLogs: [],  // state-and-config
  monMasterKaryawan: {},  // state-and-config
  monPdaStationMap: {},  // state-and-config
  chatHistory: [],  // state-and-config
  firebaseReady: false,  // state-and-config
  dailyBriefingShown: false,  // state-and-config
  currentSessionId: null,  // state-and-config
  saveSessionTimer: null,  // state-and-config
  odysseyAudioCtx: null,  // state-and-config
  soundEnabled: (() => { try { return localStorage.getItem("odysseySoundEnabled") !== "0"; } catch { return true; } })(),  // state-and-config
  currentOutboundRaw: [],  // outbound-data
  currentOutboundMeta: null,  // outbound-data
  currentPbDailyRecords: {},  // outbound-data
  currentPbImportLogs: [],  // outbound-data
  currentInvStock: {},  // outbound-data
  currentInvUsageLogs: {},  // outbound-data
  currentInvAssetItNca: {},  // outbound-data
  currentInvAuditLog: {},  // outbound-data
  authCanDelete: false, // dulu window.__authCanDelete (hak hapus dari AuthProvider)
};
