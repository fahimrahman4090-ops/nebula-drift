// Nebula Drift — boot and the one loop: input is read every frame, the world
// advances in fixed 1/60 s steps, the renderer paints what is there, and the
// panels beside the canvas tell the story in numbers. The game moves between
// six screens: title, star chart, flight, paused, victory and game over.
//
// ?seed=N fixes the sky. ?shot=title|flight|boss|victory (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { DIFFICULTIES, RESOURCES, STEP, SYSTEMS, UPGRADES } from './config.js';
import { mulberry32 } from './random.js';
import { createWorld, EVENT_OVER, EVENT_VICTORY } from './world.js';
import { ACTION_CHART, ACTION_CONFIRM, ACTION_PAUSE, ACTION_SCAN, ACTION_SHOP, createInput } from './input.js';
import { createRenderer, SCREEN_CHART, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_VICTORY } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const BEST_KEY = 'nebula-drift.best';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const body = document.body;
const renderer = createRenderer(canvas, 1337);
const input = createInput(canvas);

const ui = { selectedSystem: null, chartNodes: null, best: 0 };

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best score then lasts this visit only.
  }
}

// ---- HUD: the panels beside the canvas ---------------------------------
const sysNameEl = document.getElementById('sysName');
const scoreEl = document.getElementById('scoreVal');
const cycleEl = document.getElementById('cycleVal');
const chartEl = document.getElementById('chartVal');
const fuelValEl = document.getElementById('fuelVal');
const fuelFillEl = document.getElementById('fuelFill');
const hullValEl = document.getElementById('hullVal');
const hullFillEl = document.getElementById('hullFill');
const shieldValEl = document.getElementById('shieldVal');
const shieldFillEl = document.getElementById('shieldFill');
const cargoValEl = document.getElementById('cargoVal');
const resListEl = document.getElementById('resList');
const logListEl = document.getElementById('logList');
const bossPanelEl = document.getElementById('bossPanel');
const bossNameEl = document.getElementById('bossName');
const bossFillEl = document.getElementById('bossFill');
const bossHpEl = document.getElementById('bossHp');
const shopBtn = document.getElementById('shopBtn');
const chartBtn = document.getElementById('chartBtn');

const resRows = {};
for (const [key, res] of Object.entries(RESOURCES)) {
  const row = document.createElement('div');
  row.className = 'res-row';
  row.innerHTML = `<span class="icon" style="color:${res.color}">${res.icon}</span><span class="name">${res.name}</span><span class="amount">0</span>`;
  resListEl.appendChild(row);
  resRows[key] = row.querySelector('.amount');
}

let lastHud = '';
let lastLogCount = -1;
function updateHud(world) {
  const state = world.state;
  const ship = state.ship;
  const sys = world.currentSystem();
  const mods = world.upgradeMods();
  const key = [
    sys.def.name, state.score, Math.round(state.cycles),
    state.systems.filter((s) => s.charted).length,
    Math.floor(ship.fuel), Math.round(ship.hull), Math.round(ship.shield),
    world.cargoUsed(), ship.cargoMax + mods.cargo,
    JSON.stringify(ship.cargo),
    sys.boss ? Math.round(sys.boss.hp) : -1,
    state.docked ? 1 : 0, state.nearTrader ? 1 : 0,
  ].join('|');
  if (key !== lastHud) {
    lastHud = key;
    sysNameEl.textContent = sys.def.name;
    scoreEl.textContent = String(state.score);
    cycleEl.textContent = String(Math.round(state.cycles));
    chartEl.textContent = `${state.systems.filter((s) => s.charted).length}/7`;
    fuelValEl.textContent = `${Math.floor(ship.fuel)} / ${ship.maxFuel}`;
    fuelFillEl.style.width = `${Math.max(0, (ship.fuel / ship.maxFuel) * 100)}%`;
    hullValEl.textContent = `${Math.round(ship.hull)} / ${ship.maxHull}`;
    hullFillEl.style.width = `${Math.max(0, (ship.hull / ship.maxHull) * 100)}%`;
    shieldValEl.textContent = String(Math.round(ship.shield));
    shieldFillEl.style.width = `${Math.min(100, (ship.shield / 30) * 100)}%`;
    cargoValEl.textContent = `${world.cargoUsed()} / ${ship.cargoMax + mods.cargo}`;
    for (const [k, el] of Object.entries(resRows)) {
      el.textContent = k === 'fuel' ? String(Math.floor(ship.fuel)) : String(ship.cargo[k] ?? 0);
    }
    shopBtn.disabled = !(state.docked || state.nearTrader);
    if (sys.boss) {
      bossPanelEl.classList.remove('hidden');
      bossNameEl.textContent = `⚠ ${sys.boss.name}`;
      bossFillEl.style.width = `${Math.max(0, (sys.boss.hp / sys.boss.maxHp) * 100)}%`;
      bossHpEl.textContent = `${Math.max(0, Math.round(sys.boss.hp))} / ${sys.boss.maxHp}`;
    } else {
      bossPanelEl.classList.add('hidden');
    }
  }
  if (world.log.entries.length !== lastLogCount) {
    lastLogCount = world.log.entries.length;
    const items = world.log.entries.slice(-12);
    logListEl.innerHTML = items.map((e) => `<li class="${e.kind}"><span class="cyc">c${Math.max(1, Math.round(e.cycle || state.cycles))}</span>${e.text}</li>`).join('');
    logListEl.scrollTop = logListEl.scrollHeight;
  }
}

