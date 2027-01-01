// nonoed frontend
const canvas = document.getElementById('grid');
const ctx = canvas.getContext('2d');
const miniPreview = document.getElementById('miniPreview');
const miniCtx = miniPreview ? miniPreview.getContext('2d') : null;
const sizeSelect = document.getElementById('sizeSelect');
const newBtn = document.getElementById('newBtn');
const saveBtn = document.getElementById('saveBtn');
const checkUniqueBtn = document.getElementById('checkUniqueBtn');
const uniquenessPanel = document.getElementById('uniquenessPanel');
const saveAgonDat = document.getElementById('saveAgonDat');
const saveModeSection = document.getElementById('saveModeSection');
const saveModeUpdate = document.getElementById('saveModeUpdate');
const saveModeNew = document.getElementById('saveModeNew');
const saveExistingName = document.getElementById('saveExistingName');
const toolStatus = document.getElementById('toolStatus');
const toolButtons = Array.from(document.querySelectorAll('.tool-btn'));
const copySelectionBtn = document.getElementById('copySelectionBtn');
const pasteBtn = document.getElementById('pasteBtn');
const clearSelectionBtn = document.getElementById('clearSelectionBtn');
const deselectBtn = document.getElementById('deselectBtn');
const shapeOutlineToggle = document.getElementById('shapeOutline');
const paintBlackRadio = document.getElementById('paintBlack');
const paintBackgroundRadio = document.getElementById('paintBackground');
const rotateSelBtn = document.getElementById('rotateSelBtn');
const flipHSelBtn = document.getElementById('flipHSelBtn');
const flipVSelBtn = document.getElementById('flipVSelBtn');
const undoBtn = document.getElementById('undoBtn');
const loadBtn = document.getElementById('loadBtn');
const listBtn = document.getElementById('listBtn');
const saveCatalogBtn = document.getElementById('saveCatalogBtn');
const syncAgonBtn = document.getElementById('syncAgonBtn');
const loadDialog = document.getElementById('loadDialog');
const saveList = document.getElementById('saveList');
const closeLoadDialog = document.getElementById('closeLoadDialog');
const saveDialog = document.getElementById('saveDialog');
const closeSaveDialog = document.getElementById('closeSaveDialog');
const cancelSaveDialog = document.getElementById('cancelSaveDialog');
const saveForm = document.getElementById('saveForm');
const saveFilename = document.getElementById('saveFilename');
const saveTitle = document.getElementById('saveTitle');
const saveClue = document.getElementById('saveClue');
const catalogDialog = document.getElementById('catalogDialog');
const closeCatalogDialog = document.getElementById('closeCatalogDialog');
const cancelCatalogDialog = document.getElementById('cancelCatalogDialog');
const catalogForm = document.getElementById('catalogForm');
const catalogFilename = document.getElementById('catalogFilename');
const loadedFileLabel = document.getElementById('loadedFileLabel');
const catalogCountLabel = document.getElementById('catalogCountLabel');
const currentCatalogLabel = document.getElementById('currentCatalogLabel');
const catalogSelect = document.getElementById('catalogSelect');
const loadCatalogBtn = document.getElementById('loadCatalogBtn');
const generateNameBtn = document.getElementById('generateNameBtn');

let N = parseInt(sizeSelect.value, 10);
let board = createBoard(N);
let cursor = { x: 0, y: 0 };
let loadedFileName = 'No file loaded';
let loadedCatalogEntry = null;
let currentCatalogName = 'puzzles.txt';
let currentCatalogEntries = [];
let uniqueCheck = { status: 'unchecked' };
let uniqueWorker = null;
let uniqueRequestId = 0;
let currentTool = 'draw';
let selection = null;
let clipboard = null;
let dragState = null;
let pendingPoints = [];
let pendingPaint = 1;
let hoverCell = null;
let shapeOutline = false;
let paintValue = 1;
let toolMessage = 'Draw: click or drag to paint black cells.';
const MAX_UNDO = 100;
let undoStack = [];

// states: 0 = empty, 1 = filled

function createBoard(n){
  const b = new Array(n);
  for(let i=0;i<n;i++) b[i] = new Array(n).fill(0);
  return b;
}

function resizeCanvas(){
  const size = Math.min(720, Math.max(360, N * 24));
  canvas.width = size;
  canvas.height = size;
}

function clearUniqueCheck(){
  if (uniqueWorker) {
    uniqueWorker.terminate();
    uniqueWorker = null;
  }
  uniqueRequestId++;
  if (checkUniqueBtn) checkUniqueBtn.disabled = false;
  uniqueCheck = { status: 'unchecked' };
}

function computeDiffCells(solutions){
  if (!solutions || solutions.length < 2) return [];
  const n = solutions[0].length;
  const cells = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const first = solutions[0][y][x];
      for (let i = 1; i < solutions.length; i++) {
        if (solutions[i][y][x] !== first) {
          cells.push([x, y]);
          break;
        }
      }
    }
  }
  return cells;
}

function renderUniquenessPanel(){
  if (!uniquenessPanel) return;
  const u = uniqueCheck || { status: 'unchecked' };
  uniquenessPanel.className = 'uniqueness-panel';

  if (u.status === 'running') {
    uniquenessPanel.classList.add('running');
    uniquenessPanel.textContent = 'Uniqueness: checking…';
    return;
  }
  if (u.status === 'unique') {
    uniquenessPanel.classList.add('unique');
    uniquenessPanel.textContent = 'Uniqueness: UNIQUE (' + N + '×' + N + ', ' + Math.round(u.elapsedMs || 0) + ' ms)';
    return;
  }
  if (u.status === 'ambiguous') {
    uniquenessPanel.classList.add('ambiguous');
    const count = Array.isArray(u.solutions) ? u.solutions.length : 0;
    const cells = Array.isArray(u.diffCells) ? u.diffCells : [];
    let text = 'Uniqueness: AMBIGUOUS — at least ' + count + ' solutions (' + N + '×' + N + ', ' + Math.round(u.elapsedMs || 0) + ' ms)';
    if (cells.length) {
      text += '\n' + cells.length + ' differing cell(s) highlighted in amber (row, col): ';
      text += cells.slice(0, 120).map(([x, y]) => '(' + (y + 1) + ',' + (x + 1) + ')').join(', ');
      if (cells.length > 120) text += ', …';
    }
    uniquenessPanel.textContent = text;
    return;
  }
  if (u.status === 'timeout') {
    uniquenessPanel.classList.add('timeout');
    uniquenessPanel.textContent = 'Uniqueness: TIMEOUT after ' + Math.round(u.elapsedMs || 0) + ' ms — the search may be too large to check quickly.';
    return;
  }
  if (u.status === 'none') {
    uniquenessPanel.classList.add('error');
    uniquenessPanel.textContent = 'Uniqueness: NO SOLUTION found.';
    return;
  }
  if (u.status === 'error') {
    uniquenessPanel.classList.add('error');
    uniquenessPanel.textContent = 'Uniqueness: ERROR — ' + (u.message || 'solver failed');
    return;
  }
  uniquenessPanel.textContent = 'Uniqueness: not checked';
}

