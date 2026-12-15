import { Q, QUALITY, LEVELS, setQuality } from './quality.js';
import * as THREE from 'three';
import { og } from '@opengamehq/sdk';
import { buildWorld, heightAt, collide, isLand, SITES } from './world.js';
import { makeHero, animateHero, toon } from './hero.js';
import { createCombat } from './combat.js';
import { TOWNS, SHRINES, CARDS, HAND_SIZE, UPGRADES, upgradePrice } from './data.js';
import { unlock, sfx, toggleMute, setHostMute, startMusic, musicTick } from './audio.js';
import { $, setText, setStyle, openPanel, closePanel, panelOpen, toast, flash, onPanelClosed } from './ui.js';
import { BOARD } from './challenges/board.js';
import { loadGLB, bakeStatic, fit } from './models.js';
import { ACTION } from './challenges/index.js';

const started = og.init().catch(() => null);

// ---------- renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const PIXEL_BUDGET = Q.pixels; // device pixels drawn per frame, keeps 4K/Retina near 1080p cost on Standard
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.maxDpr, Math.sqrt(PIXEL_BUDGET / (w * h))));
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbfdcf0, 70, 250);
const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1400);
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight(0xd8ecff, 0x6a8a4a, 1.5));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

const world = buildWorld(scene);
const combat = createCombat(scene);

// ---------- player ----------
const hero = makeHero(); scene.add(hero.root);
const S = { gold: 0, seals: [], known: [], visited: ['haven'], hand: ['warp', 'bomb'], up: { power: 0, focus: 0, vigor: 0, swift: 0 }, pos: { x: 0, z: 30 }, playTime: 0, won: false };
const player = {
  pos: new THREE.Vector3(0, 0, 30), vel: new THREE.Vector3(), facing: 0, hp: 100, maxHp: 100, invuln: 0, shield: 0,
  charge: 0, charging: false, fireCd: 0, dashT: 0, dashCd: 0, dashDir: new THREE.Vector2(), magnetR: 3.5,
  arena: null, noAttack: false, floorY: null, speedMul: 1, dashing: false, dead: false,
  hurt(d, fx, fz) {
    if (player.invuln > 0 || player.shield > 0 || player.dashT > 0 || player.dead) return false;
    player.hp -= d; player.invuln = 0.6; sfx.hurt(); flash('#ff2040', 0.25); shake = 0.35;
    if (fx !== undefined) { const dx = player.pos.x - fx, dz = player.pos.z - fz, l = Math.hypot(dx, dz) || 1; player.vel.x += dx / l * 14; player.vel.z += dz / l * 14; }
    if (player.hp <= 0) die();
    return true;
  },
  heal(n) { player.hp = Math.min(player.maxHp, player.hp + n); },
  addGold(n) { S.gold += n; },
  teleport(x, z, y) { player.pos.set(x, y ?? heightAt(x, z), z); player.vel.set(0, 0, 0); camPos.set(x, player.pos.y + 20, z + 15); },
};
combat.player = player;
const stats = () => ({ dmg: 1.6 * (1 + 0.25 * S.up.power), chargeTime: 0.75 * 0.85 ** S.up.focus, speed: 9 * (1 + 0.08 * S.up.swift), dashCd: 1.1 - 0.15 * S.up.swift });
const applyMaxHp = () => { player.maxHp = 100 + 25 * S.up.vigor; };

// swap the stand-in for the creator's model when it arrives; the stand-in keeps the hand glow
const IDLE_T = 0;
loadGLB('hero').then(g => {
  const m = g.scene, { k, y } = fit(m, 2.4); m.scale.setScalar(k); m.position.y = y;
  let hand = null;
  m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; o.material = toon(0xffffff, { map: o.material.map }); } if (o.isBone && /right.?hand|hand.?r$/i.test(o.name) && !hand) hand = o; });
  for (const c of [...hero.body.children]) c.visible = false;
  if (hand) { hand.add(hero.aura); hero.aura.position.set(0, 0, 0); hero.aura.scale.setScalar(0.01); m.updateMatrixWorld(true); hero.auraK = 1 / hand.getWorldScale(new THREE.Vector3()).x; }
  else { hero.armR.visible = true; hero.armR.material.visible = false; hero.armR.children.forEach(c => { if (c !== hero.aura) c.visible = false; }); }
  const mixer = new THREE.AnimationMixer(m), clip = n => g.animations.find(a => new RegExp(n, 'i').test(a.name));
  const walk = mixer.clipAction(clip('walk') || g.animations[0]), run = mixer.clipAction(clip('run') || g.animations[0]);
  // no idle clip: stand in a frozen mid-stride frame of the walk (feet together, arms down) instead of the A-pose
  const wc = clip('walk') || g.animations[0], idle = mixer.clipAction(wc.clone()); idle.play(); idle.time = wc.duration * IDLE_T; idle.timeScale = 0;
  walk.play(); run.play(); walk.setEffectiveWeight(0); run.setEffectiveWeight(0);
  hero.rig = { mixer, walk, run, idle }; hero.model = m; hero.body.add(m);
}).catch(() => {});