// ---- Shop: station services --------------------------------------------
const shopModal = document.getElementById('shopModal');
const shopTitle = document.getElementById('shopTitle');
const upListEl = document.getElementById('upList');
let shopWorld = null;

function costText(cost) {
  return Object.entries(cost).map(([k, v]) => `${v} ${RESOURCES[k].name}`).join(' + ');
}

function buildShop(world) {
  shopWorld = world;
  const state = world.state;
  shopTitle.textContent = state.docked ? `${state.docked.name} — Station Services` : 'Star Trader — Exchange';
  upListEl.innerHTML = '';
  for (const up of UPGRADES) {
    const owned = state.ship.upgrades.has(up.id);
    const needsMet = !up.needs || state.ship.upgrades.has(up.needs);
    const afford = Object.entries(up.cost).every(([k, v]) => (state.ship.cargo[k] ?? 0) >= v);
    const row = document.createElement('div');
    row.className = 'up-row';
    const right = owned
      ? '<span class="owned">✓ INSTALLED</span>'
      : `<span class="cost">${costText(up.cost)}</span><button type="button" ${!needsMet || !afford ? 'disabled' : ''}>Install</button>`;
    row.innerHTML = `<div class="info"><b>${up.name}</b><div class="desc">${up.desc}${up.needs && !owned ? ` Needs ${UPGRADES.find((u) => u.id === up.needs).name}.` : ''}</div></div>${right}`;
    const btn = row.querySelector('button');
    if (btn) btn.addEventListener('click', () => {
      if (world.buyUpgrade(up.id)) { updateHud(world); buildShop(world); }
    });
    upListEl.appendChild(row);
  }
  // Trade goods for fuel, so no cargo is ever dead weight.
  const trade = document.createElement('div');
  trade.className = 'up-row';
  trade.innerHTML = `<div class="info"><b>Trade goods for fuel</b><div class="desc">Sell 5 of a cargo good for 15 fuel. Traders pay for what grows and what glows.</div></div>`;
  upListEl.appendChild(trade);
  for (const kind of ['biomass', 'water', 'data']) {
    const row = document.createElement('div');
    row.className = 'up-row';
    row.innerHTML = `<div class="info"><b>Sell 5 ${RESOURCES[kind].name}</b><div class="desc">You hold ${state.ship.cargo[kind] ?? 0}.</div></div><button type="button" ${(state.ship.cargo[kind] ?? 0) < 5 ? 'disabled' : ''}>Sell for 15 fuel</button>`;
    row.querySelector('button').addEventListener('click', () => {
      if (world.sellCargo(kind, 5)) { updateHud(world); buildShop(world); }
    });
    upListEl.appendChild(row);
  }
}

function openShop(world) {
  buildShop(world);
  shopModal.classList.remove('hidden');
}

function closeShop() {
  shopModal.classList.add('hidden');
}

document.getElementById('shopCloseBtn').addEventListener('click', closeShop);
document.getElementById('refuelBtn').addEventListener('click', () => { if (shopWorld?.refuel()) { updateHud(shopWorld); buildShop(shopWorld); } });
document.getElementById('repairBtn').addEventListener('click', () => { if (shopWorld?.repair()) { updateHud(shopWorld); buildShop(shopWorld); } });
document.getElementById('refineBtn').addEventListener('click', () => { if (shopWorld?.refineHelium()) { updateHud(shopWorld); buildShop(shopWorld); } });

