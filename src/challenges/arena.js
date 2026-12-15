// Blood Ring: survive 60 s of escalating monster waves inside a glowing red ring.
const DURATION = 60, RING_R = 16, PLAY_R = 15, CAP = 14, PILLARS = 28;
// [start time, slimes, horns, wisps, toast subtitle]
const WAVES = [
  [0, 5, 0, 0, 'Slimes swarm. Keep moving.'],
  [10, 6, 1, 0, 'A horn joins. Dash through its charge.'],
  [20, 3, 3, 0, 'The horns stampede.'],
  [30, 3, 1, 3, 'Wisps spit fire. Close the distance.'],
  [40, 4, 2, 3, 'The ring hungers.'],
  [50, 5, 3, 4, 'Final wave. Hold on!'],
];
const TRICKLE = ['slime', 'slime', 'horn', 'wisp']; // between-wave spawns, by wave index cap
const TINT = { slime: 0x7dff6a, horn: 0xb98cff, wisp: 0x6ad8ff };

export default function create(ctx) {
  const { THREE, scene, combat, player, shrine, sfx } = ctx;
  const cx = shrine.x, cz = shrine.z, cy = ctx.heightAt(cx, cz);
  const arena = { x: cx, z: cz, r: PLAY_R };
  player.arena = arena;

  const added = [], add = o => { scene.add(o); added.push(o); return o; };
  // normal blending keeps the red saturated on the pale plaza (additive washes out to white there)
  const glow = (color, opacity = 1, side = THREE.FrontSide, vc = false, blending = THREE.NormalBlending) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending, depthWrite: false, side, vertexColors: vc });

  // ring on the ground
  const torusMat = glow(0xff1a30);
  const torus = add(new THREE.Mesh(new THREE.TorusGeometry(RING_R, 0.35, 6, 96).rotateX(Math.PI / 2), torusMat));
  torus.position.set(cx, cy + 0.2, cz);

  // translucent wall: open cylinder, solid at the base, alpha fading to 0 at the top (RGBA vertex colours)
  const wallGeo = new THREE.CylinderGeometry(RING_R, RING_R, 3.2, 64, 1, true).translate(0, 1.6, 0);
  const wp = wallGeo.attributes.position, wc = new Float32Array(wp.count * 4);
  for (let i = 0; i < wp.count; i++) wc.set([1, 0.1, 0.18, 1 - wp.getY(i) / 3.2], i * 4);
  wallGeo.setAttribute('color', new THREE.BufferAttribute(wc, 4));
  const wallMat = glow(0xffffff, 0.55, THREE.DoubleSide, true);
  const wall = add(new THREE.Mesh(wallGeo, wallMat)); wall.position.set(cx, cy, cz);

  // rune pillars: one instanced mesh, a pulse wave travels around the ring
  const pillarMat = glow(0xff2040, 0.95);
  const pillars = add(new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5, 0).scale(0.6, 2.2, 0.6), pillarMat, PILLARS));
  pillars.frustumCulled = false; pillars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // spawn telegraphs: flat glowing rings on the ground
  const telMat = glow(0xff3048, 0.9);
  const tel = add(new THREE.InstancedMesh(new THREE.RingGeometry(0.7, 1.1, 20).rotateX(-Math.PI / 2), telMat, CAP));
  tel.frustumCulled = false; tel.count = 0; tel.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // healing orb
  const orbMat = glow(0x7dff8a, 0.95, THREE.FrontSide, false, THREE.AdditiveBlending);
  const orb = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), orbMat)); orb.visible = false;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
  const pending = Array.from({ length: CAP }, () => ({ on: false, kind: '', x: 0, z: 0, t: 0 }));
  const queue = []; // kinds waiting for a free slot (filled at wave start, never during the frame loop otherwise)
  let time = 0, wave = -1, lastSec = -1, trickleT = 4, orbState = 0, ended = false, endT = 0;

  const pendingCount = () => { let n = 0; for (const p of pending) if (p.on) n++; return n; };
  function telegraph(kind) {
    const p = pending.find(o => !o.on); if (!p) return false;
    // spawn on the ring edge, on the half away from the player when possible
    const away = Math.atan2(player.pos.z - cz, player.pos.x - cx) + Math.PI;
    const a = away + (Math.random() - 0.5) * 2.6, r = PLAY_R - 1.2;
    p.on = true; p.kind = kind; p.t = 0.5; p.x = cx + Math.cos(a) * r; p.z = cz + Math.sin(a) * r;
    combat.burst(p.x, cy + 0.3, p.z, 0xff3048, 10, 4, 0.5, 0.5); sfx.warp();
    return true;
  }
  const tier = () => 1.4 + time * 0.02;

  function startWave(i) {
    wave = i; const [, sl, ho, wi, sub] = WAVES[i];
    ctx.toast(`WAVE ${i + 1}\n${sub}`, 1.8); sfx.roar();
    for (let k = 0; k < PILLARS; k++) { const a = k / PILLARS * Math.PI * 2; combat.burst(cx + Math.cos(a) * RING_R, cy + 1.5, cz + Math.sin(a) * RING_R, 0xff2a3a, 3, 6, 0.6, 0.7); }
    for (let k = 0; k < sl; k++) queue.push('slime');
    for (let k = 0; k < ho; k++) queue.push('horn');
    for (let k = 0; k < wi; k++) queue.push('wisp');
  }

  function win() {
    ended = true; endT = 1.2; queue.length = 0; for (const p of pending) p.on = false;
    combat.each(en => { combat.burst(en.x, en.y + 1, en.z, 0xff2a3a, 30, 12, 0.8, 0.9); combat.damage(en, 1e6); });
    combat.clear(() => false); // drops every enemy shot
    combat.bomb(cx, cz, 0.1, 0);
    for (let k = 0; k < PILLARS; k++) { const a = k / PILLARS * Math.PI * 2; combat.burst(cx + Math.cos(a) * RING_R, cy + 1.5, cz + Math.sin(a) * RING_R, 0xffd0a0, 8, 10, 0.8, 1); }
    ctx.toast('THE RING IS BROKEN', 1.5); ctx.setTimer('0', 'Survived!');
  }

  return {
    update(dt, t) {
      // ring visuals
      const pulse = 0.75 + Math.sin(t * 4) * 0.25;
      torusMat.opacity = pulse; wallMat.opacity = 0.35 + pulse * 0.25;
      for (let k = 0; k < PILLARS; k++) {
        const a = k / PILLARS * Math.PI * 2, w = Math.max(0, Math.sin(a * 2 - t * 3)), h = 0.8 + w * w * 0.7;
        m4.compose(v.set(cx + Math.cos(a) * RING_R, cy + 1.1 * h, cz + Math.sin(a) * RING_R), q.setFromEuler(e.set(0, t + k, 0)), s3.set(1, h, 1));
        pillars.setMatrixAt(k, m4);
      }
      pillars.instanceMatrix.needsUpdate = true;

      if (ended) { endT -= dt; if (endT <= 0 && endT > -1) { endT = -9; ctx.finish(true); } return; }
      time += dt;

      if (time >= DURATION) return win();
      const sec = Math.ceil(DURATION - time);
      if (sec !== lastSec) { lastSec = sec; ctx.setTimer(String(sec), `Survive · Wave ${Math.max(1, wave + 1)}`); if (sec <= 5) sfx.tick(); }
      if (wave + 1 < WAVES.length && time >= WAVES[wave + 1][0]) startWave(wave + 1);

      // trickle keeps the pressure up between waves
      trickleT -= dt;
      if (trickleT <= 0) { trickleT = Math.max(1.4, 3.2 - time * 0.03); queue.push(TRICKLE[Math.floor(Math.random() * Math.min(TRICKLE.length, wave + 2))]); }

      // move queued kinds into telegraph slots while under the cap
      while (queue.length && combat.alive() + pendingCount() < CAP && telegraph(queue[0])) queue.shift();
      if (queue.length > CAP) queue.length = CAP; // never let the backlog grow unbounded

      // telegraphs: shrink to the point, then the enemy appears
      let n = 0;
      for (const p of pending) {
        if (!p.on) continue;
        p.t -= dt;
        if (p.t <= 0) {
          p.on = false; combat.spawn(p.kind, p.x, p.z, tier(), { arena, aggro: 99 });
          combat.burst(p.x, cy + 0.8, p.z, TINT[p.kind], 18, 7, 0.6, 0.6); continue;
        }
        if (Math.random() < 0.4) combat.burst(p.x, cy + 0.2, p.z, 0xff3048, 1, 3, 0.4, 0.4);
        m4.compose(v.set(p.x, cy + 0.08, p.z), q.identity(), s3.setScalar(0.6 + p.t * 2.4)); tel.setMatrixAt(n++, m4);
      }
      tel.count = n; tel.instanceMatrix.needsUpdate = true;

      // healing orb at ~30 s
      if (orbState === 0 && time >= 30) {
        orbState = 1; orb.visible = true;
        const a = Math.atan2(player.pos.z - cz, player.pos.x - cx) + Math.PI * (0.6 + Math.random() * 0.8);
        orb.position.set(cx + Math.cos(a) * 7, cy + 1, cz + Math.sin(a) * 7);
        combat.burst(orb.position.x, cy + 1, orb.position.z, 0x7dff8a, 30, 6, 0.6, 0.8); sfx.good(); ctx.toast('A healing orb appears!', 1.4);
      }
      if (orbState === 1) {
        orb.position.y = cy + 1 + Math.sin(t * 3) * 0.25; orb.rotation.y = t * 2; orbMat.opacity = 0.7 + Math.sin(t * 8) * 0.25;
        if (Math.random() < 0.3) combat.burst(orb.position.x, orb.position.y, orb.position.z, 0x7dff8a, 1, 2, 0.4, 0.5);
        if (Math.hypot(player.pos.x - orb.position.x, player.pos.z - orb.position.z) < 1.6) {
          orbState = 2; orb.visible = false; player.heal(35); sfx.good();
          combat.burst(player.pos.x, player.pos.y + 1, player.pos.z, 0x7dff8a, 40, 6, 0.7, 0.9);
        }
      }
    },
    cleanup() {
      ended = true; endT = -9;
      for (const o of added) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); o.dispose?.(); }
      added.length = 0; player.arena = null; ctx.setTimer(null);
    },
  };
}