function runUniquenessCheck(){
  if (uniqueWorker) {
    uniqueWorker.terminate();
    uniqueWorker = null;
  }
  const id = ++uniqueRequestId;
  uniqueCheck = { status: 'running' };
  if (checkUniqueBtn) checkUniqueBtn.disabled = true;
  renderUniquenessPanel();

  const timeoutMs = 10000;
  const worker = new Worker('solver-worker.js');
  uniqueWorker = worker;

  const watchdog = setTimeout(() => {
    if (uniqueRequestId !== id) return;
    worker.terminate();
    uniqueWorker = null;
    if (checkUniqueBtn) checkUniqueBtn.disabled = false;
    uniqueCheck = { status: 'timeout', elapsedMs: timeoutMs, solutions: [] };
    draw();
  }, timeoutMs + 1000);

  worker.onmessage = (event) => {
    if (uniqueRequestId !== id || !event.data || event.data.id !== id) return;
    clearTimeout(watchdog);
    worker.terminate();
    uniqueWorker = null;
    if (checkUniqueBtn) checkUniqueBtn.disabled = false;
    const result = event.data;
    if (result.status === 'ambiguous' && Array.isArray(result.solutions)) {
      result.diffCells = computeDiffCells(result.solutions);
    }
    uniqueCheck = result;
    draw();
  };

  worker.onerror = (event) => {
    if (uniqueRequestId !== id) return;
    clearTimeout(watchdog);
    worker.terminate();
    uniqueWorker = null;
    if (checkUniqueBtn) checkUniqueBtn.disabled = false;
    uniqueCheck = {
      status: 'error',
      message: event.message || 'worker failed to load or run',
      solutions: [],
      elapsedMs: 0
    };
    draw();
  };

  worker.postMessage({
    id,
    grid: board.map((row) => row.slice()),
    maxSolutions: 2,
    timeoutMs
  });
}

function renderMiniPreview(){
  if (!miniPreview || !miniCtx) return;
  const width = miniPreview.width;
  const height = miniPreview.height;
  const cellW = width / N;
  const cellH = height / N;
  miniCtx.imageSmoothingEnabled = false;
  miniCtx.clearRect(0, 0, width, height);
  miniCtx.fillStyle = '#fff';
  miniCtx.fillRect(0, 0, width, height);
  miniCtx.fillStyle = '#000';
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (board[y][x] !== 1) continue;
      const x0 = Math.round(x * cellW);
      const y0 = Math.round(y * cellH);
      const x1 = Math.round((x + 1) * cellW);
      const y1 = Math.round((y + 1) * cellH);
      miniCtx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }
}

function draw(){
  resizeCanvas();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const size = Math.min(720, Math.max(360, N * 24));
  const gridSize = size;
  const cell = gridSize / N;

  // draw cells
  for(let y=0;y<N;y++){
    for(let x=0;x<N;x++){
      const val = board[y][x];
      const px = x*cell, py = y*cell;
      if(val === 1){
        ctx.fillStyle = '#000';
        ctx.fillRect(px,py,cell,cell);
      } else {
        ctx.fillStyle = '#fff';
        ctx.fillRect(px,py,cell,cell);
      }
    }
  }

  // highlight cells that vary between alternate solutions
  if (uniqueCheck.status === 'ambiguous' && Array.isArray(uniqueCheck.diffCells)) {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
    for (const [x, y] of uniqueCheck.diffCells) {
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }

  // shape preview while dragging
  if (dragState && (dragState.tool === 'square' || dragState.tool === 'circle')) {
    const previewCells = getShapeCells(dragState.tool, dragState.startX, dragState.startY, dragState.curX, dragState.curY);
    ctx.fillStyle = dragState.paintValue ? 'rgba(59, 130, 246, 0.35)' : 'rgba(239, 68, 68, 0.30)';
    for (const [x, y] of previewCells) {
      if (x >= 0 && x < N && y >= 0 && y < N) ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }

  // line/triangle point-pick preview
  if (!dragState && (currentTool === 'triangle' || currentTool === 'line') && pendingPoints.length && hoverCell) {
    let previewCells = [];
    if (currentTool === 'line' && pendingPoints.length === 1) {
      previewCells = lineCells(pendingPoints[0].x, pendingPoints[0].y, hoverCell.x, hoverCell.y);
    } else if (currentTool === 'triangle') {
      if (pendingPoints.length === 1) {
        previewCells = lineCells(pendingPoints[0].x, pendingPoints[0].y, hoverCell.x, hoverCell.y);
      } else if (pendingPoints.length === 2) {
        previewCells = getTriangleCells(pendingPoints[0], pendingPoints[1], hoverCell, shapeOutline);
      }
    }
    ctx.fillStyle = pendingPaint ? 'rgba(59, 130, 246, 0.30)' : 'rgba(239, 68, 68, 0.25)';
    for (const [x, y] of previewCells) {
      if (x >= 0 && x < N && y >= 0 && y < N) ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }

  // selection/tool drag fill
  const activeSelection = getActiveSelection();
  if (activeSelection) {
    ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
    ctx.fillRect(
      activeSelection.x0 * cell,
      activeSelection.y0 * cell,
      (activeSelection.x1 - activeSelection.x0 + 1) * cell,
      (activeSelection.y1 - activeSelection.y0 + 1) * cell
    );
  }

  // draw grid lines
  for(let i=0;i<=N;i++){
    const pos = i * cell;
    ctx.beginPath();
    if(i % 5 === 0){
      ctx.strokeStyle = '#2b7bd3'; ctx.lineWidth = 2;
    } else {
      ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1;
    }
    ctx.moveTo(Math.round(pos)-0.5, 0);
    ctx.lineTo(Math.round(pos)-0.5, gridSize);
    ctx.stroke();

    ctx.beginPath();
    if(i % 5 === 0){
      ctx.strokeStyle = '#2b7bd3'; ctx.lineWidth = 2;
    } else {
      ctx.strokeStyle = '#cccccc'; ctx.lineWidth = 1;
    }
    ctx.moveTo(0, Math.round(pos)-0.5);
    ctx.lineTo(gridSize, Math.round(pos)-0.5);
    ctx.stroke();
  }

  // selection outline and shape drag outline
  if (activeSelection) {
    const sx = activeSelection.x0 * cell;
    const sy = activeSelection.y0 * cell;
    const sw = (activeSelection.x1 - activeSelection.x0 + 1) * cell;
    const sh = (activeSelection.y1 - activeSelection.y0 + 1) * cell;
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, sw - 2, sh - 2);
  }
  if (dragState && (dragState.tool === 'square' || dragState.tool === 'circle')) {
    const r = normalizeRect(dragState.startX, dragState.startY, dragState.curX, dragState.curY);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(r.x0 * cell + 1, r.y0 * cell + 1, (r.x1 - r.x0 + 1) * cell - 2, (r.y1 - r.y0 + 1) * cell - 2);
    ctx.setLineDash([]);
  }

  // pending point markers for line/triangle
  if (pendingPoints.length) {
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    for (const p of pendingPoints) {
      ctx.strokeRect(p.x * cell + 2, p.y * cell + 2, cell - 4, cell - 4);
    }
  }

  // draw cursor
  ctx.strokeStyle = 'red';
  ctx.lineWidth = 2;
  ctx.strokeRect(cursor.x*cell + 1, cursor.y*cell + 1, cell-2, cell-2);

  renderMiniPreview();
  renderUniquenessPanel();
  renderToolStatus();
}

function clampCursor(){
  cursor.x = Math.max(0, Math.min(N-1, cursor.x));
  cursor.y = Math.max(0, Math.min(N-1, cursor.y));
}

function normalizeRect(x0, y0, x1, y1){
  return {
    x0: Math.min(x0, x1),
    y0: Math.min(y0, y1),
    x1: Math.max(x0, x1),
    y1: Math.max(y0, y1)
  };
}

function getActiveSelection(){
  if (dragState && dragState.tool === 'select') {
    return normalizeRect(dragState.startX, dragState.startY, dragState.curX, dragState.curY);
  }
  return selection;
}

function getShapeCells(tool, x0, y0, x1, y1, outline){
  const r = normalizeRect(x0, y0, x1, y1);
  if (typeof outline === 'undefined') outline = shapeOutline;

  if (tool === 'square') {
    const cells = [];
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        if (!outline || x === r.x0 || x === r.x1 || y === r.y0 || y === r.y1) {
          cells.push([x, y]);
        }
      }
    }
    return cells;
  }

  if (tool === 'circle') {
    const width = r.x1 - r.x0 + 1;
    const height = r.y1 - r.y0 + 1;
    const cx = r.x0 + width / 2;
    const cy = r.y0 + height / 2;
    const rx = width / 2;
    const ry = height / 2;
    const filled = [];
    const inShape = new Set();
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const nx = ((x + 0.5) - cx) / rx;
        const ny = ((y + 0.5) - cy) / ry;
        if (nx * nx + ny * ny <= 1.0001) {
          filled.push([x, y]);
          inShape.add(x + ',' + y);
        }
      }
    }
    if (!outline) return filled;
    const outlineCells = [];
    for (const [x, y] of filled) {
      let isEdge = false;
      for (let dy = -1; dy <= 1 && !isEdge; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (!inShape.has((x + dx) + ',' + (y + dy))) {
            isEdge = true;
            break;
          }
        }
      }
      if (isEdge) outlineCells.push([x, y]);
    }
    return outlineCells;
  }
  return [];
}