loadGLB('merchant').then(g => {
  const { geometry, map } = bakeStatic(g, 2.3), im = new THREE.InstancedMesh(geometry, toon(0xffffff, { map }), TOWNS.length), m4 = new THREE.Matrix4();
  TOWNS.forEach((t, i) => im.setMatrixAt(i, m4.makeTranslation(t.shop.x + 3.6, heightAt(t.shop.x + 3.6, t.shop.z - 1.2), t.shop.z - 1.2))); // beside the stall: the awning hides anyone behind it
  im.castShadow = true; im.computeBoundingSphere(); scene.add(im);
}).catch(() => {});

// ---------- input ----------
const keys = new Set(), aim = new THREE.Vector3(), fwd = new THREE.Vector2(0, -1), right = new THREE.Vector2(1, 0);
const mouse = new THREE.Vector2(), centre = new THREE.Vector2(), ray = new THREE.Raycaster(), aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), aimDir = new THREE.Vector2(0, -1);
let lmb = false, camYaw = 0, camPitch = 0.42, lockFailed = false, faceT = 0;
const SENS_KEY = 'thirteen-seals:sens';
let sens = (() => { try { return +localStorage.getItem(SENS_KEY) || 1; } catch { return 1; } })();
const locked = () => document.pointerLockElement === canvas;
const lock = () => { if (mode === 'play' && !locked()) canvas.requestPointerLock?.()?.catch?.(() => {}); };
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); unlock();
  if (k === 'escape') { if (e.repeat || performance.now() - closedAt < 400) return; if (panelOpen()) { if (!boardActive) closePanel(); } else if (mode === 'play') pauseMenu(); return; }
  if (k === 'm') { const m = toggleMute(); toast(m ? 'Muted' : 'Sound on', 1); }
  if (mode !== 'play' || panelOpen()) return;
  keys.add(k); if (k === ' ') { e.preventDefault(); dash(); }
  if (k === 'e') interact();
  if (k >= '1' && k <= '6') useCard(+k - 1);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); lmb = false; });
