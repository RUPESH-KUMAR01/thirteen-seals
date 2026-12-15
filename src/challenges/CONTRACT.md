# 3D trial contract

Each 3D trial is one file, `src/challenges/<name>.js`, whose default export is:

```js
export default function create(ctx) {
  // build meshes, set constraints, spawn enemies...
  return {
    update(dt, t) { /* called every live frame, before combat.update; dt <= 0.05 s */ },
    cleanup() { /* remove EVERY mesh you added to ctx.scene, dispose geometries/materials, clear player hooks */ },
  };
}
```

`main.js` calls `create` when the player starts the trial at the shrine, calls `update` every unpaused frame,
and calls `cleanup` exactly once when the trial ends (win, loss, death or give-up). After cleanup, main resets
`player.arena`, `player.noAttack`, `player.floorY`, `player.speedMul`, hides the timer and boss bar, clears all enemies
and shots and empties `combat.hittables`. Call `ctx.finish(true|false)` once to end the trial; never call it again.

## ctx

| field | what |
| --- | --- |
| `THREE` | three.js namespace (r187). Do not import three yourself, use this. |
| `scene`, `camera` | the live scene and camera. Do not move the camera (main follows the player). |
| `shrine` | `{ id, name, x, y, z, color, blurb }`: trial centre; flat stone plaza radius ~9 m, flat ground to ~17 m. |
| `player` | see below |
| `combat` | see below |
| `heightAt(x, z)`, `isLand(x, z)` | terrain height and land test |
| `sfx` | `sfx.good() bad() hit() kill() boom() roar() warp() ui() tick() card() hurt()` |
| `toast(msg, secs)` | big centred message (`\n` for a second line) |
| `setTimer(main, sub)` | top-centre timer text; `setTimer(null)` hides it |
| `setBoss(name, frac)` | boss health bar, `frac` 0..1; `setBoss(null)` hides it |
| `finish(win)` | end the trial |

## player

- `pos` (THREE.Vector3, y = ground), `vel`, `facing`, `hp`, `maxHp`, `dashing` (bool, invulnerable while true)
- `hurt(dmg, fromX, fromZ) -> bool` (false while invulnerable/shielded/dashing). Death is handled by main: it calls `cleanup` and fails the trial.
- `heal(n)`, `teleport(x, z, y?)`
- `arena = { x, z, r }`: keeps the player inside a circle. `noAttack = true` disables blades.
- `floorY = number`: overrides terrain height and disables terrain/water collision (use for a floating platform).
- `speedMul`: movement multiplier.
- `collide = (pos) => { ... }`: optional hook, called every frame after movement; push `pos.x/pos.z` out of your own walls. Set it back to `null` in cleanup.

## combat

- `spawn(kind, x, z, tier = 1, opts)` with kind `'slime' | 'horn' | 'wisp' | 'target'`; opts `{ arena: {x,z,r}, aggro, life (s), decoy (bool, red), scale, tint }`. Returns the enemy object or null when the pool (48 per kind) is full. Enemy fields: `alive, x, y, z, hp, maxHp, kind`.
- `shoot(x, y, z, vx, vz, dmg = 9, life = 4)`: an enemy orb (pool of 360) that hurts the player on contact.
- `burst(x, y, z, color, n, speed, size, life)`: particles.
- `bomb(x, z, r, dmg)`, `clear(filter)`, `each(fn)`, `alive(kind?)`, `damage(enemy, dmg)`.
- `hittables`: push `{ x, y, z, r, alive: true, hit(dmg) }` for custom targets blades can hit (boss). main empties it after cleanup.
- `onKill` is owned by main. To count your own kills, poll `alive()` or wrap: `const prev = combat.onKill; combat.onKill = e => { prev?.(e); mine(e); }` and restore `prev` in cleanup. `combat.onDecoy = e => {}` is called when a blade hits a decoy; reset it to null in cleanup.

## Performance rules (judged on an ordinary laptop)

- No per-frame allocations in `update` (reuse vectors/matrices). No new materials or geometries after `create`.
- Repeated objects go in one `InstancedMesh`. Aim for at most ~10 extra draw calls per trial.
- No new lights. Use `MeshBasicMaterial` with additive blending for glows, or the toon look via `MeshLambertMaterial`/`MeshToonMaterial`.
- Remove and dispose everything in `cleanup`.

## Testing

`npm run dev` (port 5173). In dev, `window.__game` exposes `{ THREE, scene, camera, player, combat, S, SHRINES, startTrial, endTrial, keys, begin }`.
Example: `__game.begin(true); __game.startTrial(__game.SHRINES.find(s => s.game === 'arena'))`.
