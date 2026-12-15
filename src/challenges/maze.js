// Labyrinth Gate: escape a floating labyrinth in 90 s. Collect 3 sigils from dead ends to open the exit;
// each sigil makes a few walls sink (the labyrinth "shifts"), wardens patrol corridors.
// Blades pass through walls: combat's blade radius (1-2.6 m) is too big to stop them at 0.6 m walls via hittables.
import { toon } from '../hero.js';

const N = 10, C = 5, WALL_H = 1.8, WALL_T = 0.6, PR = 0.6, TIME = 90, SIGILS = 3;

export function genMaze(n, rnd = Math.random) {
  // openE[i][j]: cell (i,j) open to (i+1,j); openS[i][j]: open to (i,j+1). Recursive backtracker (iterative stack).
  const openE = [], openS = [], seen = [];
  for (let i = 0; i < n; i++) { openE.push(new Array(n).fill(false)); openS.push(new Array(n).fill(false)); seen.push(new Array(n).fill(false)); }
  const stack = [[0, n - 1]]; seen[0][n - 1] = true;
  while (stack.length) {
    const [i, j] = stack[stack.length - 1], nb = [];
    if (i > 0 && !seen[i - 1][j]) nb.push([i - 1, j]);
    if (i < n - 1 && !seen[i + 1][j]) nb.push([i + 1, j]);
    if (j > 0 && !seen[i][j - 1]) nb.push([i, j - 1]);
    if (j < n - 1 && !seen[i][j + 1]) nb.push([i, j + 1]);
    if (!nb.length) { stack.pop(); continue; }
    const [a, b] = nb[Math.floor(rnd() * nb.length)];
    if (a !== i) openE[Math.min(a, i)][j] = true; else openS[i][Math.min(b, j)] = true;
    seen[a][b] = true; stack.push([a, b]);
  }
  return { openE, openS };
}
export const neighbours = (m, n, i, j) => {
  const out = [];
  if (i > 0 && m.openE[i - 1][j]) out.push([i - 1, j]);
  if (i < n - 1 && m.openE[i][j]) out.push([i + 1, j]);
  if (j > 0 && m.openS[i][j - 1]) out.push([i, j - 1]);
  if (j < n - 1 && m.openS[i][j]) out.push([i, j + 1]);
  return out;
};
export function bfs(m, n, si, sj) {
  const d = []; for (let i = 0; i < n; i++) d.push(new Array(n).fill(-1));
  d[si][sj] = 0; const q = [[si, sj]];
  for (let h = 0; h < q.length; h++) { const [i, j] = q[h]; for (const [a, b] of neighbours(m, n, i, j)) if (d[a][b] < 0) { d[a][b] = d[i][j] + 1; q.push([a, b]); } }
  return d;
}

// Sigils go in dead ends, spread apart, choosing the triple whose shortest start->sigils->exit tour is closest
// to TOUR cells (70 cells = 350 m ~ 39 s at run speed), leaving ~50 s of the 90 for exploring.
const TOUR = 70;
export function pickSigils(m, n, start, exit, rnd = Math.random) {
  const ends = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if ((i === start[0] && j === start[1]) || (i === exit[0] && j === exit[1])) continue;
    if (neighbours(m, n, i, j).length === 1) ends.push([i, j]);
  }
  if (ends.length < SIGILS) { // shortcut: never happens on a 10x10 backtracker
    while (ends.length < SIGILS) ends.push([Math.floor(rnd() * n), Math.floor(rnd() * n)]);
    return ends.slice(0, SIGILS);
  }
  const D = ends.map(([i, j]) => bfs(m, n, i, j)), ds = bfs(m, n, start[0], start[1]);
  const at = (d, [i, j]) => d[i][j];
  const tour = ix => {
    let best = 1e9;
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]])
      best = Math.min(best, at(ds, ends[ix[a]]) + at(D[ix[a]], ends[ix[b]]) + at(D[ix[b]], ends[ix[c]]) + at(D[ix[c]], exit));
    return best;
  };
  let best = null, score = 1e9;
  for (let k = 0; k < 120; k++) {
    const ix = [0, 0, 0].map(() => Math.floor(rnd() * ends.length));
    if (ix[0] === ix[1] || ix[1] === ix[2] || ix[0] === ix[2]) continue;
    const spread = ix.every((a, x) => ix.every((b, y) => x === y || Math.abs(ends[a][0] - ends[b][0]) + Math.abs(ends[a][1] - ends[b][1]) > 3));
    const sc = Math.abs(tour(ix) - TOUR) + (spread ? 0 : 20);
    if (sc < score) { score = sc; best = ix; }
  }
  return (best ?? [0, 1, 2]).map(x => ends[x]);
}

