const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Directories
const DATA_FILE = path.join(__dirname, 'data', 'voters.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads');
const PHOTOS_DIR = path.join(PUBLIC_DIR, 'photos');
const SIR_DIR = 'C:/Users/Vishnu/Desktop/sir';
const MAPPING_FILE = path.join(__dirname, 'data', 'sir_mapping.json');
const PROGRESS_FILE = path.join(__dirname, 'data', 'sir_processing_progress.json');

[path.join(__dirname, 'data'), PUBLIC_DIR, UPLOADS_DIR, PHOTOS_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Multer storage for uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    const uniqueName = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}${ext}`;
    cb(null, uniqueName);
  }
});
const upload = multer({ storage });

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
    fs.writeFileSync(DATA_FILE, JSON.stringify(voters, null, 2), 'utf-8');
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

// Upload endpoint
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  const relativePath = `/uploads/${req.file.filename}`;
  res.json({ success: true, url: relativePath, filename: req.file.filename });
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
  const dead = voters.filter(v => (v.voterStatus || '') === 'मृत').length;
  const alive = voters.length - dead;
  const unallotted = voters.filter(v => {
    const hasSno = v.sno !== undefined && v.sno !== null && String(v.sno).trim() !== '';
    const hasEpic = v.epic !== undefined && v.epic !== null && String(v.epic).trim() !== '';
    return !hasSno || !hasEpic;
  }).length;

  res.json({
    total: voters.length,
    male,
    female,
    other: voters.length - male - female,
    disabled,
    totalHouses: houses,
    withMobile,
    withAadhar,
    alive,
    dead,
    unallotted,
    sections
  });
});

// All voters endpoint (for print full list)
app.get('/api/voters/all', (req, res) => {
  let voters = readVoters();
  const { sortField = 'sno', sortOrder = 'asc', anubhag, gender, disability, search, mobile, aadhar, minAge, maxAge, status } = req.query;

  // Filtering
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
        String(v.anubhagNameAddress || '').toLowerCase().includes(q)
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
    if (status === 'मृत') {
      voters = voters.filter(v => (v.voterStatus || '') === 'मृत');
    } else if (status === 'जीवित') {
      voters = voters.filter(v => (v.voterStatus || 'जीवित') !== 'मृत');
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

  // Sorting
  sortVotersList(voters, sortField, sortOrder);

  res.json({ total: voters.length, voters });
});

// Paginated voters endpoint
app.get('/api/voters', (req, res) => {
  let voters = readVoters();
  const {
    page = 1,
    limit = 50,
    sortField = 'sno',
    sortOrder = 'asc',
    search = '',
    gender = 'all',
    anubhag = 'all',
    disability = 'all',
    mobile = 'all',
    aadhar = 'all',
    status = 'all'
  } = req.query;

  // Search filter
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
        String(v.address || '').toLowerCase().includes(q)
      );
    });
  }

  // Dropdown filters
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
    if (status === 'मृत') {
      voters = voters.filter(v => (v.voterStatus || '') === 'मृत');
    } else if (status === 'जीवित') {
      voters = voters.filter(v => (v.voterStatus || 'जीवित') !== 'मृत');
    }
  }

  // Sorting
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

// Add new voter
app.post('/api/voters', (req, res) => {
  const voters = readVoters();
  const newId = `voter_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

  // S.No is Optional (null allowed) or Unique positive integer if provided
  const parsedSno = parseOptionalSno(req.body.sno);
  if (!parsedSno.valid) {
    return res.status(400).json({ error: 'अमान्य मतदाता क्रमांक (S.No.)। खाली छोड़ें या 1 से बड़ी संख्या दर्ज करें।' });
  }
  const reqSno = parsedSno.value;
  if (reqSno !== null) {
    const existingSno = voters.find(v => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === reqSno);
    if (existingSno) {
      return res.status(400).json({ error: `मतदाता क्रमांक ${reqSno} पहले से मौजूद है (${existingSno.nameHindi || ''})। कृपया दूसरा क्रमांक दर्ज करें।` });
    }
  }

  // EPIC is Optional: Can be null/empty, or Unique if provided
  const cleanEpic = req.body.epic ? String(req.body.epic).replace(/\s+/g, '').toUpperCase() : null;
  if (cleanEpic) {
    const dupEpic = voters.find(v => v.epic && v.epic.trim().toUpperCase() === cleanEpic);
    if (dupEpic) {
      return res.status(400).json({ error: `यह EPIC नंबर (${cleanEpic}) पहले से मतदाता क्रमांक ${dupEpic.sno} (${dupEpic.nameHindi || ''}) पर दर्ज है।` });
    }
  }

  const cleanDob = formatDobIfYearOnly(req.body.dob);
  let age = req.body.age !== undefined && req.body.age !== null && req.body.age !== '' ? parseInt(req.body.age) : null;
  if (!age && cleanDob) {
    const calc = calculateAgeFromDob(cleanDob);
    if (calc !== null) age = calc;
  }

  const cleanMobile1 = req.body.mobile1 ? String(req.body.mobile1).replace(/\D/g, '').slice(0, 10) : null;
  const cleanMobile2 = req.body.mobile2 ? String(req.body.mobile2).replace(/\D/g, '').slice(0, 10) : null;
  const cleanAadhar = req.body.aadharNo ? String(req.body.aadharNo).replace(/\D/g, '').slice(0, 12) : null;

  const newVoter = {
    id: newId,
    sno: reqSno,
    epic: cleanEpic || null,
    houseNo: req.body.houseNo || '',
    photo: req.body.photo || '',
    doc1: req.body.doc1 || null,
    doc2: req.body.doc2 || null,
    mobile1: cleanMobile1 || null,
    mobile2: cleanMobile2 || null,
    nameHindi: req.body.nameHindi || '',
    nameEnglish: req.body.nameEnglish ? req.body.nameEnglish.trim().toUpperCase() : null,
    dob: cleanDob || null,
    age: age,
    gender: req.body.gender || 'पुरुष',
    fatherHindi: req.body.fatherHindi || null,
    fatherEnglish: req.body.fatherEnglish ? req.body.fatherEnglish.trim().toUpperCase() : null,
    motherHindi: req.body.motherHindi || null,
    motherEnglish: req.body.motherEnglish ? req.body.motherEnglish.trim().toUpperCase() : null,
    husbandHindi: req.body.husbandHindi || null,
    husbandEnglish: req.body.husbandEnglish ? req.body.husbandEnglish.trim().toUpperCase() : null,
    husbandEpic: req.body.husbandEpic ? req.body.husbandEpic.replace(/\s+/g, '').toUpperCase() : null,
    anubhagNameAddress: req.body.anubhagNameAddress || '',
    aadharNo: cleanAadhar || null,
    voterStatus: req.body.voterStatus || 'जीवित',
    disability: req.body.disability || 'No',
    disabilityType: req.body.disabilityType || null,
    disabilityPercent: req.body.disabilityPercent || null
  };

  voters.push(newVoter);
  sortVotersList(voters, 'sno', 'asc');
  writeVoters(voters);
  res.status(201).json({ success: true, voter: newVoter });
});

