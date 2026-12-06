// Nebula Drift — game configuration: the whole fiction in one place.
// Seven star systems, eight resources, twelve ship upgrades, six alien kinds,
// three bosses. Every number here is a design decision: fuel and time make a
// route a decision, discoveries change the next move, and the map rewards
// going further. Nothing in this file is copied from another game.
export const CANVAS = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const WORLD = { width: 2600, height: 1700 };

// A deep indigo night, teal nebulae, amber stars, coral worlds: one palette
// for the whole voyage, so every frame reads as the same place.
export const PALETTE = {
  space: '#070b1e',
  spaceEdge: '#0d1330',
  nebulaTeal: '#14e5c5',
  nebulaViolet: '#7a5cff',
  nebulaRose: '#ff5c8a',
  starAmber: '#ffc46b',
  starWhite: '#eaf2ff',
  hudPanel: 'rgba(10, 16, 38, 0.82)',
  hudBorder: 'rgba(120, 200, 255, 0.35)',
  hudText: '#dfe9ff',
  hudDim: '#8fa3c8',
  hudGold: '#ffd166',
  hudGood: '#4ade80',
  hudBad: '#ff6b6b',
};

export const DIFFICULTIES = {
  easy: { name: 'Drifter', fuelBurn: 0.7, alienHarm: 0.6, alienRate: 0.7, startFuel: 100, label: 'Easy — gentle space' },
  normal: { name: 'Voyager', fuelBurn: 1.0, alienHarm: 1.0, alienRate: 1.0, startFuel: 90, label: 'Normal — a real voyage' },
  hard: { name: 'Starless', fuelBurn: 1.35, alienHarm: 1.5, alienRate: 1.4, startFuel: 80, label: 'Hard — the dark bites back' },
};

// Eight resources. Fuel is life; the rest are cargo, trade goods and keys.
export const RESOURCES = {
  fuel: { name: 'Fuel', icon: '⛽', color: '#ffd166', desc: 'Burned by thrust and warp. No fuel, no voyage.' },
  iron: { name: 'Iron', icon: '⛏', color: '#b8c4d8', desc: 'Hull metal. Buys fuel and repairs at stations.' },
  crystal: { name: 'Crystal', icon: '◆', color: '#7ae7ff', desc: 'Focus crystals. The heart of every upgrade.' },
  biomass: { name: 'Biomass', icon: '❀', color: '#4ade80', desc: 'Living matter from green worlds. Traders pay well.' },
  water: { name: 'Water', icon: '◉', color: '#4aa8ff', desc: 'Ice and oceans. Life support and trade.' },
  helium: { name: 'Helium-3', icon: '✦', color: '#c084fc', desc: 'Rare fusion gas. Refined into fuel at stations.' },
  relic: { name: 'Relic', icon: '☄', color: '#ff9f43', desc: 'Ancient artefacts. Boss gates answer to relics.' },
  data: { name: 'Data', icon: '▤', color: '#f472b6', desc: 'Derelict logs and star charts. Knowledge is cargo.' },
};

// Seven systems, each a place with its own light. Warp lanes link them in a
// chain; the deep systems are locked behind their boss until you beat it.
export const SYSTEMS = [
  { id: 0, name: 'Solara Reach', sub: 'Home light', color: '#ffc46b', star: 'Solara', planets: 4, lockedBy: null, blurb: 'Amber dawn. Where the Starling first lifted.' },
  { id: 1, name: 'Verdant Expanse', sub: 'Green worlds', color: '#4ade80', star: 'Verdis', planets: 4, lockedBy: null, blurb: 'Living planets, thick with biomass.' },
  { id: 2, name: 'The Maw', sub: 'It hungers', color: '#ff6b6b', star: 'Gullet', planets: 3, lockedBy: null, blurb: 'A red wound in space. Something lives here.', boss: 0 },
  { id: 3, name: 'Crystal Veil', sub: 'Glass light', color: '#7ae7ff', star: 'Prism', planets: 4, lockedBy: 2, blurb: 'Worlds of crystal singing in the dark.' },
  { id: 4, name: 'Stormbreak', sub: 'Electric dark', color: '#a78bfa', star: 'Tempest', planets: 3, lockedBy: null, blurb: 'Lightning that never reaches ground.', boss: 1 },
  { id: 5, name: 'Ember Deep', sub: 'Old fire', color: '#ff9f43', star: 'Cinder', planets: 4, lockedBy: 4, blurb: 'Dying suns, rich with helium and relics.' },
  { id: 6, name: 'The Pale', sub: 'The last light', color: '#eaf2ff', star: 'Pale Star', planets: 3, lockedBy: null, blurb: 'White silence. The Leviathan waits.', boss: 2 },
];

