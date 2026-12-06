// Nebula Drift — the simulation: no drawing, no browser in it. The ship,
// the seven systems, planets and sites, aliens and bosses, fuel and time,
// cargo and score. step() advances one fixed step and returns what happened
// as bit flags, so the caller can react without the world knowing about
// screens. A discovery changes the next move: scanning reveals what a
// planet holds, anomalies unlock the road on, and a boss guards the deep.
import {
  ALIENS, BOSSES, DIFFICULTIES, PLANET_NAMES, PLANET_PALETTES, RESOURCES,
  STEP, SYSTEMS, UPGRADES, WORLD,
} from './config.js';
import { pick, range, rangeInt, shuffle } from './random.js';
import { createLog } from './log.js';

export const EVENT_HIT = 1;
export const EVENT_COLLECT = 2;
export const EVENT_DISCOVER = 4;
export const EVENT_BOSS = 8;
export const EVENT_OVER = 16;
export const EVENT_VICTORY = 32;
export const EVENT_WARP = 64;
export const EVENT_SCAN = 128;

const THRUST = 260;
const MAX_SPEED = 340;
const DRAG = 0.4;
const SHIP_RADIUS = 14;
const BOLT_SPEED = 620;
const BOLT_DAMAGE = 12;
const SCAN_RANGE_BASE = 420;
const COLLECT_RANGE = 130;

function dist2(ax, ay, bx, by) {
  const dx = ax - bx; const dy = ay - by;
  return dx * dx + dy * dy;
}

function planetResources(random, systemId, paletteIndex) {
  const res = {};
  const pool = ['iron', 'crystal', 'biomass', 'water', 'helium', 'data'];
  const kinds = shuffle(random, pool).slice(0, 3);
  for (const kind of kinds) {
    let amount = rangeInt(random, 3, 9);
    if (kind === 'biomass' && paletteIndex === 1) amount += 4;
    if (kind === 'crystal' && systemId >= 3) amount += 3;
    if (kind === 'helium' && systemId >= 5) amount += 3;
    res[kind] = amount;
  }
  return res;
}

