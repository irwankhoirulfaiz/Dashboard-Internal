// Daftar modul (navigasi antar modul lewat sidebar). Semua modul React (lazy). Odyssey (chat AI) bukan tab biasa: dirender ShellPage sebagai popup/tab penuh.
import { lazy } from 'react';

export const WELCOME_SHOWN_KEY = 'pr_dc_welcome_shown'; // sama dengan auth-guard.js lama

export const MODULE_TABS = [
  { key: 'rest-time', label: '⏳ Rest Time Monitoring', component: lazy(() => import('../modules/rest-time/RestTimeModule.jsx')) }, // ✅ Rest & Asset sudah React; tab FMS/Summary di dalamnya masih halaman lama
  { key: 'performance-bagger', label: '🏆 Performance Bagger', component: lazy(() => import('../modules/performance-bagger/PerformanceBaggerModule.jsx')) }, // ✅ sudah React
  { key: 'inbound', label: '🚚 Inbound', component: lazy(() => import('../modules/inbound/InboundModule.jsx')) }, // ✅ sudah React
  { key: 'outbound', label: '📦 Outbound Monitoring', component: lazy(() => import('../modules/outbound/OutboundModule.jsx')) }, // ✅ sudah React
  { key: 'inventory-control', label: '🗃️ Inventory Control', component: lazy(() => import('../modules/inventory-control/InventoryControlModule.jsx')) }, // ✅ sudah React
];
