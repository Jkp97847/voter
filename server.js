const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '200mb' }));
app.use(express.urlencoded({ extended: true, limit: '200mb' }));

// Directories
const DATA_FILE = path.join(__dirname, 'data', 'voters.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DOCS_DIR = path.join(__dirname, 'docs');
const DOCS_DATA_FILE = path.join(DOCS_DIR, 'data', 'voters.json');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads');
const PHOTOS_DIR = path.join(PUBLIC_DIR, 'photos');
const PHOTO_DIR = path.join(PUBLIC_DIR, 'photo');
const DOC1_DIR = path.join(PUBLIC_DIR, 'document1');
const DOC2_DIR = path.join(PUBLIC_DIR, 'document2');
const DOCS_PHOTO_DIR = path.join(DOCS_DIR, 'photo');
const DOCS_DOC1_DIR = path.join(DOCS_DIR, 'document1');
const DOCS_DOC2_DIR = path.join(DOCS_DIR, 'document2');
const SIR_DIR = 'C:/Users/Vishnu/Desktop/sir';
const MAPPING_FILE = path.join(__dirname, 'data', 'sir_mapping.json');
const PROGRESS_FILE = path.join(__dirname, 'data', 'sir_processing_progress.json');

[
  path.join(__dirname, 'data'),
  PUBLIC_DIR,
  UPLOADS_DIR,
  PHOTOS_DIR,
  PHOTO_DIR,
  DOC1_DIR,
  DOC2_DIR,
  path.join(DOCS_DIR, 'data'),
  DOCS_PHOTO_DIR,
  DOCS_DOC1_DIR,
  DOCS_DOC2_DIR
].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Memory storage so req.body fields (fieldType, epic, voterId) are always available before saving by EPIC name
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});

function sanitizeEpicFilename(epic, fallbackId) {
  const raw = String(epic || '').trim().toUpperCase();
  const cleaned = raw.replace(/[\/\\]+/g, '_').replace(/[^A-Z0-9_-]/g, '');
  if (cleaned) return cleaned;
  const fb = String(fallbackId || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
  return fb || `unallotted_${Date.now()}`;
}

function getFolderConfig(fieldType) {
  const ft = String(fieldType || '').toLowerCase();
  if (ft === 'photo' || ft === 'form-photo' || ft === 'quick-photo') {
    return { folder: 'photo', pubDir: PHOTO_DIR, docsDir: DOCS_PHOTO_DIR, urlPrefix: '/photo' };
  }
  if (ft === 'document1' || ft === 'doc1' || ft === 'form-doc1' || ft === 'quick-doc1') {
    return { folder: 'document1', pubDir: DOC1_DIR, docsDir: DOCS_DOC1_DIR, urlPrefix: '/document1' };
  }
  if (ft === 'document2' || ft === 'doc2' || ft === 'form-doc2' || ft === 'quick-doc2') {
    return { folder: 'document2', pubDir: DOC2_DIR, docsDir: DOCS_DOC2_DIR, urlPrefix: '/document2' };
  }
  return { folder: 'uploads', pubDir: UPLOADS_DIR, docsDir: null, urlPrefix: '/uploads' };
}

function removeOtherExtFilesForStem(dirPath, stem, keepFilename) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  try {
    for (const f of fs.readdirSync(dirPath)) {
      if (f === keepFilename || f === '.gitkeep') continue;
      const base = path.basename(f, path.extname(f));
      if (base.toUpperCase() === stem.toUpperCase()) {
        fs.unlinkSync(path.join(dirPath, f));
      }
    }
  } catch (e) {}
}

