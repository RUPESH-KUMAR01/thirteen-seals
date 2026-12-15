// Hunter's Range: shatter 15 aura targets in 40 s. Red decoys cost 3. Patterns escalate:
// singles -> pairs -> lines (pierce all 3 with a charged blade for +1) -> orbiting targets.
const GOAL = 15, TIME = 40, RING = 18, POSTS = 20;
const PHASES = [ // [starts at s, spawn interval s, target life s, banner]
  [0, 1.05, 3.5, null],
  [7, 1.45, 3.2, 'Pairs!'],
  [16, 2.1, 3.3, 'Lines!\nCharge a blade to pierce all three'],
  [27, 1.5, 2.8, 'They move!'],
];

export default function create(ctx) {
  const { THREE, scene, shrine, player, combat, heightAt, sfx } = ctx;
  const sx = shrine.x, sz = shrine.z;

  // --- the range: wooden posts with glowing caps and a glowing ground ring ---
  const group = new THREE.Group(); scene.add(group);
  const postGeo = new THREE.CylinderGeometry(0.22, 0.3, 2.2, 6).translate(0, 1.1, 0);
  const postMat = new THREE.MeshLambertMaterial({ color: 0x5a3e2b });
  const capGeo = new THREE.OctahedronGeometry(0.42, 0);
  const capMat = new THREE.MeshBasicMaterial({ color: 0x9bff6a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const posts = new THREE.InstancedMesh(postGeo, postMat, POSTS), caps = new THREE.InstancedMesh(capGeo, capMat, POSTS);
  posts.castShadow = true; caps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const capY = new Float32Array(POSTS);
  for (let i = 0; i < POSTS; i++) {
    const a = i / POSTS * Math.PI * 2, x = sx + Math.cos(a) * (RING + 0.7), z = sz + Math.sin(a) * (RING + 0.7), y = heightAt(x, z);
    posts.setMatrixAt(i, m4.makeTranslation(x, y, z)); capY[i] = y + 2.6;
    caps.setMatrixAt(i, m4.makeTranslation(x, capY[i], z));
  }
  const ringGeo = new THREE.RingGeometry(RING + 0.25, RING + 0.6, 120, 1).rotateX(-Math.PI / 2);
  const rp = ringGeo.attributes.position; // drape the ring over the terrain
  for (let i = 0; i < rp.count; i++) rp.setY(i, heightAt(sx + rp.getX(i), sz + rp.getZ(i)) + 0.08);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x9bff6a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.set(sx, 0, sz);
  group.add(posts, caps, ring);

  // --- state (all preallocated) ---
  const pend = Array.from({ length: 16 }, () => ({ on: false, t: 0, x: 0, z: 0, life: 3, decoy: false, grp: -1, orbit: 0, r: 0, a: 0 }));
  const live = Array.from({ length: 32 }, () => ({ e: null, grp: -1, orbit: 0, r: 0, a: 0 }));
  const groups = Array.from({ length: 8 }, () => ({ n: 0, t: -9 }));
  let elapsed = 0, nextSpawn = 0.8, phase = -1, score = 0, gid = 0, shownSec = -1, shownScore = -1, won = false, done = false;

  player.teleport(sx, sz + 3); player.arena = { x: sx, z: sz, r: RING };
  ctx.toast("Hunter's Range\nShatter 15 targets. Avoid the red ones.", 2.2);

  const inRange = (x, z) => { const d = Math.hypot(x - sx, z - sz); return d >= 5 && d <= 16; };
  function queue(x, z, life, decoy, grp = -1, orbit = 0, r = 0, a = 0) {
    const p = pend.find(o => !o.on); if (!p) return;
    p.on = true; p.t = 0.35; p.x = x; p.z = z; p.life = life; p.decoy = decoy; p.grp = grp; p.orbit = orbit; p.r = r; p.a = a;
    combat.burst(x, heightAt(x, z) + 0.3, z, decoy ? 0xff3344 : 0x9bff6a, 10, 4, 0.45, 0.4); // telegraph
  }
  // a random spot 6-16 m from the shrine, not on top of the player
  function spot(out) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 10;
      out.x = sx + Math.cos(a) * r; out.z = sz + Math.sin(a) * r;
      if (Math.hypot(out.x - player.pos.x, out.z - player.pos.z) > 5) return out;
    }
    return out;
  }
  const P = { x: 0, z: 0 };

  function spawnPattern(ph, life) {
    if (ph === 0) { spot(P); queue(P.x, P.z, life, false); return; }
    if (ph === 1) {
      spot(P); const ax = P.x, az = P.z; spot(P);
      queue(ax, az, life, false); queue(P.x, P.z, life, Math.random() < 0.3);
      return;
    }
    if (ph === 2 || (ph === 3 && Math.random() < 0.35)) { // a line pointing away from the player: one charged blade takes all three
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
        const x0 = player.pos.x + ux * 6, z0 = player.pos.z + uz * 6;
        if (!inRange(x0, z0) || !inRange(x0 + ux * 6.4, z0 + uz * 6.4)) continue;
        const g = gid++ % groups.length; groups[g].n = 0; groups[g].t = -9;
        for (let i = 0; i < 3; i++) queue(x0 + ux * 3.2 * i, z0 + uz * 3.2 * i, life + 0.6, false, g);
        if (Math.random() < 0.45) queue(x0 + ux * 3.2 - uz * 4, z0 + uz * 3.2 + ux * 4, life, true); // decoy off to the side
        return;
      }
      spot(P); queue(P.x, P.z, life, false); return;
    }
    // orbiting targets, sometimes a decoy riding the same orbit
    const r = 8 + Math.random() * 6, a = Math.random() * Math.PI * 2, w = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.25);
    queue(sx + Math.cos(a) * r, sz + Math.sin(a) * r, life, false, -1, w, r, a);
    if (Math.random() < 0.35) { const b = a + Math.PI * 0.35 * Math.sign(-w); queue(sx + Math.cos(b) * r, sz + Math.sin(b) * r, life, true, -1, w, r, b); }
  }

  const prevKill = combat.onKill;
  combat.onKill = e => {
    prevKill?.(e);
    if (done || e.kind !== 'target' || e.decoy) return;
    score++; sfx.good();
    const s = live.find(o => o.e === e);
    if (s && s.grp >= 0) {
      const g = groups[s.grp];
      g.n = elapsed - g.t < 0.35 ? g.n + 1 : 1; g.t = elapsed; // a pierce kills the line within a few frames
      if (g.n === 3) { score++; g.n = 0; ctx.toast('Pierce combo +1', 0.9); combat.burst(e.x, e.y + 1, e.z, 0x5ff6ff, 40, 12, 0.7, 0.8); }
    }
    if (s) s.e = null;
    if (score >= GOAL) won = true; // finish from update, not from inside combat's blade loop
  };
  combat.onDecoy = e => {
    if (done) return;
    score = Math.max(0, score - 3); sfx.bad(); ctx.toast('Decoy! -3', 0.9);
    const s = live.find(o => o.e === e); if (s) s.e = null;
  };

  return {
    update(dt, t) {
      if (done) return;
      if (won) {
        done = true;
        for (let i = 0; i < 6; i++) combat.burst(sx + Math.cos(i) * 4, heightAt(sx, sz) + 1.5, sz + Math.sin(i) * 4, i % 2 ? 0x9bff6a : 0xffe9a0, 30, 14, 0.8, 1.1);
        sfx.kill(); ctx.finish(true); return;
      }
      elapsed += dt;
      const left = TIME - elapsed;
      if (left <= 0) { done = true; ctx.finish(false); return; }

      let ph = 0; while (ph + 1 < PHASES.length && elapsed >= PHASES[ph + 1][0]) ph++;
      if (ph !== phase) { phase = ph; if (PHASES[ph][3]) { ctx.toast(PHASES[ph][3], 1.4); sfx.ui(); } }
      nextSpawn -= dt;
      if (nextSpawn <= 0) { nextSpawn = PHASES[ph][1]; spawnPattern(ph, PHASES[ph][2]); }

      for (const p of pend) {
        if (!p.on || (p.t -= dt) > 0) continue;
        p.on = false;
        const e = combat.spawn('target', p.x, p.z, 1, { life: p.life, decoy: p.decoy }); if (!e) continue;
        const s = live.find(o => !o.e || !o.e.alive); if (!s) continue;
        s.e = e; s.grp = p.grp; s.orbit = p.orbit; s.r = p.r; s.a = p.a;
        sfx.tick();
      }
      for (const s of live) {
        if (!s.e) continue;
        if (!s.e.alive) { s.e = null; continue; }
        if (s.orbit) { s.a += s.orbit * dt; s.e.x = sx + Math.cos(s.a) * s.r; s.e.z = sz + Math.sin(s.a) * s.r; }
      }

      // caps pulse; brighter as time runs out
      const urgency = left < 10 ? 2.5 : 1;
      for (let i = 0; i < POSTS; i++) {
        const a = i / POSTS * Math.PI * 2;
        v.set(sx + Math.cos(a) * (RING + 0.7), capY[i] + Math.sin(t * 2 + i) * 0.15, sz + Math.sin(a) * (RING + 0.7));
        s3.setScalar(1 + 0.25 * Math.sin(t * 4 * urgency + i * 0.7));
        caps.setMatrixAt(i, m4.compose(v, q.setFromAxisAngle(up, t + i), s3));
      }
      caps.instanceMatrix.needsUpdate = true;
      ringMat.opacity = left < 10 ? 0.45 + 0.3 * Math.sin(t * 10) : 0.55;

      const sec = Math.ceil(left);
      if (sec !== shownSec || score !== shownScore) {
        if (sec !== shownSec && sec <= 5) sfx.tick();
        shownSec = sec; shownScore = score; ctx.setTimer(sec, `Score ${score} / ${GOAL}`);
      }
    },
    cleanup() {
      done = true;
      combat.onKill = prevKill; combat.onDecoy = null;
      scene.remove(group);
      posts.dispose(); caps.dispose(); postGeo.dispose(); postMat.dispose(); capGeo.dispose(); capMat.dispose(); ringGeo.dispose(); ringMat.dispose();
    },
  };
}
