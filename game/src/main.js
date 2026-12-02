// main.js — boots Lexicon Labyrinth: reads ?shot= and ?seed=, wires the
// keyboard (arrows/WASD to move, letters to spell, ENTER to try the word,
// R to restart) and the mouse (click a neighbouring cell to step, click a
// door to try the word), and re-renders after every action.

import { newGame, loadFloor, movePlayer, typeLetter, backspace, tryDoorWord, nextFloor, retryFloor, restartGame, facingDoor } from './game.js';
import { renderAll, applyShot } from './render.js';
import { cellAt, doorAt } from './floors.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 1;
const shot = params.get('shot') || '';

const els = {
  board: document.getElementById('board'),
  floorName: document.getElementById('floorName'),
  moves: document.getElementById('moves'),
  score: document.getElementById('score'),
  doors: document.getElementById('doors'),
  satchel: document.getElementById('satchel'),
  doorPanel: document.getElementById('doorPanel'),
  doorKey: document.getElementById('doorKey'),
  doorReq: document.getElementById('doorReq'),
  wordBar: document.getElementById('wordBar'),
  banner: document.getElementById('banner'),
  overlay: document.getElementById('overlay'),
  startScreen: document.getElementById('startScreen'),
  clearScreen: document.getElementById('clearScreen'),
  overScreen: document.getElementById('overScreen'),
  finalScreen: document.getElementById('finalScreen'),
  clearTitle: document.getElementById('clearTitle'),
  clearScore: document.getElementById('clearScore'),
  overScore: document.getElementById('overScore'),
  finalScore: document.getElementById('finalScore'),
  finalRank: document.getElementById('finalRank'),
  finalWords: document.getElementById('finalWords'),
};

const state = newGame(seed);
if (shot) {
  applyShot(state, shot);
  if (shot === 'start') state.phase = 'start';
} else {
  state.phase = 'start';
}
renderAll(state, els);

function refresh() {
  renderAll(state, els);
}

function begin() {
  if (state.phase === 'start') {
    state.phase = 'playing';
    state.banner = 'Wander the maze. Collect letters. Open doors with words.';
    state.bannerKind = '';
    refresh();
  }
}

document.getElementById('enterBtn').addEventListener('click', begin);
document.getElementById('nextBtn').addEventListener('click', () => { nextFloor(state); refresh(); });
document.getElementById('retryBtn').addEventListener('click', () => { retryFloor(state); refresh(); });
document.getElementById('overRestartBtn').addEventListener('click', () => { restartGame(state); refresh(); });
document.getElementById('againBtn').addEventListener('click', () => { restartGame(state); refresh(); });
document.getElementById('restartBtn').addEventListener('click', () => { retryFloor(state); refresh(); });
document.getElementById('tryBtn').addEventListener('click', () => { tryDoorWord(state); refresh(); });

const KEYS = {
  ArrowUp: [-1, 0], KeyW: [-1, 0],
  ArrowDown: [1, 0], KeyS: [1, 0],
  ArrowLeft: [0, -1], KeyA: [0, -1],
  ArrowRight: [0, 1], KeyD: [0, 1],
};

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (state.phase === 'start' && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    begin();
    return;
  }
  if (state.phase === 'floorClear' && event.key === 'Enter') {
    nextFloor(state); refresh(); return;
  }
  if ((state.phase === 'outOfMoves' || state.phase === 'done') && event.key === 'Enter') {
    if (state.phase === 'outOfMoves') retryFloor(state); else restartGame(state);
    refresh(); return;
  }
  if (state.phase !== 'playing') return;
  const step = KEYS[event.code];
  if (step) {
    // WASD doubles as spelling: standing next to a door, W/A/S/D type
    // letters into the word instead of moving (arrows always move).
    const isWasd = event.code === 'KeyW' || event.code === 'KeyA' ||
      event.code === 'KeyS' || event.code === 'KeyD';
    if (isWasd && facingDoor(state)) {
      typeLetter(state, event.key);
      refresh();
      return;
    }
    event.preventDefault();
    movePlayer(state, step[0], step[1]);
    refresh();
    return;
  }
  if (event.key === 'Enter') {
    tryDoorWord(state);
    refresh();
    return;
  }
  if (event.key === 'Backspace') {
    backspace(state);
    refresh();
    return;
  }
  if (event.code === 'KeyR') {
    // R restarts only with an empty word bar and no door faced; otherwise
    // it is a letter in the word being spelled.
    if (facingDoor(state) || state.word) typeLetter(state, 'R');
    else retryFloor(state);
    refresh();
    return;
  }
  if (/^[a-zA-Z]$/.test(event.key)) {
    typeLetter(state, event.key);
    refresh();
  }
});

// Click: a neighbouring floor/letter/exit cell steps there; a door tries
// the typed word on it (or, with an empty word bar, explains what it wants).
els.board.addEventListener('click', (event) => {
  const cell = event.target.closest('.cell');
  if (!cell || state.phase !== 'playing') return;
  const r = Number(cell.dataset.r);
  const c = Number(cell.dataset.c);
  const dr = r - state.player.r;
  const dc = c - state.player.c;
  if (Math.abs(dr) + Math.abs(dc) !== 1) return;
  const kind = cellAt(state.floor, r, c);
  if (kind === 'door') {
    const door = doorAt(state.floor, r, c);
    if (door && !door.open) {
      if (!state.word) {
        state.banner = `This door wants a word with the letter ${door.key}, ${door.min}+ letters. Type it first.`;
        state.bannerKind = 'info';
        refresh();
        return;
      }
      tryDoorWord(state);
      refresh();
      return;
    }
  }
  movePlayer(state, dr, dc);
  refresh();
});
