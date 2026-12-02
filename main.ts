// main.ts — hands Lexicon Labyrinth in: copies game/ and screenshots/ from
// this repository into the output directory and writes dossier.json there,
// using buildDossier from the house library in vendor/makefun-game.ts.
//
// Run it from the repository root: `node main.ts`. Outside the grader the
// output directory comes from MAKEFUN_OUTPUT_DIR and defaults to ./output;
// inside the grader it is /output. It only ever creates directories and
// writes files — it never deletes anything, so a mounted /output is safe.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function outputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  return resolve(fromEnv && fromEnv.length > 0 ? fromEnv : 'output');
}

// Fail fast with a plain message when the entry is incomplete, instead of
// copying half a game and letting the dossier step report a cryptic error.
function checkEntry(repo: string): void {
  const missing: string[] = [];
  if (!existsSync(join(repo, 'game', 'index.html'))) missing.push('game/index.html');
  if (!existsSync(join(repo, 'game', 'src', 'words.js'))) missing.push('game/src/words.js');
  const shots = existsSync(join(repo, 'screenshots'))
    ? readdirSync(join(repo, 'screenshots')).filter((n) => /\.(png|jpe?g)$/i.test(n))
    : [];
  if (shots.length < 3) missing.push(`screenshots/ (${shots.length} images, need 3)`);
  if (missing.length > 0) {
    throw new Error(`main.ts: entry incomplete — missing ${missing.join(', ')}`);
  }
}

function copyTree(source: string, target: string): void {
  mkdirSync(target, { recursive: true });
  for (const name of readdirSync(source)) {
    cpSync(join(source, name), join(target, name), { recursive: true });
  }
}

function main(): void {
  const repo = resolve('.');
  const out = outputDir();
  const gameDir = join(repo, 'game');
  const shotsDir = join(repo, 'screenshots');
  if (!existsSync(gameDir)) {
    throw new Error(`main.ts: no game/ directory in ${repo}`);
  }
  if (!existsSync(shotsDir)) {
    throw new Error(`main.ts: no screenshots/ directory in ${repo}`);
  }
  checkEntry(repo);
  mkdirSync(out, { recursive: true });
  copyTree(gameDir, join(out, 'game'));
  copyTree(shotsDir, join(out, 'screenshots'));
  const dossier = buildDossier(out, CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`main.ts: wrote ${join(out, 'dossier.json')} (${dossier.length} bytes)`);
}

main();
