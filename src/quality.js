// Graphics level, read once at start; changing it saves and reloads. ?quality=ultra in the URL overrides (for testing).
const KEY = 'thirteen-seals:quality';
export const LEVELS = {
  // near/far: model suffix for scenery within / beyond `dist` m (null = low-poly stand-in)
  standard: { label: 'Standard', near: '', far: null, dist: 95, shadow: 2048, pixels: 2.2e6, maxDpr: 1.5 },
  high: { label: 'High', near: '_hi', far: '', dist: 95, shadow: 3072, pixels: 3e6, maxDpr: 2 },
  ultra: { label: 'Ultra', near: '_hi', far: '_hi', dist: Infinity, shadow: 4096, pixels: 3.7e6, maxDpr: 2 },
};
let q = 'standard';
try { q = localStorage.getItem(KEY) || q; } catch { }
const u = new URLSearchParams(location.search).get('quality'); if (LEVELS[u]) q = u;
if (!LEVELS[q]) q = 'standard';
export const QUALITY = q, Q = LEVELS[q];
export function setQuality(k) { try { localStorage.setItem(KEY, k); } catch { } location.reload(); }
