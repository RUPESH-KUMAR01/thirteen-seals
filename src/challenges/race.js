// Wind Track: race the Wind Spirit through 10 gates around the shrine.
import { collide } from '../world.js';

const N = 10, PASS_R = 4, SPIRIT_SPEED = 10.5, COUNT = 3, GUST_MUL = 1.35, GUST_T = 3;
const RADII = [40, 36, 44, 32, 48, 30, 50, 28];

// pick a gate spot per angle: land, gentle slope, not inside a tree/rock, near shrine height, land between gates.
// The race shrine sits on the coast, so the loop centre is searched inland from the shrine.
function layoutAround(ctx, cx, cz, probeR) {
  const { shrine: s, heightAt, isLand } = ctx, probe = { x: 0, z: 0 }, pts = [];
  let good = 0;
  const ok = (x, z) => {
    const h = heightAt(x, z);
    if (!isLand(x, z) || h < 1.2 || Math.abs(h - s.y) > 12) return false;
    for (const [dx, dz] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) if (!isLand(x + dx * 2, z + dz * 2) || Math.abs(heightAt(x + dx, z + dz) - h) > 1.4) return false;
    probe.x = x; probe.z = z; collide(probe, probeR); return probe.x === x && probe.z === z;
  };
  const landLine = (a, x, z) => { for (let k = 1; k < 8; k++) if (!isLand(a.x + (x - a.x) * k / 8, a.z + (z - a.z) * k / 8)) return false; return true; };
  for (let i = 0; i < N; i++) {
    let best = null;
    for (const jit of [0, 0.12, -0.12, 0.24, -0.24]) {
      const a = (i / N) * Math.PI * 2 + jit;
      for (const r of RADII) {
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (!ok(x, z)) continue;
        if (pts.length && !landLine(pts[pts.length - 1], x, z)) { best ??= { x, z }; continue; }
        best = { x, z, good: true }; break;
      }
      if (best?.good) break;
    }
    if (best) { pts.push(best); if (best.good) good++; }
  }
  return { pts, score: pts.length * 2 + good };
}
function layoutGates(ctx) {
  const { x, z } = ctx.shrine, l = Math.hypot(x, z) || 1;
  let best = null;
  // prefer rings well clear of tree canopies; relax if the ground is too crowded
  for (const probeR of [4.5, 3.5, 2.5, 0]) {
    for (const off of [0, 10, 18, 26, 34]) for (const side of [0, 0.5, -0.5]) {
      const ux = -x / l, uz = -z / l, c = Math.cos(side), sn = Math.sin(side);
      const r = layoutAround(ctx, x + (ux * c - uz * sn) * off, z + (ux * sn + uz * c) * off, probeR);
      if (!best || r.score > best.score) best = r;
      if (r.score === N * 3) return r.pts;
    }
    if (best.pts.length === N) return best.pts;
  }
  return best.pts;
}