function getTriangleCells(p0, p1, p2, outline){
  if (typeof outline === 'undefined') outline = shapeOutline;
  const ax = p0.x + 0.5, ay = p0.y + 0.5;
  const bx = p1.x + 0.5, by = p1.y + 0.5;
  const cx = p2.x + 0.5, cy = p2.y + 0.5;
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

  if (Math.abs(area) < 1e-9) {
    const unique = new Map();
    for (const cells of [
      lineCells(p0.x, p0.y, p1.x, p1.y),
      lineCells(p1.x, p1.y, p2.x, p2.y),
      lineCells(p2.x, p2.y, p0.x, p0.y)
    ]) {
      for (const [x, y] of cells) unique.set(x + ',' + y, [x, y]);
    }
    return Array.from(unique.values());
  }

  const minX = Math.max(0, Math.min(p0.x, p1.x, p2.x));
  const maxX = Math.min(N - 1, Math.max(p0.x, p1.x, p2.x));
  const minY = Math.max(0, Math.min(p0.y, p1.y, p2.y));
  const maxY = Math.min(N - 1, Math.max(p0.y, p1.y, p2.y));

  const filled = [];
  const inShape = new Set();
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const e0 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      const e1 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
      const e2 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
      const inside = area > 0
        ? (e0 >= -1e-9 && e1 >= -1e-9 && e2 >= -1e-9)
        : (e0 <= 1e-9 && e1 <= 1e-9 && e2 <= 1e-9);
      if (inside) {
        filled.push([x, y]);
        inShape.add(x + ',' + y);
      }
    }
  }
  if (!outline) return filled;

  const outlineCells = [];
  for (const [x, y] of filled) {
    let isEdge = false;
    for (let dy = -1; dy <= 1 && !isEdge; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (!inShape.has((x + dx) + ',' + (y + dy))) {
          isEdge = true;
          break;
        }
      }
    }
    if (isEdge) outlineCells.push([x, y]);
  }
  return outlineCells;
}

function paintCells(cells, value){
  let changed = false;
  for (const [x, y] of cells) {
    if (x < 0 || x >= N || y < 0 || y >= N) continue;
    if (board[y][x] !== value) {
      changed = true;
      break;
    }
  }
  if (!changed) return false;
  pushUndo();
  clearUniqueCheck();
  for (const [x, y] of cells) {
    if (x < 0 || x >= N || y < 0 || y >= N) continue;
    board[y][x] = value;
  }
  return true;
}

function toolInstruction(tool){
  const style = shapeOutline ? 'outline' : 'filled';
  const colour = paintValue ? 'black' : 'background';
  switch (tool) {
    case 'select': return 'Select: drag to select a rectangle, then Copy, Paste or Clear Selected.';
    case 'square': return 'Square: drag to draw a ' + style + ' ' + colour + ' rectangle/square. Right-click or Shift = background.';
    case 'circle': return 'Circle: drag to draw a ' + style + ' ' + colour + ' ellipse/circle. Right-click or Shift = background.';
    case 'triangle': return 'Triangle: click 3 points to draw a ' + style + ' ' + colour + ' triangle. Shift-click starts background; right-click cancels.';
    case 'line': return 'Line: click 2 points to draw a ' + colour + ' line. Shift-click starts background; right-click cancels.';
    case 'fill': return 'Fill: click an area to flood-fill it with ' + colour + '. Right-click or Shift = background.';
    default: return 'Draw: click or drag to paint ' + colour + ' cells. Right-click or Shift = background.';
  }
}

function renderToolStatus(){
  if (!toolStatus) return;
  const parts = [toolMessage || toolInstruction(currentTool)];
  if (selection) {
    const w = selection.x1 - selection.x0 + 1;
    const h = selection.y1 - selection.y0 + 1;
    parts.push('Selection: ' + w + '×' + h + ' at row ' + (selection.y0 + 1) + ', col ' + (selection.x0 + 1) + '.');
  }
  if (clipboard) {
    parts.push('Clipboard: ' + clipboard.width + '×' + clipboard.height + '.');
  }
  toolStatus.textContent = parts.join(' ');
}

function setToolMessage(message){
  toolMessage = message;
  renderToolStatus();
}

function setTool(tool){
  currentTool = tool;
  dragState = null;
  pendingPoints = [];
  pendingPaint = paintValue;
  hoverCell = null;
  toolMessage = toolInstruction(tool);
  if (toolButtons.length) {
    toolButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
  }
  renderToolStatus();
  draw();
}