// mouse orbits the camera; without pointer lock (blocked frame) it still turns while the cursor moves over the game
addEventListener('mousemove', e => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (mode !== 'play' || panelOpen() || !locked()) return; // a free cursor aims instead of turning
  camYaw -= e.movementX * 0.0026 * sens; camPitch = Math.min(1.15, Math.max(0.08, camPitch + e.movementY * 0.0022 * sens));
});
canvas.addEventListener('pointerdown', e => {
  unlock(); if (mode !== 'play') return;
  if (!locked()) { lock(); if (!lockFailed) return; } // first click captures the mouse; if the frame refuses, clicks just fire
  if (e.button === 0) lmb = true; if (e.button === 2) dash();
});
document.addEventListener('pointerlockerror', () => { lockFailed = true; $('crosshair').classList.add('hidden'); });
document.addEventListener('pointerlockchange', () => {
  if (locked()) lockFailed = false;
  $('crosshair').classList.toggle('hidden', !locked());
  if (locked() && panelOpen()) { document.exitPointerLock(); return; } // a lock that landed after a menu opened
  // a lock lost right after closing a menu is the browser refusing the re-capture, not the player asking to pause
  if (!locked() && mode === 'play' && !panelOpen() && !player.dead && performance.now() - closedAt > 1000) pauseMenu();
});
let closedAt = -1e9;
onPanelClosed(() => { closedAt = performance.now(); if (mode === 'play' && !panelOpen()) lock(); });
addEventListener('pointerup', e => { if (e.button === 0) lmb = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

const move = new THREE.Vector2();
function readMove() { // WASD relative to where the camera looks
  const sx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const sf = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  move.set(right.x * sx + fwd.x * sf, right.y * sx + fwd.y * sf); const l = move.length(); if (l) move.divideScalar(l);
  return l > 0;
}
function dash() {
  if (player.dashCd > 0 || player.dead || player.speedMul === 0) return; // speedMul 0 = frozen by a trial
  if (!readMove()) move.set(Math.sin(player.facing), Math.cos(player.facing));
  player.dashDir.copy(move); player.dashT = 0.2; player.dashCd = stats().dashCd; sfx.dash();
  combat.burst(player.pos.x, player.pos.y + 1, player.pos.z, 0x5ff6ff, 16, 6, 0.5, 0.4);
}

// ---------- cards ----------
function giveCard(type) { if (S.hand.length >= HAND_SIZE) return false; S.hand.push(type); renderHand(); return true; }
function useCard(i) {
  const type = S.hand[i]; if (!type) return;
  if (type === 'warp') { if (challenge) return toast('Warp is sealed during a trial'); return warpMenu(i); }
  S.hand.splice(i, 1); sfx.card(); renderHand();
  const p = player.pos;
  if (type === 'bomb') combat.bomb(p.x, p.z, 14, 40 * stats().dmg);
  if (type === 'shield') { player.shield = 6; toast('Shield up'); }
  if (type === 'magnet') { combat.magnet(40); toast('Gold drawn in'); }
  if (type === 'reveal') { S.known = SHRINES.map(s => s.id); syncShrines(); toast('Every shrine revealed'); }
  if (type === 'heal') { player.heal(60); combat.burst(p.x, p.y + 1, p.z, 0x7dff6a, 30, 5, 0.6, 0.8); }
  save();
}
function renderHand() {
  $('hand').innerHTML = Array.from({ length: HAND_SIZE }, (_, i) => {
    const c = S.hand[i] && CARDS[S.hand[i]];
    return c ? `<div class="card"><i>${i + 1}</i>${c.icon}<small>${c.name}</small></div>` : `<div class="card empty"><i>${i + 1}</i></div>`;
  }).join('');
}
function warpMenu(slot) {
  const dests = [...TOWNS.filter(t => S.visited.includes(t.id)), ...SHRINES.filter(s => S.visited.includes(s.id))];
  const box = openPanel(`<h2>🌀 Warp</h2><p class="sub">Choose a place you have visited.</p><div class="warpList">${dests.map((d, i) => `<button data-i="${i}">${d.name}</button>`).join('')}</div><div class="actions"><button id="cx">Cancel</button></div>`);
  box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
    const d = dests[+b.dataset.i]; S.hand.splice(slot, 1); renderHand(); closePanel();
    sfx.warp(); flash('#9ff', 0.8); player.teleport(d.x, d.z + (d.kind === 'town' || TOWNS.includes(d) ? 8 : 11)); combat.clear(); save();
  });
  box.querySelector('#cx').onclick = closePanel;
}

// ---------- interaction ----------
let nearby = null;
function interact() {
  if (!nearby || challenge) return;
  if (nearby.type === 'shop') shopMenu(nearby.town);
  if (nearby.type === 'shrine') trialMenu(nearby.shrine);
}
function shopMenu(town) {
  const draw = () => {
    const box = openPanel(`<h2>${town.name} Market</h2><p class="sub">Gold: <b style="color:var(--gold)">◆ ${S.gold}</b> · Hand ${S.hand.length}/${HAND_SIZE}</p>
      <h3>Cards</h3><div class="shopGrid">${Object.entries(CARDS).map(([k, c]) => `<div class="item"><span class="ic">${c.icon}</span><b>${c.name}</b><p>${c.desc}</p><button data-c="${k}" ${S.gold < c.price || S.hand.length >= HAND_SIZE ? 'disabled' : ''}>◆ ${c.price}</button></div>`).join('')}</div>
      <h3>Training</h3><div class="shopGrid">${Object.entries(UPGRADES).map(([k, u]) => { const l = S.up[k], p = upgradePrice(k, l); return `<div class="item"><span class="ic">${u.icon}</span><b>${u.name} ${'●'.repeat(l)}${'○'.repeat(u.max - l)}</b><p>${u.desc}</p><button data-u="${k}" ${l >= u.max || S.gold < p ? 'disabled' : ''}>${l >= u.max ? 'Mastered' : '◆ ' + p}</button></div>`; }).join('')}</div>
      <div class="actions"><button id="cx">Leave</button></div>`);
    box.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const c = CARDS[b.dataset.c]; if (S.gold >= c.price && giveCard(b.dataset.c)) { S.gold -= c.price; sfx.coin(); save(); draw(); } });
    box.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { const k = b.dataset.u, p = upgradePrice(k, S.up[k]); if (S.gold >= p) { S.gold -= p; S.up[k]++; applyMaxHp(); if (k === 'vigor') player.heal(25); sfx.good(); save(); draw(); } });
    box.querySelector('#cx').onclick = closePanel;
  };
  draw();
}
function trialMenu(s) {
  const done = S.seals.includes(s.id), locked = s.game === 'boss' && S.seals.length < 12;
  const box = openPanel(`<h2>${s.name}</h2><p class="lore">${s.lore}</p><p class="sub">${done ? '✦ Seal claimed. You may test yourself again.' : 'Win this trial to claim its seal.'}</p><p class="rules"><b>Trial:</b> ${s.blurb}</p>
    ${locked ? `<p style="color:#ff9a9a">The throne rejects you. Seals: ${S.seals.length}/12.</p>` : ''}
    <div class="actions"><button id="cx">Not yet</button><button id="go" ${locked ? 'disabled' : ''}>Begin trial</button></div>`);
  box.querySelector('#cx').onclick = closePanel;
  box.querySelector('#go').onclick = () => { closePanel(); startTrial(s); };
}

