// Static game data: places, cards, upgrades.
export const TOWNS = [
  { id: 'haven', name: 'Haven', x: 0, z: 20 },
  { id: 'saltmere', name: 'Saltmere Port', x: 165, z: 40 },
  { id: 'highrest', name: 'Highrest', x: -60, z: -150 },
];

// game: which challenge module runs it. color: crystal/beam colour.
export const SHRINES = [
  { id: 'chess', lore: "Carved into a single slab of moonstone, this board was the island's first trial. The Board Keeper, a patient spirit of polished jade, has waited centuries for a challenger worth remembering. It never rushes and it never forgets a mistake.", name: "The King's Board", game: 'chess', x: -45, z: 60, color: 0xf4e3c1, blurb: 'A full game of chess against the Board Keeper. You play white. Checkmate wins the seal; a draw does not.' },
  { id: 'rps', lore: 'Two stone hands rise from the earth here, frozen mid-throw. The Duelist who guards them is a quick, laughing ghost who swears they cheat no one, yet their hands always seem to whisper the answer a heartbeat too soon.', name: "Duelist's Gate", game: 'rps', x: 48, z: 72, color: 0xff7a59, blurb: 'Rock, paper, blade. First to three wins. Watch the Duelist: their hands betray them.' },
  { id: 'memory', lore: 'Every sound ever made on the island echoes inside these hollow walls. The sigils on the floor flicker in and out of sight, and the hall rewards only those who can hold the past in their mind before it fades.', name: 'Hall of Echoes', game: 'memory', x: 75, z: -8, color: 0x7ad7ff, blurb: 'Match all eight pairs of sigils before the echo fades (60 s).' },
  { id: 'arena', lore: "The rune circle drinks the strength of anyone who steps inside, and the island's monsters can smell it. Generations of hunters have tested their nerve here. The scorch marks on the stones are their signatures.", name: 'Blood Ring', game: 'arena', x: -92, z: 12, color: 0xff3d5a, blurb: 'Survive 60 seconds of monster waves inside the ring.' },
  { id: 'gallery', lore: 'Archers once trained here by shooting at sparks of living aura. The posts still hum, and the targets still dance, but someone long ago planted red decoys among them to punish the careless.', name: "Hunter's Range", game: 'gallery', x: 108, z: 98, color: 0x9bff6a, blurb: 'Shatter 15 aura targets in 40 seconds. Red decoys cost you three.' },
  { id: 'maze', lore: 'High above the shrine floats a labyrinth that rearranges itself whenever it is disturbed. Three golden sigils keep its gate sealed. Wardens drift its corridors, forgetting why they were made, remembering only to guard.', name: 'Labyrinth Gate', game: 'maze', x: -150, z: 72, color: 0x5cffc8, blurb: 'Escape the shifting labyrinth in 90 seconds.' },
  { id: 'blackjack', lore: "A lantern-lit den built from shipwreck timber, run by a dealer who arrived on the tide and never left. The cards are honest. The dealer's smile is not. Luck alone will not carry you; knowing when to stop will.", name: "Gambler's Den", game: 'blackjack', x: 188, z: -30, color: 0xffcf5a, blurb: 'Beat the dealer at 21 three times before you lose three hands.' },
  { id: 'rhythm', lore: "Four great drums sit in a ring of carved posts. When the wind blows from the sea, they beat on their own. Match the island's heartbeat and the shrine will open; fall out of step and it goes silent.", name: 'Drum Shrine', game: 'rhythm', x: 122, z: -92, color: 0xff5cc8, blurb: 'Strike the drums in time (D F J K). Hit 75% of the beats.' },
  { id: 'slide', lore: "A mural of the island's founding once covered this wall, until an earthquake shattered it into sliding tiles of painted stone. Restore the picture and the founders' blessing returns.", name: 'Shattered Mural', game: 'slide', x: -18, z: -72, color: 0xffa35c, blurb: 'Slide the shards back into order: 1 to 8.' },
  { id: 'dodge', lore: 'A storm was trapped inside a crystal here, and it has never forgiven anyone for it. It cannot be struck or reasoned with. All it wants is for you to stand still. Do not.', name: 'Storm Altar', game: 'dodge', x: 42, z: -158, color: 0x9a7bff, blurb: 'Survive 40 seconds of the storm. You cannot strike back. Dash through the gaps.' },
  { id: 'race', lore: 'The fastest thing on the island is the Wind Spirit, and it will gladly prove it. Its track winds through the western cliffs, marked by rings of living air. No one has ever beaten it by running. Some have beaten it by dashing.', name: 'Wind Track', game: 'race', x: -168, z: -48, color: 0x6affef, blurb: 'Race the Wind Spirit through every gate. Arrive first.' },
  { id: 'mines', lore: 'Hidden traps from an old war still sleep beneath the grass of this quiet field. The whispers you hear are the numbers they murmur to each other. Listen carefully and step only where the whispers allow.', name: 'Field of Whispers', game: 'mines', x: -110, z: -108, color: 0xb8ff5c, blurb: 'Uncover every safe tile. Ten traps hide in the field. Right-click to mark.' },
  { id: 'boss', lore: "At the island's northern edge, the Guardian sleeps on a throne of mossy stone. It was carved to judge every seeker who claims the twelve seals. Wake it only when you are ready, because it does not hold back.", name: "Guardian's Throne", game: 'boss', x: 8, z: -196, color: 0xffffff, blurb: 'The Guardian of the island awaits. Only a holder of twelve seals may enter.' },
];

export const CARDS = {
  warp:   { icon: '🌀', name: 'Warp', price: 40, desc: 'Travel instantly to any place you have visited.' },
  bomb:   { icon: '💥', name: 'Bomb', price: 30, desc: 'Blast every monster within 14 m.' },
  shield: { icon: '🛡', name: 'Shield', price: 25, desc: 'Take no damage for 6 seconds.' },
  magnet: { icon: '🧲', name: 'Magnet', price: 15, desc: 'Pull in all gold within 40 m.' },
  reveal: { icon: '👁', name: 'Reveal', price: 35, desc: 'Mark every shrine on your map.' },
  heal:   { icon: '✚', name: 'Mend', price: 20, desc: 'Restore 60 health.' },
};
export const HAND_SIZE = 6;

export const UPGRADES = {
  power:  { icon: '⚔', name: 'Aura Power', desc: '+25% blade damage.', base: 60, step: 45, max: 5 },
  focus:  { icon: '◎', name: 'Focus', desc: 'Charge blades 15% faster.', base: 50, step: 40, max: 4 },
  vigor:  { icon: '♥', name: 'Vitality', desc: '+25 max health.', base: 50, step: 40, max: 4 },
  swift:  { icon: '➶', name: 'Swiftness', desc: '+8% move speed, shorter dash cooldown.', base: 45, step: 35, max: 3 },
};
export const upgradePrice = (k, lvl) => UPGRADES[k].base + UPGRADES[k].step * lvl;
