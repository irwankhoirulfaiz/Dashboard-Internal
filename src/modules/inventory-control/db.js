import { getDatabase, limitToLast, onValue, push, query, ref, remove, runTransaction, set, update } from 'firebase/database';
import { app } from '../../lib/firebase.js';
import { FACILITY, FB_ROOT } from './logic.js';

const db = () => getDatabase(app);
const rootPath = FB_ROOT + '/' + FACILITY;
const R = (p) => ref(db(), rootPath + '/' + p);

export function subscribeAll({ onStock, onLogs, onMaster, onAudit }) {
  const subs = [
    onValue(R('stock'), (s) => onStock(s.val() || {})),
    onValue(query(R('usageLogs'), limitToLast(500)), (s) => onLogs(s.val() || {})),
    onValue(R('assetMaster'), (s) => onMaster(s.val() || {})),
    onValue(query(R('auditLog'), limitToLast(300)), (s) => onAudit(s.val() || {})),
  ];
  return () => subs.forEach((u) => u());
}

export function logAudit(email, module, action, itemName, detail) {
  const payload = { module, action, itemName: itemName || '-', detail: detail || '', changedAt: Date.now(), changedBy: email || '-' };
  return set(push(R('auditLog')), payload).catch((e) => console.error('Gagal catat Audit Log:', e));
}

const stamp = (email) => ({ updatedAt: Date.now(), updatedBy: email || '-' });

export function saveStock(id, payload) { return set(id ? R('stock/' + id) : push(R('stock')), payload); }
export const removeStock = (id) => remove(R('stock/' + id));
export function importStockItems(items, email) {
  const updates = {};
  items.forEach((item) => { updates['stock/' + push(R('stock')).key] = Object.assign({}, item, stamp(email)); });
  return update(ref(db(), rootPath), updates);
}

export function saveMaster(id, payload) { return set(id ? R('assetMaster/' + id) : push(R('assetMaster')), payload); }
export const removeMaster = (id) => remove(R('assetMaster/' + id));
export function seedMaster(names, email) {
  const updates = {};
  names.forEach((n) => {
    updates['assetMaster/' + push(R('assetMaster')).key] = {
      name: n, category: 'Consumable', unit: '', createdAt: Date.now(), createdBy: email || '-', updatedAt: Date.now(), updatedBy: email || '-',
    };
  });
  return update(ref(db(), rootPath), updates);
}

const addQty = (assetId, delta) => runTransaction(R('stock/' + assetId + '/qty'), (cur) => (Number(cur) || 0) + delta);
const touchStock = (assetId, email) => update(R('stock/' + assetId), stamp(email));

export async function createUsageLogs(items, stock, dateStr, devisi, email) {
  for (const item of items) {
    const asset = stock[item.assetId];
    const logRef = push(R('usageLogs'));
    await set(logRef, {
      assetId: item.assetId, assetName: asset.name || '-', unit: asset.unit || '-', qtyUsed: item.qty,
      workingDate: dateStr, devisi, createdAt: Date.now(), createdBy: email || '-',
    });
    await addQty(item.assetId, -item.qty);
    await touchStock(item.assetId, email);
  }
}

export async function deleteUsageLog(id, log, restore, email) {
  await remove(R('usageLogs/' + id));
  if (!restore) return;
  await addQty(log.assetId, Number(log.qtyUsed) || 0);
  await touchStock(log.assetId, email);
}

export async function updateUsageLog(id, oldLog, stock, payload, email) {
  const oldQty = Number(oldLog.qtyUsed) || 0;
  if (oldLog.assetId && stock[oldLog.assetId]) {
    await addQty(oldLog.assetId, oldQty);
    await touchStock(oldLog.assetId, email);
  }
  await addQty(payload.assetId, -payload.qtyUsed);
  await touchStock(payload.assetId, email);
  await set(R('usageLogs/' + id), payload);
}
