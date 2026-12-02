// test-play.mjs — scripted end-to-end checks for Lexicon Labyrinth.
// 1) BFS over the real game state machine (game.js) finds a winning floor-1
//    action sequence; 2) that sequence is replayed in a real browser with
//    keyboard input and the DOM is asserted after each milestone; 3) fake
//    words are rejected without consuming anything; 4) out-of-moves ends the
//    run cleanly and retry works; 5) no console errors, no network requests.
// Run: node test-play.mjs   (expects game/ served on http://localhost:8123)

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/tools/makefun-tools/node_modules/playwright');
import { newGame, movePlayer, tryDoorWord, typeLetter, retryFloor, facingDoor } from './game/src/game.js';
import { wordsFromSatchel } from './game/src/floors.js';

const SHELL = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const BASE = 'http://localhost:8123';
let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
}

// ---- 1) BFS a winning floor-1 sequence through the real state machine ----
function keyOf(s) {
  const taken = s.floor.slots.map((x) => (x.taken ? '1' : '0')).join('');
  const open = s.floor.doors.map((d) => (d.open ? '1' : '0')).join('');
  return `${s.player.r},${s.player.c}|${taken}|${open}|${s.satchel.slice().sort().join('')}`;
}
function findWin() {
  const start = newGame(1);
  start.phase = 'playing';
  const seen = new Map([[keyOf(start), start.moves]]);
  const queue = [{ state: start, actions: [] }];
  let head = 0;
  while (head < queue.length) {
    const { state, actions } = queue[head++];
    if (state.phase === 'floorClear') return actions;
    if (queue.length > 400000) throw new Error('BFS cap hit');
    const DIRS = [[-1, 0, 'ArrowUp'], [1, 0, 'ArrowDown'], [0, -1, 'ArrowLeft'], [0, 1, 'ArrowRight']];
    for (const [dr, dc, key] of DIRS) {
      const next = structuredClone(state);
      if (!movePlayer(next, dr, dc)) continue;
      if (next.phase === 'outOfMoves') continue;
      const k = keyOf(next);
      if ((seen.get(k) ?? -1) >= next.moves) continue;
      seen.set(k, next.moves);
      queue.push({ state: next, actions: [...actions, { type: 'key', key }] });
    }
    const door = facingDoor(state);
    if (door && state.phase === 'playing') {
      const options = wordsFromSatchel(state.satchel.join(''), door.key, door.min).slice(0, 3);
      for (const word of options) {
        const next = structuredClone(state);
        for (const ch of word) typeLetter(next, ch);
        const res = tryDoorWord(next);
        if (!res.ok) continue;
        const k = keyOf(next);
        if ((seen.get(k) ?? -1) >= next.moves) continue;
        seen.set(k, next.moves);
        queue.push({ state: next, actions: [...actions, { type: 'word', word }] });
      }
    }
  }
  return null;
}

const winActions = findWin();
check('BFS finds a winning floor-1 sequence', !!winActions, winActions ? `${winActions.length} actions` : '');
const doorWords = winActions.filter((a) => a.type === 'word').map((a) => a.word);
console.log('  door words in winning line:', JSON.stringify(doorWords));

