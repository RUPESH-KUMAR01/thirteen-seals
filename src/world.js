import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TOWNS, SHRINES } from './data.js';
import { loadGLB, bakeStatic } from './models.js';
import { Q } from './quality.js';

// ---------- noise ----------
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
export function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- heightmap ----------
const SIZE = 540, N = 200, CELL = SIZE / N, HALF = SIZE / 2;
const H = new Float32Array((N + 1) * (N + 1));
// annotate the shared objects in place so every module sees each site's height
for (const t of TOWNS) Object.assign(t, { kind: 'town', r: 24 });
for (const s of SHRINES) Object.assign(s, { kind: 'shrine', r: 17 });
export const SITES = [...TOWNS, ...SHRINES];

function rawHeight(x, z) {
  const d = Math.hypot(x, z), th = Math.atan2(z, x);
  const R = 222 + 18 * Math.sin(3 * th + 0.4) + 12 * Math.cos(5 * th + 1.3) + 10 * (vnoise(th * 3 + 7, 2) - 0.5);
  const land = 1 - smooth(0.8, 1.0, d / R);
  let h = land * (2.2 + 9 * fbm(x * 0.011 + 3, z * 0.011 - 5)) - (1 - land) * 5;
  // two mountain masses that frame the routes
  h += 20 * Math.exp(-((x + 95) ** 2 + (z + 40) ** 2) / (2 * 34 ** 2)) * fbm(x * 0.03, z * 0.03) * 1.6;
  h += 16 * Math.exp(-((x - 95) ** 2 + (z + 150) ** 2) / (2 * 30 ** 2)) * fbm(x * 0.03 + 9, z * 0.03) * 1.6;
  return h;
}
for (const s of SITES) s.y = Math.max(2.2, rawHeight(s.x, s.z));
function siteHeight(x, z) {
  let h = rawHeight(x, z);
  for (const s of SITES) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.r * 1.6) h += (s.y - h) * (1 - smooth(s.r * 0.75, s.r * 1.6, d));
  }
  return h;
}
for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = siteHeight(i * CELL - HALF, j * CELL - HALF);

export function heightAt(x, z) {
  const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
  const i = Math.max(0, Math.min(N - 1, Math.floor(fx))), j = Math.max(0, Math.min(N - 1, Math.floor(fz)));
  const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j));
  const a = H[j * (N + 1) + i], b = H[j * (N + 1) + i + 1], c = H[(j + 1) * (N + 1) + i], d = H[(j + 1) * (N + 1) + i + 1];
  // match the triangle split PlaneGeometry uses so feet sit on the drawn surface
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
export const isLand = (x, z) => heightAt(x, z) > 0.6;

// ---------- static colliders (circles in a grid) ----------
const GC = 8, GN = Math.ceil(SIZE / GC), grid = Array.from({ length: GN * GN }, () => []);
function addCollider(x, z, r) {
  const c = { x, z, r };
  const i0 = Math.floor((x - r + HALF) / GC), i1 = Math.floor((x + r + HALF) / GC);
  const j0 = Math.floor((z - r + HALF) / GC), j1 = Math.floor((z + r + HALF) / GC);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (i >= 0 && j >= 0 && i < GN && j < GN) grid[j * GN + i].push(c);
}
export function collide(p, r) {
  const i = Math.floor((p.x + HALF) / GC), j = Math.floor((p.z + HALF) / GC);
  if (i < 0 || j < 0 || i >= GN || j >= GN) return;
  for (const c of grid[j * GN + i]) {
    const dx = p.x - c.x, dz = p.z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), k = (rr - d) / d; p.x += dx * k; p.z += dz * k; }
  }
}

