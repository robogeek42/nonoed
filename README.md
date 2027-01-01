# nonoed — Nonogram editor

Simple editor for Nonograms. Use arrow keys to move a red cursor, Space to fill a square, and `X` or `Delete` to clear a square. Clicking or dragging with the Draw tool paints using the selected paint colour.

Save with `S` (or the Save button) and load with `L` (or the Load button). Files are saved to the `saves/` folder in a compact binary format.

Binary save format:
- First byte: grid size
- Following bytes: one byte per grid cell (row-major order), each 0 = empty or 1 = filled

Filename extension used by default: `.bin`

Puzzle filenames use the `P<0001>` convention (for example `P0024.bin`), with
the grid size stored inside the file and catalog rather than in the name.

### Drawing tools

The toolbar below the main controls provides:

- **Draw** — click or drag to paint cells with the selected paint colour.
- **Select** — drag a rectangle over cells. With a selection you can:
  - **Copy** (`Ctrl+C`) — copy the selected pattern.
  - **Paste** (`Ctrl+V`) — paste the copied pattern with its top-left at the red
    cursor cell.
  - **Clear Selected** — set all cells in the selection to empty.
  - **Deselect** (`Esc`) — remove the selection.
  - **Rotate 90°** — rotate the selected area clockwise in place (or rotate the
    clipboard when nothing is selected).
  - **Flip H / Flip V** — flip the selected area horizontally/vertically in place
    (or flip the clipboard when nothing is selected).
- **Square** — drag to draw a rectangular/square block.
- **Circle** — drag to draw an ellipse/circle inside the dragged box.
- **Triangle** — click three points to draw a triangle between them.
- **Line** — click two points to draw a line between them.
- **Outline shapes** — toggle Square/Circle/Triangle between filled and outline drawing.
- **Paint: Black / Background** — choose whether Draw, Square, Circle and Fill
  paint black filled cells or clear cells to the white background colour.
  Right-click or Shift-click/drag is a quick background-colour override for
  Draw, Square, Circle and Fill. For Triangle/Line, Shift-click on the first
  point starts a background-colour shape, and right-click cancels pending points.
- **Fill** — click an area to flood-fill the connected matching region with the
  selected paint colour (black fills an empty region; background clears a filled
  region).
- **Undo** (`Ctrl+Z` or Undo button) — reverts the last edit. A drag stroke,
  shape, fill, paste or Clear Selected counts as one step. Undo history resets
  when creating or loading a board.
- **Mini puzzle view** — a small live preview beside the grid showing the
  puzzle picture without grid lines or cursor; it updates as you draw, fill,
  paste, undo, load or create a puzzle.

Editing with any tool clears the current uniqueness-check result.

### Updating a loaded puzzle

When you load an existing save and press Save, the save dialog lets you choose:

- **Update existing file and catalog entry** — prefilled with the loaded
  filename, title and clue, keeping the same catalog ID
- **Save as a new file and catalog entry** — generates a new filename and adds a
  new catalog entry, using the existing title/clue as a starting point

### Uniqueness checking

Use **Check Unique** to check whether the current board is a unique nonogram
solution. The result is shown below the grid:

- **UNIQUE**: exactly one solution
- **AMBIGUOUS**: at least two solutions; differing cells are highlighted in
  amber on the grid and listed by (row, column)
- **TIMEOUT**: the search exceeded the 10 second limit

The solver runs in a Web Worker so the editor stays responsive.

### Agon `.dat` and `.rgb2` export

When saving, **Also save Agon .dat and .rgb2 versions** is enabled by default.
This writes the editor `.bin` plus an Agon-compatible `.dat` and completed-puzzle
thumbnail `.rgb2` alongside it in `saves/`.

The `.dat` conversion matches `conv_bin_to_agon.c`:

- Editor `0` (empty) → Agon `2` (cross)
- Editor `1` (filled) → Agon `1` (filled)

The `.rgb2` thumbnail matches the `nonodat_to_rgb2` workflow: filled cells are
`0x00`, empty cells are `0xFF`, scaled to the game's preview sizes (10×10 ×4,
15×15 ×2, 20×20 ×2, 25×25 ×1).

### Syncing catalog, `.dat`, and `.rgb2` files to Agon

The **Sync to Agon** button writes the current catalog to the Agon data folder in
Agon's format (unquoted CSV with `.dat` filenames) and copies any new or changed
`.dat` files and their `.rgb2` thumbnails there. If a `.dat` is missing but its
`.bin` exists, it is converted automatically; `.rgb2` files are generated from
the `.dat` data. Identical files are left untouched.

Configure the Agon data folder in one of these ways:

- Set the `AGON_DATA_DIR` environment variable, or
- Create `.agon-sync.json` in the nonoed folder:

```json
{ "dataDir": "/mnt/c/Users/assif/Documents/Default Project/nono_agonc/data" }
```

Agon's catalog reader is limited to five unquoted comma-separated fields and
80-byte lines, so titles/clues containing commas or quotes, or catalog lines
longer than 78 characters, are rejected with an error before syncing.

Run locally:

```bash
npm install
npm start
# then open http://localhost:3002
```

### Access from a phone / another device on the LAN (WSL)

When nonoed runs in WSL, Windows only forwards `localhost` on `[::1]`, so other
devices on the Wi-Fi can't connect directly. With `npm start` running in WSL,
start the Windows-side LAN proxy:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File \\wsl.localhost\Ubuntu\home\assif\nonoed\start-lan-proxy.ps1
```

Then open `http://<Windows-PC-LAN-IP>:3002/` on the phone (for example
`http://192.168.1.199:3002/`). The proxy can also be run directly from
Windows:

```powershell
node \\wsl.localhost\Ubuntu\home\assif\nonoed\tools\lan-proxy.js
```

The proxy listens on `0.0.0.0:3002` and forwards to the WSL localhost relay on
`[::1]:3002`. It relies on Windows Firewall allowing Node.js inbound
connections (on a Private or Public network).