// ---- 2) Replay in a real browser ----
const browser = await chromium.launch({ executablePath: SHELL, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
const consoleErrors = [];
const badRequests = [];
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('request', (r) => { if (!r.url().startsWith(BASE)) badRequests.push(r.url()); });
page.on('requestfailed', (r) => badRequests.push('FAILED ' + r.url()));

await page.goto(BASE + '/index.html?seed=1', { waitUntil: 'networkidle' });
check('start screen visible', await page.locator('#startScreen').isVisible());
check('how-to-play rules readable', (await page.locator('.rules').innerText()).includes('A door opens only for a real word'));
await page.click('#enterBtn');
check('maze renders 81 cells (9x9)', (await page.locator('#board .cell').count()) === 81);

// Replay the winning line with real keyboard input.
let doorOpenedSeen = false;
for (const action of winActions) {
  if (action.type === 'key') {
    await page.keyboard.press(action.key);
  } else {
    for (const ch of action.word) await page.keyboard.press('Key' + ch);
    await page.keyboard.press('Enter');
    const banner = await page.locator('#banner').innerText();
    if (banner.includes('accepts')) doorOpenedSeen = true;
  }
  await page.waitForTimeout(30);
}
check('door opened with a real word (banner confirms)', doorOpenedSeen);
const cleared = await page.locator('#clearScreen').isVisible();
check('floor 1 cleared', cleared);
const scoreText = await page.locator('#clearScore').innerText();
check('floor bonus scored', /Floor bonus \+[0-9]+/.test(scoreText), scoreText);
if (cleared) {
await page.click('#nextBtn');
check('floor 2 loads (11x11 = 121 cells)', (await page.locator('#board .cell').count()) === 121);

// Click-to-move: click the cell right of the player and confirm the token moves.
const before = await page.locator('#board .cell.player').getAttribute('data-c');
const playerCell = page.locator('#board .cell.player');
const pr = Number(await playerCell.getAttribute('data-r'));
const pc = Number(await playerCell.getAttribute('data-c'));
const target = page.locator(`#board .cell[data-r="${pr}"][data-c="${pc + 1}"]`);
if (await target.count()) {
  await target.click();
  const after = await page.locator('#board .cell.player').getAttribute('data-c');
  check('click an adjacent cell steps there', after !== before, `col ${before} -> ${after}`);
} else {
  check('click an adjacent cell steps there', false, 'no cell to the right');
}
} // end if (cleared)

// ---- 3) Fake word rejected, nothing consumed ----
await page.goto(BASE + '/index.html?shot=play&seed=1', { waitUntil: 'networkidle' });
// The staged shot pre-fills the word bar with LANTERN; clear it first.
for (let i = 0; i < 7; i++) await page.keyboard.press('Backspace');
const satchelBefore = await page.locator('#satchel').innerText();
const movesBefore = await page.locator('#moves').innerText();
// Type a spellable-but-fake word from the staged satchel LANTERN.
for (const ch of 'LANTRE') await page.keyboard.press('Key' + ch);
await page.keyboard.press('Enter');
const banner = await page.locator('#banner').innerText();
check('fake word rejected with a clear message', banner.includes('not a real word'), banner);
check('rejected word kept no letters: satchel unchanged', (await page.locator('#satchel').innerText()) === satchelBefore);
check('rejected word kept moves', (await page.locator('#moves').innerText()) === movesBefore);
check('door still shut after fake word', (await page.locator('#board .cell.door.facing').count()) === 1);
// Now the real word LANTERN opens it.
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
for (const ch of 'LANTERN') await page.keyboard.press('Key' + ch);
await page.keyboard.press('Enter');
const banner2 = await page.locator('#banner').innerText();
check('real word LANTERN opens the staged door', banner2.includes("accepts 'LANTERN'"), banner2);

// ---- 4) Out of moves ends cleanly, retry works (Node state machine) ----
const g = newGame(1);
g.phase = 'playing';
let steps = 0;
while (g.phase === 'playing' && steps < 200) {
  // Walk back and forth burning moves.
  movePlayer(g, 0, g.player.c === 1 ? 1 : -1) || movePlayer(g, 1, 0) || movePlayer(g, -1, 0);
  steps++;
}
check('move budget exhausts into out-of-moves screen', g.phase === 'outOfMoves', `phase=${g.phase} steps=${steps}`);
retryFloor(g);
check('retry floor resets moves + phase', g.phase === 'playing' && g.moves === 40, `moves=${g.moves}`);

check('no console/page errors', consoleErrors.length === 0, consoleErrors.join(' | '));
check('no off-origin network requests', badRequests.length === 0, badRequests.join(' | '));
await browser.close();
console.log(failures === 0 ? 'ALL PLAYTEST CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