function saveBufferToEpicFolder(buffer, ext, fieldType, epic, fallbackId) {
  const cfg = getFolderConfig(fieldType);
  const safeExt = (ext && /^\.[a-z0-9]+$/i.test(ext)) ? ext.toLowerCase() : '.jpg';
  const stem = cfg.folder === 'uploads'
    ? `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
    : sanitizeEpicFilename(epic, fallbackId);
  const filename = `${stem}${safeExt}`;
  if (cfg.folder !== 'uploads') {
    removeOtherExtFilesForStem(cfg.pubDir, stem, filename);
    removeOtherExtFilesForStem(cfg.docsDir, stem, filename);
  }
  fs.writeFileSync(path.join(cfg.pubDir, filename), buffer);
  if (cfg.docsDir) {
    fs.writeFileSync(path.join(cfg.docsDir, filename), buffer);
  }
  return { url: `${cfg.urlPrefix}/${filename}`, filename, folder: cfg.folder };
}

function ensureVoterFilesByEpic(voter) {
  if (!voter || !voter.epic) return;
  const stem = sanitizeEpicFilename(voter.epic, voter.id);
  const mapping = [
    { prop: 'photo', fieldType: 'photo' },
    { prop: 'doc1', fieldType: 'document1' },
    { prop: 'doc2', fieldType: 'document2' }
  ];
  for (const { prop, fieldType } of mapping) {
    const val = voter[prop];
    if (!val || typeof val !== 'string' || val.startsWith('data:')) continue;
    const rel = val.split('?')[0].replace(/^\/+/, '');
    const srcPath = path.join(PUBLIC_DIR, rel);
    if (!fs.existsSync(srcPath) || !fs.statSync(srcPath).isFile()) continue;
    const cfg = getFolderConfig(fieldType);
    const ext = path.extname(srcPath).toLowerCase() || '.jpg';
    const targetName = `${stem}${ext}`;
    const targetPub = path.join(cfg.pubDir, targetName);
    const targetDocs = path.join(cfg.docsDir, targetName);
    if (path.resolve(srcPath) !== path.resolve(targetPub)) {
      removeOtherExtFilesForStem(cfg.pubDir, stem, targetName);
      removeOtherExtFilesForStem(cfg.docsDir, stem, targetName);
      fs.copyFileSync(srcPath, targetPub);
      if (cfg.docsDir) fs.copyFileSync(srcPath, targetDocs);
    } else if (cfg.docsDir && !fs.existsSync(targetDocs)) {
      fs.copyFileSync(srcPath, targetDocs);
    }
    voter[prop] = `${cfg.urlPrefix}/${targetName}`;
  }
}

function hasDigitHouseStart(houseNo) {
  const s = String(houseNo || '').trim().replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));
  return /^\d/.test(s);
}

function parseDataUrlToBuffer(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const buf = Buffer.from(m[2], 'base64');
  let ext = '.bin';
  if (mime.includes('jpeg') || mime.includes('jpg')) ext = '.jpg';
  else if (mime.includes('png')) ext = '.png';
  else if (mime.includes('webp')) ext = '.webp';
  else if (mime.includes('pdf')) ext = '.pdf';
  return { buf, ext, mime };
}

function getMimeFromExt(ext) {
  const e = String(ext || '').toLowerCase();
  if (e === '.png') return 'image/png';
  if (e === '.webp') return 'image/webp';
  if (e === '.pdf') return 'application/pdf';
  if (e === '.gif') return 'image/gif';
  return 'image/jpeg';
}

// Database helper functions
function readVoters() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return [];
    }
    const data = fs.readFileSync(DATA_FILE, 'utf-8');
    return JSON.parse(data || '[]');
  } catch (err) {
    console.error('Error reading voters.json:', err);
    return [];
  }
}

function writeVoters(voters) {
  try {
    const jsonStr = JSON.stringify(voters, null, 2);
    fs.writeFileSync(DATA_FILE, jsonStr, 'utf-8');
    try {
      if (fs.existsSync(path.dirname(DOCS_DATA_FILE))) {
        fs.writeFileSync(DOCS_DATA_FILE, jsonStr, 'utf-8');
      }
    } catch (syncErr) {
      console.error('Error syncing docs/data/voters.json:', syncErr);
    }
    return true;
  } catch (err) {
    console.error('Error writing voters.json:', err);
    return false;
  }
}

function parseOptionalSno(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { valid: true, value: null };
  }
  const n = Number(String(raw).trim());
  if (!Number.isInteger(n) || n < 1) {
    return { valid: false, value: null };
  }
  return { valid: true, value: n };
}

function sortVotersList(list, sortField = 'sno', sortOrder = 'asc') {
  return list.sort((a, b) => {
    if (sortField === 'sno') {
      const hasA = a.sno !== undefined && a.sno !== null && String(a.sno).trim() !== '' && !isNaN(Number(a.sno));
      const hasB = b.sno !== undefined && b.sno !== null && String(b.sno).trim() !== '' && !isNaN(Number(b.sno));
      if (!hasA && !hasB) return String(a.id || '').localeCompare(String(b.id || ''));
      if (!hasA) return 1; // null S.No. always placed after numbered S.No.
      if (!hasB) return -1;
      const numA = Number(a.sno);
      const numB = Number(b.sno);
      if (numA !== numB) return sortOrder === 'desc' ? numB - numA : numA - numB;
      return String(a.id || '').localeCompare(String(b.id || ''));
    }

    let valA = a[sortField];
    let valB = b[sortField];
    if (valA === undefined || valA === null) valA = '';
    if (valB === undefined || valB === null) valB = '';

    if (sortField === 'age') {
      const numA = parseFloat(valA) || 0;
      const numB = parseFloat(valB) || 0;
      return sortOrder === 'desc' ? numB - numA : numA - numB;
    }

    const strA = String(valA).toLowerCase();
    const strB = String(valB).toLowerCase();
    return sortOrder === 'desc' ? strB.localeCompare(strA, 'hi') : strA.localeCompare(strB, 'hi');
  });
}

// Age calculation helper from DOB
function calculateAgeFromDob(dobStr) {
  if (!dobStr) return null;
  const str = String(dobStr).trim();
  if (!str) return null;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  const cleaned = str.replace(/[\/\-\.\s]+/g, '/');
  const parts = cleaned.split('/');
  if (parts.length === 3) {
    let p1 = parseInt(parts[0], 10);
    let p2 = parseInt(parts[1], 10);
    let p3 = parseInt(parts[2], 10);

    let day, month, year;
    if (p1 > 1900 && p1 <= currentYear) {
      year = p1; month = p2; day = p3;
    } else if (p3 > 1900 && p3 <= currentYear) {
      year = p3; month = p2; day = p1;
    } else if (p3 < 100) {
      year = p3 + (p3 > 30 ? 1900 : 2000);
      month = p2; day = p1;
    }

    if (year && year >= 1900 && year <= currentYear) {
      if (month > 12 && day <= 12) {
        const tmp = day; day = month; month = tmp;
      }
      if (month >= 1 && month <= 12) {
        let age = currentYear - year;
        if (currentMonth < month || (currentMonth === month && currentDay < day)) {
          age--;
        }
        if (age >= 0 && age <= 130) return age;
      }
      return currentYear - year;
    }
  }

  const m = str.match(/\b(19\d{2}|20\d{2})\b/);
  if (m) {
    const year = parseInt(m[1], 10);
    if (year >= 1900 && year <= currentYear) {
      return currentYear - year;
    }
  }

  return null;
}

// Auto-complete DOB if user enters only a year (assume day=1, month=1 -> 01/01/<year>)
function formatDobIfYearOnly(dobStr) {
  if (!dobStr) return null;
  const str = String(dobStr).trim();
  if (!str) return null;

  const currentYear = new Date().getFullYear();
  if (/^\d{4}$/.test(str)) {
    const yr = parseInt(str, 10);
    if (yr >= 1900 && yr <= currentYear + 5) {
      return `01/01/${yr}`;
    }
  }
  if (/^(\d{1,2})[\/\-\.](\d{4})$/.test(str)) {
    const m = str.match(/^(\d{1,2})[\/\-\.](\d{4})$/);
    const mm = String(m[1]).padStart(2, '0');
    const yr = parseInt(m[2], 10);
    if (yr >= 1900 && yr <= currentYear + 5 && parseInt(mm, 10) >= 1 && parseInt(mm, 10) <= 12) {
      return `01/${mm}/${yr}`;
    }
  }
  if (/^\d{8}$/.test(str)) {
    return str.slice(0, 2) + '/' + str.slice(2, 4) + '/' + str.slice(4, 8);
  }
  return str;
}

// Serve static files with no-cache headers to ensure instant updates
app.use(express.static(PUBLIC_DIR, {
  etag: false,
  maxAge: 0,
  setHeaders: (res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
  }
}));

// Serve Desktop sir folder images directly
if (fs.existsSync(SIR_DIR)) {
  app.use('/sir-images', express.static(SIR_DIR));
}

// Get list of all sir images
app.get('/api/sir/images', (req, res) => {
  try {
    if (!fs.existsSync(SIR_DIR)) {
      return res.json({ success: true, count: 0, files: [] });
    }
    const files = fs.readdirSync(SIR_DIR).filter(f => /\.(jpe?g|png)$/i.test(f));
    res.json({ success: true, count: files.length, files });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get sir mapping
app.get('/api/sir/mapping', (req, res) => {
  try {
    if (fs.existsSync(MAPPING_FILE)) {
      const data = JSON.parse(fs.readFileSync(MAPPING_FILE, 'utf-8'));
      return res.json({ success: true, mapping: data });
    }
    res.json({ success: true, mapping: {} });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update or set sir mapping
app.post('/api/sir/mapping', (req, res) => {
  try {
    const { sno, filename } = req.body;
    if (!sno || !filename) {
      return res.status(400).json({ error: 'sno and filename are required' });
    }
    let mapping = {};
    if (fs.existsSync(MAPPING_FILE)) {
      try {
        mapping = JSON.parse(fs.readFileSync(MAPPING_FILE, 'utf-8'));
      } catch (e) {
        mapping = {};
      }
    }
    mapping[String(sno)] = filename;
    fs.writeFileSync(MAPPING_FILE, JSON.stringify(mapping, null, 2), 'utf-8');

    // Also update voter record in voters.json if present
    const voters = readVoters();
    const voter = voters.find(v => String(v.sno) === String(sno));
    if (voter) {
      voter.sirImage = filename;
      writeVoters(voters);
    }

    res.json({ success: true, message: `Linked S.No ${sno} with ${filename}`, mapping });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get background task progress
app.get('/api/sir/progress', (req, res) => {
  try {
    if (fs.existsSync(PROGRESS_FILE)) {
      const prog = JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf-8'));
      return res.json({ success: true, progress: prog });
    }
    res.json({ success: true, progress: null });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Upload endpoint (saves directly into photo/, document1/, document2/ named by EPIC ID)
app.post('/api/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'कोई फ़ाइल प्राप्त नहीं हुई (No file uploaded)' });
    }
    const ext = path.extname(req.file.originalname) || '.jpg';
    const fieldType = req.body.fieldType || 'uploads';
    const epic = req.body.epic || '';
    const voterId = req.body.voterId || '';
    const saved = saveBufferToEpicFolder(req.file.buffer, ext, fieldType, epic, voterId);
    res.json({ success: true, url: saved.url, filename: saved.filename, folder: saved.folder });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'फ़ाइल अपलोड करने में त्रुटि: ' + err.message });
  }
});

// Direct file lookup by EPIC ID across photo, document1, document2 folders
app.get('/api/files/by-epic/:epic', (req, res) => {
  const stem = sanitizeEpicFilename(req.params.epic, '');
  if (!stem) return res.json({ photo: null, document1: null, document2: null });
  const findInDir = (dirPath, urlPrefix) => {
    if (!fs.existsSync(dirPath)) return null;
    const match = fs.readdirSync(dirPath).find(f => f !== '.gitkeep' && path.basename(f, path.extname(f)).toUpperCase() === stem.toUpperCase());
    return match ? `${urlPrefix}/${match}` : null;
  };
  res.json({
    epic: req.params.epic,
    stem,
    photo: findInDir(PHOTO_DIR, '/photo'),
    document1: findInDir(DOC1_DIR, '/document1'),
    document2: findInDir(DOC2_DIR, '/document2')
  });
});

function mergeVoterObjects(baseObj, incObj) {
  const merged = { ...baseObj };
  for (const [k, v] of Object.entries(incObj || {})) {
    if (k === 'id' && baseObj.id) continue;
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      merged[k] = v;
    } else if (merged[k] === undefined) {
      merged[k] = v;
    }
  }
  return merged;
}

// Guarantees single entry per unique S.No. / EPIC ID across Export, Import, and Merge
function deduplicateAndMergeVoters(existingList, incomingList, mode = 'merge') {
  const result = [];
  const byEpic = new Map();
  const bySno = new Map();
  const byId = new Map();
  let mergedDuplicates = 0;
  const duplicateWarnings = [];

  const registerIndex = (v, idx) => {
    if (v.id) byId.set(String(v.id), idx);
    if (v.epic) byEpic.set(String(v.epic).replace(/\s+/g, '').toUpperCase(), idx);
    if (v.sno !== null && v.sno !== undefined && String(v.sno).trim() !== '') {
      const n = parseInt(v.sno, 10);
      if (Number.isInteger(n) && n >= 1) bySno.set(n, idx);
    }
  };

  const addOrMerge = (raw, isIncoming) => {
    if (!raw || typeof raw !== 'object') return;
    const cleanEpic = raw.epic ? String(raw.epic).replace(/\s+/g, '').toUpperCase() : null;
    const pSno = parseOptionalSno(raw.sno);
    const cleanSno = (pSno.valid && pSno.value !== null) ? pSno.value : null;
    const cleanId = raw.id ? String(raw.id) : null;

    const normalized = {
      ...raw,
      id: cleanId || `voter_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sno: cleanSno,
      epic: cleanEpic
    };

    const idxEpic = cleanEpic && byEpic.has(cleanEpic) ? byEpic.get(cleanEpic) : -1;
    const idxSno = cleanSno !== null && bySno.has(cleanSno) ? bySno.get(cleanSno) : -1;
    const idxId = cleanId && byId.has(cleanId) ? byId.get(cleanId) : -1;

    if (idxEpic !== -1 && idxSno !== -1 && idxEpic !== idxSno) {
      mergedDuplicates++;
      duplicateWarnings.push(`डुप्लीकेट टकराव रोका गया: EPIC ${cleanEpic} व S.No. ${cleanSno} अलग रिकॉर्ड पर थे — सिंगल एंट्री में मर्ज किया गया।`);
    }

    const matchIdx = idxEpic !== -1 ? idxEpic : (idxSno !== -1 ? idxSno : idxId);
    if (matchIdx !== -1) {
      if (isIncoming) mergedDuplicates++;
      const existing = result[matchIdx];
      const merged = mergeVoterObjects(existing, normalized);
      // Prevent merged record from claiming a sno or epic already owned by another row
      if (merged.epic) {
        const owner = byEpic.get(String(merged.epic).toUpperCase());
        if (owner !== undefined && owner !== matchIdx) merged.epic = existing.epic || null;
      }
      if (merged.sno !== null && merged.sno !== undefined) {
        const owner = bySno.get(parseInt(merged.sno, 10));
        if (owner !== undefined && owner !== matchIdx) merged.sno = existing.sno !== undefined ? existing.sno : null;
      }
      result[matchIdx] = merged;
      registerIndex(merged, matchIdx);
    } else {
      const newIdx = result.length;
      result.push(normalized);
      registerIndex(normalized, newIdx);
    }
  };

  if (mode === 'merge' && Array.isArray(existingList)) {
    for (const v of existingList) addOrMerge(v, false);
  }
  for (const v of (incomingList || [])) addOrMerge(v, true);

  return { voters: result, mergedDuplicates, duplicateWarnings };
}