// ---------- trials ----------
let challenge = null, boardActive = false, boardCleanup = null;
const trialCtx = s => ({
  THREE, scene, camera, combat, player, shrine: s, heightAt, isLand, sfx, toast,
  setTimer(main, sub) { const t = $('cTimer'); if (main == null) return t.classList.add('hidden'); t.classList.remove('hidden'); t.innerHTML = `${main}${sub ? `<small>${sub}</small>` : ''}`; },
  setBoss(name, frac) { const b = $('bossBar'); if (name == null) return b.classList.add('hidden'); b.classList.remove('hidden'); setText('bossName', name); setStyle($('bossFill'), 'transform', `scaleX(${Math.max(0, frac)})`); },
  finish: win => endTrial(s, win),
});
function startTrial(s) {
  combat.clear(); sfx.ui();
  if (BOARD[s.game]) {
    boardActive = true;
    const box = openPanel(`<h2>${s.name}</h2><div id="bArea"></div><div class="actions"><button id="gu">Give up</button></div>`);
    let ended = false;
    const fin = win => { if (ended) return; ended = true; boardCleanup?.(); boardCleanup = null; boardActive = false; closePanel(); endTrial(s, win); };
    box.querySelector('#gu').onclick = () => fin(false);
    boardCleanup = BOARD[s.game](box.querySelector('#bArea'), fin);
    return;
  }
  const mod = ACTION[s.game]; if (!mod) return toast('This trial is still being carved…');
  const ctx = trialCtx(s);
  challenge = { s, inst: null, ended: false }; syncShrines(); // hides this shrine's beam during the fight
  challenge.inst = mod(ctx);
}
function endTrial(s, win) {
  if (challenge && challenge.s === s) { if (challenge.ended) return; challenge.ended = true; try { challenge.inst?.cleanup(); } catch (e) { console.error(e); } }
  challenge = null; player.arena = null; player.noAttack = false; player.floorY = null; player.speedMul = 1; player.collide = null; combat.onDecoy = null;
  $('cTimer').classList.add('hidden'); $('bossBar').classList.add('hidden'); combat.clear(); combat.hittables.length = 0; syncShrines();
  if (player.dead) return;
  if (!win) { sfx.bad(); toast('Trial failed\nReturn when you are ready'); player.teleport(s.x, s.z + 11); return; }
  const first = !S.seals.includes(s.id), reward = first ? 60 + S.seals.length * 12 : 15;
  if (first) S.seals.push(s.id);
  S.gold += reward; sfx.seal(); flash('#ffe9a0', 0.7); syncShrines();
  if (first) og.achievements?.unlock?.(`seal-${s.id}`)?.catch?.(() => {});
  const bonus = first && Math.random() < 0.6 ? Object.keys(CARDS)[Math.floor(Math.random() * 6)] : null;
  if (bonus) giveCard(bonus);
  toast(`${first ? '✦ Seal claimed: ' : 'Trial won: '}${s.name}\n+${reward} gold${bonus && S.hand.includes(bonus) ? ` · ${CARDS[bonus].name} card` : ''}`, 3.5);
  if (!player.floorY) player.teleport(s.x, s.z + 11);
  save();
  if (s.game === 'boss' && first) setTimeout(victory, 1500);
}
function victory() {
  S.won = true; save(); og.achievements?.unlock?.('island-master')?.catch?.(() => {});
  const m = Math.floor(S.playTime / 60);
  const box = openPanel(`<h2>✦ All Thirteen Seals ✦</h2><p>The Guardian kneels. The island's trials are yours, and your name is carved into the throne.</p>
    <p class="sub">Journey time: ${m} min · Gold carried: ${S.gold}</p><div class="actions"><button id="cx">Keep exploring</button></div>`);
  box.querySelector('#cx').onclick = closePanel;
}

