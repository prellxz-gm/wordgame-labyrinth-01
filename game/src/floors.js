// floors.js — the three labyrinth floors: fixed layouts, seeded letter placement,
// and a BFS solver that proves every floor is winnable before anyone plays it.
//
// Grid legend: '#' wall · '.' floor · 'S' start · 'X' exit portal · '*' letter slot
// · 'D' door. Doors take their key letter + minimum word length from `doors`
// (in reading order). Letter slots take their letters from `pools`: slots are
// dealt pool letters in reading order, poolSizes saying how many slots each pool
// feeds, so every band holds the letters its door needs.

import { WORDS } from './words.js';

// Tiny deterministic PRNG (mulberry32) so a seed always deals the same letters.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWith(seed, items) {
  const rand = mulberry32(seed);
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
}

export const FLOORS = [
  {
    name: 'Floor 1 · The Entry Halls',
    budget: 40,
    grid: [
      '#########',
      '#S*.*.*.#',
      '#.#####.#',
      '#.*.*.*.#',
      '###D#####',
      '#.*.*.*.#',
      '#.#######',
      '#..*..DX#',
      '#########',
    ],
    doors: [{ key: 'A', min: 4 }, { key: 'R', min: 4 }],
    pools: [
      ['L', 'A', 'N', 'T', 'E', 'R'],
      ['R', 'O', 'S', 'E'],
    ],
    poolSizes: [6, 4],
  },
  {
    name: 'Floor 2 · The Gilded Halls',
    budget: 55,
    grid: [
      '###########',
      '#S*.*.*.*.#',
      '#.#######.#',
      '#.*.*.*.*.#',
      '####D######',
      '#.*.*.*.*.#',
      '#.#######.#',
      '#.*.*.*.*.#',
      '######D####',
      '#.*.*.*.DX#',
      '###########',
    ],
    doors: [{ key: 'E', min: 4 }, { key: 'O', min: 5 }, { key: 'R', min: 4 }],
    pools: [
      ['S', 'E', 'A', 'R', 'C', 'H', 'T', 'O'],
      ['C', 'O', 'U', 'R', 'S', 'E', 'D', 'A'],
      ['R', 'U', 'N'],
    ],
    poolSizes: [8, 8, 3],
  },
  {
    name: 'Floor 3 · The Deep Vault',
    budget: 70,
    grid: [
      '#############',
      '#S*.*.*.*.*.#',
      '#.#########.#',
      '#.*.*.*.*.*.#',
      '#####D#######',
      '#.*.*.*.*.*.#',
      '#.#########.#',
      '#.*.*.*.*.*.#',
      '#######D#####',
      '#.*.*.*.*.*.#',
      '#.#########.#',
      '#.*.*.*.*.DX#',
      '#############',
    ],
    doors: [
      { key: 'A', min: 4 },
      { key: 'I', min: 5 },
      { key: 'O', min: 5 },
      { key: 'E', min: 4 },
    ],
    pools: [
      ['L', 'A', 'B', 'Y', 'R', 'I', 'N', 'T', 'H', 'S'],
      ['W', 'I', 'Z', 'A', 'R', 'D', 'R', 'Y', 'M', 'E'],
      ['G', 'O', 'L', 'D', 'S'],
      ['K', 'E', 'Y', 'S'],
    ],
    poolSizes: [10, 10, 5, 4],
  },
];

// Parse one floor layout into cells, doors, letter slots and the start/exit.
export function parseFloor(def, seed) {
  const rows = def.grid.length;
  const cols = def.grid[0].length;
  const cells = [];
  const doors = [];
  const slots = [];
  let start = null;
  let exit = null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = def.grid[r][c];
      if (ch === '#') cells.push('wall');
      else if (ch === 'S') { cells.push('floor'); start = { r, c }; }
      else if (ch === 'X') { cells.push('floor'); exit = { r, c }; }
      else if (ch === '*') { cells.push('letter'); slots.push({ r, c, index: slots.length }); }
      else if (ch === 'D') {
        cells.push('door');
        doors.push({ r, c, index: doors.length, ...def.doors[doors.length], open: false });
      } else cells.push('floor');
    }
  }
  // Deal pool letters to the slots in reading order (seeded shuffle per pool).
  let at = 0;
  def.pools.forEach((pool, pi) => {
    const dealt = shuffleWith(seed * 31 + pi + 7, pool);
    for (let i = 0; i < def.poolSizes[pi]; i++) {
      slots[at].letter = dealt[i % dealt.length];
      at++;
    }
  });
  return { def, rows, cols, cells, doors, slots, start, exit, seed };
}

