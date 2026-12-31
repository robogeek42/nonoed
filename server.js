const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3002;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const PUBLIC_DIR = path.join(__dirname, 'public');
const SAVES_DIR = path.join(__dirname, 'saves');
const PUZZLES_FILE = path.join(__dirname, 'puzzles.txt');

if (!fs.existsSync(SAVES_DIR)) fs.mkdirSync(SAVES_DIR, { recursive: true });

app.use(express.static(PUBLIC_DIR));

app.get('/saves', (req, res) => {
  fs.readdir(SAVES_DIR, (err, files) => {
    if (err) return res.status(500).json({ error: 'failed to list saves' });
    const binFiles = files.filter(f => f.endsWith('.bin'));
    res.json(binFiles);
  });
});

app.get('/load', (req, res) => {
  const name = req.query.name;
  if (!name) return res.status(400).json({ error: 'missing name' });
  const safe = path.basename(name);
  const file = path.join(SAVES_DIR, safe);
  fs.stat(file, (err, st) => {
    if (err) return res.status(404).json({ error: 'not found' });
    res.sendFile(file);
  });
});

function csvEscape(value){
  const v = String(value ?? '');
  return '"' + v.replace(/"/g, '""') + '"';
}

function getCatalogFilePath(name){
  const targetName = path.basename(name || 'puzzles.txt');
  return path.join(__dirname, targetName);
}

function readCatalog(filePath = PUZZLES_FILE){
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    return lines.slice(1).map((line) => {
      const parts = line.split(',');
      if (parts.length < 5) return null;
      return {
        id: Number(parts[0]),
        size: Number(parts[1]),
        filename: parts[2].replace(/^"|"$/g, '').trim(),
        title: parts[3].replace(/^"|"$/g, '').trim(),
        clue: parts.slice(4).join(',').replace(/^"|"$/g, '').trim()
      };
    }).filter(Boolean);
  } catch (e) {
    return [];
  }
}

function listCatalogFiles(){
  try {
    return fs.readdirSync(__dirname)
      .filter((name) => name.toLowerCase().endsWith('.txt'))
      .sort((a, b) => a.localeCompare(b));
  } catch (e) {
    return [];
  }
}

function serializeCatalog(entries){
  const lines = ['' + entries.length];
  for (const entry of entries) {
    lines.push([entry.id, entry.size, csvEscape(entry.filename), csvEscape(entry.title), csvEscape(entry.clue)].join(','));
  }
  return lines.join('\n') + '\n';
}

app.get('/catalogs', (req, res) => {
  res.json(listCatalogFiles());
});

app.get('/catalog', (req, res) => {
  const name = req.query.name || 'puzzles.txt';
  const filePath = getCatalogFilePath(name);
  res.json(readCatalog(filePath));
});

app.post('/catalog/export', express.json(), (req, res) => {
  const filename = (req.body && req.body.filename) || 'puzzles.txt';
  const catalogName = (req.body && req.body.catalog) || 'puzzles.txt';
  const target = path.join(__dirname, path.basename(filename));
  const source = getCatalogFilePath(catalogName);
  const csv = serializeCatalog(readCatalog(source));
  fs.writeFile(target, csv, 'utf8', (err) => {
    if (err) return res.status(500).json({ error: 'catalog export failed' });
    res.json({ ok: true, filename: path.basename(target) });
  });
});

app.post('/catalog', express.json(), (req, res) => {
  const body = req.body || {};
  const filename = body.filename || '';
  const title = body.title || '';
  const clue = body.clue || '';
  const size = Number(body.size) || 10;
  const catalogName = body.catalog || 'puzzles.txt';
  if (!filename) return res.status(400).json({ error: 'missing filename' });

  const target = getCatalogFilePath(catalogName);
  const entries = readCatalog(target);
  const normalizedName = path.basename(filename).endsWith('.bin') ? path.basename(filename) : path.basename(filename) + '.bin';

  let row;
  let updated;
  if (body.update && body.id != null) {
    const existingIndex = entries.findIndex((entry) => Number(entry.id) === Number(body.id));
    if (existingIndex < 0) return res.status(404).json({ error: 'catalog entry not found' });
    row = {
      ...entries[existingIndex],
      size,
      filename: normalizedName,
      title,
      clue
    };
    updated = entries.map((entry, idx) => idx === existingIndex ? row : entry);
  } else {
    const nextId = entries.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
    row = { id: nextId, size, filename: normalizedName, title, clue };
    updated = [...entries, row];
  }

  fs.writeFile(target, serializeCatalog(updated), 'utf8', (err) => {
    if (err) return res.status(500).json({ error: 'catalog write failed' });
    res.json({ ok: true, entry: row, updated: Boolean(body.update && body.id != null) });
  });
});

// Convert the editor .bin format (0 = empty, 1 = filled) to the Agon puzzle
// format (1 = filled, 2 = crossed/empty). Mirrors conv_bin_to_agon.c.
function binBufferToAgon(buffer) {
  if (!buffer || buffer.length === 0) return Buffer.alloc(0);
  const out = Buffer.alloc(buffer.length);
  out[0] = buffer[0];
  for (let i = 1; i < buffer.length; i++) {
    switch (buffer[i]) {
      case 0: out[i] = 2; break;
      case 1: out[i] = 1; break;
      default: out[i] = 0; break;
    }
  }
  return out;
}

// binary save endpoint: POST /save?name=filename[&agon=1]
app.post('/save', express.raw({ type: 'application/octet-stream', limit: '50mb' }), (req, res) => {
  const name = req.query.name || (req.body && req.body.name);
  if (!name) return res.status(400).json({ error: 'missing name' });
  const safe = path.basename(name);
  const file = path.join(SAVES_DIR, safe);
  if (req.is('application/octet-stream')){
    fs.writeFile(file, req.body, (err) => {
      if (err) return res.status(500).json({ error: 'failed to save' });

      const wantAgon = req.query.agon === '1' || req.query.agon === 'true';
      if (!wantAgon) {
        return res.json({ ok: true, file: safe });
      }

      const baseName = path.basename(safe, path.extname(safe));
      const datName = baseName + '.dat';
      const datFile = path.join(SAVES_DIR, datName);
      fs.writeFile(datFile, binBufferToAgon(req.body), (err2) => {
        if (err2) return res.status(500).json({ error: 'failed to save Agon .dat' });
        res.json({ ok: true, file: safe, datFile: datName });
      });
    });
  } else {
    // fallback: JSON body
    const body = req.body;
    if (!body || !body.name || !body.board) return res.status(400).json({ error: 'missing fields' });
    const filename = path.join(SAVES_DIR, path.basename(body.name));
    fs.writeFile(filename, JSON.stringify(body, null, 2), (err) => {
      if (err) return res.status(500).json({ error: 'failed to save' });
      res.json({ ok: true, file: path.basename(filename) });
    });
  }
});

app.listen(PORT, () => {
  console.log(`nonoed server listening on http://localhost:${PORT}`);
});