// ---------- death ----------
function die() {
  player.dead = true; sfx.roar(); flash('#000', 0.9);
  const lost = Math.floor(S.gold * 0.3); S.gold -= lost;
  const s = challenge?.s; if (challenge) endTrial(s, false);
  toast(`You fell${lost ? `\nLost ${lost} gold` : ''}`, 3);
  setTimeout(() => {
    const towns = TOWNS.filter(t => S.visited.includes(t.id));
    let best = towns[0]; for (const t of towns) if (Math.hypot(t.x - player.pos.x, t.z - player.pos.z) < Math.hypot(best.x - player.pos.x, best.z - player.pos.z)) best = t;
    player.dead = false; player.hp = player.maxHp; player.invuln = 2; player.teleport(best.x, best.z + 8); combat.clear(); save();
  }, 1600);
}

// ---------- save ----------
const KEY = 'thirteen-seals:save';
function save() { try { S.pos = { x: player.pos.x, z: player.pos.z }; localStorage.setItem(KEY, JSON.stringify({ v: 1, ...S })); } catch { /* storage full or blocked: keep playing */ } }
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.v === 1) return d; } catch { } return null; }
function syncShrines() { SHRINES.forEach((s, k) => { world.state[k].cleared = S.seals.includes(s.id); world.state[k].known = (S.known.includes(s.id) || S.visited.includes(s.id)) && challenge?.s !== s; }); world.refreshShrines(); }

// ---------- pause ----------
let mode = 'title', paused = false;
function pauseMenu() {
  paused = true; lmb = false;
  const box = openPanel(`<h2>Paused</h2><p class="sub">Seals ${S.seals.length}/13 · Gold ${S.gold}</p>
    <p><kbd>Mouse</kbd> turn and aim · <kbd>WASD</kbd> move · <kbd>Hold LMB</kbd> charge and release to throw · <kbd>Space</kbd>/<kbd>RMB</kbd> dash · <kbd>E</kbd> interact · <kbd>1-6</kbd> cards · <kbd>M</kbd> mute</p>
    <p class="sub">A fully charged blade pierces every monster in its path. Move the mouse to turn the camera.</p>
    <label>Mouse sensitivity <input id="sens" type="range" min="0.3" max="2.5" step="0.1" value="${sens}"></label>
    <label>Graphics <select id="qual">${Object.entries(LEVELS).map(([k, l]) => `<option value="${k}" ${k === QUALITY ? 'selected' : ''}>${l.label}</option>`).join('')}</select></label>
    <p class="sub">Standard keeps 60 fps on ordinary laptops. High and Ultra add detailed models and sharper shadows; Max uses the original textured props and needs a strong GPU; changing reloads the island (progress is saved).</p>
    <div class="actions"><button id="rs">Resume</button></div>`, () => { paused = false; });
  box.querySelector('#rs').onclick = closePanel;
  box.querySelector('#qual').onchange = e => { save(); setQuality(e.target.value); };
  box.querySelector('#sens').oninput = e => { sens = +e.target.value; try { localStorage.setItem(SENS_KEY, String(sens)); } catch { } };
}
og.onPause?.(p => { if (p && mode === 'play' && !panelOpen()) pauseMenu(); });
og.audio?.onHostMute?.(m => setHostMute(m));

// ---------- spawner ----------
let spawnT = 0;
function spawner(dt) {
  if (challenge) return;
  spawnT -= dt; if (spawnT > 0) return; spawnT = 0.6;
  const p = player.pos;
  combat.each(e => { if (!e.arena && Math.hypot(e.x - p.x, e.z - p.z) > 85) e.alive = false; });
  if (combat.alive() >= 12 + S.seals.length) return;
  const a = Math.random() * Math.PI * 2, d = 34 + Math.random() * 14, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
  if (!isLand(x, z) || heightAt(x, z) < 1.5 || SITES.some(s => Math.hypot(s.x - x, s.z - z) < (s.kind === 'town' ? 38 : 24))) return;
  const tier = 1 + Math.hypot(x, z - 20) / 75 + S.seals.length * 0.12, r = Math.random();
  const kind = tier > 1.9 && r < 0.3 ? 'wisp' : tier > 1.5 && r < 0.55 ? 'horn' : 'slime';
  const n = kind === 'slime' ? 1 + Math.floor(Math.random() * 3) : 1;
  for (let i = 0; i < n; i++) combat.spawn(kind, x + i * 2, z + i, tier);
}
combat.onKill = e => { if (!challenge && Math.random() < 0.05 && giveCard(Object.keys(CARDS)[Math.floor(Math.random() * 6)])) toast('A card fluttered from the monster!', 1.6); };

// ---------- camera + loop ----------
const camPos = new THREE.Vector3(0, 30, 50), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
let shake = 0, zoom = 1, cine = null;
canvas.addEventListener('wheel', e => { zoom = Math.min(1.8, Math.max(0.5, zoom + Math.sign(e.deltaY) * 0.08)); }, { passive: true });
const clock = new THREE.Clock(); let t = 0, fpsAcc = 0, fpsN = 0, saveT = 0, mapT = 0;
const mm = $('minimap').getContext('2d');

