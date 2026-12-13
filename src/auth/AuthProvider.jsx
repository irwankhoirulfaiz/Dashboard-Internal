import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { getAllowedTabs, getCanDelete, getDisplayName } from '../lib/access.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // status: 'loading' (belum tahu) | 'in' | 'out'
  const [state, setState] = useState({ status: 'loading', user: null });

  useEffect(
    () => onAuthStateChanged(auth, (user) => setState(user ? { status: 'in', user } : { status: 'out', user: null })),
    [],
  );

  const value = useMemo(() => {
    const email = state.user?.email || '';
    return {
      status: state.status,
      user: state.user,
      email,
      allowedTabs: state.user ? getAllowedTabs(email) : [],
      canDelete: state.user ? getCanDelete(email) : false,
      displayName: state.user ? getDisplayName(email) : '',
      logout: () => signOut(auth),
    };
  }, [state]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthProvider>');
  return ctx;
}