// Update voter
app.put('/api/voters/:id', (req, res) => {
  const voters = readVoters();
  const id = req.params.id;
  const index = voters.findIndex(v =>
    String(v.id) === id ||
    (v.sno !== null && v.sno !== undefined && String(v.sno) === id) ||
    (v.epic && String(v.epic).toLowerCase() === id.toLowerCase())
  );

  if (index === -1) {
    return res.status(404).json({ error: 'Voter not found' });
  }

  const existing = voters[index];

  // S.No check if provided (null/empty allowed, unique if non-null)
  let updatedSno = existing.sno !== undefined ? existing.sno : null;
  if (req.body.sno !== undefined) {
    const parsedSno = parseOptionalSno(req.body.sno);
    if (!parsedSno.valid) {
      return res.status(400).json({ error: 'अमान्य मतदाता क्रमांक (S.No.)।' });
    }
    if (parsedSno.value !== null) {
      const dupSno = voters.find(v =>
        v.sno !== null && v.sno !== undefined &&
        parseInt(v.sno, 10) === parsedSno.value &&
        String(v.id) !== String(existing.id)
      );
      if (dupSno) {
        return res.status(400).json({ error: `मतदाता क्रमांक ${parsedSno.value} पहले से मौजूद है (${dupSno.nameHindi || ''})।` });
      }
    }
    updatedSno = parsedSno.value;
  }

  // EPIC check if provided (null/empty allowed, unique if non-empty)
  let updatedEpic = existing.epic || null;
  if (req.body.epic !== undefined) {
    const cleanEpic = req.body.epic ? String(req.body.epic).replace(/\s+/g, '').toUpperCase() : null;
    if (cleanEpic) {
      const dupEpic = voters.find(v =>
        v.epic && v.epic.trim().toUpperCase() === cleanEpic &&
        String(v.id) !== String(existing.id)
      );
      if (dupEpic) {
        return res.status(400).json({ error: `यह EPIC नंबर (${cleanEpic}) पहले से मतदाता क्रमांक ${dupEpic.sno || '-'} (${dupEpic.nameHindi || ''}) पर दर्ज है।` });
      }
    }
    updatedEpic = cleanEpic;
  }

  const cleanDob = req.body.dob !== undefined ? formatDobIfYearOnly(req.body.dob) : existing.dob;
  let age = req.body.age !== undefined && req.body.age !== null && req.body.age !== '' ? parseInt(req.body.age) : existing.age;
  if (cleanDob && (!req.body.age || isNaN(parseInt(req.body.age)))) {
    const calc = calculateAgeFromDob(cleanDob);
    if (calc !== null) age = calc;
  }

  const cleanMobile1 = req.body.mobile1 !== undefined ? (req.body.mobile1 ? String(req.body.mobile1).replace(/\D/g, '').slice(0, 10) : null) : existing.mobile1;
  const cleanMobile2 = req.body.mobile2 !== undefined ? (req.body.mobile2 ? String(req.body.mobile2).replace(/\D/g, '').slice(0, 10) : null) : existing.mobile2;
  const cleanAadhar = req.body.aadharNo !== undefined ? (req.body.aadharNo ? String(req.body.aadharNo).replace(/\D/g, '').slice(0, 12) : null) : existing.aadharNo;

  const updated = {
    ...existing,
    ...req.body,
    sno: updatedSno,
    epic: updatedEpic,
    dob: cleanDob !== undefined ? (cleanDob || null) : existing.dob,
    nameEnglish: req.body.nameEnglish !== undefined ? (req.body.nameEnglish ? req.body.nameEnglish.trim().toUpperCase() : null) : existing.nameEnglish,
    fatherEnglish: req.body.fatherEnglish !== undefined ? (req.body.fatherEnglish ? req.body.fatherEnglish.trim().toUpperCase() : null) : existing.fatherEnglish,
    motherEnglish: req.body.motherEnglish !== undefined ? (req.body.motherEnglish ? req.body.motherEnglish.trim().toUpperCase() : null) : existing.motherEnglish,
    husbandEnglish: req.body.husbandEnglish !== undefined ? (req.body.husbandEnglish ? req.body.husbandEnglish.trim().toUpperCase() : null) : existing.husbandEnglish,
    mobile1: cleanMobile1 || null,
    mobile2: cleanMobile2 || null,
    aadharNo: cleanAadhar || null,
    doc1: req.body.doc1 !== undefined ? (req.body.doc1 || null) : (existing.doc1 || null),
    doc2: req.body.doc2 !== undefined ? (req.body.doc2 || null) : (existing.doc2 || null),
    age: age,
    voterStatus: req.body.voterStatus !== undefined ? req.body.voterStatus : (existing.voterStatus || 'जीवित'),
    husbandEpic: req.body.husbandEpic !== undefined ? (req.body.husbandEpic ? req.body.husbandEpic.replace(/\s+/g, '').toUpperCase() : null) : existing.husbandEpic,
    disability: req.body.disability || existing.disability || 'No'
  };

  voters[index] = updated;
  sortVotersList(voters, 'sno', 'asc');
  writeVoters(voters);
  res.json({ success: true, voter: updated });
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
