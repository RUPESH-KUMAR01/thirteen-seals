import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, collide, isLand } from './world.js';
import { toon } from './hero.js';
import { sfx } from './audio.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadGLB, bakeStatic, fit } from './models.js';

const tc = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
const colGeo = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new Float32Array(n * 3); tc.set(hex); for (let i = 0; i < n; i++) c.set([tc.r, tc.g, tc.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };

// enemy kinds: geometry, stats, behaviour tag
const KINDS = {
  slime: { r: 1.0, hp: 4, speed: 5.5, dmg: 8, gold: 3, color: 0x7dff6a,
    geo: () => mergeGeometries([colGeo(new THREE.SphereGeometry(1, 10, 8).scale(1, 0.8, 1).translate(0, 0.8, 0), 0xffffff),
      colGeo(new THREE.SphereGeometry(0.16, 6, 5).translate(-0.35, 1.05, 0.82), 0x101018), colGeo(new THREE.SphereGeometry(0.16, 6, 5).translate(0.35, 1.05, 0.82), 0x101018)]) },
  horn: { r: 1.2, hp: 9, speed: 4.5, dmg: 11, gold: 7, color: 0xb98cff,
    geo: () => mergeGeometries([colGeo(new THREE.BoxGeometry(1.6, 1.3, 2.2).translate(0, 1.1, 0), 0xffffff),
      colGeo(new THREE.ConeGeometry(0.22, 0.9, 5).rotateX(1.2).translate(-0.5, 1.9, 1.0), 0xfff4d6), colGeo(new THREE.ConeGeometry(0.22, 0.9, 5).rotateX(1.2).translate(0.5, 1.9, 1.0), 0xfff4d6),
      colGeo(new THREE.SphereGeometry(0.14, 5, 4).translate(-0.4, 1.4, 1.12), 0xff3030), colGeo(new THREE.SphereGeometry(0.14, 5, 4).translate(0.4, 1.4, 1.12), 0xff3030),
      ...[[-0.55, -0.7], [0.55, -0.7], [-0.55, 0.7], [0.55, 0.7]].map(([x, z]) => colGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 5).translate(x, 0.35, z), 0x3a2f4a))]) },
  wisp: { r: 0.9, hp: 5, speed: 5, dmg: 9, gold: 6, color: 0x6ad8ff, fly: 1.2,
    geo: () => mergeGeometries([colGeo(new THREE.IcosahedronGeometry(0.8, 1), 0xffffff), colGeo(new THREE.ConeGeometry(0.5, 1.2, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.9), 0xd6f6ff),
      colGeo(new THREE.SphereGeometry(0.15, 5, 4).translate(-0.28, 0.15, 0.7), 0x101018), colGeo(new THREE.SphereGeometry(0.15, 5, 4).translate(0.28, 0.15, 0.7), 0x101018)]) },
  target: { r: 1.2, hp: 1, speed: 0, dmg: 0, gold: 0, color: 0x9bff6a, fly: 1.6, still: true,
    geo: () => mergeGeometries([colGeo(new THREE.CylinderGeometry(1.2, 1.2, 0.25, 16).rotateX(Math.PI / 2), 0xffffff), colGeo(new THREE.CylinderGeometry(0.7, 0.7, 0.3, 14).rotateX(Math.PI / 2), 0x223322), colGeo(new THREE.CylinderGeometry(0.3, 0.3, 0.35, 10).rotateX(Math.PI / 2), 0xffffff)]) },
};
const CAP = 48;

