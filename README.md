# nonoed — Nonogram editor

Simple editor for Nonograms. Use arrow keys to move a red cursor, Space to fill a square, and `X` or `Delete` to clear a square. Clicking a cell toggles filled/empty.

Save with `S` (or the Save button) and load with `L` (or the Load button). Files are saved to the `saves/` folder in a compact binary format.

Binary save format:
- First byte: grid size
- Following bytes: one byte per grid cell (row-major order), each 0 = empty or 1 = filled

Filename extension used by default: `.bin`

Run locally:

```bash
npm install
npm start
# starts the Electron desktop app

# If you want to run the HTTP server instead:
npm run serve
# then open http://localhost:3000
```
