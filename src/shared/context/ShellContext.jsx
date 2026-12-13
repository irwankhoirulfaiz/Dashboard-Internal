import { createContext, useContext } from 'react';

// Disediakan ShellPage: modul React memakai ini untuk pindah tab & logout
// (menggantikan postMessage "switchTab" yang dipakai modul lama di iframe).
export const ShellContext = createContext(null);

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error('useShell harus dipakai di dalam ShellPage');
  return ctx;
}
