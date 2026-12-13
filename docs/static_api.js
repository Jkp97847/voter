/**
 * Static / GitHub Pages Fallback Adapter for Voter Management Portal
 * Automatically activates when running on GitHub Pages (*.github.io) or any static host
 * without a Node.js backend, while remaining completely passive on http://localhost:3000.
 */
(function () {
  const ORIGINAL_FETCH = window.fetch.bind(window);
  const STORAGE_KEY = 'voterPortalStaticData_v1';
  const isGitHubOrStaticHost =
    location.hostname.endsWith('.github.io') ||
    location.protocol === 'file:';

  let staticMode = isGitHubOrStaticHost;
  let backendChecked = isGitHubOrStaticHost;
  let votersCache = null;

  const SVG_PHOTO_PLACEHOLDER =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="104" viewBox="0 0 88 104">' +
        '<rect width="88" height="104" rx="6" fill="#f1f5f9" stroke="#cbd5e1"/>' +
        '<circle cx="44" cy="36" r="16" fill="#94a3b8"/>' +
        '<path d="M16 90c0-15 12-26 28-26s28 11 28 26" fill="#94a3b8"/>' +
      '</svg>'
    );

  // Gracefully replace missing /photos/ images in static mode without broken icons
  window.addEventListener(
    'error',
    function (e) {
      const target = e.target;
      if (target && target.tagName === 'IMG' && !target.dataset.fallbackApplied) {
        if (staticMode || (target.getAttribute('src') || '').includes('/photos/')) {
          target.dataset.fallbackApplied = '1';
          target.src = SVG_PHOTO_PLACEHOLDER;
        }
      }
    },
    true
  );

  function jsonResponse(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  async function ensureStaticVotersLoaded() {
    if (votersCache) return votersCache;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          votersCache = parsed;
          return votersCache;
        }
      }
    } catch (e) {}

    // Fetch bundled static JSON (relative path works on /voter/ subpath!)
    const candidates = ['./data/voters.json', 'data/voters.json', '../data/voters.json'];
    for (const url of candidates) {
      try {
        const res = await ORIGINAL_FETCH(url);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            votersCache = data;
            return votersCache;
          }
        }
      } catch (e) {}
    }
    votersCache = [];
    return votersCache;
  }

  function saveStaticVoters(list) {
    votersCache = list;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  function calcAgeFromDob(dobStr) {
    if (!dobStr) return null;
    const m = String(dobStr).match(/\b(19\d{2}|20\d{2})\b/);
    if (!m) return null;
    const yr = parseInt(m[1], 10);
    const cur = new Date().getFullYear();
    return yr >= 1900 && yr <= cur ? cur - yr : null;
  }

  function computeStats(voters) {
    const sections = new Set();
    const houses = new Set();
    let male = 0, female = 0, other = 0, disabled = 0, withMobile = 0, withAadhar = 0, alive = 0, dead = 0, unallotted = 0;

    voters.forEach((v) => {
      if (v.gender === 'पुरुष') male++;
      else if (v.gender === 'महिला') female++;
      else if (v.gender) other++;
      if (String(v.disability).toLowerCase() === 'yes') disabled++;
      if (v.houseNo) houses.add(String(v.houseNo).trim());
      if (v.mobile1 || v.mobile2) withMobile++;
      if (v.aadharNo) withAadhar++;
      if ((v.voterStatus || 'जीवित') === 'मृत') dead++;
      else alive++;
      const hasSno = v.sno !== undefined && v.sno !== null && String(v.sno).trim() !== '';
      const hasEpic = v.epic !== undefined && v.epic !== null && String(v.epic).trim() !== '';
      if (!hasSno || !hasEpic) unallotted++;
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
      alive,
      dead,
      unallotted,
      sections: Array.from(sections).sort((a, b) => a - b)
    };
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
          String(v.anubhagNameAddress || '').toLowerCase().includes(q)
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
      if (status === 'मृत') list = list.filter((v) => (v.voterStatus || '') === 'मृत');
      else if (status === 'जीवित') list = list.filter((v) => (v.voterStatus || 'जीवित') !== 'मृत');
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
    const voters = await ensureStaticVotersLoaded();

    if (p === '/api/stats' && method === 'GET') {
      return jsonResponse(computeStats(voters));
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
      const hasSno = body.sno !== undefined && body.sno !== null && String(body.sno).trim() !== '';
      let reqSno = null;
      if (hasSno) {
        reqSno = Number(String(body.sno).trim());
        if (!Number.isInteger(reqSno) || reqSno < 1) {
          return jsonResponse({ error: 'अमान्य मतदाता क्रमांक (S.No.)। खाली छोड़ें या 1 से बड़ी संख्या दर्ज करें।' }, 400);
        }
        if (voters.some((v) => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === reqSno)) {
          return jsonResponse({ error: `मतदाता क्रमांक ${reqSno} पहले से मौजूद है।` }, 400);
        }
      }
      const cleanEpic = body.epic ? String(body.epic).replace(/\s+/g, '').toUpperCase() : null;
      if (cleanEpic && voters.some((v) => v.epic && v.epic.trim().toUpperCase() === cleanEpic)) {
        return jsonResponse({ error: `यह EPIC नंबर (${cleanEpic}) पहले से मौजूद है।` }, 400);
      }
      const newVoter = {
        ...body,
        id: `voter_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sno: reqSno,
        epic: cleanEpic,
        age: body.age || calcAgeFromDob(body.dob),
        voterStatus: body.voterStatus || 'जीवित'
      };
      voters.push(newVoter);
      voters = filterAndSortVoters(voters, new URLSearchParams({ sortField: 'sno', sortOrder: 'asc' }));
      saveStaticVoters(voters);
      return jsonResponse({ success: true, voter: newVoter }, 201);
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
        const existing = voters[idx];
        const body = JSON.parse((init && init.body) || '{}');
        let updatedSno = existing.sno !== undefined ? existing.sno : null;
        if (body.sno !== undefined) {
          const hasSno = body.sno !== null && String(body.sno).trim() !== '';
          if (!hasSno) {
            updatedSno = null;
          } else {
            const n = Number(String(body.sno).trim());
            if (!Number.isInteger(n) || n < 1) {
              return jsonResponse({ error: 'अमान्य मतदाता क्रमांक (S.No.)।' }, 400);
            }
            if (voters.some((v) => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === n && String(v.id) !== String(existing.id))) {
              return jsonResponse({ error: `मतदाता क्रमांक ${n} पहले से मौजूद है।` }, 400);
            }
            updatedSno = n;
          }
        }
        let updatedEpic = existing.epic || null;
        if (body.epic !== undefined) {
          const cleanEpic = body.epic ? String(body.epic).replace(/\s+/g, '').toUpperCase() : null;
          if (cleanEpic && voters.some((v) => v.epic && v.epic.trim().toUpperCase() === cleanEpic && String(v.id) !== String(existing.id))) {
            return jsonResponse({ error: `यह EPIC नंबर (${cleanEpic}) पहले से मौजूद है।` }, 400);
          }
          updatedEpic = cleanEpic;
        }
        voters[idx] = { ...existing, ...body, sno: updatedSno, epic: updatedEpic };
        voters = filterAndSortVoters(voters, new URLSearchParams({ sortField: 'sno', sortOrder: 'asc' }));
        saveStaticVoters(voters);
        return jsonResponse({ success: true, voter: voters.find((v) => String(v.id) === String(existing.id)) || voters[idx] });
      }

      if (method === 'DELETE') {
        if (idx === -1) return jsonResponse({ error: 'Voter not found' }, 404);
        voters.splice(idx, 1);
        saveStaticVoters(voters);
        return jsonResponse({ success: true });
      }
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
      return jsonResponse({ success: true, url: dataUrl });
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