// aim at what the crosshair (mouse captured) or the cursor (mouse free) points at, then nudge onto a nearby monster
function updateAim(p) {
  ray.setFromCamera(locked() ? centre : mouse, camera); aimPlane.constant = -(p.y + 1.2);
  const hit = ray.ray.intersectPlane(aimPlane, aim);
  if (hit && aim.distanceTo(p) < 70 && Math.hypot(aim.x - p.x, aim.z - p.z) > 1.5) aimDir.set(aim.x - p.x, aim.z - p.z).normalize();
  else { aimDir.set(ray.ray.direction.x, ray.ray.direction.z); if (aimDir.lengthSq() < 1e-6) aimDir.copy(fwd); aimDir.normalize(); }
  let best = 0.21, bx = 0, bz = 0; // ~12 degree cone
  combat.each(e => {
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz); if (d > 40 || d < 0.5 || e.decoy) return;
    const a = Math.acos(Math.min(1, (dx * aimDir.x + dz * aimDir.y) / d)); if (a < best) { best = a; bx = dx / d; bz = dz / d; }
  });
  for (const h of combat.hittables) if (h.alive) { const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz); if (d > 0.5 && d < 40) { const a = Math.acos(Math.min(1, (dx * aimDir.x + dz * aimDir.y) / d)); if (a < best) { best = a; bx = dx / d; bz = dz / d; } } }
  if (best < 0.21) aimDir.set(bx, bz);
}

function updatePlayer(dt) {
  const st = stats(), p = player.pos;
  player.invuln -= dt; player.shield -= dt; player.dashCd -= dt; player.fireCd -= dt;
  if (!locked()) camYaw += ((keys.has('q') ? 1 : 0) - (keys.has('e') && !nearby ? 1 : 0)) * dt * 2.2; // free cursor: Q/E turn the view
  fwd.set(-Math.sin(camYaw), -Math.cos(camYaw)); right.set(-fwd.y, fwd.x);
  const moving = readMove(), mx = move.x, mz = move.y;
  const sp = st.speed * player.speedMul * (player.charging ? 0.65 : 1);
  if (player.dashT > 0) { player.dashT -= dt; player.vel.x = player.dashDir.x * 32; player.vel.z = player.dashDir.y * 32; player.dashing = true; }
  else { player.dashing = false; player.vel.x += (mx * sp - player.vel.x) * Math.min(1, dt * 12); player.vel.z += (mz * sp - player.vel.z) * Math.min(1, dt * 12); }
  const ox = p.x, oz = p.z;
  p.x += player.vel.x * dt; p.z += player.vel.z * dt;
  if (player.floorY == null) { collide(p, 0.6); if (!isLand(p.x, p.z)) { p.x = ox; p.z = oz; } }
  if (player.arena) { const a = player.arena, dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz); if (d > a.r) { p.x = a.x + dx / d * a.r; p.z = a.z + dz / d * a.r; } }
  player.collide?.(p); // trials may add their own walls
  p.y = player.floorY ?? heightAt(p.x, p.z);

  // blades fly where the camera looks; the hero faces that way while throwing, otherwise where it runs
  updateAim(p); faceT -= dt;
  const want = player.charging || faceT > 0 ? Math.atan2(aimDir.x, aimDir.y) : moving ? Math.atan2(mx, mz) : null;
  if (want !== null) { let dr = want - player.facing; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); player.facing += dr * Math.min(1, dt * 14); }
  if (!player.noAttack && !player.dead) {
    if (lmb) { if (!player.charging) { player.charging = true; player.charge = 0; } player.charge = Math.min(1, player.charge + dt / st.chargeTime); if (player.charge >= 1 && Math.random() < 0.3) combat.burst(p.x, p.y + 1.4, p.z, 0x5ff6ff, 1, 3, 0.4, 0.3); }
    else if (player.charging) {
      player.charging = false;
      if (player.fireCd <= 0) {
        const dx = aimDir.x, dz = aimDir.y, l = 1, c = player.charge;
        combat.fire(p.x + dx / l, p.y + 1.2, p.z + dz / l, dx / l, dz / l, c, st.dmg * (1 + c * 2.2)); sfx.throw(c); player.fireCd = 0.28; /* slower taps so a charged throw out-damages spam */ shake = Math.max(shake, c * 0.15); faceT = 0.35;
      }
      player.charge = 0;
    }
  } else { player.charging = false; player.charge = 0; }
  hero.root.position.copy(p); hero.root.rotation.y = player.facing;
  hero.root.visible = !(player.invuln > 0 && Math.floor(t * 20) % 2) && !player.dead;
  animateHero(hero, t, Math.hypot(player.vel.x, player.vel.z), player.charging ? player.charge : 0, player.dashing);
  if (hero.rig) { // blend rest pose -> walk -> run by ground speed
    const sp2 = player.dashing ? 12 : Math.hypot(player.vel.x, player.vel.z), r = hero.rig;
    const wW = Math.min(1, sp2 / 2) * (1 - Math.min(1, Math.max(0, (sp2 - 5) / 3))), rW = Math.min(1, Math.max(0, (sp2 - 5) / 3));
    r.walk.setEffectiveWeight(wW); r.run.setEffectiveWeight(rW); r.idle.setEffectiveWeight(Math.max(0, 1 - wW - rW)); r.mixer.update(dt * (0.6 + sp2 / 10));
    hero.body.position.y = 0; hero.body.rotation.x = player.dashing ? 0.25 : 0;
    if (hero.auraK) hero.aura.scale.multiplyScalar(hero.auraK);
  }
}

