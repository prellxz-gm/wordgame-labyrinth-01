// render.js — draws the Labyrinth into the DOM: the maze grid, the HUD with
// its big move counter, the satchel, the word bar, the feedback banner, and
// the start / floor-clear / out-of-moves / final screens. It also stages the
// three deterministic screenshot states (?shot=start|play|end&seed=1).

import { FLOORS, cellAt, doorAt, slotAt } from './floors.js';
import { facingDoor, loadFloor, rankFor } from './game.js';

export function buildBoard(root, state) {
  root.innerHTML = '';
  const { rows, cols } = state.floor;
  root.style.setProperty('--cols', cols);
  // Shrink cells on deeper floors so the whole maze fits a 640px viewport.
  root.style.setProperty('--cell', Math.min(46, Math.floor(400 / rows)) + 'px');
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.r = r;
      cell.dataset.c = c;
      const kind = cellAt(state.floor, r, c);
      if (kind === 'wall') cell.classList.add('wall');
      if (kind === 'door') {
        const door = doorAt(state.floor, r, c);
        cell.classList.add('door');
        if (door.open) cell.classList.add('open');
        cell.innerHTML = `<span class="door-key">${door.key}</span><span class="door-min">${door.min}+</span>`;
      }
      if (kind === 'letter') {
        const slot = slotAt(state.floor, r, c);
        if (!slot.taken) {
          cell.classList.add('letter');
          cell.textContent = slot.letter;
        }
      }
      if (r === state.floor.exit.r && c === state.floor.exit.c) {
        cell.classList.add('exit');
        cell.innerHTML = '<span class="exit-label">EXIT</span>';
      }
      if (r === state.player.r && c === state.player.c) {
        cell.classList.add('player');
        const token = document.createElement('span');
        token.className = 'token';
        token.textContent = '🏮';
        cell.appendChild(token);
      }
      root.appendChild(cell);
    }
  }
  const door = facingDoor(state);
  if (door) {
    const el = root.querySelector(`[data-r="${door.r}"][data-c="${door.c}"]`);
    if (el) el.classList.add('facing');
  }
}

export function renderHud(state, els) {
  els.floorName.textContent = state.floor.def.name;
  els.moves.textContent = state.moves;
  els.moves.classList.toggle('low', state.moves <= 10);
  els.score.textContent = state.score;
  els.doors.textContent = `${state.doorsOpened} / ${state.floor.doors.length} doors`;
  els.satchel.innerHTML = '';
  const counts = {};
  for (const ch of state.satchel) counts[ch] = (counts[ch] || 0) + 1;
  for (const ch of Object.keys(counts).sort()) {
    for (let i = 0; i < counts[ch]; i++) {
      const tile = document.createElement('span');
      tile.className = 'satchel-tile';
      tile.textContent = ch;
      els.satchel.appendChild(tile);
    }
  }
  if (!state.satchel.length) {
    els.satchel.innerHTML = '<span class="satchel-empty">walk over letter tiles to collect them</span>';
  }
  const door = facingDoor(state);
  if (door) {
    els.doorPanel.classList.remove('hidden');
    els.doorKey.textContent = door.key;
    els.doorReq.textContent = `${door.min}+ letters`;
  } else {
    els.doorPanel.classList.add('hidden');
  }
  els.wordBar.textContent = state.word || '— type letters to spell —';
  els.wordBar.classList.toggle('typing', !!state.word);
  if (state.banner) {
    els.banner.textContent = state.banner;
    els.banner.className = `banner ${state.bannerKind}`;
  } else {
    els.banner.textContent = 'Wander the maze. Collect letters. Open doors with words.';
    els.banner.className = 'banner';
  }
}

function showOnly(els, name) {
  for (const key of ['startScreen', 'clearScreen', 'overScreen', 'finalScreen']) {
    els[key].classList.toggle('hidden', key !== name);
  }
  els.overlay.classList.toggle('hidden', !name);
}

export function renderScreens(state, els) {
  if (state.phase === 'start') {
    showOnly(els, 'startScreen');
  } else if (state.phase === 'floorClear') {
    showOnly(els, 'clearScreen');
    els.clearTitle.textContent = `${state.floor.def.name} clear!`;
    els.clearScore.textContent = `Floor bonus +${state.floorBonus} · Total score ${state.score}`;
  } else if (state.phase === 'outOfMoves') {
    showOnly(els, 'overScreen');
    els.overScore.textContent = `Score ${state.score} · ${state.floor.def.name}`;
  } else if (state.phase === 'done') {
    showOnly(els, 'finalScreen');
    els.finalScore.textContent = state.score;
    els.finalRank.textContent = rankFor(state.score);
    els.finalWords.textContent = state.wordsUsed.length
      ? state.wordsUsed.join(' · ')
      : '—';
  } else {
    showOnly(els, null);
  }
}

export function renderAll(state, els) {
  buildBoard(els.board, state);
  renderHud(state, els);
  renderScreens(state, els);
}

// Stage a deterministic screenshot state. Returns the state to render.
export function applyShot(state, shot) {
  if (shot === 'start') {
    state.phase = 'start';
    return state;
  }
  if (shot === 'play') {
    // Floor 2, mid-maze: lantern token beside a gold door, satchel spelling
    // LANTERN, the word bar mid-spell, moves and score mid-run.
    loadFloor(state, 1);
    state.player = { r: 3, c: 4 };
    state.satchel = ['L', 'A', 'N', 'T', 'E', 'R', 'N'];
    state.word = 'LANTERN';
    state.moves = 38;
    state.score = 120;
    state.doorsOpened = 1;
    state.phase = 'playing';
    // Face the first door: key A, 4+ letters, for a readable gold door.
    const door = state.floor.doors[0];
    door.key = 'A';
    door.min = 4;
    state.banner = "The door accepts 'LANTERN'!";
    state.bannerKind = 'good';
    // Clear the letter slot the token stands on so it reads as plain floor.
    const slot = slotAt(state.floor, 3, 4);
    if (slot) slot.taken = true;
    return state;
  }
  if (shot === 'end') {
    state.floorIndex = 2;
    state.score = 742;
    state.wordsUsed = ['TRAIL', 'WIZARD', 'GOLDS', 'KEYS', 'LANTERN'];
    state.phase = 'done';
    state.banner = 'You escaped the Labyrinth! Final score 742.';
    state.bannerKind = 'good';
    return state;
  }
  return state;
}