export default function create(ctx) {
  const { THREE, scene, player, shrine, combat, sfx } = ctx;
  const PY = shrine.y + 130, // above the shrine light beam (120 m tall)
    X0 = shrine.x - N * C / 2, Z0 = shrine.z - N * C / 2;
  const cx = i => X0 + (i + 0.5) * C, cz = j => Z0 + (j + 0.5) * C;
  const maze = genMaze(N), start = [0, N - 1], exit = [N - 1, 0];
  const dist = bfs(maze, N, start[0], start[1]);

  const picks = pickSigils(maze, N, start, exit);
  const sigils = picks.map(([i, j]) => ({ x: cx(i), z: cz(j), got: false }));

  // ---------- walls: one box per wall edge, bucketed by the cells they border ----------
  const walls = [], cellWalls = [];
  for (let k = 0; k < N * N; k++) cellWalls.push([]);
  const addWall = (x, z, hx, hz, cells, inner) => {
    const w = { x, z, hx, hz, alive: true, inner, sink: 0 }; walls.push(w);
    for (const [i, j] of cells) if (i >= 0 && i < N && j >= 0 && j < N) cellWalls[i * N + j].push(w);
  };
  const L = C / 2 + WALL_T / 2, T = WALL_T / 2;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    if (i < N - 1 ? !maze.openE[i][j] : true) addWall(X0 + (i + 1) * C, cz(j), T, L, [[i, j], [i + 1, j]], i < N - 1);
    if (j < N - 1 ? !maze.openS[i][j] : true) addWall(cx(i), Z0 + (j + 1) * C, L, T, [[i, j], [i, j + 1]], j < N - 1);
    if (i === 0) addWall(X0, cz(j), T, L, [[0, j]], false);
    if (j === 0) addWall(cx(i), Z0, L, T, [[i, 0]], false);
  }

  const meshes = [], disposables = [];
  const add = m => { scene.add(m); meshes.push(m); disposables.push(m.geometry, m.material); return m; };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
  const additive = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

  // platform
  const plat = add(new THREE.Mesh(new THREE.CylinderGeometry(N * C * 0.78, N * C * 0.62, 4, 10), toon(0x5d5870)));
  plat.position.set(shrine.x, PY - 2, shrine.z); plat.receiveShadow = true;

  const wallMesh = add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toon(0xffffff), walls.length));
  wallMesh.castShadow = wallMesh.receiveShadow = true;
  const setWall = (k, w) => {
    const h = WALL_H * (1 - w.sink);
    m4.compose(v.set(w.x, PY + h / 2 - 0.05, w.z), q.identity(), s3.set(w.hx * 2, Math.max(0.01, h), w.hz * 2));
    wallMesh.setMatrixAt(k, m4);
  };
  walls.forEach((w, k) => { setWall(k, w); wallMesh.setColorAt(k, col.setHSL(0.48 + Math.random() * 0.06, 0.3, 0.34 + Math.random() * 0.1)); });

  // glow under the platform + stars below
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g2 = cv.getContext('2d'), grad = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = grad; g2.fillRect(0, 0, 64, 64);
  const glowTex = new THREE.CanvasTexture(cv); disposables.push(glowTex);
  const glowMat = additive(0x5cffc8, 0.55); glowMat.map = glowTex;
  const glow = add(new THREE.Mesh(new THREE.PlaneGeometry(130, 130), glowMat));
  glow.rotation.x = -Math.PI / 2; glow.position.set(shrine.x, PY - 4.5, shrine.z);
  const starPos = new Float32Array(500 * 3);
  for (let k = 0; k < 500; k++) {
    const a = Math.random() * Math.PI * 2, r = 32 + Math.random() * 70;
    starPos.set([shrine.x + Math.cos(a) * r, PY - 6 - Math.random() * 30, shrine.z + Math.sin(a) * r], k * 3);
  }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xbfffee, size: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));

  // floating lanterns over wall corners
  const LANT = 14, lanterns = [];
  for (let k = 0; k < LANT; k++) lanterns.push({ x: X0 + Math.ceil(Math.random() * (N - 1)) * C, z: Z0 + Math.ceil(Math.random() * (N - 1)) * C, ph: Math.random() * 6 });
  const lantMesh = add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshBasicMaterial({ color: 0xff9a3c }), LANT));

  // sigils, their beams and the exit beam
  const sigMesh = add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.7), new THREE.MeshBasicMaterial({ color: 0xffc030 }), SIGILS));
  const beamMesh = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.6, 7, 8, 1, true), additive(0xffffff, 0.45), SIGILS + 1));
  const EX = cx(exit[0]), EZ = cz(exit[1]);
  for (let k = 0; k <= SIGILS; k++) beamMesh.setColorAt(k, col.set(k < SIGILS ? 0xffd860 : 0x5cffc8));
  const setBeam = (k, x, z, on) => { m4.compose(v.set(x, PY + 3.5, z), q.identity(), s3.setScalar(on ? 1 : 0)); beamMesh.setMatrixAt(k, m4); };
  sigils.forEach((s, k) => setBeam(k, s.x, s.z, true)); setBeam(SIGILS, EX, EZ, true);

  // exit portal and its gate
  const portal = add(new THREE.Mesh(new THREE.RingGeometry(0.9, 1.7, 32), additive(0x5cffc8, 0.9)));
  portal.rotation.x = -Math.PI / 2; portal.position.set(EX, PY + 0.06, EZ);
  const barrierMat = additive(0xff7ae0, 0.5);
  const barrier = add(new THREE.Mesh(new THREE.CylinderGeometry(2, 2, WALL_H, 20, 1, true), barrierMat));
  barrier.position.set(EX, PY + WALL_H / 2, EZ);

  // wardens: orbs patrolling straight corridors; touching one hurts, blades destroy them
  const WARD = 4, wardens = [], DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const isOpen = (i, j, di, dj) => neighbours(maze, N, i, j).some(([a, b]) => a === i + di && b === j + dj);
  for (let tries = 0; wardens.length < WARD && tries < 400; tries++) {
    const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N);
    if (dist[i][j] < 5) continue; // not near the start
    const [di, dj] = DIRS[Math.floor(Math.random() * 4)];
    let len = 0; while (isOpen(i + di * len, j + dj * len, di, dj)) len++;
    if (len < 2) continue;
    const w = { ax: cx(i), az: cz(j), bx: cx(i + di * len), bz: cz(j + dj * len), ph: Math.random() * 6, speed: 0.35 / len, x: 0, z: 0, y: PY + 1.2, r: 0.9, alive: true, hp: 5 };
    w.hit = dmg => { w.hp -= dmg; sfx.hit(); if (w.hp <= 0) { w.alive = false; sfx.kill(); combat.burst(w.x, PY + 1.2, w.z, 0xff7ae0, 30, 8, 0.6, 0.6); } };
    wardens.push(w); combat.hittables.push(w);
  }
  const wardMesh = add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.7, 0), new THREE.MeshBasicMaterial({ color: 0xe0309a }), Math.max(1, wardens.length)));

  // ---------- collision: swept circle against nearby wall boxes ----------
  const last = { x: cx(start[0]), z: cz(start[1]) }, tmp = { x: 0, z: 0 };
  const resolve = p => {
    const ci = Math.floor((p.x - X0) / C), cj = Math.floor((p.z - Z0) / C);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      for (const w of cellWalls[i * N + j]) {
        if (!w.alive) continue;
        const qx = Math.max(w.x - w.hx, Math.min(p.x, w.x + w.hx)), qz = Math.max(w.z - w.hz, Math.min(p.z, w.z + w.hz));
        const dx = p.x - qx, dz = p.z - qz, d2 = dx * dx + dz * dz;
        if (d2 >= PR * PR) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (PR - d) / d; p.x += dx * k; p.z += dz * k; }
        else { // centre inside the box: leave by the shallowest side
          const ox = w.hx + PR - Math.abs(p.x - w.x), oz = w.hz + PR - Math.abs(p.z - w.z);
          if (ox < oz) p.x += Math.sign(p.x - w.x || 1) * ox; else p.z += Math.sign(p.z - w.z || 1) * oz;
        }
      }
    }
    // keep inside the outer wall even if something goes wrong
    p.x = Math.max(X0 + PR, Math.min(X0 + N * C - PR, p.x)); p.z = Math.max(Z0 + PR, Math.min(Z0 + N * C - PR, p.z));
    if (locked) { const dx = p.x - EX, dz = p.z - EZ, d = Math.hypot(dx, dz), R = 2 + PR; if (d < R) { const k = d > 1e-6 ? R / d : 0; p.x = EX + (k ? dx * k : R); p.z = EZ + dz * k; } }
  };
  player.collide = pos => {
    const dx = pos.x - last.x, dz = pos.z - last.z, d = Math.hypot(dx, dz);
    if (d > 0 && d < 6) { // substeps so a 32 m/s dash at low fps cannot tunnel through a 0.6 m wall
      const n = Math.ceil(d / 0.25); tmp.x = last.x; tmp.z = last.z;
      for (let k = 0; k < n; k++) { tmp.x += dx / n; tmp.z += dz / n; resolve(tmp); }
      pos.x = tmp.x; pos.z = tmp.z;
    } else if (d > 0) resolve(pos);
    last.x = pos.x; last.z = pos.z;
  };

  player.floorY = PY;
  player.teleport(last.x, last.z, PY);
  let locked = true, got = 0, left = TIME, shownSec = -1, shownGot = -1, done = false, barrierFade = 1;
  const sinking = [];
  ctx.toast('Labyrinth Gate\nGather 3 sigils to open the gate', 3);
  sfx.warp();

  const end = win => { if (done) return; done = true; ctx.finish(win); };

  function shift() { // sink a few random inner walls: the labyrinth opens up as you progress
    const inner = walls.filter(w => w.alive && w.inner);
    for (let k = 0; k < 4 && inner.length; k++) { const w = inner.splice(Math.floor(Math.random() * inner.length), 1)[0]; w.alive = false; sinking.push(w); }
  }

  return {
    update(dt, t) {
      if (done) return;
      left -= dt;
      const p = player.pos;
      for (let k = 0; k < SIGILS; k++) {
        const s = sigils[k];
        if (!s.got && (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < 1.6 * 1.6) {
          s.got = true; got++; sfx.good(); setBeam(k, s.x, s.z, false); beamMesh.instanceMatrix.needsUpdate = true;
          combat.burst(s.x, PY + 1.2, s.z, 0xffe9a0, 40, 9, 0.6, 0.8); shift();
          if (got === SIGILS) { locked = false; sfx.warp(); ctx.toast('The gate is open!', 2); }
          else ctx.toast(`Sigil ${got}/${SIGILS}\nThe labyrinth shifts…`, 1.6);
        }
        m4.compose(v.set(s.x, PY + 1.3 + Math.sin(t * 3 + k) * 0.25, s.z), q.setFromEuler(e.set(0, t * 2 + k, 0)), s3.setScalar(s.got ? 0 : 1));
        sigMesh.setMatrixAt(k, m4);
      }
      sigMesh.instanceMatrix.needsUpdate = true;

      if (sinking.length) {
        for (let k = sinking.length - 1; k >= 0; k--) { const w = sinking[k]; w.sink = Math.min(1, w.sink + dt * 1.2); setWall(walls.indexOf(w), w); if (w.sink >= 1) sinking.splice(k, 1); }
        wallMesh.instanceMatrix.needsUpdate = true;
      }

      for (let k = 0; k < LANT; k++) {
        const l = lanterns[k];
        m4.compose(v.set(l.x, PY + WALL_H + 1.2 + Math.sin(t * 1.4 + l.ph) * 0.3, l.z), q.setFromEuler(e.set(0, t + l.ph, 0)), s3.setScalar(1));
        lantMesh.setMatrixAt(k, m4);
      }
      lantMesh.instanceMatrix.needsUpdate = true;

      for (let k = 0; k < wardens.length; k++) {
        const w = wardens[k], f = 0.5 - 0.5 * Math.cos(t * Math.PI * 2 * w.speed + w.ph);
        w.x = w.ax + (w.bx - w.ax) * f; w.z = w.az + (w.bz - w.az) * f;
        if (w.alive && (p.x - w.x) ** 2 + (p.z - w.z) ** 2 < 1.3 * 1.3) player.hurt(14, w.x, w.z);
        m4.compose(v.set(w.x, PY + 1.2 + Math.sin(t * 4 + k) * 0.2, w.z), q.setFromEuler(e.set(t * 2, t * 3, 0)), s3.setScalar(w.alive ? 1 : 0));
        wardMesh.setMatrixAt(k, m4);
      }
      wardMesh.instanceMatrix.needsUpdate = true;

      portal.rotation.z = t * (locked ? 0.6 : 2.4); portal.scale.setScalar(1 + Math.sin(t * 4) * 0.06);
      if (!locked && barrierFade > 0) { barrierFade = Math.max(0, barrierFade - dt * 1.5); barrierMat.opacity = 0.5 * barrierFade; barrier.visible = barrierFade > 0; }
      else if (locked) barrierMat.opacity = 0.4 + Math.sin(t * 5) * 0.12;

      const sec = Math.max(0, Math.ceil(left));
      if (sec !== shownSec || got !== shownGot) { shownSec = sec; shownGot = got; ctx.setTimer(sec, `Sigils ${got}/${SIGILS}`); if (sec <= 10 && sec > 0) sfx.tick(); }
      if (!locked && (p.x - EX) ** 2 + (p.z - EZ) ** 2 < 1.5 * 1.5) return end(true);
      if (left <= 0) end(false);
    },
    cleanup() {
      for (const m of meshes) scene.remove(m);
      for (const d of disposables) d.dispose();
      player.collide = null;
      player.teleport(shrine.x, shrine.z + 11);
      ctx.setTimer(null);
    },
  };
}
