# Thirteen Seals

An island of thirteen trials. Win every seal. Leave as a legend.

[![Thirteen Seals gameplay](docs/gameplay.gif)](docs/gameplay.mp4)

▶ **[Watch the trailer (47 s, 1080p MP4)](docs/gameplay.mp4)**, captured in-game at the Max graphics level on a laptop RTX 3050.

A 3D action-adventure for the browser, made for OpenGame Game Jam #1. Explore one island, fight its monsters with thrown aura blades, buy cards in three market towns, and win the seal at each of thirteen shrines. Twelve seals open the way to the Guardian.

## The thirteen trials

| Shrine | Trial |
|---|---|
| The King's Board | A full game of chess against the Board Keeper, which looks three moves ahead. Checkmate wins. |
| Duelist's Gate | Rock, paper, blade. First to three. Watch the Duelist's hands. |
| Hall of Echoes | Match all eight pairs of sigils in 60 seconds. |
| Blood Ring | Survive 60 seconds of monster waves inside the ring. |
| Hunter's Range | Shatter 15 aura targets in 40 seconds. Red decoys cost you three. |
| Labyrinth Gate | Escape a shifting sky labyrinth in 90 seconds. |
| Gambler's Den | Beat the dealer at 21 three times before you lose three hands. |
| Drum Shrine | Strike the drums in time (D F J K). Hit 75% of the beats. |
| Shattered Mural | Slide the shards back into order. |
| Storm Altar | Survive 40 seconds of the storm without striking back. Dash through the gaps. |
| Wind Track | Race the Wind Spirit through every gate. |
| Field of Whispers | Uncover every safe tile. Ten traps hide in the field. |
| Guardian's Throne | The final fight. Only a holder of twelve seals may enter. |

## Cards

Bought at the markets in Haven, Saltmere Port and Highrest. Hold up to six.

**Warp** travels to any place you have visited · **Bomb** blasts every monster within 14 m · **Shield** blocks all damage for 6 s · **Magnet** pulls in gold within 40 m · **Reveal** marks every shrine on the map · **Mend** restores 60 health.

## Controls

| Input | Action |
|---|---|
| Mouse | Turn the camera and aim (click once to capture the mouse) |
| W A S D | Move |
| Hold left mouse, release | Charge and throw an aura blade (a full charge pierces every monster in its path) |
| Space / right mouse | Dash |
| E | Interact with shrines and markets |
| 1–6 | Play a card |
| Esc | Pause (mouse sensitivity is there) |
| M | Mute |

Progress saves in the browser automatically.

## Graphics levels

Pick one in the pause menu (Esc → Graphics). On a first visit the game chooses Max on a dedicated NVIDIA or Radeon GPU, and Standard otherwise.

| Level | Props | Shadows | Intel UHD iGPU, 1080p | RTX 3050 laptop, 1080p |
|---|---|---|---|---|
| Standard | colour-baked models near you, simple stand-ins far away | 2048 | 60 fps | 60 fps |
| High | detailed models near you, standard ones far away | 3072 | ~37 fps | |
| Ultra | detailed models everywhere | 4096 | ~33 fps | |
| Max | the original textured Meshy props near you, detailed ones far away | 4096 | 8–20 fps | 60 fps |

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
```

## How it's built

- **Three.js** and **Vite**, no other runtime dependencies besides the OpenGame SDK.
- **Made to run on an ordinary laptop:** on an Intel UHD (Alder Lake) iGPU at 1080p it holds 60 fps, with the slowest 1% of frames at 56 fps. Repeated scenery is instanced in 64 m chunks, and detailed models swap to cheap stand-ins beyond 95 m. One sun shadow follows the player, and the pixel count has a fixed budget. The pillar flames are one instanced mesh animated in a shader, with no lights.
- **Models** were generated with Meshy AI by the creator. To keep them small, each model's texture colours were copied onto its vertices, so they could be reduced to 0.5–5k triangles (most props are under 100 KB).
- **Chess** runs on its own engine (move generation verified with perft), with a 3-ply alpha-beta search in a Web Worker so the game never stalls.
- Code written with Claude (Claude Code).