function clearSelectionState(){
  selection = null;
  dragState = null;
  pendingPoints = [];
  pendingPaint = paintValue;
  hoverCell = null;
}

function updateUndoButton(){
  if (undoBtn) undoBtn.disabled = undoStack.length === 0;
}

function pushUndo(){
  undoStack.push(board.map((row) => row.slice()));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  updateUndoButton();
}

function resetUndoHistory(){
  undoStack = [];
  updateUndoButton();
}

function undoLastAction(){
  if (!undoStack.length) {
    setToolMessage('Nothing to undo.');
    return;
  }
  board = undoStack.pop();
  dragState = null;
  pendingPoints = [];
  pendingPaint = paintValue;
  hoverCell = null;
  clearUniqueCheck();
  updateUndoButton();
  setToolMessage('Undid last action.');
  draw();
  canvas.focus();
}

function eventToCell(e, clamp){
  const rect = canvas.getBoundingClientRect();
  const scaleX = rect.width ? canvas.width / rect.width : 1;
  const scaleY = rect.height ? canvas.height / rect.height : 1;
  const relX = (e.clientX - rect.left) * scaleX;
  const relY = (e.clientY - rect.top) * scaleY;
  const size = Math.min(720, Math.max(360, N * 24));
  const cell = size / N;
  let x = Math.floor(relX / cell);
  let y = Math.floor(relY / cell);
  const inside = x >= 0 && x < N && y >= 0 && y < N && relX >= 0 && relY >= 0;
  if (clamp) {
    x = Math.max(0, Math.min(N - 1, x));
    y = Math.max(0, Math.min(N - 1, y));
  }
  return { x, y, inside };
}

function floodFill(startX, startY, fillValue){
  const target = board[startY][startX];
  if (target === fillValue) return 0;
  const stack = [[startX, startY]];
  let count = 0;
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || x >= N || y < 0 || y >= N) continue;
    if (board[y][x] !== target) continue;
    board[y][x] = fillValue;
    count++;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return count;
}

function copySelection(){
  if (!selection) {
    setToolMessage('Select a rectangle first.');
    return;
  }
  const width = selection.x1 - selection.x0 + 1;
  const height = selection.y1 - selection.y0 + 1;
  const cells = [];
  for (let y = selection.y0; y <= selection.y1; y++) {
    const row = [];
    for (let x = selection.x0; x <= selection.x1; x++) row.push(board[y][x] ? 1 : 0);
    cells.push(row);
  }
  clipboard = { width, height, cells };
  setToolMessage('Copied ' + width + '×' + height + ' cells.');
  renderToolStatus();
}

function pasteClipboard(){
  if (!clipboard) {
    setToolMessage('Nothing copied yet. Use Select and Copy first.');
    return;
  }
  const destX = cursor.x;
  const destY = cursor.y;
  let changes = 0;
  for (let y = 0; y < clipboard.height; y++) {
    for (let x = 0; x < clipboard.width; x++) {
      const tx = destX + x;
      const ty = destY + y;
      if (tx < 0 || tx >= N || ty < 0 || ty >= N) continue;
      const val = clipboard.cells[y][x] ? 1 : 0;
      if (board[ty][tx] !== val) changes++;
    }
  }
  if (changes > 0) pushUndo();
  clearUniqueCheck();
  let pasted = 0;
  for (let y = 0; y < clipboard.height; y++) {
    for (let x = 0; x < clipboard.width; x++) {
      const tx = destX + x;
      const ty = destY + y;
      if (tx < 0 || tx >= N || ty < 0 || ty >= N) continue;
      board[ty][tx] = clipboard.cells[y][x] ? 1 : 0;
      pasted++;
    }
  }
  const x1 = Math.min(N - 1, destX + clipboard.width - 1);
  const y1 = Math.min(N - 1, destY + clipboard.height - 1);
  selection = normalizeRect(destX, destY, x1, y1);
  setToolMessage('Pasted ' + clipboard.width + '×' + clipboard.height + ' cells at row ' + (destY + 1) + ', col ' + (destX + 1) + '.');
  draw();
}

function transformMatrix(matrix, kind){
  const height = matrix.length;
  const width = height ? matrix[0].length : 0;
  if (!height || !width) return matrix;
  if (kind === 'flipH') {
    return matrix.map((row) => row.slice().reverse());
  }
  if (kind === 'flipV') {
    return matrix.slice().reverse().map((row) => row.slice());
  }
  if (kind === 'rotate') {
    const out = [];
    for (let x = 0; x < width; x++) out.push(new Array(height).fill(0));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        out[x][height - 1 - y] = matrix[y][x];
      }
    }
    return out;
  }
  return matrix;
}

function transformLabel(kind){
  if (kind === 'rotate') return 'Rotated';
  if (kind === 'flipH') return 'Flipped horizontally';
  return 'Flipped vertically';
}

function transformSelectionOrClipboard(kind){
  if (selection) {
    const w = selection.x1 - selection.x0 + 1;
    const h = selection.y1 - selection.y0 + 1;
    const input = [];
    for (let y = selection.y0; y <= selection.y1; y++) {
      const row = [];
      for (let x = selection.x0; x <= selection.x1; x++) row.push(board[y][x] ? 1 : 0);
      input.push(row);
    }
    const transformed = transformMatrix(input, kind);
    const newHeight = transformed.length;
    const newWidth = transformed[0].length;
    let destX = selection.x0;
    let destY = selection.y0;
    if (destX + newWidth > N) destX = N - newWidth;
    if (destY + newHeight > N) destY = N - newHeight;
    destX = Math.max(0, destX);
    destY = Math.max(0, destY);

    pushUndo();
    clearUniqueCheck();
    // clear the old selection rectangle, then place transformed area
    for (let y = selection.y0; y <= selection.y1; y++) {
      for (let x = selection.x0; x <= selection.x1; x++) board[y][x] = 0;
    }
    for (let y = 0; y < newHeight; y++) {
      for (let x = 0; x < newWidth; x++) {
        board[destY + y][destX + x] = transformed[y][x];
      }
    }
    selection = normalizeRect(destX, destY, destX + newWidth - 1, destY + newHeight - 1);
    cursor.x = selection.x0;
    cursor.y = selection.y0;
    setToolMessage(transformLabel(kind) + ' selection (' + newWidth + '×' + newHeight + ').');
    draw();
    return;
  }

  if (clipboard) {
    const transformed = transformMatrix(clipboard.cells, kind);
    clipboard = {
      width: transformed[0].length,
      height: transformed.length,
      cells: transformed.map((row) => row.slice())
    };
    setToolMessage(transformLabel(kind) + ' clipboard (' + clipboard.width + '×' + clipboard.height + ').');
    renderToolStatus();
    return;
  }

  setToolMessage('Select an area or copy a selection first.');
}

