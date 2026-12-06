// Nebula Drift — drawing only: the world's state and the current screen in,
// pixels out. One canvas, one palette, one light: a deep indigo night with
// teal and violet nebulae, amber stars and coral worlds, so every frame reads
// as the same place. The 1280x720 playfield is scaled to fit the window and
// centred. Nothing here changes the world; it only shows it.
import { CANVAS, PALETTE, RESOURCES, SYSTEMS, WORLD } from './config.js';
import { mulberry32, range } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_CHART = 'chart';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_VICTORY = 'victory';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function createRenderer(canvas, seed) {
  const context = canvas.getContext('2d');
  const random = mulberry32(seed ^ 0x9e3779b9);
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: WORLD.width / 2, y: WORLD.height / 2 };
  // On the title screen the world is a backdrop: no planet labels crossing
  // the title text.
  let quietLabels = false;

  // The sky itself, painted once: three soft nebula clouds and two hundred
  // stars, so every frame starts from the same beautiful night.
  const sky = document.createElement('canvas');
  sky.width = CANVAS.width;
  sky.height = CANVAS.height;
  {
    const sctx = sky.getContext('2d');
    const grad = sctx.createLinearGradient(0, 0, 0, CANVAS.height);
    grad.addColorStop(0, PALETTE.space);
    grad.addColorStop(1, PALETTE.spaceEdge);
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    const clouds = [
      { x: 220, y: 180, r: 340, color: PALETTE.nebulaTeal, a: 0.16 },
      { x: 1050, y: 120, r: 300, color: PALETTE.nebulaViolet, a: 0.18 },
      { x: 800, y: 600, r: 380, color: PALETTE.nebulaRose, a: 0.10 },
      { x: 150, y: 620, r: 260, color: PALETTE.nebulaViolet, a: 0.12 },
    ];
    for (const cloud of clouds) {
      const g = sctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, cloud.r);
      g.addColorStop(0, rgba(cloud.color, cloud.a));
      g.addColorStop(1, rgba(cloud.color, 0));
      sctx.fillStyle = g;
      sctx.fillRect(cloud.x - cloud.r, cloud.y - cloud.r, cloud.r * 2, cloud.r * 2);
    }
    for (let i = 0; i < 240; i += 1) {
      const x = random() * CANVAS.width;
      const y = random() * CANVAS.height;
      const r = range(random, 0.5, 1.8);
      const tw = range(random, 0.35, 1);
      sctx.fillStyle = random() < 0.75 ? rgba(PALETTE.starWhite, tw) : rgba(PALETTE.starAmber, tw);
      sctx.beginPath();
      sctx.arc(x, y, r, 0, Math.PI * 2);
      sctx.fill();
    }
  }

  // A second, nearer star layer that drifts against the sky: parallax.
  const nearStars = [];
  for (let i = 0; i < 90; i += 1) {
    nearStars.push({ x: random() * WORLD.width, y: random() * WORLD.height, r: range(random, 1, 2.4), tw: range(random, 0.4, 1) });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    view.scale = Math.min(canvas.width / CANVAS.width, canvas.height / CANVAS.height);
    view.x = (canvas.width - CANVAS.width * view.scale) / 2;
    view.y = (canvas.height - CANVAS.height * view.scale) / 2;
  }

  function toScreen(x, y) {
    return {
      x: view.x + (x - camera.x + CANVAS.width / 2) * view.scale,
      y: view.y + (y - camera.y + CANVAS.height / 2) * view.scale,
    };
  }

  function circle(x, y, r, fill) {
    context.fillStyle = fill;
    context.beginPath();
    context.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
    context.fill();
  }

  function label(text, x, y, size, color, align = 'center') {
    context.font = `${size}px ${FONT}`;
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'middle';
    context.fillText(text, x, y);
  }

  function drawPlanet(planet, time) {
    const p = toScreen(planet.x, planet.y);
    const r = planet.r * view.scale;
    if (p.x < -r - 80 || p.x > canvas.width + r + 80 || p.y < -r - 80 || p.y > canvas.height + r + 80) return;
    const [c1, c2] = planet.colors;
    const g = context.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    context.fillStyle = g;
    context.beginPath();
    context.arc(p.x, p.y, r, 0, Math.PI * 2);
    context.fill();
    // Surface bands, so a world reads as a place, not a ball.
    context.save();
    context.beginPath();
    context.arc(p.x, p.y, r, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = rgba('#ffffff', 0.08);
    for (let i = -2; i <= 2; i += 1) {
      context.fillRect(p.x - r, p.y + i * r * 0.36 - r * 0.07, r * 2, r * 0.14);
    }
    context.fillStyle = rgba('#ffffff', 0.16);
    context.beginPath();
    context.arc(p.x - r * 0.3, p.y - r * 0.35, r * 0.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
    if (planet.ring) {
      context.strokeStyle = rgba(c1, 0.55);
      context.lineWidth = Math.max(2, r * 0.1);
      context.beginPath();
      context.ellipse(p.x, p.y, r * 1.7, r * 0.42, -0.35, 0, Math.PI * 2);
      context.stroke();
    }
    context.strokeStyle = rgba('#ffffff', planet.scanned ? 0.5 : 0.18);
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(p.x, p.y, r + 3, 0, Math.PI * 2);
    context.stroke();
    if (!quietLabels) label(planet.name, p.x, p.y - r - 14, 13, planet.scanned ? '#ffffff' : PALETTE.hudDim);
    if (!quietLabels) {
      if (planet.scanned) {
        const holds = Object.entries(planet.resources).filter(([, v]) => v > 0).map(([k]) => RESOURCES[k].icon).join(' ');
        if (holds) label(holds, p.x, p.y + r + 14, 13, PALETTE.hudGold);
        else label('mined out', p.x, p.y + r + 14, 12, PALETTE.hudDim);
      } else {
        const pulse = 0.5 + 0.3 * Math.sin(time * 2 + planet.x);
        label('? unscanned', p.x, p.y + r + 14, 12, rgba(PALETTE.starAmber, pulse));
      }
    }
  }

  function drawAlien(alien, time) {
    const p = toScreen(alien.x, alien.y);
    const s = view.scale;
    const bob = Math.sin(time * 3 + alien.wobble) * 3 * s;
    context.save();
    context.translate(p.x, p.y + bob);
    if (alien.kind === 'mite') {
      context.fillStyle = alien.color;
      context.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2 + time;
        const r = i % 2 === 0 ? 14 * s : 7 * s;
        context[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      context.closePath();
      context.fill();
    } else if (alien.kind === 'spore') {
      context.fillStyle = rgba(alien.color, 0.5);
      context.beginPath();
      context.arc(0, 0, 18 * s, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = alien.color;
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + time * 0.5;
        circle(Math.cos(a) * 9 * s, Math.sin(a) * 9 * s, 4 * s, alien.color);
      }
    } else if (alien.kind === 'serpent') {
      context.strokeStyle = alien.color;
      context.lineWidth = 5 * s;
      context.lineCap = 'round';
      context.beginPath();
      for (let i = 0; i <= 6; i += 1) {
        const t = i / 6;
        const x = (t - 0.5) * 64 * s;
        const y = Math.sin(t * 9 + time * 6) * 10 * s;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
      circle(32 * s, Math.sin(9 + time * 6) * 10 * s, 6 * s, '#ffffff');
    } else if (alien.kind === 'wraith') {
      context.strokeStyle = alien.color;
      context.lineWidth = 2.5 * s;
      context.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + time * 1.5;
        context.moveTo(0, 0);
        context.lineTo(Math.cos(a) * 22 * s, Math.sin(a) * 22 * s);
      }
      context.stroke();
      circle(0, 0, 8 * s, alien.color);
    } else if (alien.kind === 'derelict') {
      context.save();
      context.rotate(time * 0.4);
      context.strokeStyle = alien.color;
      context.lineWidth = 2.5 * s;
      context.strokeRect(-12 * s, -12 * s, 24 * s, 24 * s);
      context.beginPath();
      context.moveTo(-12 * s, 0);
      context.lineTo(12 * s, 0);
      context.stroke();
      context.restore();
      circle(0, 0, 4 * s, '#ffffff');
    } else {
      // Trader: a gold diamond with a ring — a shop you can fly to.
      context.fillStyle = alien.color;
      context.beginPath();
      context.moveTo(0, -16 * s);
      context.lineTo(12 * s, 0);
      context.lineTo(0, 16 * s);
      context.lineTo(-12 * s, 0);
      context.closePath();
      context.fill();
      context.strokeStyle = rgba(alien.color, 0.6);
      context.lineWidth = 2 * s;
      context.beginPath();
      context.ellipse(0, 0, 24 * s, 8 * s, -0.4, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
    // Health ticks for anything that can be hurt.
    if (alien.kind !== 'trader' && alien.hp < alien.maxHp) {
      const w = 36 * s;
      context.fillStyle = 'rgba(0,0,0,0.5)';
      context.fillRect(p.x - w / 2, p.y - 26 * s, w, 4 * s);
      context.fillStyle = alien.color;
      context.fillRect(p.x - w / 2, p.y - 26 * s, w * Math.max(0, alien.hp / alien.maxHp), 4 * s);
    }
    label(alien.name, p.x, p.y + 30 * s, 11, rgba('#ffffff', 0.75));
  }

  function drawBoss(boss, time) {
    const p = toScreen(boss.x, boss.y);
    const s = view.scale;
    const R = 72 * s;
    const glow = context.createRadialGradient(p.x, p.y, R * 0.4, p.x, p.y, R * 2.2);
    glow.addColorStop(0, rgba(boss.color, 0.28));
    glow.addColorStop(1, rgba(boss.color, 0));
    context.fillStyle = glow;
    context.fillRect(p.x - R * 2.2, p.y - R * 2.2, R * 4.4, R * 4.4);
    context.save();
    context.translate(p.x, p.y);
    context.rotate(Math.sin(time * 0.7) * 0.15);
    context.fillStyle = boss.color;
    context.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 + time * 0.2;
      const r = i % 2 === 0 ? R : R * 0.62;
      context[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    context.closePath();
    context.fill();
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.beginPath();
    context.arc(0, 0, R * 0.42, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffff';
    const eye = Math.max(0.15, Math.sin(time * 2.2));
    context.beginPath();
    context.ellipse(0, 0, R * 0.2, R * 0.2 * eye, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // Boss health bar, wide and impossible to miss.
    const w = 320 * s;
    const bx = p.x - w / 2;
    const by = p.y - R - 34 * s;
    context.fillStyle = 'rgba(0,0,0,0.6)';
    context.fillRect(bx - 2, by - 2, w + 4, 12 * s + 4);
    context.fillStyle = boss.color;
    context.fillRect(bx, by, w * Math.max(0, boss.hp / boss.maxHp), 12 * s);
    label(`${boss.name} — ${Math.max(0, Math.round(boss.hp))} / ${boss.maxHp}`, p.x, by - 14 * s, 14, '#ffffff');
  }

  function drawShip(ship, time, invulnerable) {
    const p = toScreen(ship.x, ship.y);
    const s = view.scale;
    context.save();
    context.translate(p.x, p.y);
    context.rotate(ship.angle);
    if (invulnerable) context.globalAlpha = 0.35 + 0.3 * Math.sin(time * 20);
    if (ship.thrusting) {
      const flame = 16 * s + Math.sin(time * 40) * 6 * s;
      const g = context.createLinearGradient(-14 * s, 0, -14 * s - flame, 0);
      g.addColorStop(0, '#ffd166');
      g.addColorStop(1, 'rgba(255, 92, 138, 0)');
      context.fillStyle = g;
      context.beginPath();
      context.moveTo(-14 * s, -5 * s);
      context.lineTo(-14 * s - flame, 0);
      context.lineTo(-14 * s, 5 * s);
      context.closePath();
      context.fill();
    }
    // The Starling: a dart you know at a glance.
    context.fillStyle = '#eaf2ff';
    context.beginPath();
    context.moveTo(20 * s, 0);
    context.lineTo(-12 * s, -11 * s);
    context.lineTo(-6 * s, 0);
    context.lineTo(-12 * s, 11 * s);
    context.closePath();
    context.fill();
    context.fillStyle = '#14e5c5';
    context.beginPath();
    context.arc(4 * s, 0, 4.5 * s, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = rgba('#7ae7ff', 0.8);
    context.lineWidth = 1.5 * s;
    context.beginPath();
    context.moveTo(-12 * s, -11 * s);
    context.lineTo(-20 * s, -16 * s);
    context.moveTo(-12 * s, 11 * s);
    context.lineTo(-20 * s, 16 * s);
    context.stroke();
    context.restore();
    context.globalAlpha = 1;
    if (ship.shield > 0) {
      context.strokeStyle = rgba('#7ae7ff', 0.5 + 0.2 * Math.sin(time * 3));
      context.lineWidth = 2 * s;
      context.beginPath();
      context.arc(p.x, p.y, 26 * s, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawChart(state, selected) {
    context.fillStyle = 'rgba(4, 7, 20, 0.88)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    label('STAR CHART — seven systems, one sky', CANVAS.width / 2, 52, 26, '#ffffff');
    label('Click a system to plot a course. Warp costs fuel and 2 cycles — choose the route, not just the destination.', CANVAS.width / 2, 86, 14, PALETTE.hudDim);
    const nodes = [];
    const cx = CANVAS.width / 2;
    const cy = 400;
    for (let i = 0; i < SYSTEMS.length; i += 1) {
      const a = -Math.PI / 2 + (i / (SYSTEMS.length - 1) - 0.5) * Math.PI * 1.5;
      const r = 250;
      nodes.push({ x: cx + Math.cos(a) * r * 1.35, y: cy + Math.sin(a) * r * 0.62, def: SYSTEMS[i] });
    }
    context.strokeStyle = rgba('#7ae7ff', 0.35);
    context.lineWidth = 2;
    context.beginPath();
    for (let i = 0; i < nodes.length - 1; i += 1) {
      context.moveTo(nodes[i].x, nodes[i].y);
      context.lineTo(nodes[i + 1].x, nodes[i + 1].y);
    }
    context.stroke();
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const sys = state.systems[i];
      const locked = node.def.lockedBy !== null && !state.systems[node.def.lockedBy].bossDead;
      const isCurrent = i === state.systemIndex;
      const isSelected = selected === i;
      const R = isCurrent ? 30 : 24;
      const glow = context.createRadialGradient(node.x, node.y, 0, node.x, node.y, R * 2.4);
      glow.addColorStop(0, rgba(node.def.color, isSelected ? 0.5 : 0.25));
      glow.addColorStop(1, rgba(node.def.color, 0));
      context.fillStyle = glow;
      context.fillRect(node.x - R * 2.4, node.y - R * 2.4, R * 4.8, R * 4.8);
      circle(node.x, node.y, R, node.def.color);
      context.fillStyle = 'rgba(0,0,0,0.45)';
      context.beginPath();
      context.arc(node.x, node.y, R * 0.55, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = isSelected ? '#ffffff' : 'rgba(255,255,255,0.4)';
      context.lineWidth = isSelected ? 3 : 1.5;
      context.beginPath();
      context.arc(node.x, node.y, R + 4, 0, Math.PI * 2);
      context.stroke();
      label(node.def.name, node.x, node.y - R - 16, 15, '#ffffff');
      const status = locked ? `🔒 sealed — beat ${SYSTEMS[node.def.lockedBy].name}'s boss`
        : sys.charted ? '✓ charted'
          : sys.discovered ? `${sys.planets.filter((p) => p.scanned).length}/${sys.planets.length} planets`
            : 'uncharted';
      label(status, node.x, node.y + R + 16, 12, locked ? PALETTE.hudBad : PALETTE.hudDim);
      if (isCurrent) label('YOU ARE HERE', node.x, node.y + R + 34, 11, PALETTE.hudGold);
      if (node.def.boss !== undefined && !sys.bossDead) label(`⚠ ${['The Maw', 'Storm Sovereign', 'Void Leviathan'][node.def.boss]} guards here`, node.x, node.y + R + 50, 11, PALETTE.hudBad);
    }
    const sel = selected !== null && selected !== undefined ? state.systems[selected] : null;
    if (sel) {
      const cost = 6 + 3 * Math.abs(selected - state.systemIndex);
      label(`${sel.def.name} — ${sel.def.blurb}`, CANVAS.width / 2, 640, 15, '#ffffff');
      label(`Warp cost: ${cost} fuel · +2 cycles · You hold ${Math.floor(state.ship.fuel)} fuel`, CANVAS.width / 2, 664, 13, state.ship.fuel >= cost ? PALETTE.hudGood : PALETTE.hudBad);
      label('Press ENTER or click WARP to go · C to close the chart', CANVAS.width / 2, 688, 13, PALETTE.hudDim);
    } else {
      label('Pick a system, or press C to fly on.', CANVAS.width / 2, 664, 13, PALETTE.hudDim);
    }
    return nodes;
  }

  function panel(x, y, w, h, title) {
    context.fillStyle = 'rgba(7, 11, 30, 0.88)';
    context.strokeStyle = PALETTE.hudBorder;
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(x, y, w, h, 14);
    context.fill();
    context.stroke();
    label(title, x + w / 2, y + 30, 22, '#ffffff');
  }

  function drawTitle(state, best) {
    context.fillStyle = 'rgba(4, 7, 20, 0.45)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    label('NEBULA DRIFT', CANVAS.width / 2, 170, 64, '#ffffff');
    label('Voyage of the Starling', CANVAS.width / 2, 218, 22, PALETTE.starAmber);
    label('Seven systems. Eight resources. Twelve upgrades. Three bosses. One sky.', CANVAS.width / 2, 258, 16, PALETTE.hudText);
    label('Fly with WASD or arrows · Click or Space to fire · Q to scan · E to mine and dock · C for the star chart', CANVAS.width / 2, 300, 14, PALETTE.hudDim);
    label('Fuel is life. Scan before you mine. The map rewards going further.', CANVAS.width / 2, 330, 14, PALETTE.hudDim);
    if (best > 0) label(`Best voyage: ${best}`, CANVAS.width / 2, 372, 15, PALETTE.hudGold);
  }

  function drawEnd(state, victory, best) {
    context.fillStyle = victory ? 'rgba(6, 20, 14, 0.82)' : 'rgba(20, 6, 10, 0.82)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (victory) {
      label('VOYAGE COMPLETE', CANVAS.width / 2, 150, 52, PALETTE.hudGold);
      label('All seven systems charted. The Leviathan is down. The sky is yours.', CANVAS.width / 2, 205, 18, '#ffffff');
    } else {
      label('THE VOYAGE ENDS', CANVAS.width / 2, 150, 52, PALETTE.hudBad);
      label('The Starling is lost among the stars — but the chart remembers.', CANVAS.width / 2, 205, 18, '#ffffff');
    }
    const lines = [
      ['Score', String(state.score)],
      ['Best', String(best)],
      ['Systems charted', `${state.systems.filter((s) => s.charted).length} / 7`],
      ['Discoveries', String(state.discoveries)],
      ['Bosses down', String(state.kills)],
      ['Resources gathered', String(state.collected)],
      ['Cycles flown', String(Math.round(state.cycles))],
      ['Warps', String(state.warps)],
    ];
    const y0 = 260;
    for (let i = 0; i < lines.length; i += 1) {
      const y = y0 + i * 32;
      label(lines[i][0], CANVAS.width / 2 - 40, y, 16, PALETTE.hudDim, 'right');
      label(lines[i][1], CANVAS.width / 2 + 40, y, 16, '#ffffff', 'left');
    }
    label(victory ? 'Press ENTER for ENDLESS mode — keep flying, keep finding.' : 'Press ENTER to fly again.', CANVAS.width / 2, y0 + lines.length * 32 + 30, 16, '#ffffff');
  }

  function draw(state, screen, ui, time) {
    resize();
    quietLabels = screen === SCREEN_TITLE;
    // A boss fight pulls the camera back, so the whole duel fits the frame.
    const bossOut = state.systems[state.systemIndex]?.boss;
    if (bossOut) {
      view.scale *= 0.72;
      view.x = (canvas.width - CANVAS.width * view.scale) / 2;
      view.y = (canvas.height - CANVAS.height * view.scale) / 2;
    }
    const ship = state.ship;
    // The camera follows the ship, clamped inside the world.
    const tx = Math.max(CANVAS.width / 2, Math.min(WORLD.width - CANVAS.width / 2, ship.x));
    const ty = Math.max(CANVAS.height / 2, Math.min(WORLD.height - CANVAS.height / 2, ship.y));
    camera.x += (tx - camera.x) * 0.12;
    camera.y += (ty - camera.y) * 0.12;
    if (screen === SCREEN_TITLE || screen === SCREEN_CHART) {
      camera.x = WORLD.width / 2;
      camera.y = WORLD.height / 2;
    }

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.space;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.drawImage(sky, 0, 0);
    // Near stars, parallaxed against the ship's motion: they drift at a
    // third of the camera's speed, so the sky has depth.
    for (const star of nearStars) {
      const px = (((star.x - camera.x * 0.3) % CANVAS.width) + CANVAS.width) % CANVAS.width;
      const py = (((star.y - camera.y * 0.3) % CANVAS.height) + CANVAS.height) % CANVAS.height;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 0.8 + star.x));
      circle(px, py, star.r, rgba('#eaf2ff', star.tw * tw));
    }
    context.save();
    context.beginPath();
    context.rect(0, 0, CANVAS.width, CANVAS.height);
    context.clip();
    const sys = state.systems[state.systemIndex];
    if (sys) {
      // The system sun, burning at the heart of the map.
      const sun = toScreen(sys.star.x, sys.star.y);
      const sg = context.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 220 * view.scale);
      sg.addColorStop(0, rgba(sys.def.color, 0.85));
      sg.addColorStop(0.25, rgba(sys.def.color, 0.28));
      sg.addColorStop(1, rgba(sys.def.color, 0));
      context.fillStyle = sg;
      context.fillRect(sun.x - 220 * view.scale, sun.y - 220 * view.scale, 440 * view.scale, 440 * view.scale);
      circle(sun.x, sun.y, 34 * view.scale, sys.def.color);
      circle(sun.x, sun.y, 20 * view.scale, '#ffffff');
      label(sys.def.star, sun.x, sun.y + 52 * view.scale, 12, rgba('#ffffff', 0.7));

      for (const planet of sys.planets) drawPlanet(planet, time);
      if (sys.station) {
        const st = toScreen(sys.station.x, sys.station.y);
        context.fillStyle = '#ffd166';
        context.fillRect(st.x - 26 * view.scale, st.y - 8 * view.scale, 52 * view.scale, 16 * view.scale);
        context.fillStyle = '#0d1330';
        context.fillRect(st.x - 18 * view.scale, st.y - 4 * view.scale, 36 * view.scale, 8 * view.scale);
        const blink = 0.5 + 0.5 * Math.sin(time * 4);
        circle(st.x + 30 * view.scale, st.y, 4 * view.scale, rgba('#ff5c8a', blink));
        label(sys.station.name, st.x, st.y - 26 * view.scale, 12, PALETTE.hudGold);
        label('dock: press E', st.x, st.y + 26 * view.scale, 11, PALETTE.hudDim);
      }
      for (const anomaly of sys.anomalies) {
        if (anomaly.found) continue;
        const a = toScreen(anomaly.x, anomaly.y);
        const pulse = 0.35 + 0.3 * Math.sin(time * 2.5 + anomaly.x);
        context.save();
        context.translate(a.x, a.y);
        context.rotate(time * 0.6);
        context.strokeStyle = rgba('#7ae7ff', pulse);
        context.lineWidth = 2;
        context.strokeRect(-9 * view.scale, -9 * view.scale, 18 * view.scale, 18 * view.scale);
        context.restore();
        label('?', a.x, a.y - 22 * view.scale, 13, rgba('#7ae7ff', pulse));
      }
      for (const rock of sys.asteroids) {
        if (!rock.active) continue;
        const r = toScreen(rock.x, rock.y);
        context.fillStyle = '#8b93a3';
        context.beginPath();
        for (let i = 0; i < 7; i += 1) {
          const ang = (i / 7) * Math.PI * 2;
          const rr = rock.r * view.scale * (0.8 + 0.25 * Math.sin(i * 2.7));
          context[i === 0 ? 'moveTo' : 'lineTo'](r.x + Math.cos(ang) * rr, r.y + Math.sin(ang) * rr);
        }
        context.closePath();
        context.fill();
      }
      for (const alien of sys.aliens) drawAlien(alien, time);
      if (sys.boss) drawBoss(sys.boss, time);
      for (const p of state.pickups) {
        const pp = toScreen(p.x, p.y);
        const bob = Math.sin(time * 4 + p.x) * 3 * view.scale;
        const res = RESOURCES[p.kind];
        circle(pp.x, pp.y + bob, 10 * view.scale, rgba(res.color, 0.25));
        label(res.icon, pp.x, pp.y + bob, 15, res.color);
      }
      for (const bolt of state.bolts) {
        const b = toScreen(bolt.x, bolt.y);
        context.strokeStyle = '#ffe9a8';
        context.lineWidth = 3 * view.scale;
        context.beginPath();
        context.moveTo(b.x - bolt.vx * 0.02 * view.scale, b.y - bolt.vy * 0.02 * view.scale);
        context.lineTo(b.x, b.y);
        context.stroke();
      }
      for (const bolt of state.enemyBolts) {
        const b = toScreen(bolt.x, bolt.y);
        circle(b.x, b.y, 5 * view.scale, '#ff5c8a');
      }
      for (const pt of state.particles) {
        const pp = toScreen(pt.x, pt.y);
        context.globalAlpha = Math.max(0, pt.life / pt.max);
        circle(pp.x, pp.y, pt.size * view.scale, pt.color);
      }
      context.globalAlpha = 1;
      if (!state.over) drawShip(ship, time, state.invulnerable > 0);
    }
    context.restore();

    // Screens painted over the world.
    if (screen === SCREEN_TITLE) drawTitle(state, ui.best ?? 0);
    else if (screen === SCREEN_CHART) ui.chartNodes = drawChart(state, ui.selectedSystem);
    else if (screen === SCREEN_PAUSED) {
      context.fillStyle = 'rgba(4, 7, 20, 0.6)';
      context.fillRect(0, 0, canvas.width, canvas.height);
      panel(CANVAS.width / 2 - 260, 240, 520, 200, 'Paused');
      label('The stars wait. Press P or ENTER to fly on.', CANVAS.width / 2, 350, 15, PALETTE.hudDim);
    } else if (screen === SCREEN_OVER) drawEnd(state, false, ui.best ?? 0);
    else if (screen === SCREEN_VICTORY) drawEnd(state, true, ui.best ?? 0);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  return { draw, toScreen, camera, view };
}