// ---------- helpers ----------
const tmpC = new THREE.Color();
function paint(geo, hex) {
  const n = geo.attributes.position.count, col = new Float32Array(n * 3); tmpC.set(hex);
  for (let k = 0; k < n; k++) { col[k * 3] = tmpC.r; col[k * 3 + 1] = tmpC.g; col[k * 3 + 2] = tmpC.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
function place(geo, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
  return geo.applyMatrix4(m);
}
const strip = g => { const ng = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') ng.deleteAttribute(k); return ng; };
const P = (geo, hex) => paint(strip(geo), hex);

function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
}

// ---------- build ----------
export function buildWorld(scene) {
  const flatMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  // roads: towns linked, every shrine linked to its nearest town
  const roads = [[TOWNS[0], TOWNS[1]], [TOWNS[0], TOWNS[2]], [TOWNS[1], TOWNS[2]]];
  for (const s of SHRINES) {
    let best = TOWNS[0], bd = 1e9;
    for (const t of TOWNS) { const d = Math.hypot(s.x - t.x, s.z - t.z); if (d < bd) { bd = d; best = t; } }
    roads.push([best, s]);
  }
  const onRoad = (x, z) => { let m = 1e9; for (const [a, b] of roads) m = Math.min(m, segDist(x, z, a.x, a.z, b.x, b.z)); return m; };

  // terrain
  const tg = new THREE.PlaneGeometry(SIZE, SIZE, N, N); tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position, col = new Float32Array(pos.count * 3);
  const sand = new THREE.Color(0xe8d49a), grass = new THREE.Color(0x6fbf4a), grass2 = new THREE.Color(0x3f9a45), rock = new THREE.Color(0x8a8578),
    snow = new THREE.Color(0xf2f6fa), dirt = new THREE.Color(0xc79a62), seabed = new THREE.Color(0x2c6a7a), plaza = new THREE.Color(0xbdb6a6);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k), i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    const h = H[j * (N + 1) + i]; pos.setY(k, h);
    const sx = (H[j * (N + 1) + Math.min(N, i + 1)] - H[j * (N + 1) + Math.max(0, i - 1)]) / (2 * CELL);
    const sz = (H[Math.min(N, j + 1) * (N + 1) + i] - H[Math.max(0, j - 1) * (N + 1) + i]) / (2 * CELL);
    const slope = Math.hypot(sx, sz);
    if (h < 0.2) tmpC.copy(seabed).lerp(sand, smooth(-4, 0.2, h));
    else if (h < 1.4) tmpC.copy(sand);
    else { tmpC.copy(grass).lerp(grass2, fbm(x * 0.05, z * 0.05)); if (h > 12 || slope > 0.75) tmpC.lerp(rock, smooth(0.6, 1, Math.max(slope, (h - 12) / 4))); if (h > 22) tmpC.lerp(snow, smooth(22, 26, h)); }
    if (h > 1.4) {
      const rd = onRoad(x, z); if (rd < 3.2) tmpC.lerp(dirt, 1 - smooth(1.6, 3.2, rd));
      for (const s of SITES) { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r) { tmpC.lerp(plaza, 1 - smooth(s.r * 0.6, s.r, d)); break; } }
    }
    const jit = 0.94 + hash(i, j) * 0.1; col[k * 3] = tmpC.r * jit; col[k * 3 + 1] = tmpC.g * jit; col[k * 3 + 2] = tmpC.b * jit;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.deleteAttribute('uv'); tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ vertexColors: true }));
  terrain.receiveShadow = true; terrain.matrixAutoUpdate = false; scene.add(terrain);

  // water: one big plane, colour shimmer in the shader, no reflections
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    fog: true, uniforms: { t: { value: 0 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 0 }, fogFar: { value: 0 } },
    vertexShader: `varying vec3 wp; varying float fd; void main(){ vec4 w = modelMatrix*vec4(position,1.); wp=w.xyz; vec4 mv=viewMatrix*w; fd=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float t; uniform vec3 fogColor; uniform float fogNear, fogFar; varying vec3 wp; varying float fd;
      void main(){ float d=length(wp.xz); float w=sin(wp.x*.15+t*1.1)*sin(wp.z*.13-t*.9)+sin((wp.x+wp.z)*.31+t*1.7)*.5;
      vec3 c=mix(vec3(.08,.42,.62),vec3(.16,.62,.78),.5+.25*w); c+=vec3(.9)*smoothstep(.95,1.4,w)*.18;
      c=mix(c, vec3(.03,.22,.42), smoothstep(230.,420.,d));
      gl_FragColor=vec4(mix(c,fogColor,smoothstep(fogNear,fogFar,fd)),1.); }`,
  }));
  water.position.y = 0.05; water.matrixAutoUpdate = false; water.updateMatrix(); scene.add(water);

  // sky dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vp; void main(){ vp=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vp; void main(){ float h=vp.y; vec3 c=mix(vec3(.80,.90,.97),vec3(.32,.60,.92),smoothstep(0.,.6,h)); c=mix(c,vec3(.98,.86,.72),smoothstep(.2,-.1,h)*.6); gl_FragColor=vec4(c,1.); }`,
  }));
  sky.renderOrder = -1; scene.add(sky);

  // decor: trees, pines, rocks, tufts placed by rule, all instanced
  const r = rng(1337), trees = [], pines = [], rocks = [], tufts = [], palms = [], bushes = [];
  // each shrine's landmark prop stands 19 m out on the side facing the island centre
  const propAt = sh => { const a = Math.atan2(-sh.z, -sh.x); return [sh.x + Math.cos(a) * 19, sh.z + Math.sin(a) * 19]; };
  const PROPS = SHRINES.map(propAt);
  const nearSite = (x, z, pad) => SITES.some(s => Math.hypot(x - s.x, z - s.z) < s.r + pad) || PROPS.some(([px, pz]) => Math.hypot(x - px, z - pz) < 5 + pad);
  for (let k = 0; k < 9000 && (trees.length + pines.length < 900 || rocks.length < 220); k++) {
    const x = (r() - 0.5) * 460, z = (r() - 0.5) * 460, h = heightAt(x, z);
    if (h > 1.1 && h < 3 && palms.length < 170 && !nearSite(x, z, 4) && onRoad(x, z) > 3.5) { palms.push([x, h, z, 0.8 + r() * 0.5, r() * 6.28]); continue; }
    if (h < 1.8 || nearSite(x, z, 4) || onRoad(x, z) < 3.5) continue;
    const f = fbm(x * 0.02 + 40, z * 0.02);
    if (r() < 0.18 && rocks.length < 220) rocks.push([x, h, z, 0.7 + r() * 1.6, r() * 6.28]);
    else if (f > 0.38 && f <= 0.47 && h < 10 && bushes.length < 260 && r() < 0.5) bushes.push([x, h, z, 0.8 + r() * 0.6, r() * 6.28]);
    else if (f > 0.47 && h < 16) (h > 8 || r() < 0.3 ? pines : trees).push([x, h, z, 0.8 + r() * 0.7, r() * 6.28]);
  }
  for (let k = 0; k < 3000 && tufts.length < 1600; k++) {
    const x = (r() - 0.5) * 440, z = (r() - 0.5) * 440, h = heightAt(x, z);
    if (h > 1.8 && h < 12 && onRoad(x, z) > 2.5 && !nearSite(x, z, -6)) tufts.push([x, h, z, 0.6 + r() * 0.8, r() * 6.28]);
  }
  const treeGeo = mergeGeometries([P(new THREE.CylinderGeometry(0.25, 0.4, 2.4, 5).translate(0, 1.2, 0), 0x7a5232),
    P(new THREE.IcosahedronGeometry(1.9, 0).translate(0, 3.6, 0), 0x4fae3c), P(new THREE.IcosahedronGeometry(1.3, 0).translate(0.6, 4.9, 0.2), 0x67c548)]);
  const pineGeo = mergeGeometries([P(new THREE.CylinderGeometry(0.2, 0.32, 1.6, 5).translate(0, 0.8, 0), 0x6b4428),
    P(new THREE.ConeGeometry(1.9, 3.2, 6).translate(0, 2.8, 0), 0x2f7d4a), P(new THREE.ConeGeometry(1.4, 2.6, 6).translate(0, 4.4, 0), 0x3a9257)]);
  const rockGeo = P(new THREE.DodecahedronGeometry(1, 0).scale(1, 0.7, 1.1), 0x9a958a);
  const tuftGeo = mergeGeometries([P(new THREE.ConeGeometry(0.18, 0.9, 3).translate(0, 0.45, 0), 0x86d65a), P(new THREE.ConeGeometry(0.14, 0.7, 3).translate(0.25, 0.35, 0.1), 0x9be36a), P(new THREE.ConeGeometry(0.14, 0.6, 3).translate(-0.2, 0.3, -0.15), 0x74c84f)]);
  // one InstancedMesh per 64 m map chunk, so chunks out of view are culled in both the scene and shadow passes
  const CH = 64;
  const lods = []; // chunks that show the Meshy model near the camera and the cheap stand-in beyond NEAR m
  const inst = (geo, list, shadow, colliderR, sink = 0.1, chunk = CH) => {
    const groups = new Map(), mat = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), out = [];
    for (const it of list) { const key = Math.floor(it[0] / chunk) + ',' + Math.floor(it[2] / chunk); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(it); }
    for (const g of groups.values()) {
      const m = new THREE.InstancedMesh(geo, flatMat, g.length);
      g.forEach(([x, y, z, s, ry], k) => { mat.compose(new THREE.Vector3(x, y - sink, z), q.setFromEuler(e.set(0, ry, 0)), new THREE.Vector3(s, s, s)); m.setMatrixAt(k, mat); if (colliderR) addCollider(x, z, colliderR * s); });
      m.castShadow = shadow; m.receiveShadow = !shadow; m.matrixAutoUpdate = false; m.computeBoundingSphere(); scene.add(m); out.push(m);
      m.lo = { geometry: geo, material: flatMat }; m.cx = m.boundingSphere.center.x; m.cz = m.boundingSphere.center.z;
    }
    return out;
  };
  // the creator's Meshy props replace the stand-ins once loaded (same instance transforms)
  const asMesh = (name, size) => loadGLB(name).then(gl => {
    const { geometry, map, vertexColors } = bakeStatic(gl, size);
    return { geometry, material: vertexColors ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ map }) };
  });
  // near chunks get the Q.near model, far chunks the Q.far model (or keep the stand-in when Q.far is null)
  const swap = (meshes, name, size) => Promise.all([asMesh(name + Q.near, size), Q.far === null ? null : Q.far === Q.near ? 'same' : asMesh(name + Q.far, size)]).then(([hi, lo]) => {
    for (const m of meshes) { m.hi = hi; if (lo) m.lo = lo === 'same' ? hi : lo; m.near = null; lods.push(m); }
  }).catch(e => console.warn(e));
  swap(inst(treeGeo, trees, true, 0.6), 'tree_broadleaf', 6.2); swap(inst(pineGeo, pines, true, 0.5), 'tree_pine', 7.5);
  swap(inst(pineGeo, palms, true, 0.4), 'tree_palm', 7); swap(inst(rockGeo, rocks, true, 0.9, 0.3), 'rock', 1.5);
  swap(inst(P(new THREE.IcosahedronGeometry(0.8, 0).translate(0, 0.6, 0), 0x4f9a3c), bushes, true, 0, 0.05), 'bush', 1.4);
  inst(tuftGeo, tufts, false, 0, 0.1, 1e4); // tufts are tiny: one draw call for all
  const NEAR = Q.dist, lodAt = (x, z) => {
    for (const m of lods) {
      const near = Math.hypot(m.cx - x, m.cz - z) < NEAR + CH * 0.71; if (near === m.near) continue;
      m.near = near; const g = near ? m.hi : m.lo; m.geometry = g.geometry; m.material = g.material; m.castShadow = near; // far chunks sit outside the shadow box anyway
    }
  };

  // shrines (static stone, merged) + crystals + beams (instanced, coloured per shrine)
  const stone = [], flameAt = [], pillarStand = [], pillars = [];
  for (const s of SHRINES) {
    stone.push(P(place(new THREE.CylinderGeometry(9, 10, 1.2, 12), s.x, s.y - 0.4, s.z), 0xcfc7b4));
    stone.push(P(place(new THREE.CylinderGeometry(4, 4.6, 0.8, 8), s.x, s.y + 0.4, s.z), 0xe2dccb));
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2, px = s.x + Math.cos(a) * 8, pz = s.z + Math.sin(a) * 8;
      const H = 5.5 + (k % 2); // pillar height; the model's brazier bowl sits at ~0.88 H
      pillarStand.push(P(place(new THREE.BoxGeometry(1.1, H * 0.88, 1.1), px, s.y + H * 0.44, pz, -a), 0xbab09a));
      pillars.push([px, s.y - 0.05, pz, H, -a]); flameAt.push([px, s.y + H * 0.86, pz]);
      addCollider(px, pz, 0.9);
    }
  }
  const stoneMesh = new THREE.Mesh(mergeGeometries(stone), flatMat); stoneMesh.castShadow = stoneMesh.receiveShadow = true; scene.add(stoneMesh);
  // the creator's brazier pillar, one instanced draw for all 78; plain stand-ins until it loads
  const standMesh = new THREE.Mesh(mergeGeometries(pillarStand), flatMat); standMesh.castShadow = standMesh.receiveShadow = true; scene.add(standMesh);
  loadGLB('pillar' + Q.near).then(gl => {
    const { geometry, map, vertexColors } = bakeStatic(gl, 1), im = new THREE.InstancedMesh(geometry, vertexColors ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ map }), pillars.length);
    const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler();
    pillars.forEach(([x, y, z, h, ry], i) => im.setMatrixAt(i, mm.compose(new THREE.Vector3(x, y, z), qq.setFromEuler(ee.set(0, ry, 0)), new THREE.Vector3(h, h, h))));
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); standMesh.visible = false;
  }).catch(e => console.warn(e));
  // a blue flame on every pillar: one instanced lathe, flicker done in the vertex shader (no lights, one draw call)
  const flameProfile = [[0, 0], [0.32, 0.08], [0.42, 0.3], [0.32, 0.7], [0.13, 1.05], [0, 1.4]].map(([x, y]) => new THREE.Vector2(x * 1.25, y * 1.25));
  const flameMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float t; varying float vy;
      void main() {
        vec3 p = position; vec4 o = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float ph = o.x * 0.7 + o.z * 1.3, h = p.y / 1.75;
        p.xz *= 1.0 + 0.15 * sin(t * 9.0 + ph + p.y * 4.0);
        p.x += sin(t * 7.0 + ph + p.y * 3.0) * 0.1 * h; p.z += cos(t * 6.1 + ph + p.y * 2.5) * 0.1 * h;
        p.y *= 1.0 + 0.2 * sin(t * 5.3 + ph); vy = h;
        gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying float vy;
      void main() { gl_FragColor = vec4(mix(vec3(0.8, 0.97, 1.0), vec3(0.12, 0.42, 1.0), smoothstep(0.0, 0.8, vy)), 0.92 - vy * 0.55); }`,
  });
  const flames = new THREE.InstancedMesh(new THREE.LatheGeometry(flameProfile, 8), flameMat, flameAt.length);
  flameAt.forEach(([x, y, z], k) => flames.setMatrixAt(k, new THREE.Matrix4().makeTranslation(x, y, z)));
  flames.computeBoundingSphere(); scene.add(flames);

  // each shrine's landmark prop: 19 m out (trial rings reach 16 m), on the side facing the island centre
  const PROP_H = { chess: 3, rps: 3.5, memory: 5, arena: 6, gallery: 4.5, maze: 6, blackjack: 5, rhythm: 3, slide: 5, dodge: 4.5, race: 6, mines: 3.5, boss: 6 };
  for (const sh of SHRINES) {
    const [x, z] = propAt(sh), y = heightAt(x, z);
    addCollider(x, z, 2);
    loadGLB('prop_' + (sh.id === 'boss' ? 'throne' : sh.id) + Q.near).then(gl => {
      const { geometry, map, vertexColors } = bakeStatic(gl, PROP_H[sh.id]);
      const m = new THREE.Mesh(geometry, vertexColors ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ map }));
      // front faces the island centre, where players arrive from
      m.position.set(x, y - 0.1, z); m.rotation.y = Math.atan2(x - sh.x, z - sh.z); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m);
    }).catch(e => console.warn(e));
  }

  const crystals = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1.4, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), SHRINES.length);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 1.6, 120, 8, 1, true).translate(0, 60, 0), beamMat, SHRINES.length);
  beams.frustumCulled = crystals.frustumCulled = false;
  scene.add(crystals, beams);

  // towns: huts with roofs, a shop stall, lanterns; one merged mesh
  const town = [], lamp = [], houseParts = [], stallParts = [], houses = [], stalls = [];
  const roofCols = [0xd9534f, 0x3d7fc9, 0xe0a33a, 0x6c4fbf];
  for (const t of TOWNS) {
    const r2 = rng(t.x * 7 + t.z + 99);
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2 + 0.4, d = 15 + r2() * 4, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, y = heightAt(x, z);
      const w = 4 + r2() * 2, ry = -a + Math.PI / 2;
      houseParts.push(P(place(new THREE.BoxGeometry(w, 3.2, w * 0.85), x, y + 1.5, z, ry), 0xf1e6cf));
      houseParts.push(P(place(new THREE.ConeGeometry(w * 0.85, 2.4, 4).rotateY(Math.PI / 4), x, y + 4.3, z, ry, 1, 1, 0.85), roofCols[k % 4]));
      houseParts.push(P(place(new THREE.BoxGeometry(1, 1.8, 0.2), x - Math.cos(a) * w * 0.43, y + 0.9, z - Math.sin(a) * w * 0.43, ry), 0x7a5232));
      houses.push({ x, y, z, w, ry: Math.atan2(-Math.cos(a), -Math.sin(a)) }); // door (+z) faces the square
      addCollider(x, z, w * 0.62);
    }
    // shop stall at the town centre's north side
    const sx = t.x, sz = t.z - 6, sy = heightAt(sx, sz);
    stallParts.push(P(place(new THREE.BoxGeometry(5, 1.2, 2), sx, sy + 0.6, sz), 0x9a6a3a));
    for (const ox of [-2.3, 2.3]) stallParts.push(P(place(new THREE.CylinderGeometry(0.15, 0.15, 3.6, 5), sx + ox, sy + 1.8, sz - 0.8), 0x7a5232));
    stallParts.push(P(place(new THREE.BoxGeometry(5.6, 0.25, 3), sx, sy + 3.6, sz - 0.3), 0xff6b6b));
    stallParts.push(P(place(new THREE.BoxGeometry(5.6, 0.25, 3), sx, sy + 3.4, sz + 0.4), 0xfff2e0));
    stalls.push({ x: sx, y: sy, z: sz, w: 5, ry: 0 });
    addCollider(sx, sz, 2.6);
    t.shop = { x: sx, z: sz + 2.2 };
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * Math.PI * 2, x = t.x + Math.cos(a) * 9, z = t.z + Math.sin(a) * 9, y = heightAt(x, z);
      town.push(P(place(new THREE.CylinderGeometry(0.12, 0.16, 3, 5), x, y + 1.5, z), 0x3c3c48));
      lamp.push(P(place(new THREE.OctahedronGeometry(0.4, 0), x, y + 3.2, z), 0xffd27a));
    }
  }
  const townMesh = new THREE.Mesh(mergeGeometries(town), flatMat); townMesh.castShadow = townMesh.receiveShadow = true; scene.add(townMesh);
  const kit = (parts, list, name, height) => {
    const stand = new THREE.Mesh(mergeGeometries(parts), flatMat); stand.castShadow = stand.receiveShadow = true; scene.add(stand);
    loadGLB(name + Q.near).then(gl => {
      const { geometry, map, vertexColors } = bakeStatic(gl, 1), im = new THREE.InstancedMesh(geometry, vertexColors ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ map }), list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      list.forEach((h, i) => { const k = height * h.w / 5; m4.compose(new THREE.Vector3(h.x, h.y - 0.05, h.z), q.setFromEuler(e.set(0, h.ry, 0)), new THREE.Vector3(k, k, k)); im.setMatrixAt(i, m4); });
      im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); stand.visible = false;
    }).catch(e => console.warn(e));
  };
  kit(houseParts, houses, 'cottage', 6); kit(stallParts, stalls, 'stall', 4.2);
  scene.add(new THREE.Mesh(mergeGeometries(lamp), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // minimap background drawn once
  const map = document.createElement('canvas'); map.width = map.height = 256;
  const mc = map.getContext('2d'), img = mc.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const wx = (x / 256 - 0.5) * 480, wz = (y / 256 - 0.5) * 480, h = heightAt(wx, wz), o = (y * 256 + x) * 4;
    const c = h < 0.3 ? [20, 70, 110] : h < 1.4 ? [222, 205, 150] : h > 13 ? [140, 136, 126] : onRoad(wx, wz) < 2.5 ? [190, 150, 100] : [80 + h * 3, 160 + h * 2, 70];
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
  }
  mc.putImageData(img, 0, 0);

  const UP = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3();
  const state = SHRINES.map(() => ({ cleared: false, known: false }));
  function refreshShrines() {
    SHRINES.forEach((s, k) => {
      const st = state[k];
      crystals.setColorAt(k, tmpC.set(st.cleared ? 0xffd75a : s.color));
      beams.setColorAt(k, tmpC.set(st.cleared ? 0xffd75a : s.color));
      m4.compose(v3.set(s.x, s.y, s.z), q.identity(), st.known && !st.cleared ? one : zero); beams.setMatrixAt(k, m4);
    });
    crystals.instanceColor.needsUpdate = beams.instanceColor.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  }
  refreshShrines();

  return {
    water, sky, map, state, refreshShrines,
    update(t, cam) {
      water.material.uniforms.t.value = t; flameMat.uniforms.t.value = t; if (cam) lodAt(cam.x, cam.z);
      for (let k = 0; k < SHRINES.length; k++) {
        const s = SHRINES[k];
        m4.compose(v3.set(s.x, s.y + 4 + Math.sin(t * 1.6 + k) * 0.5, s.z), q.setFromAxisAngle(UP, t * 0.8 + k), one);
        crystals.setMatrixAt(k, m4);
      }
      crystals.instanceMatrix.needsUpdate = true;
    },
  };
}
