// Tes: gemini-proxy wajib token Firebase valid. Firebase Admin & fetch ke Gemini di-stub (tanpa jaringan).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(path.resolve('netlify/functions/gemini-proxy.js'));

let verifyImpl = async () => { throw new Error('belum di-set'); };
const adminStub = {
  apps: [],
  initializeApp: (_opts, name) => ({ name }),
  auth: () => ({ verifyIdToken: (t) => verifyImpl(t) }),
};
require.cache[require.resolve('firebase-admin')] = { id: 'firebase-admin', filename: 'firebase-admin', loaded: true, exports: adminStub };
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON; // verifikasi token tidak boleh butuh service account

process.env.GEMINI_API_KEY = 'test-key';
const { handler } = require('./gemini-proxy.js');

const geminiOk = { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] };
let fetchCalls;
globalThis.fetch = async (url, opts) => {
  fetchCalls.push({ url: String(url), opts });
  return { status: 200, json: async () => geminiOk };
};
const post = (headers = {}, body = { contents: [{ role: 'user', parts: [{ text: 'halo' }] }] }) =>
  handler({ httpMethod: 'POST', headers, body: JSON.stringify(body) });

test.beforeEach(() => { fetchCalls = []; });

test('tanpa header Authorization -> 401 dan Gemini tidak dipanggil', async () => {
  const res = await post();
  assert.equal(res.statusCode, 401);
  assert.equal(fetchCalls.length, 0);
});

test('token tidak valid -> 401', async () => {
  verifyImpl = async () => { throw Object.assign(new Error('bad'), { code: 'auth/argument-error' }); };
  const res = await post({ authorization: 'Bearer sampah' });
  assert.equal(res.statusCode, 401);
  assert.equal(fetchCalls.length, 0);
});

test('akun yang dibatasi (mis. security) -> 403', async () => {
  verifyImpl = async () => ({ uid: 'u1', email: 'Securty-Swat@spx-external.com' });
  const res = await post({ authorization: 'Bearer ok' });
  assert.equal(res.statusCode, 403);
  assert.equal(fetchCalls.length, 0);
});

test('user valid -> 200; API key lewat header, bukan URL; max_tokens dibatasi', async () => {
  verifyImpl = async () => ({ uid: 'u2', email: 'irwan.faiz@spxexpress.com' });
  const res = await post(
    { authorization: 'Bearer valid-token' },
    { contents: [{ role: 'user', parts: [{ text: 'halo' }] }], max_tokens: 999999 },
  );
  assert.equal(res.statusCode, 200);
  assert.equal(fetchCalls.length, 1);
  assert.ok(!fetchCalls[0].url.includes('key='), 'API key tidak boleh ada di URL');
  assert.equal(fetchCalls[0].opts.headers['x-goog-api-key'], 'test-key');
  assert.equal(JSON.parse(fetchCalls[0].opts.body).generationConfig.maxOutputTokens, 4000);
});

test('method selain POST -> 405', async () => {
  const res = await handler({ httpMethod: 'GET', headers: {} });
  assert.equal(res.statusCode, 405);
});