function clearSelected(){
  if (!selection) {
    setToolMessage('Select a rectangle first.');
    return;
  }
  let hasFilled = false;
  for (let y = selection.y0; y <= selection.y1 && !hasFilled; y++) {
    for (let x = selection.x0; x <= selection.x1; x++) {
      if (board[y][x] !== 0) {
        hasFilled = true;
        break;
      }
    }
  }
  if (hasFilled) pushUndo();
  clearUniqueCheck();
  let cleared = 0;
  for (let y = selection.y0; y <= selection.y1; y++) {
    for (let x = selection.x0; x <= selection.x1; x++) {
      if (board[y][x] !== 0) cleared++;
      board[y][x] = 0;
    }
  }
  setToolMessage('Cleared ' + cleared + ' filled cell(s) in the selection.');
  draw();
}

function finishDrag(){
  if (!dragState) return;
  const d = dragState;
  dragState = null;

  if (d.tool === 'select') {
    selection = normalizeRect(d.startX, d.startY, d.curX, d.curY);
    cursor.x = selection.x0;
    cursor.y = selection.y0;
    const w = selection.x1 - selection.x0 + 1;
    const h = selection.y1 - selection.y0 + 1;
    setToolMessage('Selected ' + w + '×' + h + ' area at row ' + (selection.y0 + 1) + ', col ' + (selection.x0 + 1) + '.');
  } else if (d.tool === 'square' || d.tool === 'circle') {
    const shapePaint = (typeof d.paintValue === 'undefined') ? paintValue : d.paintValue;
    const cells = getShapeCells(d.tool, d.startX, d.startY, d.curX, d.curY);
    const hasChange = cells.some(([x, y]) =>
      x >= 0 && x < N && y >= 0 && y < N && board[y][x] !== shapePaint
    );
    if (hasChange) pushUndo();
    clearUniqueCheck();
    for (const [x, y] of cells) {
      if (x >= 0 && x < N && y >= 0 && y < N) board[y][x] = shapePaint;
    }
    const style = shapeOutline ? 'outline ' : 'filled ';
    const colour = shapePaint ? 'black' : 'background';
    setToolMessage('Drew ' + style + d.tool + ' (' + cells.length + ' cells, ' + colour + ').');
  } else if (d.tool === 'draw') {
    setToolMessage(toolInstruction('draw'));
  }
  draw();
}

// event handlers
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

canvas.addEventListener('mousedown', (e)=>{
  if (e.button !== 0 && e.button !== 2) return;
  const rightButton = e.button === 2;
  const useBackground = rightButton || e.shiftKey;
  canvas.focus();
  const p = eventToCell(e, false);
  if (!p.inside) {
    if ((currentTool === 'triangle' || currentTool === 'line') && rightButton && pendingPoints.length) {
      pendingPoints = [];
      pendingPaint = paintValue;
      hoverCell = null;
      setToolMessage(toolInstruction(currentTool));
      draw();
    } else if (currentTool === 'select' && !rightButton) {
      selection = null;
      setToolMessage(toolInstruction(currentTool));
      draw();
    }
    return;
  }

  cursor.x = p.x;
  cursor.y = p.y;

  if (currentTool === 'triangle' || currentTool === 'line') {
    if (rightButton) {
      if (pendingPoints.length) {
        pendingPoints = [];
        pendingPaint = paintValue;
        hoverCell = { x: p.x, y: p.y };
        setToolMessage(toolInstruction(currentTool));
        draw();
      }
      e.preventDefault();
      return;
    }
    if (!pendingPoints.length) {
      pendingPaint = e.shiftKey ? 0 : paintValue;
    }
    pendingPoints.push({ x: p.x, y: p.y });
    hoverCell = { x: p.x, y: p.y };
    if (currentTool === 'triangle') {
      if (pendingPoints.length < 3) {
        setToolMessage('Triangle: point ' + pendingPoints.length + ' selected. Click point ' + (pendingPoints.length + 1) + '.');
        draw();
        e.preventDefault();
        return;
      }
      const outline = shapeOutline;
      const committedPaint = pendingPaint;
      const cells = getTriangleCells(pendingPoints[0], pendingPoints[1], pendingPoints[2], outline);
      paintCells(cells, committedPaint);
      pendingPoints = [];
      pendingPaint = paintValue;
      const style = outline ? 'outline ' : 'filled ';
      const colour = committedPaint ? 'black' : 'background';
      setToolMessage('Drew ' + style + 'triangle (' + cells.length + ' cells, ' + colour + ').');
      draw();
      e.preventDefault();
      return;
    }
    if (pendingPoints.length < 2) {
      setToolMessage('Line: start point selected. Click end point.');
      draw();
      e.preventDefault();
      return;
    }
    const committedPaint = pendingPaint;
    const cells = lineCells(pendingPoints[0].x, pendingPoints[0].y, pendingPoints[1].x, pendingPoints[1].y);
    paintCells(cells, committedPaint);
    pendingPoints = [];
    pendingPaint = paintValue;
    const colour = committedPaint ? 'black' : 'background';
    setToolMessage('Drew line (' + cells.length + ' cells, ' + colour + ').');
    draw();
    e.preventDefault();
    return;
  }

  if (currentTool === 'select') {
    if (rightButton) {
      e.preventDefault();
      return;
    }
    selection = null;
    dragState = { tool: 'select', startX: p.x, startY: p.y, curX: p.x, curY: p.y };
    setToolMessage('Drag to select a rectangle.');
    draw();
  } else if (currentTool === 'square' || currentTool === 'circle') {
    const shapePaint = useBackground ? 0 : paintValue;
    dragState = { tool: currentTool, startX: p.x, startY: p.y, curX: p.x, curY: p.y, paintValue: shapePaint };
    setToolMessage('Drag to draw a ' + currentTool + ' (' + (shapePaint ? 'black' : 'background') + ').');
    draw();
  } else if (currentTool === 'fill') {
    const fillPaint = useBackground ? 0 : paintValue;
    const hasChange = board[p.y][p.x] !== fillPaint;
    if (hasChange) pushUndo();
    clearUniqueCheck();
    const count = floodFill(p.x, p.y, fillPaint);
    setToolMessage(
      count > 0
        ? (fillPaint ? 'Filled ' : 'Cleared ') + count + ' cell(s).'
        : (fillPaint ? 'No empty area to fill at that cell.' : 'No filled area to clear at that cell.')
    );
    draw();
  } else {
    const drawValue = useBackground ? 0 : paintValue;
    const changed = board[p.y][p.x] !== drawValue;
    if (changed) pushUndo();
    clearUniqueCheck();
    board[p.y][p.x] = drawValue;
    dragState = {
      tool: 'draw',
      startX: p.x,
      startY: p.y,
      lastX: p.x,
      lastY: p.y,
      curX: p.x,
      curY: p.y,
      drawValue,
      undoPushed: changed
    };
    setToolMessage('Draw: dragging paints ' + (drawValue ? 'black' : 'background') + ' cells.');
    draw();
  }
  e.preventDefault();
});

