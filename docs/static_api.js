/**
 * Static / GitHub Pages Fallback Adapter for Voter Management Portal
 * Automatically activates when running on GitHub Pages (*.github.io) or any static host
 * without a Node.js backend, while remaining completely passive on http://localhost:3000.
 * Uses IndexedDB (with localStorage fallback) so Photos, Document 1, Document 2, and Backups persist reliably.
 */
(function () {
  const ORIGINAL_FETCH = window.fetch.bind(window);
  const STORAGE_KEY = 'voterPortalStaticData_v1';
  const APPROVAL_STORAGE_KEY = 'voterPortalPendingApprovals_v1';
  const IDB_NAME = 'VoterPortalStaticDB';
  const IDB_STORE = 'kv';
  const IDB_VOTERS_KEY = 'voters_v1';
  const IDB_SYNC_REV_KEY = 'voters_sync_rev_v1';
  const STATIC_DATA_VERSION = '2026-12-17-957-v2';
  const IDB_APPROVALS_KEY = 'approvals_v1';
  const isGitHubOrStaticHost =
    location.hostname.endsWith('.github.io') ||
    location.protocol === 'file:';

  let staticMode = isGitHubOrStaticHost;
  let backendChecked = isGitHubOrStaticHost;
  let votersCache = null;
  let approvalsCache = null;

  const SVG_PHOTO_PLACEHOLDER =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="104" viewBox="0 0 88 104">' +
        '<rect width="88" height="104" rx="6" fill="#f1f5f9" stroke="#cbd5e1"/>' +
        '<circle cx="44" cy="36" r="16" fill="#94a3b8"/>' +
        '<path d="M16 90c0-15 12-26 28-26s28 11 28 26" fill="#94a3b8"/>' +
      '</svg>'
    );

  // Gracefully replace missing /photo/ or /photos/ images in static mode without broken icons
  window.addEventListener(
    'error',
    function (e) {
      const target = e.target;
      if (target && target.tagName === 'IMG' && !target.dataset.fallbackApplied) {
        const s = target.getAttribute('src') || '';
        if (staticMode || s.includes('/photo/') || s.includes('/photos/') || s.startsWith('photo/')) {
          target.dataset.fallbackApplied = '1';
          target.src = SVG_PHOTO_PLACEHOLDER;
        }
      }
    },
    true
  );

  function openIdb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    try {
      const db = await openIdb();
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbSet(key, value) {
    try {
      const db = await openIdb();
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      return false;
    }
  }

  function jsonResponse(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  async function fetchServerStaticVoters() {
    const candidates = [
      `./data/voters.json?v=${encodeURIComponent(STATIC_DATA_VERSION)}`,
      `data/voters.json?v=${encodeURIComponent(STATIC_DATA_VERSION)}`,
      `../data/voters.json?v=${encodeURIComponent(STATIC_DATA_VERSION)}`
    ];
    for (const url of candidates) {
      try {
        const res = await ORIGINAL_FETCH(url, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) return data;
        }
      } catch (e) {}
    }
    return null;
  }

  async function ensureStaticVotersLoaded() {
    if (votersCache) return votersCache;

    let cachedList = null;
    let savedRev = null;
    try {
      const idbSaved = await idbGet(IDB_VOTERS_KEY);
      if (Array.isArray(idbSaved) && idbSaved.length > 0) cachedList = idbSaved;
      savedRev = await idbGet(IDB_SYNC_REV_KEY);
    } catch (e) {}

    if (!cachedList) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) cachedList = parsed;
        }
      } catch (e) {}
    }
    if (!savedRev) {
      try { savedRev = localStorage.getItem(STORAGE_KEY + '_rev'); } catch (e) {}
    }

    // If client cache already matches current deployed dataset revision, use it directly
    if (cachedList && savedRev === STATIC_DATA_VERSION) {
      votersCache = cachedList;
      return votersCache;
    }

    // Fetch fresh authoritative dataset (e.g., 957 voters from local server export) and sync cache
    const serverData = await fetchServerStaticVoters();
    if (serverData) {
      let mergedData = serverData;
      if (Array.isArray(cachedList) && cachedList.length > 0) {
        const serverIds = new Set(serverData.map(v => String(v.id || '')));
        const serverEpics = new Set(serverData.map(v => String(v.epic || '').trim().toUpperCase()).filter(Boolean));
        const serverSnos = new Set(serverData.map(v => v.sno).filter(s => s !== null && s !== undefined && s !== ''));
        const extraOffline = cachedList.filter(v => {
          const id = String(v.id || '');
          const ep = String(v.epic || '').trim().toUpperCase();
          const sn = v.sno;
          return id && !serverIds.has(id) && (!ep || !serverEpics.has(ep)) && (sn === null || sn === undefined || sn === '' || !serverSnos.has(sn));
        });
        if (extraOffline.length > 0) {
          mergedData = [...serverData, ...extraOffline];
        }
      }
      await saveStaticVoters(mergedData);
      await idbSet(IDB_SYNC_REV_KEY, STATIC_DATA_VERSION);
      try { localStorage.setItem(STORAGE_KEY + '_rev', STATIC_DATA_VERSION); } catch (e) {}
      votersCache = mergedData;
      return votersCache;
    }

    if (cachedList) {
      votersCache = cachedList;
      return votersCache;
    }

    votersCache = [];
    return votersCache;
  }

  async function saveStaticVoters(list) {
    votersCache = list;
    await idbSet(IDB_VOTERS_KEY, list);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      // IndexedDB stores large dataUrls safely even if localStorage reaches 5MB quota
    }
  }

  function calcAgeFromDob(dobStr) {
    if (!dobStr) return null;
    const m = String(dobStr).match(/\b(19\d{2}|20\d{2})\b/);
    if (!m) return null;
    const yr = parseInt(m[1], 10);
    const cur = new Date().getFullYear();
    return yr >= 1900 && yr <= cur ? cur - yr : null;
  }

  function deduplicateStaticVoters(existingList, incomingList, mode = 'merge') {
    const result = [];
    const byEpic = new Map();
    const bySno = new Map();
    const byId = new Map();
    let mergedDuplicates = 0;
    const duplicateWarnings = [];

    const reg = (v, idx) => {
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
      const hasS = raw.sno !== undefined && raw.sno !== null && String(raw.sno).trim() !== '';
      const nSno = hasS ? Number(String(raw.sno).trim()) : null;
      const cleanSno = (nSno !== null && Number.isInteger(nSno) && nSno >= 1) ? nSno : null;
      const cleanId = raw.id ? String(raw.id) : null;
      const norm = { ...raw, id: cleanId || `voter_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, sno: cleanSno, epic: cleanEpic };

      const idxE = cleanEpic && byEpic.has(cleanEpic) ? byEpic.get(cleanEpic) : -1;
      const idxS = cleanSno !== null && bySno.has(cleanSno) ? bySno.get(cleanSno) : -1;
      const idxI = cleanId && byId.has(cleanId) ? byId.get(cleanId) : -1;
      if (idxE !== -1 && idxS !== -1 && idxE !== idxS) {
        mergedDuplicates++;
        duplicateWarnings.push(`डुप्लीकेट टकराव रोका गया: EPIC ${cleanEpic} व S.No. ${cleanSno} सिंगल एंट्री में मर्ज।`);
      }
      const matchIdx = idxE !== -1 ? idxE : (idxS !== -1 ? idxS : idxI);
      if (matchIdx !== -1) {
        if (isIncoming) mergedDuplicates++;
        const ex = result[matchIdx];
        const merged = { ...ex };
        for (const [k, v] of Object.entries(norm)) {
          if (k === 'id' && ex.id) continue;
          if (v !== undefined && v !== null && String(v).trim() !== '') merged[k] = v;
        }
        if (merged.epic && byEpic.has(String(merged.epic).toUpperCase()) && byEpic.get(String(merged.epic).toUpperCase()) !== matchIdx) {
          merged.epic = ex.epic || null;
        }
        if (merged.sno !== null && merged.sno !== undefined && bySno.has(parseInt(merged.sno, 10)) && bySno.get(parseInt(merged.sno, 10)) !== matchIdx) {
          merged.sno = ex.sno !== undefined ? ex.sno : null;
        }
        result[matchIdx] = merged;
        reg(merged, matchIdx);
      } else {
        const idx = result.length;
        result.push(norm);
        reg(norm, idx);
      }
    };

    if (mode === 'merge' && Array.isArray(existingList)) existingList.forEach(v => addOrMerge(v, false));
    (incomingList || []).forEach(v => addOrMerge(v, true));
    return { voters: result, mergedDuplicates, duplicateWarnings };
  }

  function hasDigitHouseStart(houseNo) {
    const s = String(houseNo || '').trim().replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));
    return /^\d/.test(s);
  }

  function computeStats(voters, pendingCount = 0) {
    const sections = new Set();
    const houses = new Set();
    let male = 0, female = 0, other = 0, disabled = 0, withMobile = 0, withAadhar = 0, alive = 0, dead = 0, unallotted = 0;
    let withPhoto = 0, withDoc1 = 0, withDoc2 = 0;

    voters.forEach((v) => {
      if (v.gender === 'पुरुष') male++;
      else if (v.gender === 'महिला') female++;
      else if (v.gender) other++;
      if (String(v.disability).toLowerCase() === 'yes') disabled++;
      if (v.houseNo) houses.add(String(v.houseNo).trim());
      if (v.mobile1 || v.mobile2) withMobile++;
      if (v.aadharNo) withAadhar++;
      if (v.photo) withPhoto++;
      if (v.doc1) withDoc1++;
      if (v.doc2) withDoc2++;
      const stLow = String(v.voterStatus || 'जीवित').trim().toLowerCase();
      if (stLow === 'मृत' || stLow === 'dead') dead++;
      else alive++;
      const hasSno = v.sno !== undefined && v.sno !== null && String(v.sno).trim() !== '';
      const hasEpic = v.epic !== undefined && v.epic !== null && String(v.epic).trim() !== '';
      const digitHouse = hasDigitHouseStart(v.houseNo);
      const hasPhoto = Boolean(v.photo && String(v.photo).trim() !== '');
      if (!hasSno || !hasEpic || !digitHouse || !hasPhoto) unallotted++;
      if (v.anubhag) sections.add(v.anubhag);
    });

    return {
      total: voters.length,
      male,
      female,
      other,
      disabled,
      totalHouses: houses.size,
      withMobile,
      withAadhar,
      withPhoto,
      withDoc1,
      withDoc2,
      alive,
      dead,
      unallotted,
      pendingApprovals: pendingCount,
      sections: Array.from(sections).sort((a, b) => a - b)
    };
  }

  async function ensureStaticApprovalsLoaded() {
    if (approvalsCache) return approvalsCache;
    try {
      const idb = await idbGet(IDB_APPROVALS_KEY);
      if (Array.isArray(idb)) {
        approvalsCache = idb;
        return approvalsCache;
      }
    } catch (e) {}
    try {
      const saved = localStorage.getItem(APPROVAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          approvalsCache = parsed;
          return approvalsCache;
        }
      }
    } catch (e) {}
    approvalsCache = [];
    return approvalsCache;
  }

  async function saveStaticApprovals(list) {
    approvalsCache = list;
    await idbSet(IDB_APPROVALS_KEY, list);
    try {
      localStorage.setItem(APPROVAL_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  function computeStaticDiffs(beforeObj, afterObj) {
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

  function resolveStaticSectionByHouseNo(voters, houseNo) {
    const raw = String(houseNo || '').trim();
    if (!raw || !Array.isArray(voters)) return null;
    const norm = (h) => String(h || '').trim().toLowerCase().replace(/\s+/g, '')
      .replace(/^(\d+)k$/, '$1क').replace(/^(\d+)a$/, '$1अ').replace(/^(\d+)b$/, '$1ब');
    const targetNorm = norm(raw);
    let matches = voters.filter((v) => v.anubhagNameAddress && String(v.anubhagNameAddress).trim() && String(v.houseNo || '').trim().toLowerCase() === raw.toLowerCase());
    if (matches.length === 0) matches = voters.filter((v) => v.anubhagNameAddress && String(v.anubhagNameAddress).trim() && norm(v.houseNo) === targetNorm);
    if (matches.length === 0) {
      const bm = raw.match(/^(\d+)/);
      if (bm) {
        matches = voters.filter((v) => {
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

  function prepareStaticInsert(voters, body, pending = [], excludeApprovalId = null) {
    const hasSno = body.sno !== undefined && body.sno !== null && String(body.sno).trim() !== '';
    let reqSno = null;
    if (hasSno) {
      reqSno = Number(String(body.sno).trim());
      if (!Number.isInteger(reqSno) || reqSno < 1) {
        return { error: 'अमान्य मतदाता क्रमांक (S.No.)। खाली छोड़ें या 1 से बड़ी संख्या दर्ज करें।' };
      }
      if (voters.some((v) => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === reqSno) ||
          pending.some((a) => a.id !== excludeApprovalId && (a.action === 'insert' || a.action === 'update') && a.payload && parseInt(a.payload.sno, 10) === reqSno)) {
        return { error: `मतदाता क्रमांक ${reqSno} पहले से मौजूद/पेंडिंग है।` };
      }
    }
    const cleanEpic = body.epic ? String(body.epic).replace(/\s+/g, '').toUpperCase() : null;
    if (cleanEpic && (
      voters.some((v) => v.epic && v.epic.trim().toUpperCase() === cleanEpic) ||
      pending.some((a) => a.id !== excludeApprovalId && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.epic && String(a.payload.epic).trim().toUpperCase() === cleanEpic)
    )) {
      return { error: `यह EPIC नंबर (${cleanEpic}) पहले से मौजूद/पेंडिंग है।` };
    }
    const cleanAadhar = body.aadharNo ? String(body.aadharNo).replace(/\D/g, '') : '';
    if (cleanAadhar.length !== 12) {
      return { error: 'नए मतदाता के लिए पूरा 12 अंकों का आधार नंबर (Aadhaar No.) अनिवार्य है!', status: 400 };
    }
    if (voters.some((v) => v.aadharNo && String(v.aadharNo).replace(/\D/g, '') === cleanAadhar) ||
        pending.some((a) => a.id !== excludeApprovalId && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.aadharNo && String(a.payload.aadharNo).replace(/\D/g, '') === cleanAadhar)) {
      return { error: `यह आधार नंबर (${cleanAadhar}) पहले से मौजूद/पेंडिंग है। डुप्लीकेट आधार मान्य नहीं है!`, status: 409 };
    }
    let finalAddr = String(body.anubhagNameAddress || '').trim();
    let finalAnub = body.anubhag !== undefined && body.anubhag !== null && body.anubhag !== '' ? parseInt(body.anubhag, 10) : null;
    if (!finalAddr && body.houseNo) {
      const sec = resolveStaticSectionByHouseNo(voters, body.houseNo);
      if (sec) { finalAddr = sec.anubhagNameAddress; if (!finalAnub) finalAnub = sec.anubhag; }
    }
    if (!finalAnub && finalAddr) { const m = finalAddr.match(/^(\d+)/); if (m) finalAnub = parseInt(m[1], 10); }
    return {
      voter: {
        ...body,
        id: body.id || `voter_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sno: reqSno,
        epic: cleanEpic,
        aadharNo: cleanAadhar,
        anubhag: finalAnub,
        anubhagNameAddress: finalAddr,
        age: body.age || calcAgeFromDob(body.dob),
        voterStatus: body.voterStatus || 'जीवित',
        remark: body.remark !== undefined ? String(body.remark || '').trim() : ''
      }
    };
  }

  function prepareStaticUpdate(voters, id, body, pending = [], excludeApprovalId = null) {
    const idx = voters.findIndex((v) =>
      String(v.id) === String(id) ||
      (v.epic && String(v.epic).toLowerCase() === String(id).toLowerCase()) ||
      (v.sno !== null && v.sno !== undefined && String(v.sno) === String(id))
    );
    if (idx === -1) return { error: 'Voter not found', status: 404 };
    const existing = voters[idx];
    let updatedSno = existing.sno !== undefined ? existing.sno : null;
    if (body.sno !== undefined) {
      const hasSno = body.sno !== null && String(body.sno).trim() !== '';
      if (!hasSno) {
        updatedSno = null;
      } else {
        const n = Number(String(body.sno).trim());
        if (!Number.isInteger(n) || n < 1) return { error: 'अमान्य मतदाता क्रमांक (S.No.)।' };
        if (voters.some((v) => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === n && String(v.id) !== String(existing.id)) ||
            pending.some((a) => a.id !== excludeApprovalId && String(a.targetId) !== String(existing.id) && (a.action === 'insert' || a.action === 'update') && a.payload && parseInt(a.payload.sno, 10) === n)) {
          return { error: `मतदाता क्रमांक ${n} पहले से मौजूद/पेंडिंग है।` };
        }
        updatedSno = n;
      }
    }
    let updatedEpic = existing.epic || null;
    if (body.epic !== undefined) {
      const cleanEpic = body.epic ? String(body.epic).replace(/\s+/g, '').toUpperCase() : null;
      if (cleanEpic && (
        voters.some((v) => v.epic && v.epic.trim().toUpperCase() === cleanEpic && String(v.id) !== String(existing.id)) ||
        pending.some((a) => a.id !== excludeApprovalId && String(a.targetId) !== String(existing.id) && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.epic && String(a.payload.epic).trim().toUpperCase() === cleanEpic)
      )) {
        return { error: `यह EPIC नंबर (${cleanEpic}) पहले से मौजूद/पेंडिंग है।` };
      }
      updatedEpic = cleanEpic;
    }
    let updatedAadhar = existing.aadharNo ? String(existing.aadharNo).replace(/\D/g, '') : null;
    if (body.aadharNo !== undefined) {
      const cleanAadhar = body.aadharNo ? String(body.aadharNo).replace(/\D/g, '') : '';
      if (cleanAadhar && cleanAadhar.length !== 12) return { error: 'आधार नंबर पूरे 12 अंकों का होना चाहिए!', status: 400 };
      const exAadh = existing.aadharNo ? String(existing.aadharNo).replace(/\D/g, '') : '';
      if (cleanAadhar && cleanAadhar !== exAadh && (
        voters.some((v) => v.aadharNo && String(v.aadharNo).replace(/\D/g, '') === cleanAadhar && String(v.id) !== String(existing.id)) ||
        pending.some((a) => a.id !== excludeApprovalId && String(a.targetId) !== String(existing.id) && (a.action === 'insert' || a.action === 'update') && a.payload && a.payload.aadharNo && String(a.payload.aadharNo).replace(/\D/g, '') === cleanAadhar)
      )) {
        return { error: `यह आधार नंबर (${cleanAadhar}) पहले से मौजूद/पेंडिंग है। डुप्लीकेट आधार मान्य नहीं है!`, status: 409 };
      }
      updatedAadhar = cleanAadhar || null;
    }
    let updAddr = body.anubhagNameAddress !== undefined ? String(body.anubhagNameAddress || '').trim() : (existing.anubhagNameAddress || '');
    let updAnub = body.anubhag !== undefined && body.anubhag !== null && body.anubhag !== '' ? parseInt(body.anubhag, 10) : (existing.anubhag || null);
    const effHouse = body.houseNo !== undefined ? body.houseNo : existing.houseNo;
    if (!updAddr && effHouse) {
      const sec = resolveStaticSectionByHouseNo(voters, effHouse);
      if (sec) { updAddr = sec.anubhagNameAddress; if (!updAnub) updAnub = sec.anubhag; }
    }
    if (!updAnub && updAddr) { const m = updAddr.match(/^(\d+)/); if (m) updAnub = parseInt(m[1], 10); }
    const nextRemark = body.remark !== undefined ? String(body.remark || '').trim() : (existing.remark || '');
    return { idx, existing, voter: { ...existing, ...body, sno: updatedSno, epic: updatedEpic, aadharNo: updatedAadhar, anubhag: updAnub, anubhagNameAddress: updAddr, remark: nextRemark } };
  }

  function filterAndSortVoters(votersList, params) {
    let list = votersList.slice();
    const search = params.get('search') || '';
    const anubhag = params.get('anubhag') || 'all';
    const gender = params.get('gender') || 'all';
    const disability = params.get('disability') || 'all';
    const mobile = params.get('mobile') || 'all';
    const aadhar = params.get('aadhar') || 'all';
    const status = params.get('status') || 'all';
    const docStatus = params.get('docStatus') || 'all';
    const minAge = params.get('minAge');
    const maxAge = params.get('maxAge');
    const sortField = params.get('sortField') || 'sno';
    const sortOrder = params.get('sortOrder') || 'asc';

    if (search) {
      const q = search.trim().toLowerCase();
      const qClean = q.replace(/[\s\-\+\(\)]/g, '');
      list = list.filter((v) => {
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
          String(v.anubhagNameAddress || '').toLowerCase().includes(q) ||
          String(v.photo || '').toLowerCase().includes(q) ||
          String(v.doc1 || '').toLowerCase().includes(q) ||
          String(v.doc2 || '').toLowerCase().includes(q) ||
          String(v.remark || '').toLowerCase().includes(q)
        );
      });
    }

    if (anubhag && anubhag !== 'all') list = list.filter((v) => String(v.anubhag) === String(anubhag));
    if (gender && gender !== 'all') list = list.filter((v) => String(v.gender) === String(gender));
    if (disability && disability !== 'all') list = list.filter((v) => String(v.disability).toLowerCase() === disability.toLowerCase());
    if (mobile === 'yes') list = list.filter((v) => Boolean(v.mobile1 || v.mobile2));
    else if (mobile === 'no') list = list.filter((v) => !v.mobile1 && !v.mobile2);
    if (aadhar === 'yes') list = list.filter((v) => Boolean(v.aadharNo));
    else if (aadhar === 'no') list = list.filter((v) => !v.aadharNo);
    if (status && status !== 'all') {
      const reqS = String(status).trim().toLowerCase();
      if (reqS === 'मृत' || reqS === 'dead') {
        list = list.filter((v) => {
          const vs = String(v.voterStatus || '').trim().toLowerCase();
          return vs === 'मृत' || vs === 'dead';
        });
      } else if (reqS === 'जीवित' || reqS === 'alive') {
        list = list.filter((v) => {
          const vs = String(v.voterStatus || 'जीवित').trim().toLowerCase();
          return vs !== 'मृत' && vs !== 'dead';
        });
      }
    }
    if (docStatus && docStatus !== 'all') {
      if (docStatus === 'complete') list = list.filter((v) => Boolean(v.photo) && Boolean(v.doc1) && Boolean(v.doc2));
      else if (docStatus === 'incomplete') list = list.filter((v) => !v.photo || !v.doc1 || !v.doc2);
      else if (docStatus === 'no_photo') list = list.filter((v) => !v.photo);
      else if (docStatus === 'no_doc1') list = list.filter((v) => !v.doc1);
      else if (docStatus === 'no_doc2') list = list.filter((v) => !v.doc2);
      else if (docStatus === 'has_docs') list = list.filter((v) => Boolean(v.doc1) || Boolean(v.doc2));
    }
    if (minAge) {
      const minA = parseInt(minAge, 10);
      if (!isNaN(minA)) list = list.filter((v) => (v.age || 0) >= minA);
    }
    if (maxAge) {
      const maxA = parseInt(maxAge, 10);
      if (!isNaN(maxA)) list = list.filter((v) => (v.age || 0) <= maxA);
    }

    list.sort((a, b) => {
      if (sortField === 'sno') {
        const hasA = a.sno !== undefined && a.sno !== null && String(a.sno).trim() !== '' && !isNaN(Number(a.sno));
        const hasB = b.sno !== undefined && b.sno !== null && String(b.sno).trim() !== '' && !isNaN(Number(b.sno));
        if (!hasA && !hasB) return String(a.id || '').localeCompare(String(b.id || ''));
        if (!hasA) return 1;
        if (!hasB) return -1;
        const nA = Number(a.sno);
        const nB = Number(b.sno);
        if (nA !== nB) return sortOrder === 'desc' ? nB - nA : nA - nB;
        return String(a.id || '').localeCompare(String(b.id || ''));
      }
      let valA = a[sortField] ?? '';
      let valB = b[sortField] ?? '';
      if (sortField === 'age') {
        const nA = parseFloat(valA) || 0;
        const nB = parseFloat(valB) || 0;
        return sortOrder === 'desc' ? nB - nA : nA - nB;
      }
      const sA = String(valA).toLowerCase();
      const sB = String(valB).toLowerCase();
      return sortOrder === 'desc' ? sB.localeCompare(sA, 'hi') : sA.localeCompare(sB, 'hi');
    });

    return list;
  }

  async function handleStaticApi(path, init) {
    const method = ((init && init.method) || 'GET').toUpperCase();
    const u = new URL(path, location.origin);
    const p = u.pathname;
    let voters = await ensureStaticVotersLoaded();

    if (p === '/api/stats' && method === 'GET') {
      const pending = await ensureStaticApprovalsLoaded();
      return jsonResponse(computeStats(voters, pending.length));
    }

    if (p === '/api/approvals' && method === 'GET') {
      const list = (await ensureStaticApprovalsLoaded()).slice().sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));
      return jsonResponse({
        total: list.length,
        counts: {
          insert: list.filter((a) => a.action === 'insert').length,
          update: list.filter((a) => a.action === 'update').length,
          delete: list.filter((a) => a.action === 'delete').length
        },
        approvals: list
      });
    }

    if (p === '/api/approvals' && method === 'POST') {
      const body = JSON.parse((init && init.body) || '{}');
      const { action, targetId = null, payload = {} } = body;
      if (!['insert', 'update', 'delete'].includes(action)) {
        return jsonResponse({ error: 'Invalid approval action' }, 400);
      }
      const pending = (await ensureStaticApprovalsLoaded()).slice();
      const approvalId = `appr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let item = null;
      if (action === 'insert') {
        const prep = prepareStaticInsert(voters, payload, pending);
        if (prep.error) return jsonResponse({ error: prep.error }, prep.status || 400);
        item = { id: approvalId, action: 'insert', targetId: prep.voter.id, requestedAt: new Date().toISOString(), beforeData: null, payload: prep.voter, changedFields: [] };
      } else if (action === 'update') {
        const prep = prepareStaticUpdate(voters, targetId, payload, pending);
        if (prep.error) return jsonResponse({ error: prep.error }, prep.status || 400);
        item = { id: approvalId, action: 'update', targetId: prep.existing.id, requestedAt: new Date().toISOString(), beforeData: prep.existing, payload: prep.voter, changedFields: computeStaticDiffs(prep.existing, prep.voter) };
      } else {
        const idx = voters.findIndex((v) => String(v.id) === String(targetId));
        if (idx === -1) return jsonResponse({ error: 'Voter not found' }, 404);
        item = { id: approvalId, action: 'delete', targetId: voters[idx].id, requestedAt: new Date().toISOString(), beforeData: voters[idx], payload: null, changedFields: [] };
      }
      pending.push(item);
      await saveStaticApprovals(pending);
      return jsonResponse({ success: true, queued: true, approval: item, pendingCount: pending.length, message: 'अनुरोध Approval Tab में भेज दिया गया है!' }, 201);
    }

    if (p.startsWith('/api/approvals/') && method === 'PUT') {
      const approvalId = decodeURIComponent(p.slice('/api/approvals/'.length));
      const { payload = {}, action: requestedAction } = JSON.parse((init && init.body) || '{}');
      const pending = (await ensureStaticApprovalsLoaded()).slice();
      const idx = pending.findIndex((a) => String(a.id) === String(approvalId));
      if (idx === -1) return jsonResponse({ error: 'Approval item not found' }, 404);
      const cur = pending[idx];
      const nextAction = (cur.action === 'delete' && requestedAction === 'update') ? 'update' : cur.action;
      if (nextAction === 'insert') {
        const prep = prepareStaticInsert(voters, payload, pending, approvalId);
        if (prep.error) return jsonResponse({ error: prep.error }, prep.status || 400);
        pending[idx] = { ...cur, action: 'insert', payload: prep.voter, updatedAt: new Date().toISOString(), changedFields: [] };
      } else if (nextAction === 'update') {
        const prep = prepareStaticUpdate(voters, cur.targetId, payload, pending, approvalId);
        if (prep.error) return jsonResponse({ error: prep.error }, prep.status || 400);
        pending[idx] = { ...cur, action: 'update', targetId: prep.existing.id, beforeData: prep.existing, payload: prep.voter, updatedAt: new Date().toISOString(), changedFields: computeStaticDiffs(prep.existing, prep.voter) };
      } else {
        return jsonResponse({ error: 'Cannot edit delete request directly' }, 400);
      }
      await saveStaticApprovals(pending);
      return jsonResponse({ success: true, approval: pending[idx], pendingCount: pending.length, message: 'Approval अनुरोध अपडेट कर दिया गया!' });
    }

    if (p === '/api/approvals/approve' && method === 'POST') {
      const { ids = [], approveAll = false } = JSON.parse((init && init.body) || '{}');
      let pending = (await ensureStaticApprovalsLoaded()).slice();
      const targetSet = approveAll ? new Set(pending.map((a) => a.id)) : new Set((ids || []).map(String));
      if (targetSet.size === 0) return jsonResponse({ error: 'कृपया कम से कम एक अनुरोध चुनें।' }, 400);

      const ordered = pending.filter((a) => targetSet.has(String(a.id))).sort((a, b) => new Date(a.requestedAt) - new Date(b.requestedAt));
      const approvedIds = new Set();
      const failed = [];
      for (const item of ordered) {
        if (item.action === 'insert') {
          const prep = prepareStaticInsert(voters, item.payload || {}, []);
          if (prep.error) { failed.push({ id: item.id, error: prep.error }); continue; }
          voters.push(prep.voter);
          approvedIds.add(item.id);
        } else if (item.action === 'update') {
          const prep = prepareStaticUpdate(voters, item.targetId, item.payload || {}, [], item.id);
          if (prep.error) { failed.push({ id: item.id, error: prep.error }); continue; }
          voters[prep.idx] = prep.voter;
          approvedIds.add(item.id);
        } else if (item.action === 'delete') {
          const idx = voters.findIndex((v) => String(v.id) === String(item.targetId));
          if (idx === -1) { approvedIds.add(item.id); continue; }
          voters.splice(idx, 1);
          approvedIds.add(item.id);
        }
      }
      if (approvedIds.size > 0) {
        voters = filterAndSortVoters(voters, new URLSearchParams({ sortField: 'sno', sortOrder: 'asc' }));
        await saveStaticVoters(voters);
        pending = pending.filter((a) => !approvedIds.has(a.id));
        await saveStaticApprovals(pending);
      }
      return jsonResponse({ success: approvedIds.size > 0, approvedCount: approvedIds.size, failed, remainingPending: pending.length, message: `${approvedIds.size} अनुरोध सफलतापूर्वक Approve होकर डेटाबेस में लागू हो गए!` });
    }

    if (p === '/api/approvals/reject' && method === 'POST') {
      const { ids = [], rejectAll = false } = JSON.parse((init && init.body) || '{}');
      let pending = (await ensureStaticApprovalsLoaded()).slice();
      const targetSet = rejectAll ? new Set(pending.map((a) => a.id)) : new Set((ids || []).map(String));
      const before = pending.length;
      pending = pending.filter((a) => !targetSet.has(String(a.id)));
      await saveStaticApprovals(pending);
      return jsonResponse({ success: true, rejectedCount: before - pending.length, remainingPending: pending.length, message: `${before - pending.length} अनुरोध रद्द कर दिए गए।` });
    }

    if (p === '/api/voters/all' && method === 'GET') {
      const filtered = filterAndSortVoters(voters, u.searchParams);
      return jsonResponse({ total: filtered.length, voters: filtered });
    }

    if (p === '/api/voters' && method === 'GET') {
      const filtered = filterAndSortVoters(voters, u.searchParams);
      const limitParam = u.searchParams.get('limit') || '50';
      if (limitParam === 'all') {
        return jsonResponse({ total: filtered.length, page: 1, limit: filtered.length, totalPages: 1, voters: filtered });
      }
      const page = Math.max(1, parseInt(u.searchParams.get('page') || '1', 10));
      const limit = Math.max(1, parseInt(limitParam, 10));
      const totalPages = Math.ceil(filtered.length / limit) || 1;
      const start = (page - 1) * limit;
      return jsonResponse({
        total: filtered.length,
        page,
        limit,
        totalPages,
        voters: filtered.slice(start, start + limit)
      });
    }

    if (p === '/api/voters' && method === 'POST') {
      const body = JSON.parse((init && init.body) || '{}');
      const prep = prepareStaticInsert(voters, body, []);
      if (prep.error) return jsonResponse({ error: prep.error }, prep.status || 400);
      voters.push(prep.voter);
      voters = filterAndSortVoters(voters, new URLSearchParams({ sortField: 'sno', sortOrder: 'asc' }));
      await saveStaticVoters(voters);
      return jsonResponse({ success: true, voter: prep.voter }, 201);
    }

    if (p.startsWith('/api/voters/')) {
      const id = decodeURIComponent(p.slice('/api/voters/'.length));
      const idx = voters.findIndex(
        (v) =>
          String(v.id) === id ||
          (v.epic && String(v.epic).toLowerCase() === id.toLowerCase()) ||
          (v.sno !== null && v.sno !== undefined && String(v.sno) === id)
      );

      if (method === 'GET') {
        if (idx === -1) return jsonResponse({ error: 'Voter not found' }, 404);
        return jsonResponse(voters[idx]);
      }

      if (method === 'PUT') {
        if (idx === -1) return jsonResponse({ error: 'Voter not found' }, 404);
        const body = JSON.parse((init && init.body) || '{}');
        const prep = prepareStaticUpdate(voters, id, body, []);
        if (prep.error) return jsonResponse({ error: prep.error }, prep.status || 400);
        voters[prep.idx] = prep.voter;
        voters = filterAndSortVoters(voters, new URLSearchParams({ sortField: 'sno', sortOrder: 'asc' }));
        await saveStaticVoters(voters);
        return jsonResponse({ success: true, voter: voters.find((v) => String(v.id) === String(prep.existing.id)) || prep.voter });
      }

      if (method === 'DELETE') {
        if (idx === -1) return jsonResponse({ error: 'Voter not found' }, 404);
        voters.splice(idx, 1);
        await saveStaticVoters(voters);
        return jsonResponse({ success: true });
      }
    }

    if (p.startsWith('/api/files/by-epic/') && method === 'GET') {
      const ep = decodeURIComponent(p.slice('/api/files/by-epic/'.length)).toUpperCase();
      const v = voters.find((x) => (x.epic || '').toUpperCase() === ep);
      return jsonResponse({
        epic: ep,
        photo: v ? v.photo || null : null,
        document1: v ? v.doc1 || null : null,
        document2: v ? v.doc2 || null : null
      });
    }

    if (p === '/api/backup/export' && method === 'GET') {
      const includePhotos = u.searchParams.get('includePhotos') !== '0';
      const dedupExp = deduplicateStaticVoters([], voters, 'replace');
      const exportList = filterAndSortVoters(dedupExp.voters, new URLSearchParams({ sortField: 'sno', sortOrder: 'asc' }));
      const files = {};
      const blobToDataUrl = (blob) => new Promise((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = () => res(null);
        r.readAsDataURL(blob);
      });
      for (const v of exportList) {
        for (const prop of (includePhotos ? ['photo', 'doc1', 'doc2'] : ['doc1', 'doc2'])) {
          const val = v[prop];
          if (!val || typeof val !== 'string') continue;
          if (val.startsWith('data:')) {
            files[val] = val;
          } else if (includePhotos && !files[val]) {
            try {
              const rel = val.split('?')[0].replace(/^\/+/, '');
              const fRes = await ORIGINAL_FETCH('./' + rel);
              if (fRes.ok) {
                const dUrl = await blobToDataUrl(await fRes.blob());
                if (dUrl) files[val] = dUrl;
              }
            } catch (e) {}
          }
        }
      }
      const bundle = {
        version: '2.0',
        exportedAt: new Date().toISOString(),
        includePhotos,
        voterCount: exportList.length,
        deduplicatedCount: dedupExp.mergedDuplicates,
        fileCount: Object.keys(files).length,
        voters: exportList,
        files
      };
      return jsonResponse(bundle);
    }

    if (p === '/api/backup/import' && method === 'POST') {
      const body = JSON.parse((init && init.body) || '{}');
      const incomingVoters = Array.isArray(body.voters) ? body.voters : null;
      if (!incomingVoters) return jsonResponse({ error: 'अमान्य बैकअप फ़ाइल (voters सूची नहीं मिली)।' }, 400);
      const filesMap = body.files || {};
      const attachDataUrl = (v, prop) => {
        const val = v[prop];
        if (val && typeof val === 'string' && !val.startsWith('data:') && filesMap[val]) {
          v[prop] = filesMap[val];
        }
      };
      const dedupImp = deduplicateStaticVoters(voters, incomingVoters, body.mode === 'merge' ? 'merge' : 'replace');
      let finalVoters = dedupImp.voters;
      finalVoters.forEach((v) => {
        attachDataUrl(v, 'photo');
        attachDataUrl(v, 'doc1');
        attachDataUrl(v, 'doc2');
      });
      finalVoters = filterAndSortVoters(finalVoters, new URLSearchParams({ sortField: 'sno', sortOrder: 'asc' }));
      await saveStaticVoters(finalVoters);
      return jsonResponse({
        success: true,
        restoredVoters: finalVoters.length,
        restoredFiles: Object.keys(filesMap).length,
        mergedDuplicates: dedupImp.mergedDuplicates,
        duplicateWarnings: dedupImp.duplicateWarnings,
        message: `${finalVoters.length} मतदाता (सिंगल एंट्री) रीस्टोर हुए!${dedupImp.mergedDuplicates > 0 ? ` (${dedupImp.mergedDuplicates} डुप्लीकेट मर्ज किए गए)` : ''}`
      });
    }

    if (p === '/api/upload' && method === 'POST') {
      const fd = init && init.body;
      const file = fd && typeof fd.get === 'function' ? fd.get('file') : null;
      if (!file) return jsonResponse({ error: 'No file' }, 400);
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      return jsonResponse({ success: true, url: dataUrl, filename: file.name || 'uploaded' });
    }

    if (p === '/api/sir/images') return jsonResponse({ files: [] });
    if (p === '/api/sir/mapping') return jsonResponse({ mapping: {} });

    return jsonResponse({ error: 'Not supported in static mode' }, 404);
  }

  window.fetch = async function (input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
    if (urlStr.startsWith('/api/')) {
      if (staticMode) {
        return handleStaticApi(urlStr, init);
      }
      try {
        const res = await ORIGINAL_FETCH(input, init);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!backendChecked && (res.status === 404 || !ct.includes('application/json'))) {
          backendChecked = true;
          staticMode = true;
          return handleStaticApi(urlStr, init);
        }
        backendChecked = true;
        return res;
      } catch (err) {
        backendChecked = true;
        staticMode = true;
        return handleStaticApi(urlStr, init);
      }
    }
    return ORIGINAL_FETCH(input, init);
  };
})();
