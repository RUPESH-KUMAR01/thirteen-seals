// Static game data: places, cards, upgrades.
export const TOWNS = [
  { id: 'haven', name: 'Haven', x: 0, z: 20 },
  { id: 'saltmere', name: 'Saltmere Port', x: 165, z: 40 },
  { id: 'highrest', name: 'Highrest', x: -60, z: -150 },
];

// game: which challenge module runs it. color: crystal/beam colour.
export const SHRINES = [
  { id: 'chess', name: "The King's Board", game: 'chess', x: -45, z: 60, color: 0xf4e3c1, blurb: 'A full game of chess against the Board Keeper. You play white. Checkmate wins the seal; a draw does not.' },
  { id: 'rps', name: "Duelist's Gate", game: 'rps', x: 48, z: 72, color: 0xff7a59, blurb: 'Rock, paper, blade. First to three wins. Watch the Duelist: their hands betray them.' },
  { id: 'memory', name: 'Hall of Echoes', game: 'memory', x: 75, z: -8, color: 0x7ad7ff, blurb: 'Match all eight pairs of sigils before the echo fades (60 s).' },
  { id: 'arena', name: 'Blood Ring', game: 'arena', x: -92, z: 12, color: 0xff3d5a, blurb: 'Survive 60 seconds of monster waves inside the ring.' },
  { id: 'gallery', name: "Hunter's Range", game: 'gallery', x: 108, z: 98, color: 0x9bff6a, blurb: 'Shatter 15 aura targets in 40 seconds. Red decoys cost you three.' },
  { id: 'maze', name: 'Labyrinth Gate', game: 'maze', x: -150, z: 72, color: 0x5cffc8, blurb: 'Escape the shifting labyrinth in 90 seconds.' },
  { id: 'blackjack', name: "Gambler's Den", game: 'blackjack', x: 188, z: -30, color: 0xffcf5a, blurb: 'Beat the dealer at 21 three times before you lose three hands.' },
  { id: 'rhythm', name: 'Drum Shrine', game: 'rhythm', x: 122, z: -92, color: 0xff5cc8, blurb: 'Strike the drums in time (D F J K). Hit 75% of the beats.' },
  { id: 'slide', name: 'Shattered Mural', game: 'slide', x: -18, z: -72, color: 0xffa35c, blurb: 'Slide the shards back into order: 1 to 8.' },
  { id: 'dodge', name: 'Storm Altar', game: 'dodge', x: 42, z: -158, color: 0x9a7bff, blurb: 'Survive 40 seconds of the storm. You cannot strike back. Dash through the gaps.' },
  { id: 'race', name: 'Wind Track', game: 'race', x: -168, z: -48, color: 0x6affef, blurb: 'Race the Wind Spirit through every gate. Arrive first.' },
  { id: 'mines', name: 'Field of Whispers', game: 'mines', x: -110, z: -108, color: 0xb8ff5c, blurb: 'Uncover every safe tile. Ten traps hide in the field. Right-click to mark.' },
  { id: 'boss', name: "Guardian's Throne", game: 'boss', x: 8, z: -196, color: 0xffffff, blurb: 'The Guardian of the island awaits. Only a holder of twelve seals may enter.' },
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
