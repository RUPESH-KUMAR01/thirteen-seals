// Graphics level, read once at start; changing it saves and reloads. ?quality=ultra in the URL overrides (for testing).
const KEY = 'thirteen-seals:quality';
export const LEVELS = {
  // near/far: model suffix for scenery within / beyond `dist` m (null = low-poly stand-in)
  standard: { label: 'Standard', near: '', far: null, dist: 95, shadow: 2048, pixels: 2.2e6, maxDpr: 1.5 },
  high: { label: 'High', near: '_hi', far: '', dist: 95, shadow: 3072, pixels: 3e6, maxDpr: 2 },
  ultra: { label: 'Ultra', near: '_hi', far: '_hi', dist: Infinity, shadow: 4096, pixels: 3.7e6, maxDpr: 2 },
  // the creator's props with their original Meshy textures (big props ~100k tris): a showcase, not for ordinary laptops
  max: { label: 'Max (original textures)', near: '_max', far: '_hi', dist: 70, shadow: 4096, pixels: 3.7e6, maxDpr: 2 },
};
// first visit: a dedicated GPU starts on Max, anything else (integrated laptop graphics) on Standard
function detect() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return /nvidia|geforce|radeon (rx|pro)/i.test(name) ? 'max' : 'standard';
  } catch { return 'standard'; }
}
let q = null;
try { q = localStorage.getItem(KEY); } catch { }
if (!q) q = detect();
const u = new URLSearchParams(location.search).get('quality'); if (LEVELS[u]) q = u;
if (!LEVELS[q]) q = 'standard';
export const QUALITY = q, Q = LEVELS[q];
export function setQuality(k) {
  try { localStorage.setItem(KEY, k); } catch { }
  const url = new URL(location.href); url.searchParams.delete('quality'); location.replace(url); // drop the test override so the choice sticks
}
