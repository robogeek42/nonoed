// Nonogram uniqueness solver shared by the editor and worker.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NonogramSolver = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const patternCache = new Map();
  const TIMEOUT = { timeout: true };

  function clues(line) {
    const out = [];
    let run = 0;
    for (let i = 0; i < line.length; i++) {
      if (line[i]) {
        run++;
      } else if (run) {
        out.push(run);
        run = 0;
      }
    }
    if (run) out.push(run);
    return out;
  }

  function getPatterns(length, clue, deadline) {
    const key = length + ':' + clue.join(',');
    if (patternCache.has(key)) return patternCache.get(key);

    const result = [];
    const count = clue.length;
    let checks = 0;

    function rec(index, pos, mask) {
      if ((++checks & 255) === 0 && Date.now() > deadline) throw TIMEOUT;
      if (index === count) {
        result.push(mask);
        return;
      }
      let remaining = count - index - 1;
      for (let k = index + 1; k < count; k++) remaining += clue[k];
      const maxStart = length - remaining - clue[index];
      for (let start = pos; start <= maxStart; start++) {
        let newMask = mask;
        for (let cell = start; cell < start + clue[index]; cell++) {
          newMask |= (1 << cell);
        }
        rec(index + 1, start + clue[index] + 1, newMask);
      }
    }

    rec(0, 0, 0);
    patternCache.set(key, result);
    return result;
  }

  function solve(grid, options) {
    options = options || {};
    const maxSolutions = Math.max(1, options.maxSolutions || 2);
    const timeoutMs = Math.max(1, options.timeoutMs || 10000);
    const start = Date.now();
    const deadline = start + timeoutMs;
    const n = grid.length;

    if (!n || grid.some((row) => row.length !== n)) {
      return { status: 'error', message: 'Invalid grid dimensions', solutions: [], elapsedMs: 0 };
    }
    if (n > 30) {
      return { status: 'error', message: 'Grid too large for the solver (maximum 30x30)', solutions: [], elapsedMs: 0 };
    }

    const cluesRows = grid.map((row) => clues(row));
    const cluesCols = [];
    for (let x = 0; x < n; x++) {
      const col = [];
      for (let y = 0; y < n; y++) col.push(grid[y][x]);
      cluesCols.push(clues(col));
    }

    const full = (1 << n) - 1;
    const solutions = [];
    let rowDom;
    let colDom;

    try {
      rowDom = cluesRows.map((c) => new Set(getPatterns(n, c, deadline)));
      colDom = cluesCols.map((c) => new Set(getPatterns(n, c, deadline)));
    } catch (e) {
      if (e === TIMEOUT) return { status: 'timeout', solutions: [], elapsedMs: Date.now() - start };
      throw e;
    }

    function possibleBits(domains) {
      const poss = new Uint8Array(n * n);
      for (let i = 0; i < n; i++) {
        let anyOne = 0;
        let allOne = full;
        for (const mask of domains[i]) {
          anyOne |= mask;
          allOne &= mask;
        }
        const base = i * n;
        for (let j = 0; j < n; j++) {
          let value = 0;
          if (!((allOne >> j) & 1)) value |= 1;
          if ((anyOne >> j) & 1) value |= 2;
          poss[base + j] = value;
        }
      }
      return poss;
    }

    function propagate(rows, cols) {
      let changed = true;
      while (changed) {
        if (Date.now() > deadline) throw TIMEOUT;
        changed = false;

        const colPossible = possibleBits(cols); // [col][row]
        for (let r = 0; r < n; r++) {
          const next = new Set();
          for (const rowMask of rows[r]) {
            let ok = true;
            for (let c = 0; c < n; c++) {
              const bit = (rowMask >> c) & 1;
              if (!(colPossible[c * n + r] & (1 << bit))) {
                ok = false;
                break;
              }
            }
            if (ok) next.add(rowMask);
          }
          if (!next.size) return false;
          if (next.size !== rows[r].size) {
            rows[r] = next;
            changed = true;
          }
        }

        const rowPossible = possibleBits(rows); // [row][col]
        for (let c = 0; c < n; c++) {
          const next = new Set();
          for (const colMask of cols[c]) {
            let ok = true;
            for (let r = 0; r < n; r++) {
              const bit = (colMask >> r) & 1;
              if (!(rowPossible[r * n + c] & (1 << bit))) {
                ok = false;
                break;
              }
            }
            if (ok) next.add(colMask);
          }
          if (!next.size) return false;
          if (next.size !== cols[c].size) {
            cols[c] = next;
            changed = true;
          }
        }
      }
      return true;
    }

    function firstValue(set) {
      return set.values().next().value;
    }

    function dfs(rows, cols) {
      if (Date.now() > deadline) throw TIMEOUT;
      if (solutions.length >= maxSolutions) return;

      let bestLen = 1e9;
      let bestKind = 0; // 0 = row, 1 = column
      let bestIndex = 0;

      for (let i = 0; i < n; i++) {
        const size = rows[i].size;
        if (size > 1 && size < bestLen) {
          bestLen = size;
          bestKind = 0;
          bestIndex = i;
        }
      }
      for (let i = 0; i < n; i++) {
        const size = cols[i].size;
        if (size > 1 && size < bestLen) {
          bestLen = size;
          bestKind = 1;
          bestIndex = i;
        }
      }

      if (bestLen === 1e9) {
        const solution = [];
        for (let r = 0; r < n; r++) {
          const mask = firstValue(rows[r]);
          const row = [];
          for (let c = 0; c < n; c++) row.push((mask >> c) & 1);
          solution.push(row);
        }
        solutions.push(solution);
        return;
      }

      if (bestKind === 0) {
        for (const candidate of Array.from(rows[bestIndex])) {
          if (solutions.length >= maxSolutions) return;
          const newRows = rows.map((s) => new Set(s));
          const newCols = cols.map((s) => new Set(s));
          newRows[bestIndex] = new Set([candidate]);
          if (propagate(newRows, newCols)) dfs(newRows, newCols);
        }
      } else {
        for (const candidate of Array.from(cols[bestIndex])) {
          if (solutions.length >= maxSolutions) return;
          const newRows = rows.map((s) => new Set(s));
          const newCols = cols.map((s) => new Set(s));
          newCols[bestIndex] = new Set([candidate]);
          if (propagate(newRows, newCols)) dfs(newRows, newCols);
        }
      }
    }

    try {
      if (!propagate(rowDom, colDom)) {
        return { status: 'none', solutions: [], elapsedMs: Date.now() - start };
      }
      dfs(rowDom, colDom);
    } catch (e) {
      if (e === TIMEOUT) {
        return { status: 'timeout', solutions, elapsedMs: Date.now() - start };
      }
      throw e;
    }

    let status;
    if (solutions.length === 0) status = 'none';
    else if (solutions.length === 1) status = 'unique';
    else status = 'ambiguous';

    return { status, solutions, elapsedMs: Date.now() - start };
  }

  return { clues, solve };
});