function updateWorldState() {
  const p = player.pos; nearby = null; let zone = 'Wilds';
  for (const tw of TOWNS) {
    const d = Math.hypot(tw.x - p.x, tw.z - p.z);
    if (d < 30) { zone = tw.name; if (!S.visited.includes(tw.id)) { S.visited.push(tw.id); toast(`Discovered ${tw.name}`); save(); } }
    if (Math.hypot(tw.shop.x - p.x, tw.shop.z - p.z) < 4.5) nearby = { type: 'shop', town: tw };
  }
  for (const s of SHRINES) {
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d < 60 && !S.known.includes(s.id)) { S.known.push(s.id); syncShrines(); }
    if (d < 20) { zone = s.name; if (!S.visited.includes(s.id)) { S.visited.push(s.id); syncShrines(); save(); } }
    if (d < 7) nearby = { type: 'shrine', shrine: s };
  }
  setText('zone', zone);
  const pr = $('prompt');
  if (nearby && !challenge && !panelOpen()) { pr.classList.remove('hidden'); setText('prompt', nearby.type === 'shop' ? 'E · Browse the market' : `E · ${S.seals.includes(nearby.shrine.id) ? '✦ ' : ''}${nearby.shrine.name}`); }
  else pr.classList.add('hidden');
}

function drawMinimap() {
  const p = player.pos, sc = 256 / 480, r = 100;
  mm.save(); mm.clearRect(0, 0, 200, 200); mm.beginPath(); mm.arc(100, 100, 100, 0, 7); mm.clip();
  const zoomM = 2.2, cx = (p.x + 240) * sc, cz = (p.z + 240) * sc, half = r / zoomM;
  mm.drawImage(world.map, cx - half, cz - half, half * 2, half * 2, 0, 0, 200, 200);
  const tp = (x, z) => [100 + (x - p.x) * sc * zoomM, 100 + (z - p.z) * sc * zoomM];
  for (const tw of TOWNS) { const [x, y] = tp(tw.x, tw.z); mm.fillStyle = '#fff'; mm.fillRect(x - 4, y - 4, 8, 8); }
  SHRINES.forEach(s => {
    if (!S.known.includes(s.id) && !S.visited.includes(s.id)) return;
    let [x, y] = tp(s.x, s.z); const dx = x - 100, dy = y - 100, d = Math.hypot(dx, dy); if (d > 92) { x = 100 + dx / d * 92; y = 100 + dy / d * 92; }
    mm.fillStyle = S.seals.includes(s.id) ? '#ffcf5a' : '#' + s.color.toString(16).padStart(6, '0'); mm.beginPath(); mm.arc(x, y, 5, 0, 7); mm.fill(); mm.strokeStyle = '#000'; mm.stroke();
  });
  mm.fillStyle = '#ff5050'; combat.each(e => { const [x, y] = tp(e.x, e.z); mm.fillRect(x - 1.5, y - 1.5, 3, 3); });
  mm.translate(100, 100); mm.rotate(-player.facing + Math.PI); mm.fillStyle = '#5ff6ff'; mm.beginPath(); mm.moveTo(0, -8); mm.lineTo(5, 6); mm.lineTo(-5, 6); mm.fill();
  mm.restore();
}