export function createWorld(random, difficultyId = 'normal') {
  const difficulty = DIFFICULTIES[difficultyId] ?? DIFFICULTIES.normal;
  const log = createLog();
  const state = {
    difficulty: difficultyId,
    systemIndex: 0,
    systems: [],
    ship: null,
    bolts: [],
    enemyBolts: [],
    pickups: [],
    particles: [],
    score: 0,
    cycles: 0,
    discoveries: 0,
    kills: 0,
    collected: 0,
    warps: 0,
    elapsed: 0,
    alienTimer: 12,
    boss: null,
    bossSpawned: false,
    over: false,
    victory: false,
    endless: false,
    docked: null,
    nearTrader: null,
    strandedTimer: 0,
    scanCooldown: 0,
    fireCooldown: 0,
    invulnerable: 0,
    won: false,
  };

  function makeShip() {
    return {
      x: WORLD.width / 2, y: WORLD.height / 2 + 260, vx: 0, vy: 0, angle: -Math.PI / 2,
      hull: 100, maxHull: 100, fuel: difficulty.startFuel, maxFuel: 100,
      cargo: {}, cargoMax: 60, upgrades: new Set(), shield: 0, thrusting: false,
    };
  }

  function buildSystems() {
    const names = shuffle(random, PLANET_NAMES);
    let nameIndex = 0;
    state.systems = SYSTEMS.map((def) => {
      const planets = [];
      for (let i = 0; i < def.planets; i += 1) {
        const paletteIndex = rangeInt(random, 0, PLANET_PALETTES.length - 1);
        const palette = PLANET_PALETTES[paletteIndex];
        planets.push({
          name: names[nameIndex++ % names.length],
          x: range(random, 260, WORLD.width - 260),
          y: range(random, 260, WORLD.height - 260),
          r: range(random, 42, 78),
          colors: palette,
          paletteIndex,
          ring: random() < 0.35,
          resources: planetResources(random, def.id, paletteIndex),
          scanned: false,
          mined: 0,
        });
      }
      const anomalies = [];
      for (let i = 0; i < 2; i += 1) {
        anomalies.push({
          x: range(random, 200, WORLD.width - 200),
          y: range(random, 200, WORLD.height - 200),
          found: false,
          kind: pick(random, ['relic', 'data', 'fuel', 'ambush']),
        });
      }
      const asteroids = [];
      for (let i = 0; i < 6; i += 1) {
        asteroids.push({
          x: range(random, 150, WORLD.width - 150),
          y: range(random, 150, WORLD.height - 150),
          r: range(random, 10, 20), vx: range(random, -12, 12), vy: range(random, -12, 12),
          hp: 2, active: true,
        });
      }
      return {
        def, planets, anomalies, asteroids,
        aliens: [], station: def.id === 0 || def.id === 1 || def.id === 3 || def.id === 5
          ? { x: WORLD.width / 2, y: 240, name: `${def.name} Station` } : null,
        star: { x: WORLD.width / 2, y: WORLD.height / 2, r: 90 },
        charted: false, discovered: def.id === 0,
        bossDead: false, boss: null,
      };
    });
  }

  function currentSystem() {
    return state.systems[state.systemIndex];
  }

  function cargoUsed() {
    const ship = state.ship;
    return Object.values(ship.cargo).reduce((sum, n) => sum + n, 0);
  }

  function upgradeMods() {
    const mods = { thrust: 1, burn: 1, warp: 1, scanRange: 1, yield: 1, cargo: 0, hull: 0, shield: 0, sail: false, tractor: 1, reveal: false, scanBonus: 0 };
    for (const id of state.ship.upgrades) {
      const up = UPGRADES.find((u) => u.id === id);
      if (!up) continue;
      for (const [key, value] of Object.entries(up.apply)) {
        if (key === 'thrust' || key === 'burn' || key === 'warp' || key === 'scanRange' || key === 'yield' || key === 'tractor') mods[key] *= value;
        else if (key === 'cargo' || key === 'hull' || key === 'shield' || key === 'scanBonus') mods[key] += value;
        else mods[key] = value;
      }
    }
    return mods;
  }

  function addScore(n) {
    state.score += n;
  }

  function addPickup(kind, amount, x, y) {
    state.pickups.push({ kind, amount, x, y, vx: range(random, -30, 30), vy: range(random, -30, 30), life: 25 });
  }

  function burst(x, y, color, count, speed = 120) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * Math.PI * 2;
      const s = range(random, speed * 0.3, speed);
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: range(random, 0.4, 0.9), max: 0.9, color, size: range(random, 1.5, 3.5) });
    }
  }

  function damageShip(amount, source) {
    if (state.invulnerable > 0 || state.over) return;
    const mods = upgradeMods();
    let left = amount;
    if (mods.shield > 0 && state.ship.shield > 0) {
      const absorbed = Math.min(state.ship.shield, left);
      state.ship.shield -= absorbed;
      left -= absorbed;
    }
    if (left > 0) state.ship.hull -= left;
    state.invulnerable = 1.0;
    burst(state.ship.x, state.ship.y, '#ff6b6b', 14, 160);
    log.add(`Hull hit by ${source} — ${Math.max(0, Math.round(state.ship.hull))} hull left.`, 'bad');
    if (state.ship.hull <= 0) {
      state.ship.hull = 0;
      state.over = true;
      burst(state.ship.x, state.ship.y, '#ffd166', 60, 260);
      log.add('The Starling is lost. The voyage ends here.', 'bad');
    }
  }

  function spawnAlien(kind) {
    const sys = currentSystem();
    const def = ALIENS[kind];
    const edge = Math.floor(random() * 4);
    const x = edge === 0 ? 120 : edge === 1 ? WORLD.width - 120 : range(random, 200, WORLD.width - 200);
    const y = edge === 2 ? 120 : edge === 3 ? WORLD.height - 120 : range(random, 200, WORLD.height - 200);
    sys.aliens.push({
      kind, name: def.name, color: def.color, hp: def.hp, maxHp: def.hp,
      x, y, vx: 0, vy: 0, speed: def.speed, harm: def.harm, score: def.score,
      wobble: random() * Math.PI * 2, touchTimer: 0,
    });
  }

  function spawnBoss() {
    const sys = currentSystem();
    const def = BOSSES.find((b) => b.system === state.systemIndex);
    if (!def || sys.bossDead) return;
    sys.boss = {
      def, name: def.name, color: def.color, hp: def.hp, maxHp: def.hp,
      x: WORLD.width / 2, y: 420, vx: 0, vy: 0, angle: 0, burstTimer: 3, chargeTimer: 7,
    };
    state.bossSpawned = true;
    log.add(`${def.name} rises — ${def.desc}`, 'bad');
  }

  function scan() {
    if (state.scanCooldown > 0) return 0;
    state.scanCooldown = 1.2;
    const ship = state.ship;
    const mods = upgradeMods();
    const rangePx = SCAN_RANGE_BASE * mods.scanRange;
    const sys = currentSystem();
    let best = null;
    let bestD = rangePx * rangePx;
    for (const planet of sys.planets) {
      if (planet.scanned) continue;
      const d = dist2(ship.x, ship.y, planet.x, planet.y);
      if (d < bestD) { bestD = d; best = { type: 'planet', target: planet }; }
    }
    for (const anomaly of sys.anomalies) {
      if (anomaly.found) continue;
      if (!mods.reveal && dist2(ship.x, ship.y, anomaly.x, anomaly.y) > (rangePx * 0.6) ** 2) continue;
      const d = dist2(ship.x, ship.y, anomaly.x, anomaly.y);
      if (d < bestD) { bestD = d; best = { type: 'anomaly', target: anomaly }; }
    }
    if (!best) {
      log.add('Scan: nothing new in range. Fly closer, or further out.', 'dim');
      return EVENT_SCAN;
    }
    if (best.type === 'planet') {
      const planet = best.target;
      planet.scanned = true;
      state.discoveries += 1;
      addScore(100);
      const holds = Object.entries(planet.resources).map(([k, v]) => `${v} ${RESOURCES[k].name}`).join(', ');
      log.add(`Discovered ${planet.name} — holds ${holds}.`, 'good');
      burst(planet.x, planet.y, '#7ae7ff', 18, 90);
      checkCharted();
      return EVENT_DISCOVER;
    }
    const anomaly = best.target;
    anomaly.found = true;
    state.discoveries += 1;
    addScore(100);
    if (anomaly.kind === 'relic') {
      addPickup('relic', 2, ship.x + 40, ship.y);
      log.add('Anomaly: an ancient relic cache! Relics open the deep gates.', 'good');
    } else if (anomaly.kind === 'data') {
      addPickup('data', 5, ship.x + 40, ship.y);
      log.add('Anomaly: a derelict data cache — star charts and old logs.', 'good');
    } else if (anomaly.kind === 'fuel') {
      state.ship.fuel = Math.min(state.ship.maxFuel, state.ship.fuel + 30);
      log.add('Anomaly: a frozen fuel depot. Tanks topped up +30.', 'good');
    } else {
      spawnAlien('mite');
      spawnAlien('mite');
      log.add('Anomaly: it was a nest! Void mites spill out.', 'bad');
    }
    return EVENT_DISCOVER;
  }

  function checkCharted() {
    const sys = currentSystem();
    if (sys.charted) return;
    if (sys.planets.every((p) => p.scanned)) {
      sys.charted = true;
      addScore(250);
      log.add(`${sys.def.name} fully charted — +250. The map rewards going further.`, 'good');
      checkVictory();
    }
  }

  function checkVictory() {
    if (state.won || state.endless) return;
    const allCharted = state.systems.every((s) => s.charted);
    const leviathanDead = state.systems[6].bossDead;
    if (allCharted && leviathanDead) {
      state.won = true;
      state.victory = true;
      const timeBonus = Math.max(0, Math.round((200 - state.cycles) * 10));
      addScore(timeBonus);
      log.add(`VOYAGE COMPLETE — all seven systems charted, the Leviathan down. Time bonus +${timeBonus}.`, 'good');
    }
  }

  function warpTo(targetId) {
    const target = state.systems[targetId];
    const def = target.def;
    if (def.lockedBy !== null && !state.systems[def.lockedBy].bossDead) {
      log.add(`${def.name} is sealed — defeat the boss of ${SYSTEMS[def.lockedBy].name} first.`, 'bad');
      return false;
    }
    const mods = upgradeMods();
    const cost = Math.round((6 + 3 * Math.abs(targetId - state.systemIndex)) * mods.warp);
    if (state.ship.fuel < cost) {
      log.add(`Warp needs ${cost} fuel — you have ${Math.floor(state.ship.fuel)}.`, 'bad');
      return false;
    }
    state.ship.fuel -= cost;
    state.systemIndex = targetId;
    state.cycles += 2;
    state.warps += 1;
    state.bossSpawned = false;
    state.ship.x = WORLD.width / 2;
    state.ship.y = WORLD.height - 320;
    state.ship.vx = 0;
    state.ship.vy = 0;
    target.discovered = true;
    if (target.def.boss !== undefined && !target.bossDead) spawnBoss();
    burst(state.ship.x, state.ship.y, '#7ae7ff', 30, 220);
    log.add(`Warped to ${def.name} — ${cost} fuel, +2 cycles. ${def.blurb}`, 'good');
    return true;
  }

  function mineNearby(dt, mining) {
    if (!mining) return;
    const ship = state.ship;
    const mods = upgradeMods();
    const sys = currentSystem();
    for (const planet of sys.planets) {
      if (!planet.scanned) continue;
      const d = Math.sqrt(dist2(ship.x, ship.y, planet.x, planet.y));
      if (d > planet.r + COLLECT_RANGE) continue;
      const remaining = Object.entries(planet.resources).filter(([, v]) => v > 0);
      if (remaining.length === 0) continue;
      planet.mined += dt;
      if (planet.mined >= 0.45) {
        planet.mined = 0;
        const [kind] = remaining[Math.floor(random() * remaining.length)];
        const amount = mods.yield;
        if (cargoUsed() + amount > ship.cargoMax + mods.cargo) {
          // Warn once per planet per 10 s — a full hold must not flood the log.
          if ((state.elapsed - (planet.fullLoggedAt ?? -999)) > 10) {
            log.add('Cargo hold is full — dock at a station or sell to a trader.', 'bad');
            planet.fullLoggedAt = state.elapsed;
          }
          return;
        }
        planet.resources[kind] -= amount;
        ship.cargo[kind] = (ship.cargo[kind] ?? 0) + amount;
        state.collected += amount;
        addScore(5 * amount);
        burst(planet.x, planet.y, RESOURCES[kind].color, 6, 70);
      }
      return;
    }
  }

  function updateAliens(dt) {
    const sys = currentSystem();
    const ship = state.ship;
    for (const alien of sys.aliens) {
      alien.wobble += dt * 2;
      const dx = ship.x - alien.x;
      const dy = ship.y - alien.y;
      const d = Math.hypot(dx, dy) || 1;
      let mx = 0; let my = 0;
      if (alien.kind === 'trader') {
        mx = Math.cos(alien.wobble * 0.3) * 20;
        my = Math.sin(alien.wobble * 0.3) * 20;
      } else if (alien.kind === 'spore') {
        mx = (dx / d) * alien.speed * 0.4 + Math.cos(alien.wobble) * 30;
        my = (dy / d) * alien.speed * 0.4 + Math.sin(alien.wobble) * 30;
      } else {
        mx = (dx / d) * alien.speed;
        my = (dy / d) * alien.speed;
      }
      alien.vx += (mx - alien.vx) * dt * 2;
      alien.vy += (my - alien.vy) * dt * 2;
      alien.x += alien.vx * dt;
      alien.y += alien.vy * dt;
      alien.x = Math.max(60, Math.min(WORLD.width - 60, alien.x));
      alien.y = Math.max(60, Math.min(WORLD.height - 60, alien.y));
      alien.touchTimer -= dt;
      if (alien.kind !== 'trader' && d < SHIP_RADIUS + 22 && alien.touchTimer <= 0) {
        alien.touchTimer = 1.2;
        damageShip(Math.round(alien.harm * difficulty.alienHarm), alien.name);
        if (alien.kind === 'mite') {
          state.ship.fuel = Math.max(0, state.ship.fuel - 4);
          log.add('A void mite drinks your fuel — 4 lost.', 'bad');
        }
      }
    }
    sys.aliens = sys.aliens.filter((a) => a.hp > 0);
    state.nearTrader = sys.aliens.find((a) => a.kind === 'trader' && Math.hypot(a.x - ship.x, a.y - ship.y) < 120) ?? null;
  }

  function updateBoss(dt) {
    const sys = currentSystem();
    const boss = sys.boss;
    if (!boss) return;
    const ship = state.ship;
    boss.angle += dt;
    const dx = ship.x - boss.x;
    const dy = ship.y - boss.y;
    const d = Math.hypot(dx, dy) || 1;
    boss.burstTimer -= dt;
    boss.chargeTimer -= dt;
    if (boss.chargeTimer <= 0) {
      boss.chargeTimer = 6;
      boss.vx = (dx / d) * boss.def.speed * 3.2;
      boss.vy = (dy / d) * boss.def.speed * 3.2;
    } else {
      boss.vx += ((dx / d) * boss.def.speed - boss.vx) * dt;
      boss.vy += ((dy / d) * boss.def.speed - boss.vy) * dt;
    }
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;
    boss.x = Math.max(140, Math.min(WORLD.width - 140, boss.x));
    boss.y = Math.max(140, Math.min(WORLD.height - 140, boss.y));
    if (boss.burstTimer <= 0) {
      boss.burstTimer = 2.6;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + boss.angle;
        state.enemyBolts.push({ x: boss.x, y: boss.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, life: 3.5, harm: Math.round(boss.def.harm * 0.7) });
      }
      log.add(`${boss.name} unleashes a burst of dark fire!`, 'bad');
    }
    if (d < SHIP_RADIUS + 70) damageShip(boss.def.harm, boss.name);
    if (boss.hp <= 0) {
      sys.boss = null;
      sys.bossDead = true;
      addScore(boss.def.score);
      state.kills += 1;
      burst(boss.x, boss.y, boss.color, 70, 300);
      addPickup('relic', 3, boss.x, boss.y);
      addPickup('crystal', 8, boss.x + 60, boss.y);
      log.add(`${boss.name} is destroyed — +${boss.def.score}. The road beyond is open.`, 'good');
      if (boss.def.id === 2) checkVictory();
    }
  }

  function fireBolt(angle) {
    if (state.fireCooldown > 0) return;
    state.fireCooldown = 0.28;
    const ship = state.ship;
    state.bolts.push({
      x: ship.x + Math.cos(angle) * 22, y: ship.y + Math.sin(angle) * 22,
      vx: Math.cos(angle) * BOLT_SPEED + ship.vx, vy: Math.sin(angle) * BOLT_SPEED + ship.vy,
      life: 1.4,
    });
  }

  function updateBolts(dt) {
    const sys = currentSystem();
    for (const bolt of state.bolts) {
      bolt.x += bolt.vx * dt;
      bolt.y += bolt.vy * dt;
      bolt.life -= dt;
      for (const rock of sys.asteroids) {
        if (!rock.active) continue;
        if (dist2(bolt.x, bolt.y, rock.x, rock.y) < (rock.r + 6) ** 2) {
          rock.hp -= 1;
          bolt.life = 0;
          burst(rock.x, rock.y, '#b8c4d8', 8, 90);
          if (rock.hp <= 0) {
            rock.active = false;
            addPickup('iron', rangeInt(random, 2, 5), rock.x, rock.y);
            if (random() < 0.3) addPickup('crystal', 2, rock.x + 20, rock.y);
            addScore(10);
          }
          break;
        }
      }
      for (const alien of sys.aliens) {
        if (alien.kind === 'trader') continue;
        if (dist2(bolt.x, bolt.y, alien.x, alien.y) < 26 ** 2) {
          alien.hp -= BOLT_DAMAGE;
          bolt.life = 0;
          burst(alien.x, alien.y, alien.color, 8, 100);
          if (alien.hp <= 0) {
            addScore(alien.score);
            state.kills += 1;
            addPickup(pick(random, ['iron', 'crystal', 'data']), rangeInt(random, 1, 3), alien.x, alien.y);
            log.add(`${alien.name} destroyed — +${alien.score}.`, 'good');
          }
          break;
        }
      }
      if (sys.boss && dist2(bolt.x, bolt.y, sys.boss.x, sys.boss.y) < 78 ** 2) {
        sys.boss.hp -= BOLT_DAMAGE;
        bolt.life = 0;
        burst(bolt.x, bolt.y, sys.boss.color, 6, 110);
      }
    }
    state.bolts = state.bolts.filter((b) => b.life > 0 && b.x > -50 && b.x < WORLD.width + 50 && b.y > -50 && b.y < WORLD.height + 50);
    for (const bolt of state.enemyBolts) {
      bolt.x += bolt.vx * dt;
      bolt.y += bolt.vy * dt;
      bolt.life -= dt;
      if (dist2(bolt.x, bolt.y, state.ship.x, state.ship.y) < (SHIP_RADIUS + 8) ** 2) {
        bolt.life = 0;
        damageShip(bolt.harm, 'dark fire');
      }
    }
    state.enemyBolts = state.enemyBolts.filter((b) => b.life > 0);
  }

  function updatePickups(dt) {
    const ship = state.ship;
    const mods = upgradeMods();
    const magnet = 90 * mods.tractor;
    for (const p of state.pickups) {
      p.life -= dt;
      const d = Math.hypot(ship.x - p.x, ship.y - p.y) || 1;
      if (d < magnet) {
        p.vx += ((ship.x - p.x) / d) * 420 * dt;
        p.vy += ((ship.y - p.y) / d) * 420 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (d < SHIP_RADIUS + 14) {
        p.life = 0;
        if (p.kind === 'fuel') {
          ship.fuel = Math.min(ship.maxFuel, ship.fuel + p.amount);
          log.add(`Picked up a fuel cache — +${p.amount} fuel.`, 'good');
        } else {
          if (cargoUsed() + p.amount <= ship.cargoMax + mods.cargo) {
            ship.cargo[p.kind] = (ship.cargo[p.kind] ?? 0) + p.amount;
            state.collected += p.amount;
            addScore(5 * p.amount);
            log.add(`Collected ${p.amount} ${RESOURCES[p.kind].name}.`, 'dim');
          }
        }
      }
    }
    state.pickups = state.pickups.filter((p) => p.life > 0);
  }

  function reset() {
    state.ship = makeShip();
    state.bolts = [];
    state.enemyBolts = [];
    state.pickups = [];
    state.particles = [];
    state.score = 0;
    state.cycles = 0;
    state.discoveries = 0;
    state.kills = 0;
    state.collected = 0;
    state.warps = 0;
    state.elapsed = 0;
    state.alienTimer = 12;
    state.systemIndex = 0;
    state.boss = null;
    state.bossSpawned = false;
    state.over = false;
    state.victory = false;
    state.endless = false;
    state.docked = null;
    state.won = false;
    state.scanCooldown = 0;
    state.fireCooldown = 0;
    state.invulnerable = 0;
    state.strandedTimer = 0;
    log.clear();
    buildSystems();
    log.add('The Starling lifts from Solara Reach. Seven systems. One sky.', 'good');
    log.add('WASD or arrows to thrust. Click to scan. E to mine and dock. C for the star chart.', 'dim');
  }

  function step(dt, input) {
    if (state.over || state.victory) return state.over ? EVENT_OVER : EVENT_VICTORY;
    let events = 0;
    const ship = state.ship;
    const mods = upgradeMods();
    state.elapsed += dt;
    state.cycles += dt / 10;
    state.scanCooldown = Math.max(0, state.scanCooldown - dt);
    state.fireCooldown = Math.max(0, state.fireCooldown - dt);
    state.invulnerable = Math.max(0, state.invulnerable - dt);

    // Thrust: visible push, real drift, fuel as the price of every move.
    const tx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const ty = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    ship.thrusting = (tx !== 0 || ty !== 0) && ship.fuel > 0;
    if (ship.thrusting) {
      const len = Math.hypot(tx, ty) || 1;
      const ax = (tx / len) * THRUST * mods.thrust;
      const ay = (ty / len) * THRUST * mods.thrust;
      ship.vx += ax * dt;
      ship.vy += ay * dt;
      ship.fuel -= 1.1 * difficulty.fuelBurn * mods.burn * dt;
      ship.angle = Math.atan2(ship.vy, ship.vx);
      if (random() < 0.6) {
        state.particles.push({
          x: ship.x - Math.cos(ship.angle) * 18, y: ship.y - Math.sin(ship.angle) * 18,
          vx: -Math.cos(ship.angle) * 120 + range(random, -20, 20),
          vy: -Math.sin(ship.angle) * 120 + range(random, -20, 20),
          life: 0.35, max: 0.35, color: '#ffc46b', size: 2.5,
        });
      }
    }
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED * mods.thrust) {
      ship.vx = (ship.vx / speed) * MAX_SPEED * mods.thrust;
      ship.vy = (ship.vy / speed) * MAX_SPEED * mods.thrust;
    }
    ship.vx *= (1 - DRAG * dt);
    ship.vy *= (1 - DRAG * dt);
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    ship.x = Math.max(40, Math.min(WORLD.width - 40, ship.x));
    ship.y = Math.max(40, Math.min(WORLD.height - 40, ship.y));

    // Solar sail drinks starlight back into the tanks.
    const sys = currentSystem();
    if (mods.sail && dist2(ship.x, ship.y, sys.star.x, sys.star.y) < 380 ** 2) {
      ship.fuel = Math.min(ship.maxFuel, ship.fuel + 0.6 * dt);
    }
    if (ship.fuel <= 0) {
      ship.fuel = 0;
      state.strandedTimer += dt;
      if (state.strandedTimer > 6 && !sys.station) {
        state.over = true;
        log.add('Out of fuel, far from any station. The Starling drifts dark.', 'bad');
        return EVENT_OVER;
      }
      if (state.strandedTimer > 6 && sys.station) {
        ship.fuel = 12;
        state.strandedTimer = 0;
        log.add('A station tug tows you in and lends you 12 fuel. Mind the gauge.', 'good');
      }
    } else {
      state.strandedTimer = 0;
    }

    if (input.fire) fireBolt(input.aimAngle ?? ship.angle);
    if (input.scan) events |= scan();
    mineNearby(dt, input.mine);

    // Docking: near a station, or near a trader.
    state.docked = null;
    if (sys.station && Math.hypot(ship.x - sys.station.x, ship.y - sys.station.y) < 130) state.docked = sys.station;

    // Aliens drift in on their own clock; deeper systems send worse things.
    state.alienTimer -= dt;
    if (state.alienTimer <= 0) {
      state.alienTimer = range(random, 9, 16) / difficulty.alienRate;
      const depth = state.systemIndex;
      const table = depth < 2
        ? ['mite', 'mite', 'spore', 'trader']
        : depth < 4
          ? ['mite', 'spore', 'serpent', 'derelict', 'trader']
          : ['serpent', 'wraith', 'derelict', 'spore', 'trader'];
      if (sys.aliens.length < (state.systemIndex < 2 ? 3 : 4)) spawnAlien(pick(random, table));
    }
    updateAliens(dt);
    updateBoss(dt);
    updateBolts(dt);
    updatePickups(dt);

    for (const rock of sys.asteroids) {
      if (!rock.active) continue;
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      if (rock.x < 80 || rock.x > WORLD.width - 80) rock.vx *= -1;
      if (rock.y < 80 || rock.y > WORLD.height - 80) rock.vy *= -1;
    }
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);

    if (state.over) events |= EVENT_OVER;
    if (state.victory) events |= EVENT_VICTORY;
    return events;
  }

  buildSystems();
  state.ship = makeShip();
  log.add('The Starling lifts from Solara Reach. Seven systems. One sky.', 'good');
  log.add('WASD or arrows to thrust. Click to scan. E to mine and dock. C for the star chart.', 'dim');

  return {
    state, log, reset, step, warpTo, scan, currentSystem, cargoUsed, upgradeMods,
    buyUpgrade(id) {
      const up = UPGRADES.find((u) => u.id === id);
      if (!up || state.ship.upgrades.has(id)) return false;
      if (up.needs && !state.ship.upgrades.has(up.needs)) return false;
      for (const [kind, cost] of Object.entries(up.cost)) {
        if ((state.ship.cargo[kind] ?? 0) < cost) return false;
      }
      for (const [kind, cost] of Object.entries(up.cost)) state.ship.cargo[kind] -= cost;
      state.ship.upgrades.add(id);
      if (up.apply.hull) {
        state.ship.maxHull += up.apply.hull;
        state.ship.hull += up.apply.hull;
      }
      if (up.apply.shield) state.ship.shield = up.apply.shield;
      addScore(150);
      log.add(`Installed ${up.name} — +150. ${up.desc}`, 'good');
      return true;
    },
    refuel() {
      const ship = state.ship;
      const need = Math.ceil(ship.maxFuel - ship.fuel);
      if (need <= 0) return false;
      const ironNeeded = Math.ceil(need / 2.5);
      if ((ship.cargo.iron ?? 0) < ironNeeded) return false;
      ship.cargo.iron -= ironNeeded;
      ship.fuel = ship.maxFuel;
      log.add(`Refuelled to full for ${ironNeeded} iron.`, 'good');
      return true;
    },
    repair() {
      const ship = state.ship;
      const need = Math.ceil(ship.maxHull - ship.hull);
      if (need <= 0) return false;
      const ironNeeded = Math.ceil(need / 5);
      if ((ship.cargo.iron ?? 0) < ironNeeded) return false;
      ship.cargo.iron -= ironNeeded;
      ship.hull = ship.maxHull;
      log.add(`Hull repaired to full for ${ironNeeded} iron.`, 'good');
      return true;
    },
    refineHelium() {
      const ship = state.ship;
      const have = ship.cargo.helium ?? 0;
      if (have <= 0) return false;
      const space = ship.maxFuel - ship.fuel;
      const use = Math.min(have, Math.floor(space / 4));
      if (use <= 0) return false;
      ship.cargo.helium -= use;
      ship.fuel += use * 4;
      log.add(`Refined ${use} Helium-3 into ${use * 4} fuel.`, 'good');
      return true;
    },
    sellCargo(kind, amount) {
      const ship = state.ship;
      const have = ship.cargo[kind] ?? 0;
      const sell = Math.min(have, amount);
      if (sell <= 0) return 0;
      ship.cargo[kind] -= sell;
      const fuel = sell * 3;
      ship.fuel = Math.min(ship.maxFuel, ship.fuel + fuel);
      addScore(sell * 2);
      log.add(`Sold ${sell} ${RESOURCES[kind].name} for ${fuel} fuel.`, 'good');
      return sell;
    },
  };
}