// ---- Chart ---------------------------------------------------------------
const chartBar = document.getElementById('chartBar');
const chartInfo = document.getElementById('chartInfo');
let chartWorld = null;

function chartClick(clientX, clientY) {
  if (!ui.chartNodes || !chartWorld) return;
  const rect = canvas.getBoundingClientRect();
  const lx = (clientX - rect.left - renderer.view.x) / renderer.view.scale;
  const ly = (clientY - rect.top - renderer.view.y) / renderer.view.scale;
  for (let i = 0; i < ui.chartNodes.length; i += 1) {
    const node = ui.chartNodes[i];
    if ((lx - node.x) ** 2 + (ly - node.y) ** 2 < 40 ** 2) {
      ui.selectedSystem = i;
      const sys = chartWorld.state.systems[i];
      const locked = node.def.lockedBy !== null && !chartWorld.state.systems[node.def.lockedBy].bossDead;
      const cost = 6 + 3 * Math.abs(i - chartWorld.state.systemIndex);
      chartInfo.textContent = locked
        ? `${node.def.name} is sealed — defeat the boss of ${SYSTEMS[node.def.lockedBy].name} first.`
        : `${node.def.name} — ${node.def.blurb} Warp: ${cost} fuel, +2 cycles. You hold ${Math.floor(chartWorld.state.ship.fuel)} fuel.`;
      return;
    }
  }
}
canvas.addEventListener('pointerdown', (event) => {
  if (currentScreen === SCREEN_CHART) chartClick(event.clientX, event.clientY);
});
document.getElementById('warpBtn').addEventListener('click', () => {
  if (chartWorld && ui.selectedSystem !== null && chartWorld.warpTo(ui.selectedSystem)) {
    setScreen(SCREEN_PLAY);
  }
});
document.getElementById('chartCloseBtn').addEventListener('click', () => setScreen(SCREEN_PLAY));
chartBtn.addEventListener('click', () => {
  if (currentScreen === SCREEN_PLAY) setScreen(SCREEN_CHART);
  else if (currentScreen === SCREEN_CHART) setScreen(SCREEN_PLAY);
});
shopBtn.addEventListener('click', () => {
  if (gameWorld && (gameWorld.state.docked || gameWorld.state.nearTrader)) openShop(gameWorld);
});
document.getElementById('pauseBtn').addEventListener('click', () => {
  if (currentScreen === SCREEN_PLAY) setScreen(SCREEN_PAUSED);
  else if (currentScreen === SCREEN_PAUSED) setScreen(SCREEN_PLAY);
});

// ---- Screens --------------------------------------------------------------
let currentScreen = SCREEN_TITLE;
let gameWorld = null;
let difficulty = 'normal';

function setScreen(screen) {
  currentScreen = screen;
  body.dataset.screen = screen;
  chartBar.classList.toggle('hidden', screen !== SCREEN_CHART);
  document.getElementById('titleOverlay').classList.toggle('hidden', screen !== SCREEN_TITLE);
  if (screen !== SCREEN_CHART) ui.selectedSystem = null;
  if (screen === SCREEN_CHART && gameWorld) {
    chartWorld = gameWorld;
    ui.selectedSystem = gameWorld.state.systemIndex;
    chartInfo.textContent = 'Pick a system on the chart.';
  }
}

function announce(message) {
  statusEl.textContent = message;
}

function finishRun(world) {
  const score = world.state.score;
  if (score > ui.best) {
    ui.best = score;
    saveBest(score);
  }
}

