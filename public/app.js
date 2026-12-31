// nonoed frontend
const canvas = document.getElementById('grid');
const ctx = canvas.getContext('2d');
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
const loadBtn = document.getElementById('loadBtn');
const listBtn = document.getElementById('listBtn');
const saveCatalogBtn = document.getElementById('saveCatalogBtn');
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
const hintPanel = document.getElementById('hintPanel');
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

// states: 0 = empty, 1 = filled

function createBoard(n){
  const b = new Array(n);
  for(let i=0;i<n;i++) b[i] = new Array(n).fill(0);
  return b;
}

function resizeCanvas(){
  const size = Math.min(720, Math.max(360, N * 24));
  const sidePad = 34;
  const bottomPad = 26;
  canvas.width = size + sidePad;
  canvas.height = size + bottomPad;
}

function longestRunLength(values){
  if (!values.length) return 0;
  let current = 1;
  let best = 1;
  for (let i = 1; i < values.length; i++) {
    if (values[i] === values[i - 1]) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

function getRunSummary(){
  const rowRuns = [];
  const colRuns = [];

  for (let y = 0; y < N; y++) {
    const row = board[y];
    rowRuns.push(longestRunLength(row));
  }

  for (let x = 0; x < N; x++) {
    const col = [];
    for (let y = 0; y < N; y++) col.push(board[y][x]);
    colRuns.push(longestRunLength(col));
  }

  const rowAvg = rowRuns.reduce((sum, v) => sum + v, 0) / Math.max(1, rowRuns.length);
  const colAvg = colRuns.reduce((sum, v) => sum + v, 0) / Math.max(1, colRuns.length);
  const avg = (rowAvg + colAvg) / 2;

  return { rowRuns, colRuns, avg };
}

function renderHintPanel(){
  const { avg } = getRunSummary();
  hintPanel.innerHTML = '';

  const summary = document.createElement('div');
  summary.className = 'grid-summary';
  summary.innerHTML = '<span class="label">Avg longest run</span><span class="value">' + avg.toFixed(1) + '</span>';
  hintPanel.appendChild(summary);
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

function draw(){
  resizeCanvas();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const { rowRuns, colRuns } = getRunSummary();
  const size = Math.min(720, Math.max(360, N * 24));
  const gridSize = size;
  const cell = gridSize / N;
  const rowLabelX = gridSize + 8;
  const colLabelY = gridSize + 18;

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

  // draw row and column run lengths adjacent to the puzzle
  ctx.fillStyle = '#1e293b';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  for (let y = 0; y < N; y++) {
    const label = String(rowRuns[y]);
    const py = y * cell + cell / 2 + 4;
    ctx.fillText(label, rowLabelX, py);
  }

  ctx.textAlign = 'center';
  for (let x = 0; x < N; x++) {
    const label = String(colRuns[x]);
    const px = x * cell + cell / 2;
    ctx.fillText(label, px, colLabelY);
  }

  // draw cursor
  ctx.strokeStyle = 'red';
  ctx.lineWidth = 2;
  ctx.strokeRect(cursor.x*cell + 1, cursor.y*cell + 1, cell-2, cell-2);

  renderHintPanel();
  renderUniquenessPanel();
}

function clampCursor(){
  cursor.x = Math.max(0, Math.min(N-1, cursor.x));
  cursor.y = Math.max(0, Math.min(N-1, cursor.y));
}

// event handlers
  canvas.addEventListener('click', (e)=>{
  const rect = canvas.getBoundingClientRect();
  const size = Math.min(720, Math.max(360, N * 24));
  const gridSize = size;
  const cell = gridSize / N;
  const relX = e.clientX - rect.left;
  const relY = e.clientY - rect.top;
  if (relX > gridSize || relY > gridSize) {
    canvas.focus();
    return;
  }
  const x = Math.floor(relX / cell);
  const y = Math.floor(relY / cell);
  if(x>=0 && x<N && y>=0 && y<N){ cursor.x = x; cursor.y = y; }
  
  // toggle on click between filled and empty
  if(x>=0 && x<N && y>=0 && y<N){
    clearUniqueCheck();
    board[y][x] = board[y][x] === 1 ? 0 : 1;
    draw();
  }
  canvas.focus();
});

canvas.addEventListener('keydown', (e)=>{
  const key = e.key;
  if(key === 'ArrowLeft'){ cursor.x--; clampCursor(); e.preventDefault(); draw(); }
  else if(key === 'ArrowRight'){ cursor.x++; clampCursor(); e.preventDefault(); draw(); }
  else if(key === 'ArrowUp'){ cursor.y--; clampCursor(); e.preventDefault(); draw(); }
  else if(key === 'ArrowDown'){ cursor.y++; clampCursor(); e.preventDefault(); draw(); }
  else if(key === ' '){ // space -> fill
    clearUniqueCheck();
    board[cursor.y][cursor.x] = 1; e.preventDefault(); draw();
  } else if(key === 'x' || key === 'X' || key === 'Delete'){
    clearUniqueCheck();
    board[cursor.y][cursor.x] = 0; draw();
  } else if(key === 's' || key === 'S'){
    e.preventDefault(); doSave();
  } else if(key === 'l' || key === 'L'){
    e.preventDefault(); doLoad();
  }
});

// UI buttons
newBtn.addEventListener('click', ()=>{
  N = parseInt(sizeSelect.value,10);
  clearUniqueCheck();
  loadedCatalogEntry = null;
  setLoadedFileName('No file loaded');
  board = createBoard(N);
  cursor = {x:0,y:0};
  draw();
});

sizeSelect.addEventListener('change', ()=>{
  N = parseInt(sizeSelect.value,10);
  clearUniqueCheck();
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

function computeLongestRun(values){
  if (!values.length) return 0;
  let best = 1;
  let run = 1;
  for (let i = 1; i < values.length; i++) {
    if (values[i] === values[i - 1]) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 1;
    }
  }
  return best;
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
  alert(verb + normalized + (saveResult.datFile ? ' and ' + saveResult.datFile : ''));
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