function lineCells(x0, y0, x1, y1){
  // Bresenham line so fast mouse movement doesn't leave gaps.
  const cells = [];
  let dx = Math.abs(x1 - x0);
  let dy = Math.abs(y1 - y0);
  let sx = x0 < x1 ? 1 : -1;
  let sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  while (true) {
    if (x >= 0 && x < N && y >= 0 && y < N) cells.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return cells;
}

canvas.addEventListener('mousemove', (e)=>{
  const p = eventToCell(e, true);
  if (!dragState) {
    if (currentTool === 'triangle' || currentTool === 'line') {
      if (!hoverCell || hoverCell.x !== p.x || hoverCell.y !== p.y) {
        hoverCell = { x: p.x, y: p.y };
        if (pendingPoints.length) draw();
      }
    }
    return;
  }
  if (dragState.tool === 'draw') {
    if (p.x !== dragState.lastX || p.y !== dragState.lastY) {
      const cells = lineCells(dragState.lastX, dragState.lastY, p.x, p.y);
      const hasChange = cells.some(([x, y]) => board[y][x] !== dragState.drawValue);
      if (hasChange) {
        if (!dragState.undoPushed) {
          pushUndo();
          dragState.undoPushed = true;
        }
        for (const [x, y] of cells) board[y][x] = dragState.drawValue;
      }
      dragState.lastX = p.x;
      dragState.lastY = p.y;
      cursor.x = p.x;
      cursor.y = p.y;
      draw();
    }
    return;
  }
  if (p.x !== dragState.curX || p.y !== dragState.curY) {
    dragState.curX = p.x;
    dragState.curY = p.y;
    draw();
  }
});

window.addEventListener('mouseup', ()=>{
  finishDrag();
});

canvas.addEventListener('mouseleave', ()=>{
  if (!dragState && (currentTool === 'triangle' || currentTool === 'line')) {
    if (hoverCell) {
      hoverCell = null;
      if (pendingPoints.length) draw();
    }
  }
});

canvas.addEventListener('keydown', (e)=>{
  const key = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && (key === 'z' || key === 'Z')) {
    e.preventDefault();
    undoLastAction();
  } else if (ctrl && (key === 'c' || key === 'C')) {
    e.preventDefault();
    copySelection();
  } else if (ctrl && (key === 'v' || key === 'V')) {
    e.preventDefault();
    pasteClipboard();
  } else if (key === 'Escape') {
    dragState = null;
    selection = null;
    pendingPoints = [];
    pendingPaint = paintValue;
    hoverCell = null;
    setToolMessage(toolInstruction(currentTool));
    e.preventDefault();
    draw();
  } else if (key === 'ArrowLeft') {
    cursor.x--; clampCursor(); e.preventDefault(); draw();
  } else if (key === 'ArrowRight') {
    cursor.x++; clampCursor(); e.preventDefault(); draw();
  } else if (key === 'ArrowUp') {
    cursor.y--; clampCursor(); e.preventDefault(); draw();
  } else if (key === 'ArrowDown') {
    cursor.y++; clampCursor(); e.preventDefault(); draw();
  } else if (key === ' ') { // space -> fill
    if (board[cursor.y][cursor.x] !== 1) {
      pushUndo();
      clearUniqueCheck();
      board[cursor.y][cursor.x] = 1;
    }
    e.preventDefault(); draw();
  } else if (key === 'x' || key === 'X' || key === 'Delete') {
    if (selection) {
      clearSelected();
    } else {
      if (board[cursor.y][cursor.x] !== 0) {
        pushUndo();
        clearUniqueCheck();
        board[cursor.y][cursor.x] = 0;
      }
      draw();
    }
    e.preventDefault();
  } else if (key === 's' || key === 'S') {
    e.preventDefault(); doSave();
  } else if (key === 'l' || key === 'L') {
    e.preventDefault(); doLoad();
  }
});

if (toolButtons.length) {
  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setTool(btn.dataset.tool);
      canvas.focus();
    });
  });
}
if (copySelectionBtn) {
  copySelectionBtn.addEventListener('click', () => {
    copySelection();
    canvas.focus();
  });
}
if (pasteBtn) {
  pasteBtn.addEventListener('click', () => {
    pasteClipboard();
    canvas.focus();
  });
}
if (clearSelectionBtn) {
  clearSelectionBtn.addEventListener('click', () => {
    clearSelected();
    canvas.focus();
  });
}
if (deselectBtn) {
  deselectBtn.addEventListener('click', () => {
    selection = null;
    dragState = null;
    pendingPoints = [];
    pendingPaint = paintValue;
    hoverCell = null;
    setToolMessage(toolInstruction(currentTool));
    draw();
    canvas.focus();
  });
}
if (shapeOutlineToggle) {
  shapeOutlineToggle.addEventListener('change', () => {
    shapeOutline = shapeOutlineToggle.checked;
    toolMessage = toolInstruction(currentTool);
    draw();
    canvas.focus();
  });
}
if (undoBtn) {
  undoBtn.addEventListener('click', () => {
    undoLastAction();
  });
}
if (rotateSelBtn) {
  rotateSelBtn.addEventListener('click', () => {
    transformSelectionOrClipboard('rotate');
    canvas.focus();
  });
}
if (flipHSelBtn) {
  flipHSelBtn.addEventListener('click', () => {
    transformSelectionOrClipboard('flipH');
    canvas.focus();
  });
}
if (flipVSelBtn) {
  flipVSelBtn.addEventListener('click', () => {
    transformSelectionOrClipboard('flipV');
    canvas.focus();
  });
}
function setPaintValue(value){
  paintValue = value ? 1 : 0;
  if (paintBlackRadio) paintBlackRadio.checked = paintValue === 1;
  if (paintBackgroundRadio) paintBackgroundRadio.checked = paintValue === 0;
  if (!pendingPoints.length) pendingPaint = paintValue;
  toolMessage = toolInstruction(currentTool);
  draw();
  canvas.focus();
}
if (paintBlackRadio) paintBlackRadio.addEventListener('change', () => { if (paintBlackRadio.checked) setPaintValue(1); });
if (paintBackgroundRadio) paintBackgroundRadio.addEventListener('change', () => { if (paintBackgroundRadio.checked) setPaintValue(0); });

// UI buttons
newBtn.addEventListener('click', ()=>{
  N = parseInt(sizeSelect.value,10);
  clearUniqueCheck();
  clearSelectionState();
  resetUndoHistory();
  loadedCatalogEntry = null;
  setLoadedFileName('No file loaded');
  board = createBoard(N);
  cursor = {x:0,y:0};
  draw();
});

sizeSelect.addEventListener('change', ()=>{
  N = parseInt(sizeSelect.value,10);
  clearUniqueCheck();
  clearSelectionState();
  resetUndoHistory();
  loadedCatalogEntry = null;
  setLoadedFileName('No file loaded');
  board = createBoard(N);
  cursor = {x:0,y:0};
  draw();
});