// Backup Export (with all Photo, Document1, Document2 files, guaranteed deduplicated)
app.get('/api/backup/export', (req, res) => {
  try {
    const rawVoters = readVoters();
    const { voters, mergedDuplicates } = deduplicateAndMergeVoters([], rawVoters, 'replace');
    sortVotersList(voters, 'sno', 'asc');
    const includePhotos = req.query.includePhotos !== '0';
    const files = {};

    const attachFile = (relUrl) => {
      if (!relUrl || typeof relUrl !== 'string') return;
      if (relUrl.startsWith('data:')) {
        files[relUrl] = relUrl;
        return;
      }
      const cleanRel = relUrl.split('?')[0].replace(/^\/+/, '');
      if (files['/' + cleanRel]) return;
      const absPath = path.join(PUBLIC_DIR, cleanRel);
      if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
        const ext = path.extname(absPath);
        const mime = getMimeFromExt(ext);
        const b64 = fs.readFileSync(absPath).toString('base64');
        files['/' + cleanRel] = `data:${mime};base64,${b64}`;
      }
    };

    for (const v of voters) {
      if (includePhotos && v.photo) attachFile(v.photo);
      if (v.doc1) attachFile(v.doc1);
      if (v.doc2) attachFile(v.doc2);
    }

    // Also include any files present in document1 / document2 folders directly
    for (const [dirPath, urlPrefix] of [[DOC1_DIR, '/document1'], [DOC2_DIR, '/document2']]) {
      if (fs.existsSync(dirPath)) {
        for (const f of fs.readdirSync(dirPath)) {
          if (f === '.gitkeep') continue;
          attachFile(`${urlPrefix}/${f}`);
        }
      }
    }

    const bundle = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      includePhotos,
      voterCount: voters.length,
      deduplicatedCount: mergedDuplicates,
      fileCount: Object.keys(files).length,
      voters,
      files
    };

    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="voter_portal_backup_${stamp}.json"`);
    res.send(JSON.stringify(bundle));
  } catch (err) {
    console.error('Backup export error:', err);
    res.status(500).json({ error: 'बैकअप एक्सपोर्ट करने में त्रुटि: ' + err.message });
  }
});

// Backup Import / Restore (restores voters.json + Photo/Document1/Document2 folders, single entry per unique S.No./EPIC)
app.post('/api/backup/import', (req, res) => {
  try {
    const { voters: incomingVoters, files: incomingFiles = {}, mode = 'replace' } = req.body || {};
    if (!Array.isArray(incomingVoters)) {
      return res.status(400).json({ error: 'अमान्य बैकअप फ़ाइल (voters सूची नहीं मिली)।' });
    }

    // Safety pre-restore backup
    if (fs.existsSync(DATA_FILE)) {
      const bakPath = path.join(__dirname, 'data', `voters.pre_restore_${Date.now()}.bak.json`);
      fs.copyFileSync(DATA_FILE, bakPath);
    }

    // Restore files safely into allowed folders (photo, document1, document2, photos, uploads)
    let restoredFiles = 0;
    const allowedFolders = new Set(['photo', 'document1', 'document2', 'photos', 'uploads']);
    for (const [relKey, dataUrl] of Object.entries(incomingFiles || {})) {
      if (!relKey || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) continue;
      const cleanRel = String(relKey).split('?')[0].replace(/^\/+/, '');
      const parts = cleanRel.split('/');
      if (parts.length !== 2 || !allowedFolders.has(parts[0])) continue;
      const safeName = path.basename(parts[1]).replace(/[^A-Za-z0-9._-]/g, '');
      if (!safeName || safeName.startsWith('.')) continue;
      const parsed = parseDataUrlToBuffer(dataUrl);
      if (!parsed) continue;
      const destPub = path.join(PUBLIC_DIR, parts[0], safeName);
      fs.mkdirSync(path.dirname(destPub), { recursive: true });
      fs.writeFileSync(destPub, parsed.buf);
      if (['photo', 'document1', 'document2', 'photos'].includes(parts[0])) {
        const destDocs = path.join(DOCS_DIR, parts[0], safeName);
        fs.mkdirSync(path.dirname(destDocs), { recursive: true });
        fs.writeFileSync(destDocs, parsed.buf);
      }
      restoredFiles++;
    }

    const current = readVoters();
    const dedup = deduplicateAndMergeVoters(current, incomingVoters, mode === 'merge' ? 'merge' : 'replace');
    const finalVoters = dedup.voters;

    for (const v of finalVoters) {
      if (v.epic) ensureVoterFilesByEpic(v);
    }

    sortVotersList(finalVoters, 'sno', 'asc');
    writeVoters(finalVoters);

    res.json({
      success: true,
      restoredVoters: finalVoters.length,
      restoredFiles,
      mergedDuplicates: dedup.mergedDuplicates,
      duplicateWarnings: dedup.duplicateWarnings,
      message: `${finalVoters.length} मतदाता (सिंगल एंट्री) और ${restoredFiles} दस्तावेज़ रीस्टोर हुए!${dedup.mergedDuplicates > 0 ? ` (${dedup.mergedDuplicates} डुप्लीकेट मर्ज किए गए)` : ''}`
    });
  } catch (err) {
    console.error('Backup import error:', err);
    res.status(500).json({ error: 'बैकअप रीस्टोर करने में त्रुटि: ' + err.message });
  }
});

// Stats endpoint
app.get('/api/stats', (req, res) => {
  const voters = readVoters();
  const male = voters.filter(v => (v.gender || '').includes('पुरुष')).length;
  const female = voters.filter(v => (v.gender || '').includes('महिला')).length;
  const disabled = voters.filter(v => (v.disability || '').toLowerCase() === 'yes').length;
  const houses = new Set(voters.map(v => v.houseNo).filter(Boolean)).size;
  const sections = [...new Set(voters.map(v => v.anubhag).filter(Boolean))].sort((a,b) => String(a).localeCompare(String(b)));
  const withMobile = voters.filter(v => Boolean(v.mobile1 || v.mobile2)).length;
  const withAadhar = voters.filter(v => Boolean(v.aadharNo)).length;
  const isDeadStatus = (st) => {
    const s = String(st || '').trim().toLowerCase();
    return s === 'मृत' || s === 'dead';
  };
  const dead = voters.filter(v => isDeadStatus(v.voterStatus)).length;
  const alive = voters.length - dead;
  const withPhoto = voters.filter(v => Boolean(v.photo)).length;
  const withDoc1 = voters.filter(v => Boolean(v.doc1)).length;
  const withDoc2 = voters.filter(v => Boolean(v.doc2)).length;
  const unallotted = voters.filter(v => {
    const hasSno = v.sno !== undefined && v.sno !== null && String(v.sno).trim() !== '';
    const hasEpic = v.epic !== undefined && v.epic !== null && String(v.epic).trim() !== '';
    const digitHouse = hasDigitHouseStart(v.houseNo);
    const hasPhoto = Boolean(v.photo && String(v.photo).trim() !== '');
    return !hasSno || !hasEpic || !digitHouse || !hasPhoto;
  }).length;

  const pendingApprovals = readApprovals().length;

  res.json({
    total: voters.length,
    male,
    female,
    other: voters.length - male - female,
    disabled,
    totalHouses: houses,
    withMobile,
    withAadhar,
    withPhoto,
    withDoc1,
    withDoc2,
    alive,
    dead,
    unallotted,
    pendingApprovals,
    sections
  });
});

function filterVotersList(list, query) {
  let voters = list.slice();
  const { anubhag, gender, disability, search, mobile, aadhar, minAge, maxAge, status, docStatus } = query || {};

  if (search) {
    const q = search.trim().toLowerCase();
    const qClean = q.replace(/[\s\-\+\(\)]/g, '');
    voters = voters.filter(v => {
      const epicClean = String(v.epic || '').replace(/\s+/g, '').toLowerCase();
      const m1 = String(v.mobile1 || '').replace(/\s+/g, '');
      const m2 = String(v.mobile2 || '').replace(/\s+/g, '');
      return (
        String(v.sno || '').includes(q) ||
        String(v.epic || '').toLowerCase().includes(q) ||
        (qClean && epicClean.includes(qClean)) ||
        String(v.houseNo || '').toLowerCase().includes(q) ||
        String(v.nameHindi || '').toLowerCase().includes(q) ||
        String(v.nameEnglish || '').toLowerCase().includes(q) ||
        String(v.fatherHindi || '').toLowerCase().includes(q) ||
        String(v.fatherEnglish || '').toLowerCase().includes(q) ||
        String(v.motherHindi || '').toLowerCase().includes(q) ||
        String(v.motherEnglish || '').toLowerCase().includes(q) ||
        String(v.husbandHindi || '').toLowerCase().includes(q) ||
        String(v.husbandEnglish || '').toLowerCase().includes(q) ||
        String(v.mobile1 || '').includes(q) ||
        String(v.mobile2 || '').includes(q) ||
        (qClean && (m1.includes(qClean) || m2.includes(qClean))) ||
        String(v.aadharNo || '').toLowerCase().includes(q) ||
        String(v.anubhag || '').toLowerCase().includes(q) ||
        String(v.anubhagNameAddress || '').toLowerCase().includes(q) ||
        String(v.photo || '').toLowerCase().includes(q) ||
        String(v.doc1 || '').toLowerCase().includes(q) ||
        String(v.doc2 || '').toLowerCase().includes(q) ||
        String(v.remark || '').toLowerCase().includes(q)
      );
    });
  }

  if (anubhag && anubhag !== 'all') {
    voters = voters.filter(v => String(v.anubhag) === String(anubhag));
  }
  if (gender && gender !== 'all') {
    voters = voters.filter(v => String(v.gender) === String(gender));
  }
  if (disability && disability !== 'all') {
    voters = voters.filter(v => String(v.disability).toLowerCase() === disability.toLowerCase());
  }
  if (mobile === 'yes') {
    voters = voters.filter(v => Boolean(v.mobile1 || v.mobile2));
  } else if (mobile === 'no') {
    voters = voters.filter(v => !v.mobile1 && !v.mobile2);
  }
  if (aadhar === 'yes') {
    voters = voters.filter(v => Boolean(v.aadharNo));
  } else if (aadhar === 'no') {
    voters = voters.filter(v => !v.aadharNo);
  }
  if (status && status !== 'all') {
    const reqS = String(status).trim().toLowerCase();
    const isReqDead = (reqS === 'मृत' || reqS === 'dead');
    const isReqAlive = (reqS === 'जीवित' || reqS === 'alive');
    if (isReqDead) {
      voters = voters.filter(v => {
        const s = String(v.voterStatus || '').trim().toLowerCase();
        return s === 'मृत' || s === 'dead';
      });
    } else if (isReqAlive) {
      voters = voters.filter(v => {
        const s = String(v.voterStatus || 'जीवित').trim().toLowerCase();
        return s !== 'मृत' && s !== 'dead';
      });
    }
  }
  if (docStatus && docStatus !== 'all') {
    if (docStatus === 'complete') {
      voters = voters.filter(v => Boolean(v.photo) && Boolean(v.doc1) && Boolean(v.doc2));
    } else if (docStatus === 'incomplete') {
      voters = voters.filter(v => !v.photo || !v.doc1 || !v.doc2);
    } else if (docStatus === 'no_photo') {
      voters = voters.filter(v => !v.photo);
    } else if (docStatus === 'no_doc1') {
      voters = voters.filter(v => !v.doc1);
    } else if (docStatus === 'no_doc2') {
      voters = voters.filter(v => !v.doc2);
    } else if (docStatus === 'has_docs') {
      voters = voters.filter(v => Boolean(v.doc1) || Boolean(v.doc2));
    }
  }
  if (minAge) {
    const minA = parseInt(minAge);
    if (!isNaN(minA)) voters = voters.filter(v => (v.age || 0) >= minA);
  }
  if (maxAge) {
    const maxA = parseInt(maxAge);
    if (!isNaN(maxA)) voters = voters.filter(v => (v.age || 0) <= maxA);
  }
  return voters;
}

// All voters endpoint (for print full list)
app.get('/api/voters/all', (req, res) => {
  const { sortField = 'sno', sortOrder = 'asc' } = req.query;
  const voters = filterVotersList(readVoters(), req.query);
  sortVotersList(voters, sortField, sortOrder);
  res.json({ total: voters.length, voters });
});

// Paginated voters endpoint
app.get('/api/voters', (req, res) => {
  const { page = 1, limit = 50, sortField = 'sno', sortOrder = 'asc' } = req.query;
  const voters = filterVotersList(readVoters(), req.query);
  sortVotersList(voters, sortField, sortOrder);

  const total = voters.length;
  if (limit === 'all') {
    return res.json({ total, page: 1, limit: total, totalPages: 1, voters });
  }

  const p = Math.max(1, parseInt(page) || 1);
  const l = Math.max(1, parseInt(limit) || 50);
  const totalPages = Math.ceil(total / l) || 1;
  const startIndex = (p - 1) * l;
  const paginatedVoters = voters.slice(startIndex, startIndex + l);

  res.json({
    total,
    page: p,
    limit: l,
    totalPages,
    voters: paginatedVoters
  });
});

// Single voter by ID / EPIC / SNO
app.get('/api/voters/:id', (req, res) => {
  const voters = readVoters();
  const id = req.params.id;
  const voter = voters.find(v =>
    String(v.id) === id ||
    (v.epic && String(v.epic).toLowerCase() === id.toLowerCase()) ||
    (v.sno !== null && v.sno !== undefined && String(v.sno) === id)
  );
  if (!voter) {
    return res.status(404).json({ error: 'Voter not found' });
  }
  res.json(voter);
});

const PENDING_FILE = path.join(__dirname, 'data', 'pending_approvals.json');

function readApprovals() {
  try {
    if (!fs.existsSync(PENDING_FILE)) return [];
    const data = fs.readFileSync(PENDING_FILE, 'utf-8');
    const parsed = JSON.parse(data || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Error reading pending_approvals.json:', err);
    return [];
  }
}

function writeApprovals(list) {
  try {
    fs.writeFileSync(PENDING_FILE, JSON.stringify(list, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('Error writing pending_approvals.json:', err);
    return false;
  }
}

function findVoterIndex(voters, id) {
  const sId = String(id || '');
  return voters.findIndex(v =>
    String(v.id) === sId ||
    (v.sno !== null && v.sno !== undefined && String(v.sno) === sId) ||
    (v.epic && String(v.epic).toLowerCase() === sId.toLowerCase())
  );
}

function resolveSectionByHouseNoServer(voters, houseNo) {
  const raw = String(houseNo || '').trim();
  if (!raw || !Array.isArray(voters)) return null;
  const norm = (h) => String(h || '').trim().toLowerCase().replace(/\s+/g, '')
    .replace(/^(\d+)k$/, '$1क').replace(/^(\d+)a$/, '$1अ').replace(/^(\d+)b$/, '$1ब');
  const targetNorm = norm(raw);
  let matches = voters.filter(v => v.anubhagNameAddress && String(v.anubhagNameAddress).trim() && String(v.houseNo || '').trim().toLowerCase() === raw.toLowerCase());
  if (matches.length === 0) {
    matches = voters.filter(v => v.anubhagNameAddress && String(v.anubhagNameAddress).trim() && norm(v.houseNo) === targetNorm);
  }
  if (matches.length === 0) {
    const bm = raw.match(/^(\d+)/);
    if (bm) {
      matches = voters.filter(v => {
        if (!v.anubhagNameAddress || !String(v.anubhagNameAddress).trim()) return false;
        const vm = String(v.houseNo || '').trim().match(/^(\d+)/);
        return vm && vm[1] === bm[1];
      });
    }
  }
  if (matches.length === 0) return null;
  const addr = String(matches[0].anubhagNameAddress).trim();
  const m = addr.match(/^(\d+)/);
  return { anubhagNameAddress: addr, anubhag: m ? parseInt(m[1], 10) : (matches[0].anubhag || null) };
}

function prepareInsertVoter(voters, body, pendingList = [], excludeApprovalId = null) {
  const parsedSno = parseOptionalSno(body.sno);
  if (!parsedSno.valid) {
    return { error: 'अमान्य मतदाता क्रमांक (S.No.)। खाली छोड़ें या 1 से बड़ी संख्या दर्ज करें।', status: 400 };
  }
  const reqSno = parsedSno.value;
  if (reqSno !== null) {
    const existingSno = voters.find(v => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === reqSno);
    if (existingSno) {
      return { error: `मतदाता क्रमांक ${reqSno} पहले से मौजूद है (${existingSno.nameHindi || ''})। कृपया दूसरा क्रमांक दर्ज करें।`, status: 409 };
    }
    const pendSno = pendingList.find(a => a.id !== excludeApprovalId && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.sno !== null && a.payload.sno !== undefined && parseInt(a.payload.sno, 10) === reqSno);
    if (pendSno) {
      return { error: `मतदाता क्रमांक ${reqSno} पहले से Approval Queue में पेंडिंग है।`, status: 409 };
    }
  }

  const cleanEpic = body.epic ? String(body.epic).replace(/\s+/g, '').toUpperCase() : null;
  if (cleanEpic) {
    const dupEpic = voters.find(v => v.epic && v.epic.trim().toUpperCase() === cleanEpic);
    if (dupEpic) {
      return { error: `यह EPIC नंबर (${cleanEpic}) पहले से मतदाता क्रमांक ${dupEpic.sno || '-'} (${dupEpic.nameHindi || ''}) पर दर्ज है।`, status: 409 };
    }
    const pendEpic = pendingList.find(a => a.id !== excludeApprovalId && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.epic && String(a.payload.epic).trim().toUpperCase() === cleanEpic);
    if (pendEpic) {
      return { error: `यह EPIC नंबर (${cleanEpic}) पहले से Approval Queue में पेंडिंग है।`, status: 409 };
    }
  }

  const cleanAadhar = body.aadharNo ? String(body.aadharNo).replace(/\D/g, '') : '';
  if (cleanAadhar.length !== 12) {
    return { error: 'नए मतदाता के लिए पूरा 12 अंकों का आधार नंबर (Aadhaar No.) अनिवार्य है!', status: 400 };
  }
  const dupAadhar = voters.find(v => v.aadharNo && String(v.aadharNo).replace(/\D/g, '') === cleanAadhar);
  if (dupAadhar) {
    return { error: `यह आधार नंबर (${cleanAadhar}) पहले से मतदाता क्रमांक ${dupAadhar.sno || '-'} (${dupAadhar.nameHindi || ''}) पर दर्ज है। डुप्लीकेट आधार मान्य नहीं है!`, status: 409 };
  }
  const pendAadhar = pendingList.find(a => a.id !== excludeApprovalId && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.aadharNo && String(a.payload.aadharNo).replace(/\D/g, '') === cleanAadhar);
  if (pendAadhar) {
    return { error: `यह आधार नंबर (${cleanAadhar}) पहले से Approval Queue में पेंडिंग है।`, status: 409 };
  }

  const cleanDob = formatDobIfYearOnly(body.dob);
  let age = body.age !== undefined && body.age !== null && body.age !== '' ? parseInt(body.age) : null;
  if (!age && cleanDob) {
    const calc = calculateAgeFromDob(cleanDob);
    if (calc !== null) age = calc;
  }

  let finalAnubhagAddr = (body.anubhagNameAddress || '').trim();
  let finalAnubhag = body.anubhag !== undefined && body.anubhag !== null && body.anubhag !== '' ? parseInt(body.anubhag, 10) : null;
  if (!finalAnubhagAddr && body.houseNo) {
    const resolvedSec = resolveSectionByHouseNoServer(voters, body.houseNo);
    if (resolvedSec) {
      finalAnubhagAddr = resolvedSec.anubhagNameAddress;
      if (!finalAnubhag) finalAnubhag = resolvedSec.anubhag;
    }
  }
  if (!finalAnubhag && finalAnubhagAddr) {
    const m = finalAnubhagAddr.match(/^(\d+)/);
    if (m) finalAnubhag = parseInt(m[1], 10);
  }

  const newVoter = {
    id: body.id || `voter_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    sno: reqSno,
    epic: cleanEpic || null,
    houseNo: body.houseNo || '',
    photo: body.photo || '',
    doc1: body.doc1 || null,
    doc2: body.doc2 || null,
    mobile1: body.mobile1 ? String(body.mobile1).replace(/\D/g, '').slice(0, 10) || null : null,
    mobile2: body.mobile2 ? String(body.mobile2).replace(/\D/g, '').slice(0, 10) || null : null,
    nameHindi: body.nameHindi || '',
    nameEnglish: body.nameEnglish ? body.nameEnglish.trim().toUpperCase() : null,
    dob: cleanDob || null,
    age,
    gender: body.gender || 'पुरुष',
    fatherHindi: body.fatherHindi || null,
    fatherEnglish: body.fatherEnglish ? body.fatherEnglish.trim().toUpperCase() : null,
    motherHindi: body.motherHindi || null,
    motherEnglish: body.motherEnglish ? body.motherEnglish.trim().toUpperCase() : null,
    husbandHindi: body.husbandHindi || null,
    husbandEnglish: body.husbandEnglish ? body.husbandEnglish.trim().toUpperCase() : null,
    husbandEpic: body.husbandEpic ? body.husbandEpic.replace(/\s+/g, '').toUpperCase() : null,
    anubhag: finalAnubhag,
    anubhagNameAddress: finalAnubhagAddr,
    aadharNo: body.aadharNo ? String(body.aadharNo).replace(/\D/g, '').slice(0, 12) || null : null,
    voterStatus: body.voterStatus || 'जीवित',
    disability: body.disability || 'No',
    disabilityType: body.disabilityType || null,
    disabilityPercent: body.disabilityPercent || null,
    remark: body.remark !== undefined ? String(body.remark || '').trim() : ''
  };
  return { voter: newVoter };
}

