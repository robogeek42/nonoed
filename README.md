# nonoed — Nonogram editor

Simple editor for Nonograms. Use arrow keys to move a red cursor, Space to fill a square, and `X` or `Delete` to clear a square. Clicking a cell toggles filled/empty.

Save with `S` (or the Save button) and load with `L` (or the Load button). Files are saved to the `saves/` folder in a compact binary format.

Binary save format:
- First byte: grid size
- Following bytes: one byte per grid cell (row-major order), each 0 = empty or 1 = filled

Filename extension used by default: `.bin`

### Uniqueness checking

Use **Check Unique** to check whether the current board is a unique nonogram
solution. The result is shown below the grid:

- **UNIQUE**: exactly one solution
- **AMBIGUOUS**: at least two solutions; differing cells are highlighted in
  amber on the grid and listed by (row, column)
- **TIMEOUT**: the search exceeded the 10 second limit

The solver runs in a Web Worker so the editor stays responsive.

### Agon `.dat` export

When saving, **Also save Agon .dat version** is enabled by default. This writes
both the editor `.bin` and an Agon-compatible `.dat` alongside it in `saves/`,
converting cells as follows (same as `conv_bin_to_agon.c`):

- Editor `0` (empty) → Agon `2` (cross)
- Editor `1` (filled) → Agon `1` (filled)

Run locally:

```bash
npm install
npm start
# then open http://localhost:3002
```