saveBtn.addEventListener('click', openSaveDialog);
if (checkUniqueBtn) checkUniqueBtn.addEventListener('click', runUniquenessCheck);
loadBtn.addEventListener('click', doLoad);
closeLoadDialog.addEventListener('click', () => { loadDialog.classList.add('hidden'); });
closeSaveDialog.addEventListener('click', closeSaveDialogUi);
cancelSaveDialog.addEventListener('click', closeSaveDialogUi);
closeCatalogDialog.addEventListener('click', closeCatalogDialogUi);
cancelCatalogDialog.addEventListener('click', closeCatalogDialogUi);
listBtn.addEventListener('click', openLoadDialog);
saveCatalogBtn.addEventListener('click', openCatalogDialog);
if (syncAgonBtn) syncAgonBtn.addEventListener('click', syncToAgon);
loadCatalogBtn.addEventListener('click', async () => {
  if (!catalogSelect.value) return;
  await setCurrentCatalog(catalogSelect.value);
});
catalogSelect.addEventListener('change', async () => {
  if (!catalogSelect.value) return;
  await setCurrentCatalog(catalogSelect.value);
});
generateNameBtn.addEventListener('click', () => {
  if (saveFilename.readOnly) return;
  saveFilename.value = generatePuzzleFilename();
});
if (saveModeUpdate) saveModeUpdate.addEventListener('change', applySaveMode);
if (saveModeNew) saveModeNew.addEventListener('change', applySaveMode);

saveForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const filename = saveFilename.value.trim();
  const title = saveTitle.value.trim();
  const clue = saveClue.value.trim();
  if (!filename || !title || !clue) return;
  const alsoAgon = saveAgonDat ? saveAgonDat.checked : true;
  const updateExisting = loadedFileName !== 'No file loaded' &&
    saveModeUpdate && saveModeUpdate.checked;
  const entryToUpdate = updateExisting ? loadedCatalogEntry : null;
  await savePuzzle(filename, title, clue, alsoAgon, entryToUpdate);
  closeSaveDialogUi();
});

catalogForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = catalogFilename.value.trim();
  if (!name) return;
  await exportCatalog(name);
  closeCatalogDialogUi();
});

async function openLoadDialog(){
  const list = await listSavedFiles();
  currentCatalogEntries = await loadCatalogEntries(currentCatalogName);
  const catalogByName = new Map();
  currentCatalogEntries.forEach((entry) => {
    if (entry && entry.filename) catalogByName.set(String(entry.filename).toLowerCase(), entry);
  });

  saveList.innerHTML = '';
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No save files yet.';
    saveList.appendChild(empty);
    loadDialog.classList.remove('hidden');
    return;
  }

  list.forEach((name) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'save-item';

    const meta = catalogByName.get(String(name).toLowerCase());
    const fileName = document.createElement('div');
    fileName.className = 'save-item-head';
    const nameLabel = document.createElement('strong');
    nameLabel.textContent = name;
    const sizeLabel = document.createElement('span');
    sizeLabel.className = 'save-item-meta';
    sizeLabel.textContent = meta ? (String(meta.size) + '×' + String(meta.size)) : 'No catalog entry';
    fileName.appendChild(nameLabel);
    fileName.appendChild(sizeLabel);

    const title = document.createElement('div');
    title.className = 'save-item-title';
    title.textContent = meta ? (meta.title || 'Untitled puzzle') : 'Not in current catalog';

    const clue = document.createElement('div');
    clue.className = 'save-item-clue';
    clue.textContent = meta ? (meta.clue || 'No clue recorded.') : 'This save file is not listed in the current catalog.';

    btn.appendChild(fileName);
    btn.appendChild(title);
    btn.appendChild(clue);
    btn.addEventListener('click', async () => {
      loadDialog.classList.add('hidden');
      await loadByName(name);
    });
    saveList.appendChild(btn);
  });

  loadDialog.classList.remove('hidden');
}

async function listSavedFiles(){
  const res = await fetch('/saves');
  return await res.json();
}

async function refreshCatalogFiles(){
  try {
    const res = await fetch('/catalogs');
    const filenames = await res.json();
    const items = Array.isArray(filenames) ? filenames : [];
    catalogSelect.innerHTML = '';
    if (!items.length) {
      const option = document.createElement('option');
      option.value = currentCatalogName;
      option.textContent = currentCatalogName;
      catalogSelect.appendChild(option);
      return;
    }
    items.forEach((name) => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      if (name === currentCatalogName) option.selected = true;
      catalogSelect.appendChild(option);
    });
  } catch (e) {
    catalogSelect.innerHTML = '';
    const option = document.createElement('option');
    option.value = currentCatalogName;
    option.textContent = currentCatalogName;
    catalogSelect.appendChild(option);
  }
}