// Twelve upgrades — the recipes of the voyage. Each is bought with cargo at
// a station; each changes how the ship flies, scans, fights or endures.
export const UPGRADES = [
  { id: 'engine2', name: 'Ion Engine Mk II', cost: { crystal: 4, iron: 6 }, desc: '+35% thrust, gentler fuel burn.', apply: { thrust: 1.35, burn: 0.9 } },
  { id: 'engine3', name: 'Ion Engine Mk III', cost: { crystal: 8, helium: 4 }, desc: '+30% thrust again, and warp costs less.', apply: { thrust: 1.3, warp: 0.75 }, needs: 'engine2' },
  { id: 'shield', name: 'Aegis Shield', cost: { crystal: 5, iron: 4 }, desc: 'Absorbs the first 30 damage of every hit.', apply: { shield: 30 } },
  { id: 'hull', name: 'Ablative Hull', cost: { iron: 10 }, desc: '+50 max hull.', apply: { hull: 50 } },
  { id: 'cargo1', name: 'Cargo Hold I', cost: { iron: 6, water: 4 }, desc: '+40 cargo space.', apply: { cargo: 40 } },
  { id: 'cargo2', name: 'Cargo Hold II', cost: { crystal: 6, iron: 8 }, desc: '+60 more cargo space.', apply: { cargo: 60 }, needs: 'cargo1' },
  { id: 'scanner1', name: 'Deep Scanner I', cost: { crystal: 3, data: 3 }, desc: 'Scan from twice as far, see one more thing.', apply: { scanRange: 2, scanBonus: 1 } },
  { id: 'scanner2', name: 'Deep Scanner II', cost: { crystal: 6, data: 6 }, desc: 'Scans reveal hidden anomalies.', apply: { scanRange: 1.5, reveal: true }, needs: 'scanner1' },
  { id: 'drill', name: 'Mining Drill', cost: { iron: 5, crystal: 3 }, desc: 'Asteroids and nodes yield double.', apply: { yield: 2 } },
  { id: 'sail', name: 'Solar Sail', cost: { crystal: 4, biomass: 4 }, desc: 'Near a star, fuel slowly comes back.', apply: { sail: true } },
  { id: 'coil', name: 'Warp Coil', cost: { helium: 6, crystal: 4 }, desc: 'Warp costs 30% less fuel.', apply: { warp: 0.7 } },
  { id: 'tractor', name: 'Tractor Beam', cost: { crystal: 5, data: 4 }, desc: 'Pickups drift to you from farther away.', apply: { tractor: 2.2 } },
];

// Six alien kinds drifting between the stars. Some trade, some hunt.
export const ALIENS = {
  mite: { name: 'Void Mite', color: '#ff8fa3', hp: 12, speed: 90, harm: 6, score: 25, desc: 'A biting mote. It drinks fuel.' },
  spore: { name: 'Spore Cloud', color: '#4ade80', hp: 20, speed: 55, harm: 4, score: 30, desc: 'Drifting spores. Beautiful, corrosive.' },
  serpent: { name: 'Crystal Serpent', color: '#7ae7ff', hp: 34, speed: 120, harm: 10, score: 60, desc: 'A living shard. Fast and sharp.' },
  wraith: { name: 'Storm Wraith', color: '#a78bfa', hp: 46, speed: 80, harm: 14, score: 90, desc: 'Lightning with a grudge.' },
  derelict: { name: 'Derelict Mind', color: '#f472b6', hp: 30, speed: 40, harm: 8, score: 70, desc: 'An old ship-mind, still asking questions.' },
  trader: { name: 'Star Trader', color: '#ffd166', hp: 999, speed: 45, harm: 0, score: 0, desc: 'A wandering merchant. Dock to trade.' },
};

// Three bosses, one per deep region. Each guards the road beyond it.
export const BOSSES = [
  { id: 0, name: 'The Maw', system: 2, color: '#ff6b6b', hp: 320, speed: 70, harm: 18, score: 1000, desc: 'A mouth the size of a moon. It hungers.' },
  { id: 1, name: 'Storm Sovereign', system: 4, color: '#a78bfa', hp: 460, speed: 95, harm: 22, score: 1500, desc: 'The storm, given a crown and a temper.' },
  { id: 2, name: 'Void Leviathan', system: 6, color: '#eaf2ff', hp: 650, speed: 80, harm: 26, score: 2500, desc: 'The last light, and the thing that ate the rest.' },
];

export const PLANET_NAMES = [
  'Thessaly', 'Kestrel', 'Amaranth', 'Vireo', 'Cassia', 'Ondine', 'Bracken', 'Sorrel',
  'Ilyria', 'Tarn', 'Mirelle', 'Kova', 'Aster', 'Lumen', 'Nerys', 'Orin', 'Pell',
  'Quill', 'Rook', 'Sable', 'Tove', 'Umbra', 'Vesper', 'Wren', 'Yara', 'Zephyr',
];
export const PLANET_PALETTES = [
  ['#e07856', '#8a3b2a'], ['#4ade80', '#14532d'], ['#7ae7ff', '#155e75'],
  ['#c084fc', '#581c87'], ['#ffd166', '#92400e'], ['#f472b6', '#831843'],
  ['#94a3b8', '#334155'], ['#2dd4bf', '#134e4a'], ['#fb923c', '#7c2d12'],
];