// ---- Shot mode ------------------------------------------------------------
function runShot(name) {
  const world = createWorld(mulberry32(seed), 'normal');
  const scene = stageShot(name, world);
  setScreen(scene.screen);
  if (scene.screen === SCREEN_TITLE) ui.best = readBest();
  if (scene.screen === SCREEN_VICTORY) ui.best = world.state.score;
  updateHud(world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui, performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

// ---- Game mode ------------------------------------------------------------
function runGame() {
  ui.best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let scanQueued = false;
  setScreen(SCREEN_TITLE);
  announce('Nebula Drift. Choose a difficulty and launch.');

  // The title flies over a quiet starting system.
  gameWorld = createWorld(mulberry32(seed), difficulty);

  document.querySelectorAll('#diffRow .diff').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#diffRow .diff').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      difficulty = btn.dataset.diff;
    });
  });
  document.getElementById('launchBtn').addEventListener('click', launch);

  function launch() {
    gameWorld = createWorld(mulberry32(Math.floor(Math.random() * 4294967296)), difficulty);
    accumulator = 0;
    last = performance.now();
    setScreen(SCREEN_PLAY);
    announce(`Flying. ${DIFFICULTIES[difficulty].label}. ${gameWorld.state.ship.fuel} fuel.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_SCAN) scanQueued = true;
    if (actions & ACTION_CHART) {
      if (currentScreen === SCREEN_PLAY) setScreen(SCREEN_CHART);
      else if (currentScreen === SCREEN_CHART) setScreen(SCREEN_PLAY);
    }
    if (actions & ACTION_SHOP) {
      if (!shopModal.classList.contains('hidden')) closeShop();
      else if (gameWorld && (gameWorld.state.docked || gameWorld.state.nearTrader)) openShop(gameWorld);
    }
    if (actions & ACTION_PAUSE) {
      if (currentScreen === SCREEN_PLAY) setScreen(SCREEN_PAUSED);
      else if (currentScreen === SCREEN_PAUSED) setScreen(SCREEN_PLAY);
    }
    if (actions & ACTION_CONFIRM) {
      if (currentScreen === SCREEN_TITLE) launch();
      else if (currentScreen === SCREEN_CHART && ui.selectedSystem !== null) {
        if (gameWorld.warpTo(ui.selectedSystem)) setScreen(SCREEN_PLAY);
      } else if (currentScreen === SCREEN_OVER) setScreen(SCREEN_TITLE);
      else if (currentScreen === SCREEN_VICTORY) {
        gameWorld.state.victory = false;
        gameWorld.state.won = false;
        gameWorld.state.endless = true;
        gameWorld.log.add('Endless mode — the voyage goes on. New anomalies drift in.', 'good');
        setScreen(SCREEN_PLAY);
      } else if (currentScreen === SCREEN_PAUSED) setScreen(SCREEN_PLAY);
    }
  }

  function stepWorld() {
    const ship = gameWorld.state.ship;
    let aimAngle = ship.angle;
    if (input.mouse.inCanvas) {
      const rect = canvas.getBoundingClientRect();
      const lx = (input.mouse.x - renderer.view.x) / renderer.view.scale;
      const ly = (input.mouse.y - renderer.view.y) / renderer.view.scale;
      const wx = renderer.camera.x + (lx - 640);
      const wy = renderer.camera.y + (ly - 360);
      aimAngle = Math.atan2(wy - ship.y, wx - ship.x);
    }
    const inputState = {
      up: input.keys.up, down: input.keys.down, left: input.keys.left, right: input.keys.right,
      fire: input.keys.fire, scan: scanQueued, mine: input.keys.mine, aimAngle,
    };
    scanQueued = false;
    const events = gameWorld.step(STEP, inputState);
    gameWorld.log.stamp(gameWorld.state.cycles);
    if (events & EVENT_OVER) {
      finishRun(gameWorld);
      setScreen(SCREEN_OVER);
      announce(`Game over. Score ${gameWorld.state.score}. Best ${ui.best}.`);
    } else if (events & EVENT_VICTORY) {
      finishRun(gameWorld);
      setScreen(SCREEN_VICTORY);
      announce(`Voyage complete. Score ${gameWorld.state.score}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (currentScreen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        stepWorld();
        accumulator -= STEP;
        if (currentScreen !== SCREEN_PLAY) { accumulator = 0; break; }
      }
    } else {
      accumulator = 0;
    }
    if (gameWorld) {
      updateHud(gameWorld);
      renderer.draw(gameWorld.state, currentScreen, ui, now / 1000);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && currentScreen === SCREEN_PLAY) setScreen(SCREEN_PAUSED);
  });

  requestAnimationFrame(frame);
}

// A small handle for play-testing: the live state, read-only from outside.
window.__nebula = {
  get state() { return gameWorld?.state ?? null; },
  get screen() { return currentScreen; },
};

if (shot) runShot(shot);
else runGame();
