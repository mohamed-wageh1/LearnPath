import { useEffect, useState, useCallback } from 'react';

// The frontend and API share one Vercel origin; Vite proxies /api locally.
const API_ROOT = '/api';
export async function api(method, path, body) {
  const r = await fetch(API_ROOT + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('lp_token') }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && localStorage.getItem('lp_token')) { localStorage.removeItem('lp_token'); location.reload(); }
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
export const get = p => api('GET', p), post = (p, b) => api('POST', p, b || {}), put = (p, b) => api('PUT', p, b), patch = (p, b) => api('PATCH', p, b), del = p => api('DELETE', p);
export function useLoad(path) {
  const [data, setData] = useState(null);
  const load = useCallback(() => get(path).then(setData).catch(() => {}), [path]);
  useEffect(() => { load(); }, [load]);
  return [data, load];
}
