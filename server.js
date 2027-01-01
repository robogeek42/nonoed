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
const AGON_CONFIG_FILE = path.join(__dirname, '.agon-sync.json');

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

function getAgonDataDir(){
  const fromEnv = (process.env.AGON_DATA_DIR || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const config = JSON.parse(fs.readFileSync(AGON_CONFIG_FILE, 'utf8'));
    if (config && typeof config.dataDir === 'string' && config.dataDir.trim()) {
      return config.dataDir.trim();
    }
  } catch (e) {
    // No local config file; sync stays disabled until AGON_DATA_DIR or .agon-sync.json is set.
  }
  return '';
}

function toAgonDatName(filename){
  const base = path.basename(String(filename || ''));
  const ext = path.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  return stem + '.dat';
}

// Agon's catalog reader uses plain comma-separated fields (no CSV quoting) and
// fixed 80-byte lines, so reject values it could not read back reliably.
function serializeAgonCatalog(entries){
  const lines = ['' + entries.length];
  for (const entry of entries) {
    const fields = [
      String(entry.id),
      String(entry.size),
      toAgonDatName(entry.filename),
      String(entry.title ?? ''),
      String(entry.clue ?? '')
    ];
    for (const field of fields) {
      if (/[",\r\n]/.test(field)) {
        throw new Error('Catalog entry #' + entry.id + ' contains a comma, quote or newline that Agon cannot read.');
      }
    }
    const line = fields.join(',');
    if (line.length > 78) {
      throw new Error('Catalog entry #' + entry.id + ' is too long for Agon (max 78 characters per line).');
    }
    lines.push(line);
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

app.post('/agon/sync', express.json(), (req, res) => {
  const catalogName = (req.body && req.body.catalog) || 'puzzles.txt';
  const dataDir = getAgonDataDir();
  if (!dataDir) {
    return res.status(400).json({
      error: 'Agon data folder is not configured. Set AGON_DATA_DIR or create .agon-sync.json with {"dataDir": "..."}.'
    });
  }
  if (!fs.existsSync(dataDir) || !fs.statSync(dataDir).isDirectory()) {
    return res.status(400).json({ error: 'Agon data folder does not exist: ' + dataDir });
  }

  const sourcePath = getCatalogFilePath(catalogName);
  if (!fs.existsSync(sourcePath)) {
    return res.status(404).json({ error: 'Catalog not found: ' + catalogName });
  }
  const entries = readCatalog(sourcePath);
  if (!entries.length) {
    return res.status(400).json({ error: 'Catalog is empty: ' + catalogName });
  }

  let agonCatalog;
  try {
    agonCatalog = serializeAgonCatalog(entries);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const copiedDatFiles = [];
  const convertedBinFiles = [];
  const unchangedDatFiles = [];
  const missingDatFiles = [];
  const copiedRgb2Files = [];
  const unchangedRgb2Files = [];
  const missingRgb2Files = [];

  try {
    for (const entry of entries) {
      const datName = toAgonDatName(entry.filename);
      const rgb2Name = datName.replace(/\.dat$/i, '.rgb2');
      const sourceDat = path.join(SAVES_DIR, datName);
      const targetDat = path.join(dataDir, datName);
      let datBytes = null;
      let converted = false;

      if (fs.existsSync(sourceDat)) {
        datBytes = fs.readFileSync(sourceDat);
      } else {
        const binName = datName.replace(/\.dat$/i, '.bin');
        const sourceBin = path.join(SAVES_DIR, binName);
        if (fs.existsSync(sourceBin)) {
          datBytes = binBufferToAgon(fs.readFileSync(sourceBin));
          converted = true;
        }
      }

      if (datBytes) {
        const targetBytes = fs.existsSync(targetDat) ? fs.readFileSync(targetDat) : null;
        if (targetBytes && targetBytes.equals(datBytes)) {
          unchangedDatFiles.push(datName);
        } else {
          fs.writeFileSync(targetDat, datBytes);
          copiedDatFiles.push(datName);
          if (converted) convertedBinFiles.push(datName);
        }
      } else if (fs.existsSync(targetDat)) {
        datBytes = fs.readFileSync(targetDat);
        unchangedDatFiles.push(datName);
      } else {
        missingDatFiles.push(datName);
        missingRgb2Files.push(rgb2Name);
        continue;
      }

      const rgb2Bytes = datBufferToRgb2(datBytes);
      if (!rgb2Bytes) {
        missingRgb2Files.push(rgb2Name);
        continue;
      }

      const targetRgb2 = path.join(dataDir, rgb2Name);
      const targetRgb2Bytes = fs.existsSync(targetRgb2) ? fs.readFileSync(targetRgb2) : null;
      if (targetRgb2Bytes && targetRgb2Bytes.equals(rgb2Bytes)) {
        unchangedRgb2Files.push(rgb2Name);
      } else {
        fs.writeFileSync(targetRgb2, rgb2Bytes);
        copiedRgb2Files.push(rgb2Name);
      }
    }

    const targetCatalog = path.join(dataDir, path.basename(catalogName));
    const currentCatalog = fs.existsSync(targetCatalog) ? fs.readFileSync(targetCatalog, 'utf8') : null;
    const catalogChanged = currentCatalog !== agonCatalog;
    if (catalogChanged) {
      fs.writeFileSync(targetCatalog, agonCatalog, 'utf8');
    }

    res.json({
      ok: true,
      catalog: catalogName,
      target: targetCatalog,
      entries: entries.length,
      catalogChanged,
      copiedDatFiles,
      convertedBinFiles,
      unchangedDatFiles,
      missingDatFiles,
      copiedRgb2Files,
      unchangedRgb2Files,
      missingRgb2Files
    });
  } catch (e) {
    res.status(500).json({ error: 'Agon sync failed: ' + e.message });
  }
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

// Convert Agon puzzle .dat (1 = filled, 2 = empty) to the RGB222 thumbnail
// .rgb2 format used by the game for completed-puzzle previews. Mirrors
// nonodat_to_rgb2.c: filled = 0x00, empty = 0xFF, scaled to match the game.
function datBufferToRgb2(buffer) {
  if (!buffer || buffer.length < 2) return null;
  const gs = buffer[0];
  if (gs < 1 || buffer.length < 1 + gs * gs) return null;
  const scale = Math.max(1, Math.floor(40 / gs));
  const size = gs * scale;
  const out = Buffer.alloc(size * size);
  let outIndex = 0;
  for (let y = 0; y < size; y++) {
    const ym = Math.floor(y / scale);
    for (let x = 0; x < size; x++) {
      const xm = Math.floor(x / scale);
      out[outIndex++] = buffer[1 + ym * gs + xm] === 2 ? 0xFF : 0x00;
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
      const datBytes = binBufferToAgon(req.body);
      const rgb2Bytes = datBufferToRgb2(datBytes);
      if (!rgb2Bytes) return res.status(500).json({ error: 'failed to generate Agon .rgb2' });
      const rgb2Name = baseName + '.rgb2';
      const rgb2File = path.join(SAVES_DIR, rgb2Name);
      fs.writeFile(datFile, datBytes, (err2) => {
        if (err2) return res.status(500).json({ error: 'failed to save Agon .dat' });
        fs.writeFile(rgb2File, rgb2Bytes, (err3) => {
          if (err3) return res.status(500).json({ error: 'failed to save Agon .rgb2' });
          res.json({ ok: true, file: safe, datFile: datName, rgb2File: rgb2Name });
        });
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