export default function create(ctx) {
  const { THREE, scene, player, combat, heightAt, sfx, toast, setTimer, finish } = ctx;
  const gates = layoutGates(ctx), G = gates.length;
  for (const g of gates) g.y = heightAt(g.x, g.z);
  // gate G-1 is the start/finish line: the player starts there and runs gates 0..G-1
  const start = gates[G - 1];
  const curve = new THREE.CatmullRomCurve3([start, ...gates.slice(0, G - 1)].map(g => new THREE.Vector3(g.x, g.y + 2, g.z)), true, 'centripetal');
  const L = curve.getLength();
  // arc-length fraction of each gate along the spirit's lap (gate G-1 sits at u = 1)
  const lens = curve.getLengths(400), gateU = gates.map((_, k) => k === G - 1 ? 1 : lens[Math.round((k + 1) / G * 400)] / L);
  for (let k = 0; k < G - 1; k++) { // refine: nearest sample to the actual gate
    let bu = gateU[k], bd = 1e9; const v = new THREE.Vector3();
    for (let j = 0; j <= 400; j++) { curve.getPointAt(j / 400, v); const d = (v.x - gates[k].x) ** 2 + (v.z - gates[k].z) ** 2; if (d < bd) { bd = d; bu = j / 400; } }
    gateU[k] = bu;
  }

  // --- meshes ---
  const ringGeo = new THREE.TorusGeometry(2.6, 0.2, 8, 40);
  const glowMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const ringMat = glowMat();
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, G);
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const yaw = gates.map((g, k) => { const p = gates[(k - 1 + G) % G], n = gates[(k + 1) % G]; return Math.atan2(n.x - p.x, n.z - p.z); });

  const gustGeo = new THREE.OctahedronGeometry(0.9), gustMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x0a4a66 }); // lit: additive washes out to a flat white shape on grass
  const gusts = [0.2, 0.5, 0.8].map(u => { const v = curve.getPointAt(u, new THREE.Vector3()); return { x: v.x, z: v.z, y: heightAt(v.x, v.z) + 1.2, on: true }; });
  const gustMesh = new THREE.InstancedMesh(gustGeo, gustMat, gusts.length);
  gustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let k = 0; k < gusts.length; k++) gustMesh.setColorAt(k, new THREE.Color(0x2ab8ff));

  const arrowGeo = new THREE.ConeGeometry(0.55, 1.6, 3); arrowGeo.rotateX(Math.PI / 2); // points +z
  const arrowMat = glowMat(); arrowMat.color.set(0x6affef); arrowMat.opacity = 0.85;
  const arrow = new THREE.Mesh(arrowGeo, arrowMat); arrow.scale.y = 0.25;

  const coreGeo = new THREE.IcosahedronGeometry(0.45, 1), coreMat = glowMat(), haloMat = glowMat();
  haloMat.color.set(0x3fd8ff); haloMat.opacity = 0.35;
  const spirit = new THREE.Mesh(coreGeo, coreMat), halo = new THREE.Mesh(coreGeo, haloMat);
  halo.scale.setScalar(2.4); spirit.add(halo);
  const meshes = [rings, gustMesh, arrow, spirit];
  for (const m of meshes) { m.frustumCulled = false; scene.add(m); }

  // --- state ---
  const fade = new Float32Array(G).fill(1), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), sp = new THREE.Vector3();
  let next = 0, sDist = 0, sGate = 0, clock = 0, lastCount = -1, gustT = 0, trailT = 0, done = false, lastTimer = -1;
  player.teleport(start.x, start.z);
  player.speedMul = 0;
  // dash ignores speedMul, so hold the player on the line during the countdown
  player.collide = p => { if (clock < COUNT) { p.x = start.x; p.z = start.z; } };
  const end = win => { if (done) return; done = true; finish(win); };

  function drawGates(t) {
    for (let k = 0; k < G; k++) {
      const passed = k < next, isNext = k === next;
      if (passed) fade[k] = Math.max(0, fade[k] - 0.03);
      const pulse = isNext ? 1.25 + Math.sin(t * 6) * 0.08 : 1;
      const s = passed ? 0.6 + fade[k] * 0.4 : pulse;
      e.set(0, yaw[k], 0); q.setFromEuler(e);
      v3.set(gates[k].x, gates[k].y + 2.6 * s, gates[k].z); sc.set(s, s, s);
      m4.compose(v3, q, sc); rings.setMatrixAt(k, m4);
      if (passed) col.setRGB(0.3, 0.9, 1).multiplyScalar(fade[k] * 0.4);
      else if (isNext) col.setRGB(0.6, 1, 1);
      else if (k === G - 1) col.setRGB(1, 0.85, 0.35).multiplyScalar(0.45); // finish gate, gold
      else col.setRGB(0.2, 0.6, 0.7).multiplyScalar(k === next + 1 ? 0.6 : 0.3);
      rings.setColorAt(k, col);
    }
    rings.instanceMatrix.needsUpdate = true; rings.instanceColor.needsUpdate = true;
  }

  function timer() {
    if (lastTimer === next * 100 + sGate) return;
    lastTimer = next * 100 + sGate; setTimer(`Gate ${next}/${G}`, `Spirit: gate ${sGate}/${G}`);
  }

  drawGates(0); timer();
  if (import.meta.env.DEV) window.__race = { gates, L, lap: L / SPIRIT_SPEED, state: () => ({ clock, next, sGate, sDist }) };

  return {
    update(dt, t) {
      if (done) return;
      clock += dt;
      const p = player.pos;
      // countdown
      if (clock < COUNT + 0.6) {
        const c = Math.floor(clock);
        if (c !== lastCount) {
          lastCount = c;
          if (c < COUNT) { toast(`${COUNT - c}`, 0.8); sfx.tick(); }
          else { toast('GO!', 0.8); sfx.good(); player.speedMul = 1; }
        }
      }
      const live = clock >= COUNT;

      // spirit
      if (live) sDist = Math.min(L, sDist + SPIRIT_SPEED * dt);
      const u = sDist / L;
      curve.getPointAt(u >= 1 ? 0 : u, sp);
      spirit.position.set(sp.x, sp.y + Math.sin(t * 5) * 0.25, sp.z);
      halo.scale.setScalar(2.2 + Math.sin(t * 9) * 0.3);
      if (live && (trailT -= dt) <= 0) { trailT = 0.07; combat.burst(sp.x, sp.y, sp.z, 0xbffcff, 1, 1.2, 0.45, 0.5); }
      while (sGate < G && u >= gateU[sGate] - 1e-4) sGate++;

      // player gates
      if (live && next < G) {
        const g = gates[next], dx = p.x - g.x, dz = p.z - g.z;
        if (dx * dx + dz * dz < PASS_R * PASS_R) {
          next++; sfx.good(); combat.burst(g.x, g.y + 2.6, g.z, 0x6affef, 18, 6, 0.5, 0.5);
          if (next >= G) { timer(); toast('You outran the wind!', 2); return end(true); }
        }
      }
      if (sGate >= G) { timer(); toast('The Wind Spirit arrives first', 2); return end(false); }

      // gusts
      if (gustT > 0 && (gustT -= dt) <= 0) player.speedMul = 1;
      for (let k = 0; k < gusts.length; k++) {
        const gu = gusts[k];
        if (gu.on && live && (p.x - gu.x) ** 2 + (p.z - gu.z) ** 2 < 4.4) {
          gu.on = false; gustT = GUST_T; player.speedMul = GUST_MUL; sfx.warp(); toast('Gust!', 0.8);
          combat.burst(gu.x, gu.y, gu.z, 0x9ffcff, 20, 7, 0.5, 0.5);
        }
        e.set(0.6, t * 2 + k, 0.3); q.setFromEuler(e);
        v3.set(gu.x, gu.y + Math.sin(t * 3 + k) * 0.25, gu.z); sc.setScalar(gu.on ? 1 : 0);
        m4.compose(v3, q, sc); gustMesh.setMatrixAt(k, m4);
      }
      gustMesh.instanceMatrix.needsUpdate = true;
      if (gustT > 0 && Math.random() < 0.4) combat.burst(p.x, p.y + 0.5, p.z, 0x9ffcff, 1, 2, 0.35, 0.3);

      // ground arrow toward the next gate
      if (next < G) {
        const g = gates[next], dx = g.x - p.x, dz = g.z - p.z, l = Math.hypot(dx, dz) || 1;
        const ax = p.x + dx / l * 2.4, az = p.z + dz / l * 2.4;
        arrow.position.set(ax, heightAt(ax, az) + 0.25, az); arrow.rotation.y = Math.atan2(dx, dz);
        arrowMat.opacity = 0.6 + Math.sin(t * 8) * 0.25;
      }

      drawGates(t); timer();
    },
    cleanup() {
      for (const m of meshes) scene.remove(m);
      for (const o of [ringGeo, ringMat, gustGeo, gustMat, arrowGeo, arrowMat, coreGeo, coreMat, haloMat]) o.dispose();
      rings.dispose(); gustMesh.dispose();
      player.collide = null; player.speedMul = 1;
      setTimer(null);
    },
  };
}
