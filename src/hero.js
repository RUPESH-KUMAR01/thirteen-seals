import * as THREE from 'three';

// 3-band toon ramp shared by every character
const ramp = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 180, 180, 180, 255, 255, 255, 255, 255]), 3, 1);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
export const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x0b0f1c, side: THREE.BackSide });

// inverted-hull outline: one extra draw per part, gives the inked anime edge
function part(geo, mat, parent, x = 0, y = 0, z = 0, outline = 0.06) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m);
  if (outline) { const o = new THREE.Mesh(geo, outlineMat); o.scale.setScalar(1 + outline); m.add(o); }
  return m;
}

// Original stand-in hero: teal spiky hair with a white streak, orange hooded jacket.
export function makeHero() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const skin = toon(0xffd7b5), jacket = toon(0xff8a3d), dark = toon(0x2a3550), hair = toon(0x1fc7b6), white = toon(0xf4f7ff), glove = toon(0x23293a);
  const torso = part(new THREE.CapsuleGeometry(0.42, 0.55, 3, 8), jacket, body, 0, 1.3, 0);
  part(new THREE.TorusGeometry(0.36, 0.1, 5, 10).rotateX(Math.PI / 2), white, torso, 0, 0.45, 0, 0.05); // collar
  const head = part(new THREE.SphereGeometry(0.42, 12, 10), skin, body, 0, 2.18, 0);
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2, spike = new THREE.ConeGeometry(0.16, 0.55, 5);
    const s = part(spike, k === 1 ? white : hair, head, Math.cos(a) * 0.25, 0.28, Math.sin(a) * 0.25 - 0.05, 0.08);
    s.rotation.set(Math.sin(a) * 0.9 - 0.3, 0, -Math.cos(a) * 0.9);
  }
  part(new THREE.SphereGeometry(0.44, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, head, 0, 0.05, -0.04, 0.05);
  for (const sx of [-0.15, 0.15]) part(new THREE.SphereGeometry(0.07, 6, 5), dark, head, sx, 0.02, 0.38, 0);
  const limb = new THREE.CapsuleGeometry(0.13, 0.5, 2, 6).translate(0, -0.35, 0);
  const armL = part(limb, jacket, body, -0.55, 1.62, 0), armR = part(limb, jacket, body, 0.55, 1.62, 0);
  part(new THREE.SphereGeometry(0.16, 6, 5), glove, armL, 0, -0.72, 0); part(new THREE.SphereGeometry(0.16, 6, 5), glove, armR, 0, -0.72, 0);
  const leg = new THREE.CapsuleGeometry(0.16, 0.55, 2, 6).translate(0, -0.4, 0);
  const legL = part(leg, dark, body, -0.2, 0.85, 0), legR = part(leg, dark, body, 0.2, 0.85, 0);
  part(new THREE.BoxGeometry(0.3, 0.2, 0.45), white, legL, 0, -0.82, 0.06); part(new THREE.BoxGeometry(0.3, 0.2, 0.45), white, legR, 0, -0.82, 0.06);
  // aura glow in the throwing hand, scaled by charge
  const aura = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0x5ff6ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
  aura.position.set(0, -0.75, 0); armR.add(aura); aura.scale.setScalar(0.01);
  return { root, body, armL, armR, legL, legR, aura, head };
}

export function animateHero(h, t, moveSpeed, charge, dashing) {
  const sw = Math.sin(t * 11) * Math.min(1, moveSpeed / 6);
  h.legL.rotation.x = sw * 0.8; h.legR.rotation.x = -sw * 0.8;
  h.armL.rotation.x = -sw * 0.6;
  h.armR.rotation.x = charge > 0 ? -1.4 - charge * 0.5 : sw * 0.6;
  h.body.position.y = Math.abs(Math.sin(t * 11)) * 0.08 * Math.min(1, moveSpeed / 6);
  h.body.rotation.x = dashing ? 0.5 : moveSpeed * 0.015;
  const s = charge > 0 ? 0.4 + charge * 1.1 + Math.sin(t * 30) * 0.05 : 0.01;
  h.aura.scale.setScalar(s);
}
