import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getAuth, browserSessionPersistence } from 'firebase/auth';

// Config SAMA PERSIS dengan auth-guard.js & login.html lama (config Firebase web
// memang publik; keamanan data ada di Firebase Rules, bukan di sini).
const firebaseConfig = {
  apiKey: 'AIzaSyDEBFNhtORydBWVfLuvgJYhzzY9CDou0qw',
  authDomain: 'pr-dc-rest-monitoring.firebaseapp.com',
  databaseURL: 'https://pr-dc-rest-monitoring-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'pr-dc-rest-monitoring',
  storageBucket: 'pr-dc-rest-monitoring.firebasestorage.app',
  messagingSenderId: '91497060421',
  appId: '1:91497060421:web:cb84fb85a7b4a4c90fab2c',
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// SESSION persistence (sesi cuma hidup di tab ini), sama seperti versi lama.
// Format penyimpanannya kompatibel dengan SDK compat di modul lama (iframe),
// jadi login di shell React otomatis dikenali auth-guard.js di tiap modul.
function createAuth() {
  try {
    return initializeAuth(app, { persistence: browserSessionPersistence });
  } catch {
    return getAuth(app); // sudah diinisialisasi (mis. saat HMR)
  }
}
export const auth = createAuth();