function prepareUpdateVoter(voters, id, body, pendingList = [], excludeApprovalId = null) {
  const index = findVoterIndex(voters, id);
  if (index === -1) return { error: 'Voter not found', status: 404 };
  const existing = voters[index];

  let updatedSno = existing.sno !== undefined ? existing.sno : null;
  if (body.sno !== undefined) {
    const parsedSno = parseOptionalSno(body.sno);
    if (!parsedSno.valid) return { error: 'अमान्य मतदाता क्रमांक (S.No.)।', status: 400 };
    if (parsedSno.value !== null) {
      const dupSno = voters.find(v => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === parsedSno.value && String(v.id) !== String(existing.id));
      if (dupSno) return { error: `मतदाता क्रमांक ${parsedSno.value} पहले से मौजूद है (${dupSno.nameHindi || ''})।`, status: 400 };
      const pendSno = pendingList.find(a => a.id !== excludeApprovalId && String(a.targetId) !== String(existing.id) && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.sno !== null && a.payload.sno !== undefined && parseInt(a.payload.sno, 10) === parsedSno.value);
      if (pendSno) return { error: `मतदाता क्रमांक ${parsedSno.value} किसी अन्य पेंडिंग Approval में दर्ज है।`, status: 400 };
    }
    updatedSno = parsedSno.value;
  }

  let updatedEpic = existing.epic || null;
  if (body.epic !== undefined) {
    const cleanEpic = body.epic ? String(body.epic).replace(/\s+/g, '').toUpperCase() : null;
    if (cleanEpic) {
      const dupEpic = voters.find(v => v.epic && v.epic.trim().toUpperCase() === cleanEpic && String(v.id) !== String(existing.id));
      if (dupEpic) return { error: `यह EPIC नंबर (${cleanEpic}) पहले से मतदाता क्रमांक ${dupEpic.sno || '-'} (${dupEpic.nameHindi || ''}) पर दर्ज है।`, status: 400 };
      const pendEpic = pendingList.find(a => a.id !== excludeApprovalId && String(a.targetId) !== String(existing.id) && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.epic && String(a.payload.epic).trim().toUpperCase() === cleanEpic);
      if (pendEpic) return { error: `यह EPIC नंबर (${cleanEpic}) किसी अन्य पेंडिंग Approval में दर्ज है।`, status: 400 };
    }
    updatedEpic = cleanEpic;
  }

  const cleanDob = body.dob !== undefined ? formatDobIfYearOnly(body.dob) : existing.dob;
  let age = body.age !== undefined && body.age !== null && body.age !== '' ? parseInt(body.age) : existing.age;
  if (cleanDob && (!body.age || isNaN(parseInt(body.age)))) {
    const calc = calculateAgeFromDob(cleanDob);
    if (calc !== null) age = calc;
  }

  const cleanMobile1 = body.mobile1 !== undefined ? (body.mobile1 ? String(body.mobile1).replace(/\D/g, '').slice(0, 10) : null) : existing.mobile1;
  const cleanMobile2 = body.mobile2 !== undefined ? (body.mobile2 ? String(body.mobile2).replace(/\D/g, '').slice(0, 10) : null) : existing.mobile2;
  let cleanAadhar = existing.aadharNo ? String(existing.aadharNo).replace(/\D/g, '') : null;
  if (body.aadharNo !== undefined) {
    const rawAadh = body.aadharNo ? String(body.aadharNo).replace(/\D/g, '') : '';
    if (rawAadh && rawAadh.length !== 12) {
      return { error: 'आधार नंबर पूरे 12 अंकों का होना चाहिए!', status: 400 };
    }
    const existingAadh = existing.aadharNo ? String(existing.aadharNo).replace(/\D/g, '') : '';
    if (rawAadh && rawAadh !== existingAadh) {
      const dupAadhar = voters.find(v => v.aadharNo && String(v.aadharNo).replace(/\D/g, '') === rawAadh && String(v.id) !== String(existing.id));
      if (dupAadhar) {
        return { error: `यह आधार नंबर (${rawAadh}) पहले से मतदाता क्रमांक ${dupAadhar.sno || '-'} (${dupAadhar.nameHindi || ''}) पर दर्ज है। डुप्लीकेट आधार मान्य नहीं है!`, status: 409 };
      }
      const pendAadhar = pendingList.find(a => a.id !== excludeApprovalId && String(a.targetId) !== String(existing.id) && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.aadharNo && String(a.payload.aadharNo).replace(/\D/g, '') === rawAadh);
      if (pendAadhar) {
        return { error: `यह आधार नंबर (${rawAadh}) किसी अन्य पेंडिंग Approval में दर्ज है।`, status: 409 };
      }
    }
    cleanAadhar = rawAadh || null;
  }

  let updAnubhagAddr = body.anubhagNameAddress !== undefined ? String(body.anubhagNameAddress || '').trim() : (existing.anubhagNameAddress || '');
  let updAnubhag = body.anubhag !== undefined && body.anubhag !== null && body.anubhag !== '' ? parseInt(body.anubhag, 10) : (existing.anubhag || null);
  const effHouse = body.houseNo !== undefined ? body.houseNo : existing.houseNo;
  if (!updAnubhagAddr && effHouse) {
    const resolvedSec = resolveSectionByHouseNoServer(voters, effHouse);
    if (resolvedSec) {
      updAnubhagAddr = resolvedSec.anubhagNameAddress;
      if (!updAnubhag) updAnubhag = resolvedSec.anubhag;
    }
  }
  if (!updAnubhag && updAnubhagAddr) {
    const m = updAnubhagAddr.match(/^(\d+)/);
    if (m) updAnubhag = parseInt(m[1], 10);
  }

  const updated = {
    ...existing,
    ...body,
    sno: updatedSno,
    epic: updatedEpic,
    anubhag: updAnubhag,
    anubhagNameAddress: updAnubhagAddr,
    dob: cleanDob !== undefined ? (cleanDob || null) : existing.dob,
    nameEnglish: body.nameEnglish !== undefined ? (body.nameEnglish ? body.nameEnglish.trim().toUpperCase() : null) : existing.nameEnglish,
    fatherEnglish: body.fatherEnglish !== undefined ? (body.fatherEnglish ? body.fatherEnglish.trim().toUpperCase() : null) : existing.fatherEnglish,
    motherEnglish: body.motherEnglish !== undefined ? (body.motherEnglish ? body.motherEnglish.trim().toUpperCase() : null) : existing.motherEnglish,
    husbandEnglish: body.husbandEnglish !== undefined ? (body.husbandEnglish ? body.husbandEnglish.trim().toUpperCase() : null) : existing.husbandEnglish,
    mobile1: cleanMobile1 || null,
    mobile2: cleanMobile2 || null,
    aadharNo: cleanAadhar || null,
    doc1: body.doc1 !== undefined ? (body.doc1 || null) : (existing.doc1 || null),
    doc2: body.doc2 !== undefined ? (body.doc2 || null) : (existing.doc2 || null),
    age,
    voterStatus: body.voterStatus !== undefined ? body.voterStatus : (existing.voterStatus || 'जीवित'),
    husbandEpic: body.husbandEpic !== undefined ? (body.husbandEpic ? body.husbandEpic.replace(/\s+/g, '').toUpperCase() : null) : existing.husbandEpic,
    disability: body.disability || existing.disability || 'No',
    remark: body.remark !== undefined ? String(body.remark || '').trim() : (existing.remark || '')
  };
  return { index, existing, voter: updated };
}

