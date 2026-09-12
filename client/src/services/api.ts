import axios, { type InternalAxiosRequestConfig, type AxiosRequestConfig } from 'axios';
import { cachedRead, clearReadCache } from './cache';
import type { Page, User } from '../types';
const TOKEN = 'erp_token';
const USER = 'erp_user';
export const session = {
  token: () => localStorage.getItem(TOKEN),
  user: (): User | null => { try { const u = JSON.parse(localStorage.getItem(USER) ?? 'null'); return u && typeof u.id === 'string' && typeof u.email === 'string' && ['Admin','Operations','Sales','Warehouse','Accounts'].includes(u.role) ? u : null; } catch { return null; } },
  save: (token: string, user: User) => { clearReadCache(); localStorage.setItem(TOKEN, token); localStorage.setItem(USER, JSON.stringify(user)); },
  clear: () => { clearReadCache(); localStorage.removeItem(TOKEN); localStorage.removeItem(USER); },
};
window.addEventListener('storage', event => { if (event.key === TOKEN || event.key === USER || event.key === null) clearReadCache(); });
export const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || '/api', timeout: 30000 });
const requestStarts = new WeakMap<InternalAxiosRequestConfig, number>();
function logSlowRequest(config?: InternalAxiosRequestConfig) {
  if (!import.meta.env.DEV || !config) return;
  const start = requestStarts.get(config);
  if (start === undefined) return;
  requestStarts.delete(config);
  const elapsed = performance.now() - start;
  if (elapsed > 500) console.info((config.method ?? 'GET').toUpperCase() + ' ' + (config.url ?? '').split('?')[0] + ' - ' + Math.round(elapsed) + 'ms');
}
api.interceptors.request.use(config => { if (import.meta.env.DEV) requestStarts.set(config, performance.now()); if (config.method && !['get', 'head', 'options'].includes(config.method)) clearReadCache(); const token = session.token(); if (token) config.headers.Authorization = `Bearer ${token}`; return config; });
api.interceptors.response.use(response => {
  logSlowRequest(response.config);
  if (response.config.method && !['get', 'head', 'options'].includes(response.config.method)) clearReadCache();
  return response;
}, error => {
  logSlowRequest(error.config);
  if (error.config?.method && !['get', 'head', 'options'].includes(error.config.method)) clearReadCache();
  if (error.response?.status === 401 && error.config?.url !== '/auth/login') { session.clear(); window.location.replace('/login'); }
  return Promise.reject(error);
});
export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 403) return 'You do not have permission to perform this operation.';
    const body = error.response?.data;
    if (Array.isArray(body?.errors)) return body.errors.map((e: { path?: string[]; message: string }) => `${e.path?.join('.') || 'Input'}: ${e.message}`).join(' · ');
    return body?.message || (error.code === 'ECONNABORTED' ? 'The request timed out. Please try again.' : 'Unable to reach the server. Check your connection and try again.');
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
// Share identical reads across pages, selectors and StrictMode effect replays.
export function get<T>(path: string, config: Pick<AxiosRequestConfig, 'params'> = {}) {
  const params = Object.entries(config.params ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return cachedRead(JSON.stringify(['get', session.token(), path, params]), () => api.get<T>(path, config));
}
// Cache the validated JSON body, consistently for fresh and cached page reads.
export function getPage<T>(path: string, config: Pick<AxiosRequestConfig, 'params'> = {}): Promise<Page<T>> {
  const params = Object.entries(config.params ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return cachedRead(JSON.stringify(['page', session.token(), path, params]), async () => {
    const { data: body } = await get<unknown>(path, config);
    if (!body || typeof body !== 'object' || !('data' in body) || !Array.isArray(body.data)
      || !('total' in body) || !Number.isInteger(body.total) || Number(body.total) < 0
      || !('page' in body) || !Number.isInteger(body.page) || Number(body.page) < 1
      || !('limit' in body) || !Number.isInteger(body.limit) || Number(body.limit) < 1
      || !('totalPages' in body) || !Number.isInteger(body.totalPages) || Number(body.totalPages) < 0) {
      throw new Error(`Invalid paginated response from ${path}. Expected JSON with a data array and pagination metadata. Check the API URL or development proxy.`);
    }
    return body as Page<T>;
  });
}
// Read all pages for selectors and exact low-stock counts, not just the first 100 records.
export async function all<T>(path: string): Promise<T[]> {
  const first = await getPage<T>(path, { params: { page: 1, limit: 100 } });
  const rows = [...first.data];
  // Bound concurrency so large catalogs do not flood the API/database pool.
  for (let start = 2; start <= first.totalPages; start += 4) {
    const pages = await Promise.all(Array.from({ length: Math.min(4, first.totalPages - start + 1) }, (_, i) =>
      getPage<T>(path, { params: { page: start + i, limit: 100 } })));
    for (const page of pages) rows.push(...page.data);
  }
  return rows;
}
