// main.ts — Ember Ridge Grand Prix, a make.fun program/v1 entry (Node 22,
// standard library only). The game is plain static files under game/ and
// its screenshots under screenshots/; this program hands them in by copying
// both into /output (or $MAKEFUN_OUTPUT_DIR outside the grader) and writing
// /output/dossier.json with the kit's vendored library, exactly the summary
// the judge reads. Run it locally first:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fail fast, before copying anything, when the entry layout is incomplete:
// the game page and at least one screenshot must be there, or the dossier
// would only report the same absence after a wasted copy.
const missing: string[] = [];
if (!existsSync(join(here, 'game', 'index.html'))) missing.push('game/index.html');
if (!existsSync(join(here, 'screenshots'))) missing.push('screenshots/');
if (missing.length > 0) {
  console.error(`main.ts: entry is incomplete, missing: ${missing.join(', ')}`);
  process.exitCode = 1;
  process.exit(1);
}

mkdirSync(out, { recursive: true });
// Clear only the contents of the output dir, never the dir itself: the
// grader runs as an unprivileged user and cannot delete a directory whose
// parent is read-only, but it can remove what is inside it.
for (const name of readdirSync(out)) {
  rmSync(join(out, name), { recursive: true, force: true });
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the
// rest refuse an entry the scorer would refuse (more than 4 screenshots or
// one over 256 KiB; more than 993 files in game/ or 48 MiB of game files in
// all; a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error(listProblems(out));
    process.exitCode = 1;
  } else {
    throw err;
  }
}

// A short report of what is wrong with the tree, so a local run shows every
// problem at once instead of only the first one buildDossier stops at.
function listProblems(dir: string): string {
  const lines: string[] = [];
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    lines.push('  game/ is missing or not a directory');
  } else if (!existsSync(join(gameDir, 'index.html'))) {
    lines.push('  game/index.html is missing');
  }
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    lines.push('  screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
    if (shots.length < 3 || shots.length > 4) {
      lines.push(`  screenshots/ holds ${shots.length} images, need 3 or 4`);
    }
    for (const name of shots) {
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > 262144) lines.push(`  screenshots/${name} is ${bytes} bytes (max 262144)`);
    }
  }
  return lines.length > 0 ? lines.join('\n') : '  (no further problems found by this check)';
}