export function cellAt(floor, r, c) {
  if (r < 0 || c < 0 || r >= floor.rows || c >= floor.cols) return 'wall';
  return floor.cells[r * floor.cols + c];
}

export function doorAt(floor, r, c) {
  return floor.doors.find((d) => d.r === r && d.c === c) || null;
}

export function slotAt(floor, r, c) {
  return floor.slots.find((s) => s.r === r && s.c === c) || null;
}

// Every dictionary word a satchel can spell (letters usable once each).
export function wordsFromSatchel(satchel, key, minLen) {
  const counts = {};
  for (const ch of satchel) counts[ch] = (counts[ch] || 0) + 1;
  const found = [];
  for (const word of WORDS) {
    const upper = word.toUpperCase();
    if (upper.length < minLen) continue;
    if (key && !upper.includes(key)) continue;
    const need = {};
    let ok = true;
    for (const ch of upper) {
      need[ch] = (need[ch] || 0) + 1;
      if (need[ch] > (counts[ch] || 0)) { ok = false; break; }
    }
    if (ok) found.push(upper);
  }
  found.sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  return found;
}

function removeLetters(satchel, word) {
  const bag = satchel.split('');
  for (const ch of word) {
    const i = bag.indexOf(ch);
    if (i >= 0) bag.splice(i, 1);
  }
  return bag.sort().join('');
}

// BFS over (position, collected letter slots, open doors, satchel) proving the
// exit is reachable and every door on the way can be opened from letters found
// on its reachable side. Returns { solvable, moves, words }.
export function solveFloor(def, seed, maxStates = 1000000) {
  const floor = parseFloor(def, seed);
  const slotIndex = new Map(floor.slots.map((s) => [`${s.r},${s.c}`, s.index]));
  const startKey = `${floor.start.r},${floor.start.c},0,0,`;
  const seen = new Set([startKey]);
  // Queue entries: { r, c, collected, doors, satchel, moves, words }
  const queue = [{ r: floor.start.r, c: floor.start.c, collected: 0, doors: 0, satchel: '', moves: 0, words: [] }];
  let head = 0;
  let states = 0;
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  while (head < queue.length) {
    const cur = queue[head++];
    if (++states > maxStates) return { solvable: false, moves: -1, words: [], reason: 'state cap hit' };
    if (cur.r === floor.exit.r && cur.c === floor.exit.c) {
      return { solvable: true, moves: cur.moves, words: cur.words };
    }
    // Try every closed door next to us with every word the satchel can spell.
    for (const [dr, dc] of DIRS) {
      const nr = cur.r + dr, nc = cur.c + dc;
      const door = doorAt(floor, nr, nc);
      if (!door || (cur.doors & (1 << door.index))) continue;
      const options = wordsFromSatchel(cur.satchel, door.key, door.min);
      for (const word of options) {
        const nextSatchel = removeLetters(cur.satchel, word);
        const key = `${cur.r},${cur.c},${cur.collected},${cur.doors | (1 << door.index)},${nextSatchel}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ ...cur, doors: cur.doors | (1 << door.index), satchel: nextSatchel, words: [...cur.words, word] });
      }
    }
    // Step to each walkable neighbour.
    for (const [dr, dc] of DIRS) {
      const nr = cur.r + dr, nc = cur.c + dc;
      const kind = cellAt(floor, nr, nc);
      if (kind === 'wall') continue;
      if (kind === 'door') {
        const door = doorAt(floor, nr, nc);
        if (!(cur.doors & (1 << door.index))) continue;
      }
      let collected = cur.collected;
      let satchel = cur.satchel;
      if (kind === 'letter') {
        const si = slotIndex.get(`${nr},${nc}`);
        if (!(collected & (1 << si)) && satchel.length < 10) {
          collected |= (1 << si);
          satchel = (satchel + floor.slots[si].letter).split('').sort().join('');
        }
      }
      const key = `${nr},${nc},${collected},${cur.doors},${satchel}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ r: nr, c: nc, collected, doors: cur.doors, satchel, moves: cur.moves + 1, words: cur.words });
    }
  }
  return { solvable: false, moves: -1, words: [], reason: 'exit unreachable' };
}