async function loadCatalogEntries(catalogName = currentCatalogName){
  const name = catalogName || currentCatalogName || 'puzzles.txt';
  const res = await fetch('/catalog?name=' + encodeURIComponent(name));
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function setCurrentCatalog(catalogName){
  currentCatalogName = catalogName || 'puzzles.txt';
  currentCatalogEntries = await loadCatalogEntries(currentCatalogName);
  currentCatalogLabel.textContent = 'Current catalog: ' + currentCatalogName;
  catalogFilename.value = currentCatalogName;
  await refreshCatalogFiles();
  await refreshCatalogCount();
}

async function refreshCatalogCount(){
  try {
    currentCatalogEntries = await loadCatalogEntries(currentCatalogName);
    catalogCountLabel.textContent = 'Catalog: ' + (Array.isArray(currentCatalogEntries) ? currentCatalogEntries.length : 0) + ' puzzles';
  } catch (e) {
    catalogCountLabel.textContent = 'Catalog: 0 puzzles';
  }
}

function generatePuzzleFilename(){
  const sizeValue = Number(N) || 10;
  const nextId = getNextPuzzleId();
  return String(sizeValue) + String(nextId).padStart(4, '0') + '.bin';
}

function getNextPuzzleId(){
  const entries = Array.isArray(currentCatalogEntries) ? currentCatalogEntries : [];
  let maxId = 0;
  for (const entry of entries) {
    const value = Number(entry.id);
    if (!Number.isNaN(value) && value > maxId) maxId = value;
  }
  return maxId + 1;
}

function findCatalogEntryByFilename(filename){
  if (!filename || !Array.isArray(currentCatalogEntries)) return null;
  const lower = String(filename).toLowerCase();
  return currentCatalogEntries.find((entry) =>
    entry && String(entry.filename || '').toLowerCase() === lower
  ) || null;
}

function applySaveMode(){
  if (!loadedFileName || loadedFileName === 'No file loaded') return;
  const updateMode = saveModeUpdate && saveModeUpdate.checked;
  if (updateMode) {
    saveFilename.value = loadedFileName;
    saveFilename.readOnly = true;
    if (generateNameBtn) generateNameBtn.disabled = true;
    if (loadedCatalogEntry) {
      saveTitle.value = loadedCatalogEntry.title || '';
      saveClue.value = loadedCatalogEntry.clue || '';
    }
  } else {
    saveFilename.value = generatePuzzleFilename();
    saveFilename.readOnly = false;
    if (generateNameBtn) generateNameBtn.disabled = false;
  }
}

async function openSaveDialog(){
  const hasExisting = loadedFileName && loadedFileName !== 'No file loaded';
  if (hasExisting) {
    loadedCatalogEntry = findCatalogEntryByFilename(loadedFileName);
    saveModeSection.classList.remove('hidden');
    if (saveExistingName) saveExistingName.textContent = loadedFileName;
    if (saveModeUpdate) saveModeUpdate.checked = true;
    if (saveModeNew) saveModeNew.checked = false;
    saveFilename.value = loadedFileName;
    saveFilename.readOnly = true;
    if (generateNameBtn) generateNameBtn.disabled = true;
    saveTitle.value = loadedCatalogEntry ? (loadedCatalogEntry.title || '') : '';
    saveClue.value = loadedCatalogEntry ? (loadedCatalogEntry.clue || '') : '';
  } else {
    saveModeSection.classList.add('hidden');
    saveFilename.value = generatePuzzleFilename();
    saveFilename.readOnly = false;
    if (generateNameBtn) generateNameBtn.disabled = false;
    saveTitle.value = '';
    saveClue.value = '';
  }
  if (saveAgonDat) saveAgonDat.checked = true;
  saveDialog.classList.remove('hidden');
}

function closeSaveDialogUi(){
  saveDialog.classList.add('hidden');
  saveForm.reset();
}

function openCatalogDialog(){
  catalogFilename.value = currentCatalogName || 'puzzles.txt';
  catalogDialog.classList.remove('hidden');
}

function closeCatalogDialogUi(){
  catalogDialog.classList.add('hidden');
  catalogForm.reset();
}

async function savePuzzle(filename, title, clue, alsoAgon, updateEntry){
  const normalized = filename.endsWith('.bin') ? filename : filename + '.bin';
  const buf = new ArrayBuffer(1 + N * N);
  const bytes = new Uint8Array(buf);
  bytes[0] = N;
  let idx = 1;
  for(let y=0;y<N;y++){
    for(let x=0;x<N;x++){
      bytes[idx++] = board[y][x] ? 1 : 0;
    }
  }

  const saveUrl = '/save?name=' + encodeURIComponent(normalized) + (alsoAgon ? '&agon=1' : '');
  const res = await fetch(saveUrl, { method: 'POST', headers: {'Content-Type':'application/octet-stream'}, body: bytes });
  if (!res.ok) { alert('Save failed'); return; }
  const saveResult = await res.json().catch(() => null);
  if (!saveResult || !saveResult.ok) { alert('Save failed'); return; }
  const catalogBody = { filename: normalized, title, clue, size: N, catalog: currentCatalogName };
  if (updateEntry && updateEntry.id != null) {
    catalogBody.update = true;
    catalogBody.id = updateEntry.id;
  }
  const cat = await fetch('/catalog', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(catalogBody) });
  const result = await cat.json();
  if (!result || !result.ok) { alert('Catalog update failed'); return; }
  currentCatalogEntries = await loadCatalogEntries(currentCatalogName);
  await refreshCatalogFiles();
  await refreshCatalogCount();
  if (result.entry) loadedCatalogEntry = result.entry;
  setLoadedFileName(normalized);
  const verb = catalogBody.update ? 'Updated: ' : 'Saved: ';
  let savedMessage = verb + normalized;
  if (saveResult.datFile) savedMessage += ' and ' + saveResult.datFile;
  if (saveResult.rgb2File) savedMessage += ' and ' + saveResult.rgb2File;
  alert(savedMessage);
}

async function exportCatalog(name){
  const filename = name.endsWith('.txt') ? name : name + '.txt';
  const res = await fetch('/catalog/export', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ filename, catalog: currentCatalogName }) });
  const result = await res.json();
  if (!result || !result.ok) { alert('Catalog export failed'); return; }
  await refreshCatalogFiles();
  currentCatalogName = filename;
  catalogSelect.value = currentCatalogName;
  await setCurrentCatalog(currentCatalogName);
  await refreshCatalogCount();
  alert('Catalog exported: ' + filename);
}

async function syncToAgon(){
  const res = await fetch('/agon/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ catalog: currentCatalogName })
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result || !result.ok) {
    alert((result && result.error) || 'Agon sync failed');
    return;
  }
  const lines = [];
  lines.push('Synced catalog: ' + result.entries + ' entries');
  lines.push('Target: ' + result.target);
  lines.push(result.catalogChanged ? 'puzzles.txt updated.' : 'puzzles.txt was already up to date.');
  if (result.copiedDatFiles.length) {
    lines.push('Copied/updated .dat files (' + result.copiedDatFiles.length + '): ' + result.copiedDatFiles.join(', '));
    if (result.convertedBinFiles.length) {
      lines.push('Converted from .bin: ' + result.convertedBinFiles.join(', '));
    }
  } else {
    lines.push('No .dat files needed updating.');
  }
  if (result.copiedRgb2Files.length) {
    lines.push('Copied/updated .rgb2 files (' + result.copiedRgb2Files.length + '): ' + result.copiedRgb2Files.join(', '));
  } else {
    lines.push('No .rgb2 files needed updating.');
  }
  if (result.missingDatFiles.length) {
    lines.push('Missing .dat files (not found in saves or Agon): ' + result.missingDatFiles.join(', '));
  }
  if (result.missingRgb2Files && result.missingRgb2Files.length) {
    lines.push('Missing .rgb2 files (could not generate): ' + result.missingRgb2Files.join(', '));
  }
  alert(lines.join('\n'));
}

function arrayBufferToBase64(buffer){
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  for (let i=0; i<bytes.length; i+=chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i+chunk));
  }
  return btoa(binary);
}

async function doLoad(){
  await openLoadDialog();
}

function setLoadedFileName(name){
  loadedFileName = name || 'No file loaded';
  loadedFileLabel.textContent = loadedFileName;
}

async function loadByName(name){
  const res = await fetch('/load?name=' + encodeURIComponent(name));
  if(!res.ok){ alert('Load failed'); return; }
  const arr = await res.arrayBuffer();
  parseAndLoad(arr);
  loadedCatalogEntry = findCatalogEntryByFilename(name);
  setLoadedFileName(name);
}

function base64ToArrayBuffer(base64){
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function parseAndLoad(buffer){
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 1 + 1) { alert('Invalid file size'); return; }
  const size = bytes[0];
  const payload = bytes.subarray(1);
  if (payload.length < size * size) { alert('Invalid file size'); return; }
  clearUniqueCheck();
  clearSelectionState();
  resetUndoHistory();
  N = size; sizeSelect.value = String(N);
  board = createBoard(N);
  let idx = 0;
  for(let y=0;y<N;y++){
    for(let x=0;x<N;x++){
      board[y][x] = payload[idx++] ? 1 : 0;
    }
  }
  cursor = {x:0,y:0};
  draw();
}

// initial draw
(async () => {
  await refreshCatalogFiles();
  await setCurrentCatalog(currentCatalogName);
  draw();
  canvas.focus();
})();
