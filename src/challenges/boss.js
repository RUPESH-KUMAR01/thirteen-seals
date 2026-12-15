// Guardian's Throne: the final boss. A stone-and-crystal golem with three phases.
// Draw calls: torso+hull, head+hull, eye, core, core glow, fists+hull (instanced), decals (instanced), charge line = 11.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from '../hero.js';
import { loadGLB, bakeStatic } from '../models.js';

const NAME = 'The Guardian', MAX_HP = 600, BODY_R = 2.3, ARENA_R = 20;

export default function create(ctx) {
  const { THREE, scene, player, combat, shrine, heightAt, sfx } = ctx;
  const cx = shrine.x, cz = shrine.z;
  // terrain plus the shrine's stone plaza (top +0.2 to r 9) and dais (top +0.8 to r 4), so decals and feet sit on the stone
  const ground = (x, z) => { const d = Math.hypot(x - cx, z - cz), h = heightAt(x, z); return d < 4.3 ? Math.max(h, shrine.y + 0.8) : d < 9.5 ? Math.max(h, shrine.y + 0.2) : h; };
  const tc = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();

  // ---------- geometry helpers: per-part vertex colour + part centre (aC) so one merged mesh gets a clean outline ----------
  const P = (g, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const n = g.attributes.position.count, c = new Float32Array(n * 3), a = new Float32Array(n * 3); tc.set(hex);
    for (let i = 0; i < n; i++) { c[i * 3] = tc.r; c[i * 3 + 1] = tc.g; c[i * 3 + 2] = tc.b; a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aC', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const STONE = 0x8c8a9e, DARK = 0x5d5a70, MOSS = 0x6f8f62, CRYS = 0x6ff0ff;
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), D = r => new THREE.DodecahedronGeometry(r, 0), C = (r, h, s = 5) => new THREE.ConeGeometry(r, h, s);

  // origin at the feet, +z is the front, total height ~7 m
  const torsoGeo = mergeGeometries([
    P(B(1.0, 2.2, 1.1), DARK, -0.8, 1.1, 0), P(B(1.0, 2.2, 1.1), DARK, 0.8, 1.1, 0),            // legs
    P(B(1.3, 0.5, 1.6), STONE, -0.85, 0.25, 0.15), P(B(1.3, 0.5, 1.6), STONE, 0.85, 0.25, 0.15),  // feet
    P(B(2.6, 1.0, 1.6), STONE, 0, 2.6, 0),                                                        // pelvis
    P(B(3.6, 2.6, 2.2), STONE, 0, 4.2, 0, 0.08),                                                  // chest
    P(B(2.2, 0.5, 1.8), MOSS, 0, 5.6, -0.1),                                                      // mossy collar
    P(D(1.05), DARK, -2.25, 5.1, 0), P(D(1.05), DARK, 2.25, 5.1, 0),                              // shoulders
    P(C(0.35, 1.6), CRYS, -2.3, 6.1, -0.2, 0, 0, 0.35), P(C(0.28, 1.1), CRYS, -2.7, 5.8, 0.2, 0, 0, 0.7),
    P(C(0.35, 1.6), CRYS, 2.3, 6.1, -0.2, 0, 0, -0.35), P(C(0.28, 1.1), CRYS, 2.7, 5.8, 0.2, 0, 0, -0.7),
    P(C(0.4, 1.8), CRYS, 0, 5.4, -1.2, -0.6), P(C(0.3, 1.3), CRYS, -0.8, 5.0, -1.2, -0.7, 0, 0.3), P(C(0.3, 1.3), CRYS, 0.8, 5.0, -1.2, -0.7, 0, -0.3), // back crystals
    P(B(1.4, 1.4, 0.3), DARK, 0, 4.2, 1.12, 0.08, 0, Math.PI / 4),                                // core socket
  ]);
  const headGeo = mergeGeometries([
    P(B(1.6, 1.2, 1.4), STONE, 0, 0, 0), P(B(1.8, 0.35, 0.5), DARK, 0, 0.25, 0.6),               // head + brow
    P(C(0.22, 0.9), CRYS, -0.45, 0.9, -0.1, 0, 0, 0.3), P(C(0.28, 1.2), CRYS, 0, 1.05, -0.1), P(C(0.22, 0.9), CRYS, 0.45, 0.9, -0.1, 0, 0, -0.3),
  ]);
  const fistGeo = mergeGeometries([
    P(D(0.95), STONE, 0, 0, 0), P(B(1.3, 0.45, 0.5), DARK, 0, 0.2, 0.75), P(C(0.22, 0.8), CRYS, 0, 0.9, -0.2),
  ]);

  // ---------- materials (all created here, only their colours change later) ----------
  const stoneMat = toon(0xffffff, { vertexColors: true, flatShading: true, transparent: true });
  const hullMat = new THREE.MeshBasicMaterial({ color: 0x0b0f1c, side: THREE.BackSide, transparent: true });
  hullMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aC;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(transformed - aC + vec3(1e-4)) * 0.1;');
  };
  const add = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x7ffcff }), coreMat = new THREE.MeshBasicMaterial({ color: 0x8ff8ff });
  const glowMat = add(0x40d8ff, 0.55);
  // ground warnings use normal blending: additive red washes out to white on the pale plaza stone
  const decalMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0.5, depthWrite: false });

  // ---------- the Guardian ----------
  const root = new THREE.Group(); scene.add(root);
  // MODEL SWAP: replace everything inside `body` with a GLB scene. Expected: ~7 m tall, origin at the feet centre, facing +z.
  // Keep the chest core near (0, 4.2, 1.2) and the head pivot near (0, 6.2, 0.1) or move `core`/`eye` below to match.
  const body = new THREE.Group(); root.add(body);
  const torso = new THREE.Mesh(torsoGeo, stoneMat); torso.castShadow = true; body.add(torso); torso.add(new THREE.Mesh(torsoGeo, hullMat));
  const head = new THREE.Mesh(headGeo, stoneMat); head.castShadow = true; head.position.set(0, 6.25, 0.1); body.add(head); head.add(new THREE.Mesh(headGeo, hullMat));
  const eye = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.1), eyeMat); eye.position.set(0, -0.02, 0.72); head.add(eye);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), coreMat); core.position.set(0, 4.25, 1.35); root.add(core);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), glowMat); core.add(glow);

  // the creator's Meshy golem replaces the primitive torso/head when it is loaded (preloaded at boot, so usually instant)
  let golem = null;
  loadGLB('golem').then(g => {
    if (disposed) return;
    const { geometry, map } = bakeStatic(g, 7.2), gm = toon(0xffffff, { map, transparent: true });
    golem = new THREE.Mesh(geometry, gm); golem.castShadow = true;
    golem.onBeforeRender = () => { gm.color.copy(stoneMat.color); gm.emissive.copy(stoneMat.emissive); gm.opacity = stoneMat.opacity; };
    torso.visible = head.visible = false; body.add(golem);
  }).catch(() => {});
  let disposed = false;
  const fistMesh = new THREE.InstancedMesh(fistGeo, stoneMat, 2); fistMesh.castShadow = true; fistMesh.frustumCulled = false;
  const fistHull = new THREE.InstancedMesh(fistGeo, hullMat, 2); fistHull.instanceMatrix = fistMesh.instanceMatrix; fistHull.frustumCulled = false;
  scene.add(fistMesh, fistHull);

  // ground warnings: radial-gradient discs with a bright rim, instanced
  const decalGeo = new THREE.RingGeometry(0, 1, 40, 4).rotateX(-Math.PI / 2);
  { const p = decalGeo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), k = 0.35 + 0.65 * r ** 4; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
    decalGeo.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const DN = 24, decals = new THREE.InstancedMesh(decalGeo, decalMat, DN); decals.frustumCulled = false; decals.count = 0;
  decals.setColorAt(0, tc.set(0)); scene.add(decals);
  const warns = Array.from({ length: 12 }, () => ({ on: false, x: 0, z: 0, r: 1, t: 0, dur: 1, kind: 0 })); // kind 0 slam, 1 summon, 2 shockwave
  const warn = (x, z, r, dur, kind) => { const w = warns.find(o => !o.on); if (w) { w.on = true; w.x = x; w.z = z; w.r = r; w.t = 0; w.dur = dur; w.kind = kind; } };

  const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), lineMat); line.visible = false; line.renderOrder = 1; scene.add(line);

  // ---------- state ----------
  const g0 = ground(cx, cz - 4);
  let bx = cx, bz = cz - 4, by = g0, facing = 0, hp = MAX_HP, phase = 1, state = 'intro', st = 0, T = 0, flash = 0, exposed = 0, done = false;
  let act = null, at = 0, cd = 1.2, step = 0, slamN = 0, tx = 0, tz = 0, dirX = 0, dirZ = 0, len = 0, ang = 0, emit = 0, fired = 0;
  const fists = [{ x: bx - 3, y: by + 3.5, z: bz, drop: 0 }, { x: bx + 3, y: by + 3.5, z: bz, drop: 0 }];
  const CYCLE = { 1: ['slam', 'slam', 'walk'], 2: ['slam', 'volley', 'summon', 'slam', 'volley'], 3: ['charge', 'spiral', 'charge', 'slam', 'spiral'] };

  const boss = { x: bx, y: by + 4, z: bz, r: BODY_R, alive: false, hit(dmg) {
    if (state !== 'fight') return;
    const mul = exposed > 0 ? 2 : 1; hp -= dmg * mul; flash = 0.1; sfx.hit();
    combat.burst(bx, by + 3.5 + Math.random() * 2, bz, mul > 1 ? 0xffd75a : 0xb8b4c8, mul > 1 ? 16 : 7, mul > 1 ? 9 : 6, 0.45, 0.45);
    ctx.setBoss(NAME, Math.max(0, hp) / MAX_HP);
    if (hp <= 0) die();
  } };
  combat.hittables.push(boss);

  player.arena = { x: cx, z: cz, r: ARENA_R };
  player.teleport(cx, cz + 7);
  player.collide = pos => {
    if (state === 'dying') return;
    const dx = pos.x - bx, dz = pos.z - bz, d = Math.hypot(dx, dz);
    if (d < BODY_R && d > 1e-3) { pos.x = bx + dx / d * BODY_R; pos.z = bz + dz / d * BODY_R; }
  };
  sfx.roar(); ctx.toast(`${NAME}\nWarden of the Thirteenth Seal`, 2.5); ctx.setBoss(NAME, 1);

  function die() {
    state = 'dying'; st = 0; boss.alive = false; act = null; line.visible = false; exposed = 0;
    combat.clear(); sfx.boom(); ctx.setBoss(NAME, 0); ctx.toast('The Guardian falls', 2);
  }
  // ring of orbs from a point
  const ring = (x, z, n, sp, dmg, off = 0) => { const y = ground(x, z) + 0.9; for (let i = 0; i < n; i++) { const a = off + i / n * 6.2832; combat.shoot(x, y, z, Math.cos(a) * sp, Math.sin(a) * sp, dmg, 3); } };
  const hurt = (d, x, z) => player.hurt(d, x, z);

  function startAct(a) {
    act = a; at = 0; fired = 0;
    const px = player.pos.x, pz = player.pos.z;
    if (a === 'slam') {
      slamN++; tx = px + player.vel.x * (phase > 1 ? 0.25 : 0); tz = pz + player.vel.z * (phase > 1 ? 0.25 : 0);
      warn(tx, tz, 3.6, phase === 1 ? 0.9 : 0.8, 0);
    } else if (a === 'summon') {
      if (combat.alive() >= 6) return startAct('volley');
      for (let i = -1; i <= 1; i += 2) { const sx = bx + Math.cos(facing) * 4 * i, sz = bz - Math.sin(facing) * 4 * i; warn(sx, sz, 1.6, 0.8, 1); }
    } else if (a === 'charge') {
      dirX = px - bx; dirZ = pz - bz; const l = Math.hypot(dirX, dirZ) || 1; dirX /= l; dirZ /= l;
      const ox = bx - cx, oz = bz - cz, R = ARENA_R - 3, b = ox * dirX + oz * dirZ; // ray to arena edge
      len = Math.max(4, -b + Math.sqrt(Math.max(0, b * b - (ox * ox + oz * oz - R * R))));
      facing = Math.atan2(dirX, dirZ);
      line.visible = true; line.position.set(bx, Math.max(by, shrine.y + 0.2) + 0.12, bz); line.rotation.y = facing; line.scale.set(4.4, 1, len);
    }
  }
  function endAct(next = 1.0) { act = null; cd = next * (phase === 3 ? 0.7 : 1); }

  function ai(dt) {
    const px = player.pos.x, pz = player.pos.z, dx = px - bx, dz = pz - bz, dist = Math.hypot(dx, dz) || 1;
    if (act !== 'charge') { let dr = Math.atan2(dx, dz) - facing; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); facing += dr * Math.min(1, dt * 3); }
    if (!act) {
      cd -= dt;
      if (dist > 5.5) { const sp = [0, 1.6, 2.2, 2.8][phase]; bx += dx / dist * sp * dt; bz += dz / dist * sp * dt; }
      if (cd <= 0) { const c = CYCLE[phase]; const a = c[step++ % c.length]; if (a === 'walk') cd = 1.6; else startAct(a); }
      return;
    }
    at += dt;
    if (act === 'slam') {
      const f = fists[slamN % 2], dur = phase === 1 ? 0.9 : 0.8;
      if (at < dur) f.drop = at > dur - 0.15 ? 1 : 0.5; // 0.5 = hover above target, 1 = dropping
      if (at >= dur && !fired) {
        fired = 1; f.drop = 2; sfx.boom();
        if (Math.hypot(px - tx, pz - tz) < 3.6) hurt(22, tx, tz);
        ring(tx, tz, phase === 1 ? 12 : 16, 9, 10, slamN * 0.3);
        combat.burst(tx, ground(tx, tz) + 0.5, tz, 0xcfc6b0, 30, 12, 0.7, 0.6);
        warn(tx, tz, 4.2, 0.35, 2);
        if (phase >= 2) { exposed = 3; combat.burst(bx, by + 4.2, bz, 0xffd75a, 20, 8, 0.6, 0.6); }
      }
      if (at >= dur + 0.45) { f.drop = 0; endAct(phase === 1 ? 1.3 : 0.9); }
    } else if (act === 'volley') {
      if (at > 0.6 + fired * 0.3 && fired < 3) {
        fired++; const a0 = Math.atan2(dz, dx);
        for (let i = -2; i <= 2; i++) { const a = a0 + i * 0.2; combat.shoot(bx + Math.sin(facing) * 1.4, by + 1.2, bz + Math.cos(facing) * 1.4, Math.cos(a) * 14, Math.sin(a) * 14, 9, 3); }
      }
      if (at > 1.5) endAct(1.1);
    } else if (act === 'summon') {
      if (at >= 0.8 && !fired) {
        fired = 1; sfx.warp();
        for (let i = -1; i <= 1; i += 2) {
          const sx = bx + Math.cos(facing) * 4 * i, sz = bz - Math.sin(facing) * 4 * i;
          combat.spawn(slamN % 2 ? 'wisp' : 'slime', sx, sz, 3, { arena: player.arena });
          combat.burst(sx, ground(sx, sz) + 1, sz, 0xb98cff, 18, 7, 0.5, 0.5);
        }
      }
      if (at > 1.1) endAct(1.0);
    } else if (act === 'charge') {
      if (at < 0.9) { lineMat.opacity = 0.3 + 0.3 * Math.abs(Math.sin(at * 14)); return; }
      const run = len / 24;
      if (at < 0.9 + run) {
        line.visible = false; bx += dirX * 24 * dt; bz += dirZ * 24 * dt;
        emit -= dt; if (emit <= 0) { emit = 0.07; ang += 0.5; ring(bx, bz, 3, 7, 9, ang); }
        if (dist < BODY_R + 0.8) hurt(25, bx, bz);
        if (Math.random() < 0.6) combat.burst(bx, by + 0.3, bz, 0xcfc6b0, 2, 5, 0.6, 0.4);
      } else if (!fired) { fired = 1; sfx.boom(); ring(bx, bz, 20, 8, 10); warn(bx, bz, 4, 0.35, 2); exposed = 1.8; }
      else if (at > 0.9 + run + 1.6) endAct(0.8);
    } else if (act === 'spiral') {
      emit -= dt; if (emit <= 0) { emit = 0.1; ang += 0.33; ring(bx, bz, 3, 8, 9, ang); ring(bx, bz, 2, 6, 9, -ang * 0.7); }
      if (at > 3) endAct(1.0);
    }
  }

  function setPhase(p) {
    phase = p; act = null; step = 0; cd = 1.6; line.visible = false; sfx.roar();
    if (p === 2) ctx.toast('The core cracks open\nStrike it right after a slam!', 3);
    else { ctx.toast('The Guardian is enraged!', 2.5); stoneMat.color.setRGB(1, 0.6, 0.55); eyeMat.color.set(0xff3a20); }
    for (const f of fists) f.drop = 0;
    combat.burst(bx, by + 4, bz, p === 3 ? 0xff4020 : 0xffd75a, 40, 12, 0.8, 0.8);
  }

  return {
    update(dt) {
      if (done) return;
      T += dt; st += dt; flash -= dt; exposed -= dt;
      const px = player.pos.x, pz = player.pos.z;
      by = ground(bx, bz);
      let sink = 0;
      if (state === 'intro') {
        const k = Math.min(1, st / 2); sink = 7.5 * (1 - k) ** 2;
        if (Math.random() < 0.7) combat.burst(bx + (Math.random() - 0.5) * 5, by + 0.3, bz + (Math.random() - 0.5) * 5, 0xb8a98c, 3, 6, 0.8, 0.6);
        if (k >= 1) { state = 'fight'; boss.alive = true; sfx.boom(); warn(bx, bz, 5, 0.4, 2); }
      } else if (state === 'fight') {
        const frac = hp / MAX_HP;
        if (phase === 1 && frac < 0.66) setPhase(2); else if (phase === 2 && frac < 0.33) setPhase(3);
        ai(dt);
        const ox = bx - cx, oz = bz - cz, od = Math.hypot(ox, oz); if (od > ARENA_R - 2.5) { bx = cx + ox / od * (ARENA_R - 2.5); bz = cz + oz / od * (ARENA_R - 2.5); }
        by = ground(bx, bz);
        if (Math.hypot(px - bx, pz - bz) < BODY_R + 0.5) hurt(14, bx, bz);
      } else { // dying
        const k = Math.min(1, st / 2.2); sink = 7.5 * k * k;
        for (let i = 0; i < 3; i++) combat.burst(bx + (Math.random() - 0.5) * 4, by + 1 + Math.random() * 5 * (1 - k), bz + (Math.random() - 0.5) * 4, i ? 0xffcf5a : 0xb8a98c, 3, 8, 0.7, 0.8);
        if (k >= 1) { done = true; combat.burst(bx, by + 1, bz, 0xffcf5a, 140, 18, 1.0, 1.2); sfx.boom(); ctx.finish(true); return; }
      }

      // body pose
      const walk = act ? 0 : Math.sin(T * 3);
      root.position.set(bx, by - sink, bz); root.rotation.y = facing;
      root.rotation.z = state === 'dying' ? Math.sin(st * 30) * 0.05 : walk * 0.03;
      root.rotation.x = act === 'charge' && at > 0.9 && !fired ? 0.25 : 0;
      head.rotation.x = act === 'slam' && !fired ? 0.25 : Math.sin(T * 1.3) * 0.05;
      boss.x = bx; boss.z = bz; boss.y = by + 4;

      // core / eye / tint feedback
      const exp = exposed > 0, wind = act === 'volley' && at < 0.6;
      glow.scale.setScalar(exp ? 1.4 + Math.sin(T * 16) * 0.3 : wind ? 1.2 + at * 1.5 : 0.85 + Math.sin(T * 3) * 0.1);
      glowMat.color.set(exp ? 0xffc93a : wind ? 0xff4fd8 : phase === 3 ? 0xff5a30 : 0x40d8ff);
      coreMat.color.set(exp ? 0xfff2b0 : phase === 3 ? 0xffa080 : 0x8ff8ff);
      core.rotation.y = T * (exp ? 6 : 1.5);
      stoneMat.emissive.setRGB(flash > 0 ? 0.7 : phase === 3 ? 0.12 : 0, flash > 0 ? 0.7 : 0, flash > 0 ? 0.7 : 0);
      // fade when the body stands between the camera (south) and the player, so the hero never vanishes
      const hide = bz > pz + 0.5 && bz < pz + 12 && Math.abs(bx - px) < 4.5 ? 0.3 : 1;
      stoneMat.opacity = hullMat.opacity += (hide - hullMat.opacity) * Math.min(1, dt * 8);
      eye.scale.y = 1 + (act && !fired ? 0.8 : 0) + Math.sin(T * 8) * 0.15;

      // fists
      const cf = Math.cos(facing), sf = Math.sin(facing);
      for (let i = 0; i < 2; i++) {
        const f = fists[i], side = i ? 1 : -1;
        let wx, wy, wz, k = 6;
        if (state === 'dying') { wx = f.x; wz = f.z; wy = ground(f.x, f.z) + 0.6; k = 3; }
        else if (f.drop === 0.5) { wx = tx; wz = tz; wy = ground(tx, tz) + 5; k = 10; }
        else if (f.drop >= 1) { wx = tx; wz = tz; wy = ground(tx, tz) + 0.9; k = 40; }
        else if (phase === 3) {
          const a = T * 2.4 + i * Math.PI; wx = bx + Math.cos(a) * 4; wz = bz + Math.sin(a) * 4; wy = by + 2.2; k = 14;
          if (state === 'fight' && Math.hypot(px - f.x, pz - f.z) < 1.5) hurt(12, f.x, f.z);
        } else { const lx = side * 3.1, lz = 0.6; wx = bx + lx * cf + lz * sf; wz = bz - lx * sf + lz * cf; wy = by + 3.4 + Math.sin(T * 2 + i * 2) * 0.35; }
        if (state === 'intro') wy -= sink;
        const a = Math.min(1, dt * k); f.x += (wx - f.x) * a; f.y += (wy - f.y) * a; f.z += (wz - f.z) * a;
        m4.compose(v.set(f.x, f.y, f.z), q.setFromEuler(e.set(f.drop >= 1 ? 0.6 : 0, facing + side * 0.3, 0)), s3.setScalar(1));
        fistMesh.setMatrixAt(i, m4);
      }
      fistMesh.instanceMatrix.needsUpdate = true;

      // warning decals
      let n = 0;
      for (const w of warns) {
        if (!w.on) continue;
        w.t += dt; const k = w.t / w.dur; if (k >= 1) { w.on = false; continue; }
        const y = ground(w.x, w.z) + 0.07;
        if (w.kind === 2) { // expanding shockwave
          m4.compose(v.set(w.x, y, w.z), q.identity(), s3.set(w.r * (0.3 + k), 1, w.r * (0.3 + k))); decals.setMatrixAt(n, m4);
          decals.setColorAt(n++, tc.setRGB(1, 0.8, 0.35)); continue;
        }
        const pulse = 0.75 + 0.25 * Math.sin(w.t * 25);
        if (w.kind === 1) tc.setRGB(0.6, 0.25, 1); else tc.setRGB(1, 0.12, 0.05);
        m4.compose(v.set(w.x, y, w.z), q.identity(), s3.set(w.r, 1, w.r)); decals.setMatrixAt(n, m4); decals.setColorAt(n++, tc.multiplyScalar(pulse));
        m4.compose(v.set(w.x, y + 0.01, w.z), q.identity(), s3.set(w.r * k, 1, w.r * k)); decals.setMatrixAt(n, m4); decals.setColorAt(n++, tc.multiplyScalar(1 / pulse));
        if (n >= DN - 1) break;
      }
      decals.count = n; decals.instanceMatrix.needsUpdate = true; if (decals.instanceColor) decals.instanceColor.needsUpdate = true;
    },
    cleanup() {
      done = true;
      scene.remove(root, fistMesh, fistHull, decals, line);
      for (const g of [torsoGeo, headGeo, fistGeo, decalGeo, eye.geometry, core.geometry, glow.geometry, line.geometry]) g.dispose();
      for (const m of [stoneMat, hullMat, eyeMat, coreMat, glowMat, decalMat, lineMat]) m.dispose();
      disposed = true; if (golem) { golem.geometry.dispose(); golem.material.dispose(); }
      fistMesh.dispose(); fistHull.dispose(); decals.dispose();
      boss.alive = false; player.collide = null;
    },
  };
}
