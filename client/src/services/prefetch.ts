import { get, session } from './api';
import { cachedRead } from './cache';
import type { Customer, Product, Page } from '../types';

// Only two small reads already needed by the dashboard; never delay navigation.
export function prefetchAfterLogin() {
  if (!session.token()) return;
  void Promise.allSettled([
    get('/customers', { params: { limit: 1 } }),
    get('/challans', { params: { limit: 5 } }),
  ]);
}

// Warm the two primary catalog links, just ten rows each. Seed the same resource
// keys used by RecordList so navigation can render them synchronously.
export function prefetchAfterDashboard() {
  const token = session.token();
  if (!token) return;
  void Promise.allSettled(['customers', 'products'].map(kind =>
    cachedRead(JSON.stringify(['resource', token, 'record-list', kind, 1, '']), async () =>
      (await get<Page<Customer | Product>>(`/${kind}`, { params: { page: 1, limit: 10, search: '' } })).data)));
}
