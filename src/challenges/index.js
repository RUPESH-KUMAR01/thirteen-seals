// 3D trials. Each module's default export is create(ctx) -> { update(dt, t), cleanup() }.
// See src/challenges/CONTRACT.md.
import arena from './arena.js';
import gallery from './gallery.js';
import maze from './maze.js';
import dodge from './dodge.js';
import race from './race.js';
import boss from './boss.js';
export const ACTION = { arena, gallery, maze, dodge, race, boss };