function frame() {
  const dt = Math.min(0.05, clock.getDelta()); t += dt;
  const live = mode === 'play' && !paused && !panelOpen() && !player.dead;
  if (live) {
    S.playTime += dt;
    updatePlayer(dt); spawner(dt);
    challenge?.inst?.update(dt, t);
    combat.update(dt, t, player);
    updateWorldState();
    saveT += dt; if (saveT > 10) { saveT = 0; save(); }
  } else if (mode === 'play' && player.dead) combat.update(dt * 0.3, t, player);
  if (boardActive) return; // a board trial covers the screen: skip the 3D frame entirely
  world.update(t, camera.position); musicTick(!!challenge);

  // camera
  const p = player.pos;
  if (mode === 'title') { camPos.set(Math.sin(t * 0.05) * 120, 70, Math.cos(t * 0.05) * 120); camLook.set(0, 0, 0); }
  else if (cine) cine(camPos, camLook, t, dt); // dev-only scripted camera for trailers
  else { // orbit behind the hero, look a little ahead so the crosshair sits in front of them
    const d = 10 * zoom, cp = Math.cos(camPitch);
    camLook.set(p.x - Math.sin(camYaw) * 5, p.y + 2.6, p.z - Math.cos(camYaw) * 5);
    tmp.set(p.x + Math.sin(camYaw) * cp * d, p.y + 1.6 + Math.sin(camPitch) * d, p.z + Math.cos(camYaw) * cp * d);
    const floor = (player.floorY ?? heightAt(tmp.x, tmp.z)) + 1.2; if (tmp.y < floor) tmp.y = floor; // never dip under the ground
    camPos.lerp(tmp, 1 - Math.exp(-dt * 18));
  }
  camera.position.copy(camPos);
  if (shake > 0) { shake -= dt; camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
  camera.lookAt(camLook);
  world.sky.position.copy(camera.position);
  const focus = mode === 'title' ? camLook : p;
  sun.position.set(focus.x + 40, focus.y + 70, focus.z + 25); sun.target.position.copy(focus);

  renderer.render(scene, camera);

  // HUD
  if (mode === 'play') {
    setStyle($('hpFill'), 'transform', `scaleX(${Math.max(0, player.hp / player.maxHp)})`);
    setText('hpText', `${Math.max(0, Math.ceil(player.hp))} / ${player.maxHp}${player.shield > 0 ? ' 🛡' : ''}`);
    setStyle($('chargeFill'), 'transform', `scaleX(${player.charge.toFixed(2)})`);
    setText('gold', String(S.gold)); setText('seals', String(S.seals.length));
    mapT -= dt; if (mapT <= 0) { mapT = 0.15; drawMinimap(); }
  }
  fpsAcc += dt; fpsN++; if (fpsAcc > 1) { setText('fps', `${Math.round(fpsN / fpsAcc)} fps`); fpsAcc = 0; fpsN = 0; }
}

// ---------- boot ----------
function begin(fresh) {
  unlock(); startMusic();
  if (fresh) { try { localStorage.removeItem(KEY); } catch { } }
  else { const d = load(); if (d) Object.assign(S, d); }
  applyMaxHp(); player.hp = player.maxHp; syncShrines(); renderHand();
  const sp = fresh || !S.pos ? { x: 0, z: 34 } : S.pos; player.teleport(sp.x, sp.z);
  mode = 'play'; $('title').classList.add('hidden'); $('hud').classList.remove('hidden');
  camYaw = 0; camPitch = 0.42; camPos.set(player.pos.x, player.pos.y + 6, player.pos.z + 10); lock();
  if (fresh) setTimeout(() => toast('Thirteen shrines. Thirteen seals.\nFollow the light beams.', 4), 600);
}
$('btnNew').onclick = () => begin(true);
$('btnContinue').onclick = () => begin(false);
if (load()) $('btnContinue').classList.remove('hidden');

// warm every shader before the first visible frame so nothing compiles mid-play
combat.spawn('slime', 0, 40); combat.spawn('horn', 3, 40); combat.spawn('wisp', 6, 40); combat.spawn('target', 9, 40);
combat.fire(0, 2, 40, 1, 0, 1, 0); combat.shoot(0, 2, 40, 0, 0); combat.gold(0, 40, 2); combat.burst(0, 2, 40, 0xffffff, 4);
combat.update(0.016, 0, player);
renderer.compile(scene, camera);
combat.clear(); combat.update(0.016, 0, player);
renderer.setAnimationLoop(frame);
setText('loadNote', '');
started.then(() => og.ready());
setTimeout(() => loadGLB('golem').catch(() => {}), 3000); // warm the boss model off the critical path
// dev-only hook for tests and trial authors; stripped from production builds
if (import.meta.env.DEV) window.__game = { renderer, sun, THREE, scene, camera, player, combat, S, SHRINES, startTrial, endTrial, keys, begin, heightAt,
  setCine: f => { cine = f; }, cam: { get yaw() { return camYaw; }, set yaw(v) { camYaw = v; }, get pitch() { return camPitch; }, set pitch(v) { camPitch = v; } } };
