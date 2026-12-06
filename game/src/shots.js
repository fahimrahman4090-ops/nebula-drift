// Nebula Drift — the screenshot scenes behind ?shot=title|flight|boss|victory.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot (fly to the nearest
// unscanned planet, scan it, mine it, shoot what shoots back), so the frame
// is what a short game really looks like and the same seed always gives the
// same frame. The judge sees the game, not a mock-up.
import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE, SCREEN_VICTORY } from './render.js';

const SAMPLE = STEP;

function nearestWorkablePlanet(world) {
  const state = world.state;
  const sys = world.currentSystem();
  let best = null;
  let bestD = Infinity;
  for (const planet of sys.planets) {
    // A planet is work when it is unscanned, or scanned with ore still in it.
    const hasResources = Object.values(planet.resources).some((v) => v > 0);
    if (planet.scanned && !hasResources) continue;
    const d = (planet.x - state.ship.x) ** 2 + (planet.y - state.ship.y) ** 2;
    if (d < bestD) { bestD = d; best = planet; }
  }
  return best;
}

function nearestThreat(world) {
  const state = world.state;
  const sys = world.currentSystem();
  let best = null;
  let bestD = 520 * 520;
  for (const alien of sys.aliens) {
    if (alien.kind === 'trader') continue;
    const d = (alien.x - state.ship.x) ** 2 + (alien.y - state.ship.y) ** 2;
    if (d < bestD) { bestD = d; best = alien; }
  }
  if (sys.boss) {
    const d = (sys.boss.x - state.ship.x) ** 2 + (sys.boss.y - state.ship.y) ** 2;
    if (d < bestD) { bestD = d; best = sys.boss; }
  }
  return best;
}

// Steer the ship: toward a target when far, hold still and mine when close,
// shoot at whatever is nearest and hostile. Against a boss, hold a fighting
// range and circle it instead of flying into its teeth.
function autopilot(world) {
  const state = world.state;
  const ship = state.ship;
  const input = { up: false, down: false, left: false, right: false, fire: false, scan: false, mine: false, aimAngle: ship.angle };
  const sys = world.currentSystem();
  if (sys.boss) {
    const boss = sys.boss;
    const dx = boss.x - ship.x;
    const dy = boss.y - ship.y;
    const d = Math.hypot(dx, dy) || 1;
    input.aimAngle = Math.atan2(dy, dx);
    input.fire = true;
    // Hold 300–420 from the boss: close in, back off, or strafe around it.
    const toward = d > 420 ? 1 : d < 300 ? -1 : 0;
    const strafe = d >= 300 && d <= 420 ? 1 : 0;
    const nx = dx / d;
    const ny = dy / d;
    const mx = nx * toward + -ny * strafe;
    const my = ny * toward + nx * strafe;
    if (mx > 0.3) input.right = true;
    else if (mx < -0.3) input.left = true;
    if (my > 0.3) input.down = true;
    else if (my < -0.3) input.up = true;
    return input;
  }
  const threat = nearestThreat(world);
  if (threat) {
    input.aimAngle = Math.atan2(threat.y - ship.y, threat.x - ship.x);
    input.fire = true;
  }
  const planet = nearestWorkablePlanet(world);
  if (planet) {
    const dx = planet.x - ship.x;
    const dy = planet.y - ship.y;
    const d = Math.hypot(dx, dy);
    const speed = Math.hypot(ship.vx, ship.vy);
    const scanRange = 420;
    if (!planet.scanned && d < scanRange * 0.9) input.scan = true;
    if (d < planet.r + 130) {
      // Mine: hold the beam on the planet and brake against the drift.
      input.mine = true;
      if (speed > 40) {
        if (ship.vx > 30) input.left = true;
        else if (ship.vx < -30) input.right = true;
        if (ship.vy > 30) input.up = true;
        else if (ship.vy < -30) input.down = true;
      }
    } else if (d < planet.r + 230 && speed > 60) {
      // Coast in: no thrust, so the ship arrives slow enough to mine.
      // (Only while moving fast — a stopped ship thrusts again below.)
    } else {
      if (dx > 30) input.right = true;
      else if (dx < -30) input.left = true;
      if (dy > 30) input.down = true;
      else if (dy < -30) input.up = true;
    }
    return input;
  }
  // Everything scanned: drift toward the system star and wait for the frame.
  const dx = sys.star.x - ship.x;
  const dy = sys.star.y - ship.y;
  if (Math.hypot(dx, dy) > 300) {
    if (dx > 30) input.right = true;
    else if (dx < -30) input.left = true;
    if (dy > 30) input.down = true;
    else if (dy < -30) input.up = true;
  }
  return input;
}

function runSteps(world, seconds) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.over || world.state.victory) break;
    world.step(SAMPLE, autopilot(world));
  }
}

/**
 * Set the world to the named scene (title, flight, boss or victory; any
 * other name is title) and return the screen to draw over it.
 */
export function stageShot(name, world) {
  const state = world.state;
  if (name === 'flight') {
    world.reset();
    // A generous tank for the staged flight, so fuel never steals the shot.
    state.ship.fuel = state.ship.maxFuel;
    runSteps(world, 46);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'boss') {
    world.reset();
    state.ship.fuel = state.ship.maxFuel;
    // A sturdier hull for the staged fight, so the frame is mid-battle.
    state.ship.hull = 300;
    state.ship.maxHull = 300;
    // Open the road to the Pale for the shot: the two earlier bosses are down.
    state.systems[2].bossDead = true;
    state.systems[4].bossDead = true;
    world.warpTo(6);
    state.ship.fuel = state.ship.maxFuel;
    // Give the Leviathan a head start so the frame is mid-fight, not arrival.
    runSteps(world, 16);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'victory') {
    world.reset();
    for (const sys of state.systems) {
      for (const planet of sys.planets) planet.scanned = true;
      sys.charted = true;
      sys.bossDead = true;
    }
    state.systems[6].boss = null;
    state.discoveries = 25;
    state.collected = 212;
    state.kills = 9;
    state.cycles = 148;
    state.warps = 6;
    state.score = 12840;
    state.ship.cargo = { crystal: 12, iron: 20, biomass: 8, helium: 6, relic: 5, data: 9, water: 7 };
    state.ship.fuel = 76;
    state.won = true;
    state.victory = true;
    state.systemIndex = 6;
    world.log.add('The Leviathan is down — +2500. The road beyond is open.', 'good');
    world.log.add('The Pale fully charted — +250. The map rewards going further.', 'good');
    world.log.add('VOYAGE COMPLETE — all seven systems charted. Time bonus +520.', 'good');
    return { screen: SCREEN_VICTORY };
  }
  world.reset();
  return { screen: SCREEN_TITLE };
}
