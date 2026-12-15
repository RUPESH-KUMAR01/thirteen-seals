// Storm Altar: survive 40 s of a bullet-hell storm fired by a floating core. No attacking; the dash is the tool.
const R = 15, TOTAL = 40, GRACE = 1.6, PHASE = 8, TELE = 0.7, DMG = 8, MAXDISC = 24;
const PHASES = [
  { name: 'Spiral Arms', color: 0xa070ff },
  { name: 'Broken Rings', color: 0x5fe0ff },
  { name: 'Hunting Volleys', color: 0xff5070 },
  { name: 'Storm Rain', color: 0xffb040 },
  { name: 'Eye of the Storm', color: 0xf0b0ff },
];
const TAU = Math.PI * 2, RING_N = 40, GAP = 1.05; // 60 deg gap: ~8 m wide at r = 8

export default function create(ctx) {
  const { THREE, scene, shrine, player, combat, sfx } = ctx;
  const cx = shrine.x, cz = shrine.z, oy = shrine.y + 1.2, coreY = shrine.y + 4.2;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color(), white = new THREE.Color(0xffffff);
  // normal blending: additive washes out to white on the bright toon ground and sky
  const add = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const flat = g => g.rotateX(-Math.PI / 2);

  const group = new THREE.Group(); group.position.set(cx, shrine.y, cz); scene.add(group);
  // core: two additive shells around the shrine's own crystal (which floats at y + 4)
  const coreMat = add(0xa070ff, 0.85), shellMat = add(0xa070ff, 0.22);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 0), coreMat); core.position.y = 4.2;
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(3, 0), shellMat); shell.position.y = 4.2;
  const shardMat = add(0xe6d0ff, 1);
  const shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.35, 0).scale(1, 2.2, 1), shardMat, 10);
  // ground: arena boundary, expanding telegraph pulse, safe-lane wedge for rings, rain warning rims + fills
  const edgeMat = add(0xa070ff, 0.6), pulseMat = add(0xffffff, 0), wedgeMat = add(0x40ff80, 0), rimMat = add(0xff3a20, 0.9), fillMat = add(0xff7a30, 0.5);
  const edge = new THREE.Mesh(flat(new THREE.RingGeometry(R - 0.25, R + 0.25, 96)), edgeMat); edge.position.y = 0.08;
  const pulse = new THREE.Mesh(flat(new THREE.RingGeometry(0.93, 1, 72)), pulseMat); pulse.position.y = 0.12;
  const wedge = new THREE.Mesh(flat(new THREE.RingGeometry(2, R, 24, 1, -GAP / 2, GAP)), wedgeMat); wedge.position.y = 0.1;
  const rims = new THREE.InstancedMesh(flat(new THREE.RingGeometry(1.6, 1.85, 28)), rimMat, MAXDISC);
  const fills = new THREE.InstancedMesh(flat(new THREE.CircleGeometry(1, 24)), fillMat, MAXDISC);
  for (const o of [shards, rims, fills]) { o.count = 0; o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
  group.add(core, shell, shards, edge, pulse, wedge, rims, fills);
  const discs = Array.from({ length: MAXDISC }, () => ({ alive: false, x: 0, z: 0, t: 0 }));

  player.arena = { x: cx, z: cz, r: R }; player.noAttack = true;
  player.teleport(cx, cz + 10);
  ctx.toast('Storm Altar\nSurvive 40 s · Space/RMB dashes through orbs', 2.4);
  sfx.roar();

  let clock = -GRACE, phase = -1, pt = 0, acc = 0, acc2 = 0, spin = 0, gapA = 0, flashT = 0, pulseT = 9, volley = 0, shownSec = -1, done = false;
  const phaseCol = new THREE.Color(0xa070ff);

  // fire one orb from the core outward along angle a; life sized so it leaves the ring
  const fire = (a, sp, r0 = 1.6) => combat.shoot(cx + Math.cos(a) * r0, oy, cz + Math.sin(a) * r0, Math.cos(a) * sp, Math.sin(a) * sp, DMG, (R + 2 - r0) / sp);
  const spiral = (arms, sp, off) => { for (let i = 0; i < arms; i++) fire(off + i * TAU / arms, sp); };
  const telegraph = c => { pulseT = 0; pulseMat.color.setHex(c); flashT = TELE; sfx.warp(); };
  const dropDisc = (x, z) => {
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d > R - 1) { x = cx + dx / d * (R - 1); z = cz + dz / d * (R - 1); }
    const dd = discs.find(o => !o.alive); if (dd) { dd.alive = true; dd.x = x; dd.z = z; dd.t = 0; }
  };

  function win() {
    done = true; combat.clear();
    combat.burst(cx, coreY, cz, 0xf0b0ff, 140, 22, 1.2, 1.1);
    for (let i = 0; i < 12; i++) combat.burst(cx + Math.cos(i / 12 * TAU) * R, oy, cz + Math.sin(i / 12 * TAU) * R, 0xa070ff, 8, 6, 0.6, 0.6);
    sfx.boom(); sfx.good(); ctx.setTimer(null); ctx.finish(true);
  }

  return {
    update(dt, t) {
      if (done) return;
      clock += dt;
      const left = TOTAL - Math.max(0, clock);
      if (left <= 0) return win();

      // phase changes, each opened by a telegraph (no fire for TELE s)
      const ph = clock < 0 ? -1 : Math.min(4, Math.floor(clock / PHASE));
      if (ph !== phase) {
        phase = ph; pt = 0; acc = 0; acc2 = 0; volley = 0;
        if (ph >= 0) { phaseCol.setHex(PHASES[ph].color); telegraph(PHASES[ph].color); edgeMat.color.copy(phaseCol); ctx.toast(PHASES[ph].name, 1.2); }
        shownSec = -1;
      }
      const sec = Math.ceil(left);
      if (sec !== shownSec) { shownSec = sec; ctx.setTimer(sec, phase < 0 ? 'The storm gathers' : PHASES[phase].name); if (sec <= 3 && phase >= 0) sfx.tick(); }
      pt += dt;
      const live = phase >= 0 && pt > TELE;

      if (live && phase === 0) { // slow rotating spiral arms: run with the spin or dash across an arm
        spin += 0.75 * dt; acc += dt;
        while (acc >= 0.11) { acc -= 0.11; spiral(4, 7, spin); }
      } else if (live && phase === 1) { // rings with a rotating gap, previewed by a green wedge
        acc += dt;
        if (acc >= 1.25) {
          acc -= 1.25; flashT = 0.25;
          for (let i = 0; i < RING_N; i++) {
            const a = i / RING_N * TAU; let d = Math.abs(a - gapA) % TAU; if (d > Math.PI) d = TAU - d;
            if (d > GAP / 2) fire(a, 8);
          }
          gapA = (gapA + (volley++ % 3 === 2 ? -1.6 : 1.0) + TAU) % TAU; // usually steps one way, sometimes doubles back
        }
      } else if (live && phase === 2) { // aimed 3-way (every third a 5-way) bursts, plus a sparse slow ring
        acc += dt; acc2 += dt;
        if (acc >= 0.6) {
          acc -= 0.6; flashT = 0.2;
          const a = Math.atan2(player.pos.z - cz, player.pos.x - cx), n = volley++ % 3 === 2 ? 5 : 3;
          for (let i = 0; i < n; i++) fire(a + (i - (n - 1) / 2) * 0.26, 11);
        }
        if (acc2 >= 1.8) { acc2 -= 1.8; spiral(14, 5.5, t); }
      } else if (live && phase === 3) { // rain: warning discs (one hunting you, one random) burst into orbs, under a light spiral
        acc += dt; acc2 += dt; spin -= 0.6 * dt;
        if (acc >= 0.55) {
          acc -= 0.55;
          dropDisc(player.pos.x + player.vel.x * 0.4, player.pos.z + player.vel.z * 0.4);
          const a = Math.random() * TAU, r = 3 + Math.random() * (R - 4); dropDisc(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
        }
        if (acc2 >= 0.22) { acc2 -= 0.22; spiral(2, 6, spin); }
      } else if (live && phase === 4) { // finale: two counter-rotating 3-arm spirals weave a lattice
        spin += 1.0 * dt; acc += dt;
        while (acc >= 0.13) { acc -= 0.13; spiral(3, 8, spin); spiral(3, 8, -spin + 0.5); }
      }

      // rain discs: fill grows over 1 s, then explode (orbs + direct hit)
      let n = 0;
      for (const d of discs) {
        if (!d.alive) continue;
        d.t += dt;
        if (d.t >= 1) {
          d.alive = false;
          for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + d.t; combat.shoot(d.x, oy, d.z, Math.cos(a) * 7, Math.sin(a) * 7, DMG, 1.3); }
          combat.burst(d.x, oy - 0.8, d.z, 0xffb040, 16, 8, 0.6, 0.5); sfx.hit();
          if ((player.pos.x - d.x) ** 2 + (player.pos.z - d.z) ** 2 < 1.85 * 1.85) player.hurt(DMG, d.x, d.z);
          continue;
        }
        const y = (ctx.heightAt(d.x, d.z) - shrine.y) + 0.14;
        m4.compose(v.set(d.x - cx, y, d.z - cz), q.identity(), s3.setScalar(1)); rims.setMatrixAt(n, m4);
        m4.compose(v.set(d.x - cx, y - 0.02, d.z - cz), q.identity(), s3.set(d.t * 1.7 + 0.1, 1, d.t * 1.7 + 0.1)); fills.setMatrixAt(n, m4); n++;
      }
      rims.count = fills.count = n; rims.instanceMatrix.needsUpdate = fills.instanceMatrix.needsUpdate = true;

      // visuals: core bob/spin/flash, shards orbit, telegraph pulse, wedge
      flashT = Math.max(0, flashT - dt);
      const bob = Math.sin(t * 1.6) * 0.3, f = Math.min(1, flashT * 3);
      core.position.y = shell.position.y = 4.2 + bob;
      core.rotation.set(t * 0.7, t * 1.1, 0); shell.rotation.set(-t * 0.4, -t * 0.6, t * 0.3);
      core.scale.setScalar(1 + f * 0.35 + Math.sin(t * 9) * 0.03); shell.scale.setScalar(1 + f * 0.25);
      coreMat.color.copy(phaseCol).lerp(white, f * 0.7); shellMat.color.copy(phaseCol);
      for (let i = 0; i < 10; i++) {
        const a = t * (i % 2 ? 1.3 : -0.9) + i / 10 * TAU, r = 3.6 + (i % 3) * 0.5;
        m4.compose(v.set(Math.cos(a) * r, 4.2 + bob + Math.sin(t * 2 + i) * 0.8, Math.sin(a) * r), q.setFromEuler(e.set(t * 2 + i, a, 0.4)), s3.setScalar(1));
        shards.setMatrixAt(i, m4);
      }
      shards.count = 10; shards.instanceMatrix.needsUpdate = true;
      pulseT += dt;
      const pk = Math.min(1, pulseT / TELE); pulse.scale.setScalar(1 + pk * (R - 1)); pulseMat.opacity = pulseT < TELE ? 0.9 * (1 - pk * 0.6) : 0;
      wedge.rotation.y = -gapA; wedgeMat.opacity = phase === 1 ? 0.2 + Math.min(1, acc / 1.25) * 0.25 : 0;
      edgeMat.opacity = 0.7 + Math.sin(t * 3) * 0.2;
    },
    cleanup() {
      scene.remove(group);
      group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      combat.clear(); ctx.setTimer(null);
    },
  };
}
