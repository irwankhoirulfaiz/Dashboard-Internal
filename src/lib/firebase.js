import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getAuth, browserSessionPersistence } from 'firebase/auth';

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

function createAuth() {
  try {
    return initializeAuth(app, { persistence: browserSessionPersistence });
  } catch {
    return getAuth(app);
  }
}
export const auth = createAuth();