export function createCombat(scene) {
  const pools = {}, meshes = {};
  for (const [k, def] of Object.entries(KINDS)) {
    const mesh = new THREE.InstancedMesh(def.geo(), toon(0xffffff, { vertexColors: true }), CAP);
    mesh.castShadow = true; mesh.count = 0; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, tc.set(0xffffff)); scene.add(mesh); meshes[k] = mesh;
    pools[k] = Array.from({ length: CAP }, (_, i) => ({ id: k + i, kind: k, def, alive: false }));
    def.fx = def.color;
  }
  // creator's Meshy models replace the stand-ins once loaded
  const rigs = {};
  const swapStatic = (k, name, size, axis) => loadGLB(name).then(g => {
    const { geometry, map } = bakeStatic(g, size, axis), mesh = meshes[k];
    mesh.geometry.dispose(); mesh.material.dispose();
    mesh.geometry = geometry; mesh.material = toon(0xffffff, { map }); KINDS[k].color = 0xffffff;
    for (const p of pools[k]) if (p.alive && !p.decoy) p.tint = 0xffffff;
  }).catch(() => {});
  swapStatic('slime', 'slime', 1.9); swapStatic('wisp', 'wisp', 1.6);
  loadGLB('boar').then(g => {
    const { k, y } = fit(g.scene, 1.6), clip = g.animations.find(a => /run/i.test(a.name)) || g.animations[0];
    rigs.horn = Array.from({ length: 14 }, () => {
      const root = new THREE.Group(), body = cloneSkinned(g.scene); body.scale.setScalar(k); body.position.y = y; root.add(body);
      let mat = null;
      body.traverse(o => { if (o.isMesh) { o.castShadow = false; /* skinned shadow pass doubled the skinning cost on iGPUs */ o.frustumCulled = false; mat ??= toon(0xffffff, { map: o.material.map, emissive: 0xffffff, emissiveIntensity: 1 }); mat.emissive.setScalar(0); o.material = mat; } });
      const mixer = new THREE.AnimationMixer(body); mixer.clipAction(clip).play(); mixer.setTime(Math.random() * clip.duration);
      root.visible = false; scene.add(root); return { root, mixer, mat, flash: 0 };
    });
    KINDS.horn.color = 0xffffff;
  }).catch(() => {});

  // blades: flat glowing crescents
  const bladeGeo = new THREE.TorusGeometry(1, 0.16, 4, 16, Math.PI * 0.9).rotateX(Math.PI / 2).rotateY(Math.PI * 0.05).scale(1, 1, 0.6);
  const bladeMat = new THREE.MeshBasicMaterial({ color: 0x5ff6ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const bladeMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, 64); bladeMesh.count = 0; bladeMesh.frustumCulled = false; scene.add(bladeMesh);
  const blades = Array.from({ length: 64 }, () => ({ alive: false, hits: [] }));

  // enemy shots
  const shotMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshBasicMaterial({ color: 0xff2fa8 }), 360); // opaque: additive washed out to white on the pale plazas
  shotMesh.count = 0; shotMesh.frustumCulled = false; scene.add(shotMesh);
  const shots = Array.from({ length: 360 }, () => ({ alive: false }));

  // gold
  const coinMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshBasicMaterial({ color: 0xffcf5a }), 160);
  coinMesh.count = 0; coinMesh.frustumCulled = false; scene.add(coinMesh);
  const coins = Array.from({ length: 160 }, () => ({ alive: false }));

  // particles (CPU-simulated points)
  const PN = 900, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pSize = new Float32Array(PN), parts = Array.from({ length: PN }, () => ({ life: 0 }));
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(pGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: `attribute float size; varying vec3 vc; void main(){ vc=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*300./-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vc; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(vc*(1.-d*2.),1.); }`,
  }));
  points.frustumCulled = false; scene.add(points);
  let pNext = 0;

  const api = {
    hittables: [], // extra things blades can hit (boss): {x,y,z,r,alive,hit(dmg)}
    onKill: null, player: null,
    burst(x, y, z, color, n = 14, speed = 7, size = 0.5, life = 0.6) {
      tc.set(color);
      for (let i = 0; i < n; i++) {
        const p = parts[pNext]; pNext = (pNext + 1) % PN;
        const a = Math.random() * 6.283, u = Math.random() * 2 - 1, sp = speed * (0.4 + Math.random() * 0.6), r = Math.sqrt(1 - u * u);
        Object.assign(p, { x, y, z, vx: Math.cos(a) * r * sp, vy: Math.abs(u) * sp + 2, vz: Math.sin(a) * r * sp, life, max: life, size, r: tc.r, g: tc.g, b: tc.b });
      }
    },
    spawn(kind, x, z, tier = 1, opts = {}) {
      if (rigs[kind] && api.alive(kind) >= rigs[kind].length) return null;
      const p = pools[kind].find(o => !o.alive); if (!p) return null;
      const d = p.def;
      Object.assign(p, { alive: true, x, z, y: heightAt(x, z), vx: 0, vz: 0, hp: d.hp * tier, maxHp: d.hp * tier, tier, flash: 0, cd: 1 + Math.random(), t: Math.random() * 10,
        rot: Math.random() * 6.28, state: 'idle', st: 0, home: { x, z }, aggro: opts.aggro ?? 24, arena: opts.arena || null, decoy: !!opts.decoy, life: opts.life ?? Infinity,
        scale: (opts.scale ?? 1) * (1 + (tier - 1) * 0.12), tint: opts.decoy ? 0xff3344 : (opts.tint ?? d.color), spawnT: 0 });
      return p;
    },
    alive(kind) { let n = 0; for (const k of kind ? [kind] : Object.keys(pools)) for (const p of pools[k]) if (p.alive) n++; return n; },
    clear(filter = () => true) { for (const k in pools) for (const p of pools[k]) if (p.alive && filter(p)) p.alive = false; for (const s of shots) s.alive = false; },
    each(fn) { for (const k in pools) for (const p of pools[k]) if (p.alive) fn(p); },
    fire(x, y, z, dx, dz, charge, dmg) {
      const b = blades.find(o => !o.alive); if (!b) return;
      Object.assign(b, { alive: true, x, y, z, dx, dz, speed: 34 + charge * 14, life: 0.75 + charge * 0.45, dmg, size: 1 + charge * 1.6, pierce: charge >= 0.98, spin: 0 });
      b.hits.length = 0;
    },
    shoot(x, y, z, vx, vz, dmg = 9, life = 4) { const s = shots.find(o => !o.alive); if (s) Object.assign(s, { alive: true, x, y, z, vx, vz, dmg, life }); },
    gold(x, z, total) {
      for (let n = Math.min(8, Math.ceil(total / 2)), i = 0; i < n; i++) {
        const c = coins.find(o => !o.alive); if (!c) return;
        Object.assign(c, { alive: true, x: x + (Math.random() - 0.5) * 2, z: z + (Math.random() - 0.5) * 2, y: heightAt(x, z) + 0.6, val: Math.round(total / n) || 1, t: Math.random() * 6, vy: 6, pull: false });
      }
    },
    damage(p, dmg) {
      if (!p.alive) return;
      p.hp -= dmg; p.flash = 0.12; sfx.hit();
      api.burst(p.x, p.y + 1, p.z, p.decoy ? p.tint : p.def.fx, 6, 5, 0.35, 0.35);
      if (p.hp <= 0) { p.alive = false; sfx.kill(); api.burst(p.x, p.y + 1, p.z, p.decoy ? p.tint : p.def.fx, 24, 9, 0.6, 0.7); if (p.def.gold) api.gold(p.x, p.z, Math.round(p.def.gold * (1 + (p.tier - 1) * 0.6))); api.onKill?.(p); }
    },
    bomb(x, z, r, dmg) {
      api.burst(x, heightAt(x, z) + 1, z, 0xffa040, 120, 26, 1.1, 0.9); sfx.boom();
      api.each(p => { if (Math.hypot(p.x - x, p.z - z) < r && !p.decoy) api.damage(p, dmg); });
      for (const h of api.hittables) if (h.alive && Math.hypot(h.x - x, h.z - z) < r) h.hit(dmg * 0.3);
      for (const s of shots) if (s.alive && Math.hypot(s.x - x, s.z - z) < r) s.alive = false;
    },
    magnet(r) { for (const c of coins) if (c.alive && Math.hypot(c.x - api.player.pos.x, c.z - api.player.pos.z) < r) c.pull = true; },
    update(dt, t, pl) {
      const px = pl.pos.x, pz = pl.pos.z;
      // enemies
      for (const k in pools) {
        const mesh = meshes[k]; let n = 0;
        for (const p of pools[k]) {
          if (!p.alive) continue;
          const d = p.def; p.t += dt; p.spawnT += dt; p.flash -= dt; p.life -= dt;
          if (p.life <= 0) { p.alive = false; continue; }
          const dx = px - p.x, dz = pz - p.z, dist = Math.hypot(dx, dz) || 1;
          if (!d.still) {
            let tx = 0, tz = 0, sp = d.speed * (1 + (p.tier - 1) * 0.08);
            const engaged = dist < p.aggro || p.arena;
            if (k === 'horn' && engaged) {
              p.st -= dt;
              if (p.state === 'wind') { tx = 0; if (p.st <= 0) { p.state = 'charge'; p.st = 0.5; p.cx = dx / dist; p.cz = dz / dist; } }
              else if (p.state === 'charge') { tx = p.cx; tz = p.cz; sp *= 2.4; if (p.st <= 0) { p.state = 'idle'; p.st = 2; } }
              else { tx = dx / dist; tz = dz / dist; if (dist < 13 && p.st <= 0) { p.state = 'wind'; p.st = 0.9; } }
            } else if (k === 'wisp' && engaged) {
              const want = dist > 13 ? 1 : dist < 9 ? -1 : 0; tx = dx / dist * want - dz / dist * 0.5; tz = dz / dist * want + dx / dist * 0.5;
              p.cd -= dt; if (p.cd <= 0 && dist < 26) { p.cd = 2.4 - Math.min(1.2, p.tier * 0.15); api.shoot(p.x, p.y + 0.2, p.z, dx / dist * 13, dz / dist * 13, d.dmg); }
            } else if (engaged) { const hop = k === 'slime' ? Math.max(0, Math.sin(p.t * 7)) * 1.6 : 1; tx = dx / dist * hop; tz = dz / dist * hop; }
            else { // wander near home
              const hx = p.home.x - p.x, hz = p.home.z - p.z; tx = Math.sin(p.t * 0.7 + p.rot) * 0.3 + hx * 0.02; tz = Math.cos(p.t * 0.6 + p.rot) * 0.3 + hz * 0.02;
            }
            p.vx += (tx * sp - p.vx) * Math.min(1, dt * 6); p.vz += (tz * sp - p.vz) * Math.min(1, dt * 6);
            const ox = p.x, oz = p.z; p.x += p.vx * dt; p.z += p.vz * dt; collide(p, d.r * p.scale * 0.8);
            if (!isLand(p.x, p.z)) { p.x = ox; p.z = oz; }
            if (p.arena) { const ax = p.x - p.arena.x, az = p.z - p.arena.z, ad = Math.hypot(ax, az); if (ad > p.arena.r) { p.x = p.arena.x + ax / ad * p.arena.r; p.z = p.arena.z + az / ad * p.arena.r; } }
            if (Math.abs(p.vx) + Math.abs(p.vz) > 0.3) { const want = Math.atan2(p.vx, p.vz); let dr = want - p.rot; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); p.rot += dr * Math.min(1, dt * 8); }
            // contact damage
            if (d.dmg && dist < d.r * p.scale + 0.7 && k !== 'wisp' && p.spawnT > 0.6) pl.hurt(d.dmg * (1 + (p.tier - 1) * 0.25) * (p.state === 'charge' ? 1.4 : 1), p.x, p.z);
          }
          p.y = d.fly ? heightAt(p.x, p.z) + d.fly + Math.sin(p.t * 2.5) * 0.4 : heightAt(p.x, p.z);
          const sq = k === 'slime' ? 1 + Math.sin(p.t * 14) * 0.08 : 1, grow = Math.min(1, p.spawnT * 3);
          const rot = d.still ? Math.atan2(dx, dz) : p.rot;
          m4.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(p.state === 'wind' ? -0.3 : 0, rot, 0)), s3.set(p.scale * grow / sq, p.scale * grow * sq, p.scale * grow / sq));
          if (rigs[k]) { // skinned model: one animated clone per live enemy
            const r = rigs[k][n]; r.root.visible = true; r.root.position.copy(v); r.root.quaternion.copy(q); r.root.scale.copy(s3);
            r.mixer.update(p.state === 'wind' ? 0 : dt * (0.6 + Math.hypot(p.vx, p.vz) * 0.12));
            const fl = p.flash > 0 ? 1 : 0; if (r.flash !== fl) { r.flash = fl; r.mat.emissive.setScalar(fl * 0.8); }
          } else mesh.setColorAt(n, p.flash > 0 ? tc.set(0xffffff).multiplyScalar(2) : tc.set(p.tint));
          mesh.setMatrixAt(n, m4); n++;
        }
        if (rigs[k]) { for (let i = n; i < rigs[k].length; i++) if (rigs[k][i].root.visible) rigs[k][i].root.visible = false; mesh.count = 0; continue; }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      // blades
      let n = 0;
      for (const b of blades) {
        if (!b.alive) continue;
        b.x += b.dx * b.speed * dt; b.z += b.dz * b.speed * dt; b.life -= dt; b.spin += dt * 20;
        const gy = heightAt(b.x, b.z); if (b.y < gy + 0.4) b.y = gy + 0.4;
        let dead = b.life <= 0;
        for (const k in pools) for (const p of pools[k]) {
          if (dead || !p.alive || b.hits.includes(p.id)) continue;
          const rr = p.def.r * p.scale + b.size * 0.8;
          if ((p.x - b.x) ** 2 + (p.z - b.z) ** 2 < rr * rr && Math.abs(p.y + 1 - b.y) < 2.5) {
            if (p.decoy) api.onDecoy?.(p);
            api.damage(p, b.dmg); b.hits.push(p.id); if (!b.pierce) dead = true;
          }
        }
        for (const h of api.hittables) if (!dead && h.alive && !b.hits.includes(h)) {
          if ((h.x - b.x) ** 2 + (h.z - b.z) ** 2 < (h.r + b.size) ** 2) { h.hit(b.dmg); b.hits.push(h); api.burst(b.x, b.y, b.z, 0x5ff6ff, 8, 6, 0.4, 0.3); if (!b.pierce) dead = true; }
        }
        if (dead) { b.alive = false; api.burst(b.x, b.y, b.z, 0x5ff6ff, 6, 4, 0.35, 0.3); continue; }
        if (Math.random() < 0.5) api.burst(b.x, b.y, b.z, 0x5ff6ff, 1, 1, 0.3 + b.size * 0.15, 0.3);
        m4.compose(v.set(b.x, b.y, b.z), q.setFromEuler(e.set(0, Math.atan2(b.dx, b.dz) + Math.PI * 0.5, 0)), s3.setScalar(b.size));
        bladeMesh.setMatrixAt(n++, m4);
      }
      bladeMesh.count = n; bladeMesh.instanceMatrix.needsUpdate = true;
      // enemy shots
      n = 0;
      for (const s of shots) {
        if (!s.alive) continue;
        s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
        if (s.life <= 0) { s.alive = false; continue; }
        if ((s.x - px) ** 2 + (s.z - pz) ** 2 < 0.95) { if (pl.hurt(s.dmg, s.x, s.z)) s.alive = false; }
        m4.compose(v.set(s.x, s.y, s.z), q.identity(), s3.setScalar(1 + Math.sin(t * 20 + s.x) * 0.15)); shotMesh.setMatrixAt(n++, m4);
      }
      shotMesh.count = n; shotMesh.instanceMatrix.needsUpdate = true;
      // coins
      n = 0;
      for (const c of coins) {
        if (!c.alive) continue;
        c.t += dt; const dx = px - c.x, dz = pz - c.z, dd = Math.hypot(dx, dz);
        if (dd < pl.magnetR) c.pull = true;
        if (c.pull) { const sp = 18 + 30 / (dd + 0.5); c.x += dx / dd * sp * dt; c.z += dz / dd * sp * dt; }
        c.vy -= 20 * dt; c.y += c.vy * dt; const g = heightAt(c.x, c.z) + 0.6; if (c.y < g) { c.y = g; c.vy = 0; }
        if (dd < 1.1) { c.alive = false; pl.addGold(c.val); sfx.coin(); continue; }
        m4.compose(v.set(c.x, c.y + Math.sin(c.t * 4) * 0.15, c.z), q.setFromEuler(e.set(0, c.t * 3, 0)), s3.setScalar(1)); coinMesh.setMatrixAt(n++, m4);
      }
      coinMesh.count = n; coinMesh.instanceMatrix.needsUpdate = true;
      // particles
      for (let i = 0; i < PN; i++) {
        const p = parts[i];
        if (p.life > 0) {
          p.life -= dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 0.96; p.vz *= 0.96;
          const f = Math.max(0, p.life / p.max);
          pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z; pCol[i * 3] = p.r * f; pCol[i * 3 + 1] = p.g * f; pCol[i * 3 + 2] = p.b * f; pSize[i] = p.size * (0.4 + f * 0.6);
        } else pSize[i] = 0;
      }
      pGeo.attributes.position.needsUpdate = pGeo.attributes.color.needsUpdate = pGeo.attributes.size.needsUpdate = true;
    },
  };
  return api;
}
