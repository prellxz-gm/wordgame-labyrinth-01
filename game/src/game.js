// game.js — the Labyrinth state machine: position, moves, satchel, doors,
// scoring and floors. Pure logic, no DOM, so Node can drive it in tests.
//
// Rules: each step costs 1 move. Standing next to a door and pressing ENTER
// (or clicking the door) tries the typed word: it must be a real dictionary
// word, contain the door's key letter, and meet its length — spelled only
// with letters from the satchel, each used once. A failed word costs nothing:
// no moves, no letters. A word longer than required earns +6 moves.
// Reaching the exit scores 100 + 5 x moves left + 10 x doors opened.

import { WORD_SET } from './words.js';
import { FLOORS, parseFloor, cellAt, doorAt, slotAt, wordsFromSatchel } from './floors.js';

export const SATCHEL_MAX = 10;
export const LONG_WORD_BONUS = 6;

export function rankFor(score) {
  if (score >= 900) return 'Master of the Lexicon';
  if (score >= 600) return 'Labyrinth Keeper';
  if (score >= 300) return 'Wordfinder';
  return 'Wanderer';
}

export function newGame(seed = 1) {
  const floor = parseFloor(FLOORS[0], seed);
  return {
    seed,
    floorIndex: 0,
    floor,
    player: { ...floor.start },
    moves: FLOORS[0].budget,
    score: 0,
    doorsOpened: 0,
    wordsUsed: [],
    satchel: [],
    word: '',
    banner: '',
    bannerKind: '',
    phase: 'start', // start | playing | floorClear | outOfMoves | done
    floorBonus: 0,
  };
}

export function loadFloor(state, index) {
  const floor = parseFloor(FLOORS[index], state.seed);
  state.floorIndex = index;
  state.floor = floor;
  state.player = { ...floor.start };
  state.moves = FLOORS[index].budget;
  state.doorsOpened = 0;
  state.satchel = [];
  state.word = '';
  state.banner = '';
  state.bannerKind = '';
  state.phase = 'playing';
  return state;
}

// The door the player is standing next to (first in reading order), if any.
export function facingDoor(state) {
  const { r, c } = state.player;
  const order = [[-1, 0], [0, -1], [0, 1], [1, 0]];
  for (const [dr, dc] of order) {
    const door = doorAt(state.floor, r + dr, c + dc);
    if (door && !door.open) return door;
  }
  return null;
}

function satchelCounts(state) {
  const counts = {};
  for (const ch of state.satchel) counts[ch] = (counts[ch] || 0) + 1;
  return counts;
}

// Can the typed word be spelled from the satchel (each letter once)?
export function canSpell(state, word) {
  const counts = satchelCounts(state);
  for (const ch of word) {
    if (!counts[ch]) return false;
    counts[ch]--;
  }
  return true;
}

export function typeLetter(state, letter) {
  if (state.phase !== 'playing') return false;
  const ch = letter.toUpperCase();
  if (!/^[A-Z]$/.test(ch)) return false;
  if (!canSpell(state, state.word + ch)) return false;
  state.word += ch;
  return true;
}

export function backspace(state) {
  state.word = state.word.slice(0, -1);
}

function fail(state, message) {
  state.banner = message;
  state.bannerKind = 'bad';
  return { ok: false, message };
}

export function tryDoorWord(state) {
  if (state.phase !== 'playing') return { ok: false, message: '' };
  const door = facingDoor(state);
  if (!door) {
    return fail(state, 'Step next to a door first — then spell a word for it.');
  }
  const word = state.word;
  if (!word) {
    return fail(state, `This door wants a word with the letter ${door.key}, ${door.min}+ letters. Type it first.`);
  }
  if (!canSpell(state, word)) {
    return fail(state, `'${word}' needs letters you have not collected.`);
  }
  if (!WORD_SET.has(word.toLowerCase())) {
    return fail(state, `'${word}' is not a real word — the door stays shut. Your letters are safe.`);
  }
  if (!word.includes(door.key)) {
    return fail(state, `That word won't open this door — it needs the letter ${door.key}.`);
  }
  if (word.length < door.min) {
    return fail(state, `That word won't open this door — it needs ${door.min}+ letters.`);
  }
  // Success: the door swings open, the letters are spent.
  door.open = true;
  const used = word.split('');
  for (const ch of used) {
    const i = state.satchel.indexOf(ch);
    if (i >= 0) state.satchel.splice(i, 1);
  }
  state.word = '';
  state.doorsOpened++;
  state.wordsUsed.push(word);
  const bonus = word.length > door.min ? LONG_WORD_BONUS : 0;
  if (bonus) state.moves += bonus;
  state.banner = bonus
    ? `The door accepts '${word}'! +${bonus} moves for a long word.`
    : `The door accepts '${word}'!`;
  state.bannerKind = 'good';
  return { ok: true, message: state.banner, bonus };
}

export function movePlayer(state, dr, dc) {
  if (state.phase !== 'playing') return false;
  const nr = state.player.r + dr;
  const nc = state.player.c + dc;
  const kind = cellAt(state.floor, nr, nc);
  if (kind === 'wall') return false;
  if (kind === 'door') {
    const door = doorAt(state.floor, nr, nc);
    if (!door.open) return false;
  }
  state.player = { r: nr, c: nc };
  state.moves -= 1;
  if (kind === 'letter') {
    const slot = slotAt(state.floor, nr, nc);
    if (slot && !slot.taken && state.satchel.length < SATCHEL_MAX) {
      slot.taken = true;
      state.satchel.push(slot.letter);
      state.banner = `Collected '${slot.letter}'.`;
      state.bannerKind = 'info';
    }
  }
  if (nr === state.floor.exit.r && nc === state.floor.exit.c) {
    finishFloor(state);
  } else if (state.moves <= 0) {
    state.moves = 0;
    state.phase = 'outOfMoves';
    state.banner = 'The lantern dims... out of moves.';
    state.bannerKind = 'bad';
  }
  return true;
}

function finishFloor(state) {
  const bonus = 100 + 5 * state.moves + 10 * state.doorsOpened;
  state.floorBonus = bonus;
  state.score += bonus;
  state.word = '';
  if (state.floorIndex >= FLOORS.length - 1) {
    state.phase = 'done';
    state.banner = `You escaped the Labyrinth! Final score ${state.score}.`;
  } else {
    state.phase = 'floorClear';
    state.banner = `${state.floor.def.name} clear! +${bonus} points.`;
  }
  state.bannerKind = 'good';
}

export function nextFloor(state) {
  if (state.phase !== 'floorClear') return false;
  loadFloor(state, state.floorIndex + 1);
  return true;
}

export function retryFloor(state) {
  loadFloor(state, state.floorIndex);
  return true;
}

export function restartGame(state) {
  const seed = state.seed;
  const fresh = newGame(seed);
  Object.keys(fresh).forEach((k) => { state[k] = fresh[k]; });
  state.phase = 'playing';
  return state;
}

// Hint: a word the satchel can spell for the facing door, if one exists.
export function hintWord(state) {
  const door = facingDoor(state);
  if (!door) return null;
  const options = wordsFromSatchel(state.satchel.join(''), door.key, door.min);
  return options.length ? options[0] : null;
}