function computeChangedFields(beforeObj, afterObj) {
  const fields = [
    ['sno', 'S.No.'], ['epic', 'EPIC ID'], ['houseNo', 'मकान नं.'], ['voterStatus', 'Status'],
    ['nameHindi', 'नाम (HI)'], ['nameEnglish', 'Name (EN)'], ['dob', 'DOB'], ['age', 'Age'],
    ['gender', 'Gender'], ['mobile1', 'Mob 1'], ['mobile2', 'Mob 2'], ['aadharNo', 'Aadhaar'],
    ['fatherHindi', 'पिता (HI)'], ['fatherEnglish', 'Father (EN)'],
    ['motherHindi', 'माता (HI)'], ['motherEnglish', 'Mother (EN)'],
    ['husbandHindi', 'पति (HI)'], ['husbandEnglish', 'Husband (EN)'],
    ['anubhagNameAddress', 'अनुभाग'], ['photo', 'Photo'], ['doc1', 'Document 1'], ['doc2', 'Document 2'],
    ['disability', 'Disability'], ['disabilityType', 'Disability Type'], ['disabilityPercent', 'Disability %'],
    ['remark', 'Remark']
  ];
  const diffs = [];
  for (const [k, label] of fields) {
    const o = beforeObj && beforeObj[k] !== undefined && beforeObj[k] !== null ? String(beforeObj[k]) : '';
    const n = afterObj && afterObj[k] !== undefined && afterObj[k] !== null ? String(afterObj[k]) : '';
    if (o !== n) diffs.push({ field: k, label, oldVal: o || '-', newVal: n || '-' });
  }
  return diffs;
}

