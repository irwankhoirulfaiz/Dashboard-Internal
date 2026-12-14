import { lazy } from 'react';

export const WELCOME_SHOWN_KEY = 'pr_dc_welcome_shown';

export const MODULE_TABS = [
  { key: 'rest-time', label: '⏳ Rest Time Monitoring', component: lazy(() => import('../modules/rest-time/RestTimeModule.jsx')) },
  { key: 'performance-bagger', label: '🏆 Performance Bagger', component: lazy(() => import('../modules/performance-bagger/PerformanceBaggerModule.jsx')) },
  { key: 'inbound', label: '🚚 Inbound', component: lazy(() => import('../modules/inbound/InboundModule.jsx')) },
  { key: 'outbound', label: '📦 Outbound Monitoring', component: lazy(() => import('../modules/outbound/OutboundModule.jsx')) },
  { key: 'inventory-control', label: '🗃️ Inventory Control', component: lazy(() => import('../modules/inventory-control/InventoryControlModule.jsx')) },
];
