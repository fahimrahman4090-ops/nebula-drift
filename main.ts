// Nebula Drift — the entrypoint (Node 22, standard library only). The game
// is this directory's game/ folder: plain static files a desktop browser
// loads offline (game/index.html and its ES modules, no library, no network
// request). This program hands it in: it copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json, the summary
// the judge reads, with the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError,
  GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the rest
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files in all,
// or a path under game/ over 1000 bytes; game/ counts beside /output's own
// 1000-entry cap, its screenshots/ and dossier.json).
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function isPngOrJpeg(path) {
  const head = readFileSync(path).subarray(0, 8);
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  return png || jpeg;
}

// Every refusal buildDossier would make of this entry, one line each, so a
// local run (above) shows all of them at once instead of the first alone.
function findRefusals() {
  const found = [];
  const gameDir = join(out, 'game');
  let entries = 0;
  let bytes = 0;
  const walk = (dir, rel) => {
    let listing;
    try {
      listing = readdirSync(dir, { withFileTypes: true });
    } catch {
      found.push(`dossier: game/${rel} cannot be read`);
      return;
    }
    for (const entry of listing) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (Buffer.byteLength(path) > GAME_PATH_MAX_BYTES) {
        found.push(`dossier cap: game/${path} is a path over ${GAME_PATH_MAX_BYTES} bytes`);
      }
      entries += 1;
      const full = join(dir, entry.name);
      const st = lstatSync(full);
      if (st.isDirectory()) walk(full, path);
      else if (st.isFile()) bytes += st.size;
      else found.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
    }
  };
  if (!existsSync(gameDir)) {
    found.push('dossier: game/ is missing or not a directory');
  } else {
    walk(gameDir, '');
    if (entries > caps.game_max_files) found.push(`dossier cap: game/ has ${entries} files and directories (max ${caps.game_max_files})`);
    if (bytes > caps.game_max_bytes) found.push(`dossier cap: game/'s files come to ${bytes} bytes (max ${caps.game_max_bytes})`);
    const index = join(gameDir, 'index.html');
    if (!existsSync(index)) found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
    else if (lstatSync(index).size > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is over ${INDEX_HTML_MAX_BYTES} bytes`);
  }
  const shotsDir = join(out, 'screenshots');
  if (!existsSync(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > Math.min(caps.screenshots.max, DOSSIER_MAX_IMAGES)) {
      found.push(`dossier cap: screenshots/ has ${shots.length} files (max ${Math.min(caps.screenshots.max, DOSSIER_MAX_IMAGES)})`);
    }
    for (const name of shots) {
      const full = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      if (lstatSync(full).size > Math.min(caps.screenshots.max_bytes, DOSSIER_MAX_BYTES)) {
        found.push(`dossier cap: screenshots/${name} is over ${Math.min(caps.screenshots.max_bytes, DOSSIER_MAX_BYTES)} bytes`);
      }
      if (!isPngOrJpeg(full)) found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return found;
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const found = findRefusals();
  if (found.length === 0) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
  } else {
    console.error(`main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} reason${found.length === 1 ? '' : 's'}):`);
    for (const line of found) console.error(`  ${line}`);
    console.error(`(buildDossier stopped at the first it met: ${err.message})`);
  }
  process.exitCode = 1;
}