// ============================================================
// APPROVAL QUEUE ENDPOINTS (INSERT / UPDATE / DELETE APPROVAL)
// ============================================================
app.get('/api/approvals', (req, res) => {
  const list = readApprovals().sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));
  res.json({
    total: list.length,
    counts: {
      insert: list.filter(a => a.action === 'insert').length,
      update: list.filter(a => a.action === 'update').length,
      delete: list.filter(a => a.action === 'delete').length
    },
    approvals: list
  });
});

app.post('/api/approvals', (req, res) => {
  const { action, targetId = null, payload = {} } = req.body || {};
  if (!['insert', 'update', 'delete'].includes(action)) {
    return res.status(400).json({ error: 'Invalid approval action' });
  }
  const voters = readVoters();
  const pending = readApprovals();
  const approvalId = `appr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let item = null;
  if (action === 'insert') {
    const prep = prepareInsertVoter(voters, payload, pending);
    if (prep.error) return res.status(prep.status || 400).json({ error: prep.error });
    item = {
      id: approvalId,
      action: 'insert',
      targetId: prep.voter.id,
      requestedAt: new Date().toISOString(),
      beforeData: null,
      payload: prep.voter,
      changedFields: []
    };
  } else if (action === 'update') {
    const prep = prepareUpdateVoter(voters, targetId, payload, pending);
    if (prep.error) return res.status(prep.status || 400).json({ error: prep.error });
    const diffs = computeChangedFields(prep.existing, prep.voter);
    item = {
      id: approvalId,
      action: 'update',
      targetId: prep.existing.id,
      requestedAt: new Date().toISOString(),
      beforeData: prep.existing,
      payload: prep.voter,
      changedFields: diffs
    };
  } else if (action === 'delete') {
    const idx = findVoterIndex(voters, targetId);
    if (idx === -1) return res.status(404).json({ error: 'Voter not found' });
    const existing = voters[idx];
    item = {
      id: approvalId,
      action: 'delete',
      targetId: existing.id,
      requestedAt: new Date().toISOString(),
      beforeData: existing,
      payload: null,
      changedFields: []
    };
  }

  pending.push(item);
  writeApprovals(pending);
  res.status(201).json({
    success: true,
    queued: true,
    approval: item,
    pendingCount: pending.length,
    message: 'अनुरोध Approval Tab में भेज दिया गया है! स्वीकृत (Approve) होते ही डेटाबेस में लागू हो जाएगा।'
  });
});

app.put('/api/approvals/:id', (req, res) => {
  const approvalId = String(req.params.id || '');
  const { payload = {}, action: requestedAction } = req.body || {};
  const pending = readApprovals();
  const idx = pending.findIndex(a => String(a.id) === approvalId);
  if (idx === -1) return res.status(404).json({ error: 'Approval item not found' });

  const voters = readVoters();
  const cur = pending[idx];
  const nextAction = (cur.action === 'delete' && requestedAction === 'update') ? 'update' : cur.action;

  if (nextAction === 'insert') {
    const prep = prepareInsertVoter(voters, payload, pending, approvalId);
    if (prep.error) return res.status(prep.status || 400).json({ error: prep.error });
    pending[idx] = {
      ...cur,
      action: 'insert',
      payload: prep.voter,
      updatedAt: new Date().toISOString(),
      changedFields: []
    };
  } else if (nextAction === 'update') {
    const prep = prepareUpdateVoter(voters, cur.targetId, payload, pending, approvalId);
    if (prep.error) return res.status(prep.status || 400).json({ error: prep.error });
    pending[idx] = {
      ...cur,
      action: 'update',
      targetId: prep.existing.id,
      beforeData: prep.existing,
      payload: prep.voter,
      updatedAt: new Date().toISOString(),
      changedFields: computeChangedFields(prep.existing, prep.voter)
    };
  } else {
    return res.status(400).json({ error: 'Delete request cannot be edited directly without converting to update' });
  }

  writeApprovals(pending);
  res.json({
    success: true,
    approval: pending[idx],
    pendingCount: pending.length,
    message: 'Approval अनुरोध अपडेट कर दिया गया! अब Approve करें।'
  });
});

app.post('/api/approvals/approve', (req, res) => {
  const { ids = [], approveAll = false } = req.body || {};
  let pending = readApprovals();
  const targetSet = approveAll ? new Set(pending.map(a => a.id)) : new Set((ids || []).map(String));
  if (targetSet.size === 0) {
    return res.status(400).json({ error: 'कृपया कम से कम एक अनुरोध चुनें।' });
  }

  // Apply in chronological order so sequential operations stay consistent
  const ordered = pending.filter(a => targetSet.has(String(a.id))).sort((a, b) => new Date(a.requestedAt) - new Date(b.requestedAt));
  let voters = readVoters();
  const approvedIds = new Set();
  const failed = [];

  for (const item of ordered) {
    if (item.action === 'insert') {
      const prep = prepareInsertVoter(voters, item.payload || {}, []);
      if (prep.error) { failed.push({ id: item.id, error: prep.error }); continue; }
      if (prep.voter.epic) ensureVoterFilesByEpic(prep.voter);
      voters.push(prep.voter);
      approvedIds.add(item.id);
    } else if (item.action === 'update') {
      const prep = prepareUpdateVoter(voters, item.targetId, item.payload || {}, [], item.id);
      if (prep.error) { failed.push({ id: item.id, error: prep.error }); continue; }
      if (prep.voter.epic) ensureVoterFilesByEpic(prep.voter);
      voters[prep.index] = prep.voter;
      approvedIds.add(item.id);
    } else if (item.action === 'delete') {
      const idx = findVoterIndex(voters, item.targetId);
      if (idx === -1) { failed.push({ id: item.id, error: 'Voter not found (already deleted)' }); approvedIds.add(item.id); continue; }
      voters.splice(idx, 1);
      approvedIds.add(item.id);
    }
  }

  if (approvedIds.size > 0) {
    sortVotersList(voters, 'sno', 'asc');
    writeVoters(voters);
    pending = pending.filter(a => !approvedIds.has(a.id));
    writeApprovals(pending);
  }

  res.json({
    success: approvedIds.size > 0,
    approvedCount: approvedIds.size,
    failed,
    remainingPending: pending.length,
    message: `${approvedIds.size} अनुरोध सफलतापूर्वक Approve होकर डेटाबेस में लागू हो गए!`
  });
});

app.post('/api/approvals/reject', (req, res) => {
  const { ids = [], rejectAll = false } = req.body || {};
  let pending = readApprovals();
  const targetSet = rejectAll ? new Set(pending.map(a => a.id)) : new Set((ids || []).map(String));
  const beforeLen = pending.length;
  pending = pending.filter(a => !targetSet.has(String(a.id)));
  writeApprovals(pending);
  const removed = beforeLen - pending.length;
  res.json({
    success: true,
    rejectedCount: removed,
    remainingPending: pending.length,
    message: `${removed} अनुरोध रद्द (Reject) कर दिए गए।`
  });
});

// Add new voter
app.post('/api/voters', (req, res) => {
  const voters = readVoters();
  const prep = prepareInsertVoter(voters, req.body || {});
  if (prep.error) return res.status(prep.status || 400).json({ error: prep.error });
  if (prep.voter.epic) ensureVoterFilesByEpic(prep.voter);
  voters.push(prep.voter);
  sortVotersList(voters, 'sno', 'asc');
  writeVoters(voters);
  res.status(201).json({ success: true, voter: prep.voter });
});

// Update voter
app.put('/api/voters/:id', (req, res) => {
  const voters = readVoters();
  const prep = prepareUpdateVoter(voters, req.params.id, req.body || {});
  if (prep.error) return res.status(prep.status || 400).json({ error: prep.error });
  if (prep.voter.epic) ensureVoterFilesByEpic(prep.voter);
  voters[prep.index] = prep.voter;
  sortVotersList(voters, 'sno', 'asc');
  writeVoters(voters);
  res.json({ success: true, voter: prep.voter });
});

// Delete voter
app.delete('/api/voters/:id', (req, res) => {
  let voters = readVoters();
  const id = req.params.id;
  const beforeLen = voters.length;
  voters = voters.filter(v =>
    String(v.id) !== id &&
    !(v.sno !== null && v.sno !== undefined && String(v.sno) === id) &&
    !(v.epic && String(v.epic).toLowerCase() === id.toLowerCase())
  );

  if (voters.length === beforeLen) {
    return res.status(404).json({ error: 'Voter not found' });
  }

  writeVoters(voters);
  res.json({ success: true, message: 'Voter deleted successfully' });
});

app.listen(PORT, () => {
  console.log(`Voter Portal Server running on http://localhost:${PORT}`);
});
