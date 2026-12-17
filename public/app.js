// State Management
let currentPage = 1;
let currentLimit = 50;
let currentSortField = 'sno';
let currentSortOrder = 'asc';
let searchQuery = '';
let selectedGender = 'all';
let selectedAnubhag = 'all';
let selectedDisability = 'all';
let selectedMobile = 'all';
let selectedAadhar = 'all';
let selectedStatus = 'all';
let selectedDocs = 'all';
let searchDebounceTimer = null;
let currentVoters = [];
let paginationTotal = 941;
let formMode = 'add'; // 'add' or 'edit'
let currentSlipModalView = 'epic'; // 'epic' | 'slip'
let currentSlipVoter = null;

const PHOTO_CACHE_BUST = 'vpic2';
const OFFLINE_PHOTO_FALLBACK = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="108" viewBox="0 0 88 108">' +
    '<rect width="88" height="108" rx="4" fill="#f1f5f9" stroke="#cbd5e1"/>' +
    '<circle cx="44" cy="38" r="16" fill="#94a3b8"/>' +
    '<path d="M16 94c0-15 12-26 28-26s28 11 28 26" fill="#94a3b8"/>' +
  '</svg>'
);

function resolveAssetUrl(rawUrl, bustCache = false) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let raw = rawUrl.trim();
  if (!raw) return '';
  if (raw.startsWith('data:') || raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  if (/^\/(photo|photos|document1|document2|uploads)\//i.test(raw)) {
    raw = raw.slice(1); // relative path works cleanly on both localhost:3000 and /voter/ GitHub Pages
  }
  if (bustCache && !raw.includes('?')) {
    return `${raw}?v=${PHOTO_CACHE_BUST}`;
  }
  return raw;
}

function getVoterPhotoUrl(v) {
  if (!v) return OFFLINE_PHOTO_FALLBACK;
  const raw = v.photo || (v.sno ? `photos/voter_${v.sno}.jpg` : '');
  if (!raw) return OFFLINE_PHOTO_FALLBACK;
  return resolveAssetUrl(raw, true) || OFFLINE_PHOTO_FALLBACK;
}

function buildDocDownloadName(epic, fallbackId, typeLabel, url) {
  const stem = String(epic || fallbackId || 'voter').trim().toUpperCase().replace(/[\/\\]+/g, '_').replace(/[^A-Z0-9_-]/g, '') || 'voter';
  let ext = '.jpg';
  if (url && url.startsWith('data:')) {
    if (url.startsWith('data:application/pdf')) ext = '.pdf';
    else if (url.startsWith('data:image/png')) ext = '.png';
    else if (url.startsWith('data:image/webp')) ext = '.webp';
  } else if (url) {
    const clean = url.split('?')[0];
    const dot = clean.lastIndexOf('.');
    if (dot !== -1 && clean.length - dot <= 5) ext = clean.slice(dot);
  }
  return `${stem}_${typeLabel}${ext}`;
}

function renderOldDocPreviewHTML(url, label, epic, voterId, typeKey, hiddenId) {
  const resolved = resolveAssetUrl(url, typeKey === 'photo');
  if (!resolved) {
    const cls = typeKey === 'photo' ? 'doc-pill-nophoto' : (typeKey === 'document1' ? 'doc-pill-nodoc1' : 'doc-pill-nodoc2');
    return `<div class="old-doc-card missing"><span><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(label)} उपलब्ध नहीं है</span><span class="doc-pill ${cls}">Missing</span></div>`;
  }
  const dlName = buildDocDownloadName(epic, voterId, typeKey, url);
  const isPdf = resolved.toLowerCase().includes('.pdf') || resolved.startsWith('data:application/pdf');
  const thumbHtml = typeKey === 'photo'
    ? `<img src="${escapeHtml(resolved)}" style="height:56px; width:44px; object-fit:cover; border-radius:4px; border:1px solid #cbd5e1;" onerror="this.onerror=null;this.src=OFFLINE_PHOTO_FALLBACK;">`
    : (isPdf
      ? `<span style="display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; background:#fee2e2; color:#dc2626; border-radius:6px;"><i class="fa-solid fa-file-pdf"></i></span>`
      : `<img src="${escapeHtml(resolved)}" style="height:40px; width:40px; object-fit:cover; border-radius:4px; border:1px solid #cbd5e1;">`);
  const cropBtn = (typeKey === 'photo' && hiddenId)
    ? `<button type="button" class="btn btn-sm btn-secondary" onclick="reCropPhoto('${escapeHtml(resolved)}', '${hiddenId}')" style="font-size:11.5px; padding:3px 8px;" title="फोटो क्रॉप करें"><i class="fa-solid fa-crop"></i> क्रॉप</button>`
    : '';
  const clearBtn = hiddenId
    ? `<button type="button" class="btn btn-sm btn-secondary" onclick="clearVoterDocField('${hiddenId}', '${typeKey}')" style="font-size:11.5px; padding:3px 7px; color:#dc2626;" title="हटाएं"><i class="fa-solid fa-xmark"></i></button>`
    : '';
  const displayPath = url.startsWith('data:') ? `${typeKey} (Uploaded)` : url;
  return `
    <div class="old-doc-card">
      <div style="display:flex; align-items:center; gap:8px; min-width:0;">
        ${thumbHtml}
        <div style="min-width:0;">
          <div style="font-weight:700; color:#0f172a; font-size:12px;">${escapeHtml(label)} <span class="doc-pill doc-pill-ok">✓ उपलब्ध</span></div>
          <div style="font-size:11px; color:#64748b; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:190px;" title="${escapeHtml(displayPath)}">${escapeHtml(displayPath)}</div>
        </div>
      </div>
      <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap; flex-shrink:0;">
        <a href="${escapeHtml(resolved)}" target="_blank" class="btn btn-sm btn-secondary" style="font-size:11.5px; padding:3px 8px; text-decoration:none;"><i class="fa-solid fa-eye"></i> देखें</a>
        <a href="${escapeHtml(resolved)}" download="${escapeHtml(dlName)}" class="btn btn-sm btn-primary" style="font-size:11.5px; padding:3px 8px; text-decoration:none;"><i class="fa-solid fa-download"></i> डाउनलोड</a>
        ${cropBtn}
        ${clearBtn}
      </div>
    </div>
  `;
}

function clearVoterDocField(hiddenId, typeKey) {
  const el = document.getElementById(hiddenId);
  if (el) el.value = '';
  const boxMap = {
    'form-photo': 'photo-preview-box',
    'form-doc1': 'doc1-preview-box',
    'form-doc2': 'doc2-preview-box',
    'quick-photo': 'quick-photo-preview-box',
    'quick-doc1': 'quick-doc1-preview-box',
    'quick-doc2': 'quick-doc2-preview-box'
  };
  const box = document.getElementById(boxMap[hiddenId]);
  if (box) box.innerHTML = renderOldDocPreviewHTML('', typeKey === 'photo' ? 'Photo' : (typeKey === 'document1' ? 'Document 1' : 'Document 2'), '', '', typeKey, hiddenId);
  if (hiddenId.startsWith('quick-')) triggerQuickAutoSave();
}

function getDocStatusBadgesHTML(v) {
  const safeId = escapeHtml(v.id || v.sno || '');
  const hasPhoto = Boolean(v.photo);
  const hasDoc1 = Boolean(v.doc1);
  const hasDoc2 = Boolean(v.doc2);

  const pHtml = hasPhoto
    ? `<a href="${escapeHtml(resolveAssetUrl(v.photo, true))}" target="_blank" class="doc-pill doc-pill-ok" title="Photo उपलब्ध — क्लिक कर देखें">📷 P</a>`
    : `<span onclick="openEditModal('${safeId}')" class="doc-pill doc-pill-nophoto" title="Photo अनुपलब्ध — अपलोड करने के लिए क्लिक करें">📷 P✕</span>`;
  const d1Html = hasDoc1
    ? `<a href="${escapeHtml(resolveAssetUrl(v.doc1, false))}" target="_blank" class="doc-pill doc-pill-ok" title="Document 1 उपलब्ध — क्लिक कर देखें">D1✓</a>`
    : `<span onclick="openEditModal('${safeId}')" class="doc-pill doc-pill-nodoc1" title="Document 1 अनुपलब्ध — अपलोड करने के लिए क्लिक करें">D1✕</span>`;
  const d2Html = hasDoc2
    ? `<a href="${escapeHtml(resolveAssetUrl(v.doc2, false))}" target="_blank" class="doc-pill doc-pill-ok" title="Document 2 उपलब्ध — क्लिक कर देखें">D2✓</a>`
    : `<span onclick="openEditModal('${safeId}')" class="doc-pill doc-pill-nodoc2" title="Document 2 अनुपलब्ध — अपलोड करने के लिए क्लिक करें">D2✕</span>`;

  return `<div style="display:flex; gap:4px; align-items:center; justify-content:center; flex-wrap:nowrap;">${pHtml}${d1Html}${d2Html}</div>`;
}

function getRowDocColorClass(v) {
  if (!v.photo) return 'row-missing-photo';
  if (!v.doc1 || !v.doc2) return 'row-missing-docs';
  return 'row-all-docs';
}

function hasDigitHouseStart(houseNo) {
  const s = normalizeDigits(String(houseNo || '').trim());
  return /^\d/.test(s);
}

function setA4PrintOrientation(orientation = 'portrait', margin = '6mm 8mm') {
  let styleEl = document.getElementById('printPageOrientationStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'printPageOrientationStyle';
    document.head.appendChild(styleEl);
  }
  styleEl.innerHTML = `@media print { @page { size: A4 ${orientation} !important; margin: ${margin} !important; } }`;
  return styleEl;
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEffectiveAge(v) {
  if (!v) return null;
  const calc = calculateAgeFromDob(v.dob);
  if (calc !== null && !isNaN(calc)) return calc;
  if (v.age !== null && v.age !== undefined && v.age !== '') {
    const parsed = parseInt(v.age, 10);
    return isNaN(parsed) ? null : parsed;
  }
  return null;
}

function getPrintVoterName(v) {
  if (!v) return '-';
  const hi = v.nameHindi || '';
  const en = v.nameEnglish || '';
  if (hi && en) return `${hi} (${en})`;
  return hi || en || '-';
}

function getPrintRelationEnglish(v) {
  if (!v) return '-';
  if (v.husbandEnglish || v.husbandHindi) return v.husbandEnglish || v.husbandHindi;
  if (v.fatherEnglish || v.fatherHindi) return v.fatherEnglish || v.fatherHindi;
  if (v.motherEnglish || v.motherHindi) return v.motherEnglish || v.motherHindi;
  return '-';
}

function getPrintMotherEnglish(v) {
  if (!v) return '-';
  return v.motherEnglish || v.motherHindi || '-';
}

function getPrintGenderEnglish(v) {
  if (!v || !v.gender) return '-';
  if (v.gender === 'महिला') return 'Female';
  if (v.gender === 'पुरुष') return 'Male';
  if (v.gender === 'अन्य') return 'Other';
  return v.gender;
}

function getPrintGenderShortEn(v) {
  if (!v || !v.gender) return '-';
  if (v.gender === 'महिला') return 'F';
  if (v.gender === 'पुरुष') return 'M';
  if (v.gender === 'अन्य') return 'O';
  return v.gender;
}

function getPrintStatusEnglish(v) {
  const isDead = (v && (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead'));
  return isDead ? 'Dead' : 'Alive';
}

// Initialize on DOM Load
document.addEventListener('DOMContentLoaded', () => {
  fetchStats();
  fetchVoters();
  initTransliterationBindings();
  initDobAgeAutoCalculation();
  initUppercaseAndDigitsBindings();
  setupQuickAutoSave();
  initLiveDuplicateChecks();

  // Multi-device focus sync: Invalidate list cache and refresh stats whenever window/tab is focused
  window.addEventListener('focus', () => {
    allVotersListCache = null;
    fetchStats();
  });

  // Enforce zero whitespace on EPIC input field
  ['form-epic', 'quick-epic', 'verif-epic'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        el.value = el.value.replace(/\s+/g, '').toUpperCase();
      });
      el.addEventListener('blur', () => {
        el.value = el.value.replace(/\s+/g, '').toUpperCase();
      });
    }
  });
});

// ============================================================
// STRICT DIGITS ONLY & UPPERCASE ENFORCEMENT
// ============================================================
function normalizeDigits(str) {
  if (!str) return '';
  const dMap = {'०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9'};
  return String(str).replace(/[०-९]/g, d => dMap[d] || d);
}

function enforceDigitsOnly(el, maxLen, badgeEl) {
  if (!el) return;

  // Block non-digit keys immediately on keydown
  el.addEventListener('keydown', (e) => {
    // Allow control and navigation keys
    if (
      [
        'Backspace', 'Tab', 'Enter', 'Escape', 'Delete',
        'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
        'Home', 'End'
      ].includes(e.key) ||
      (e.ctrlKey || e.metaKey)
    ) {
      return;
    }

    // Allow Devanagari numerals
    if (/[०-९]/.test(e.key)) {
      return;
    }

    // Block anything other than digits 0-9
    if (!/^\d$/.test(e.key)) {
      e.preventDefault();
      return;
    }

    // Prevent typing beyond maxLen (if text is not selected for replacement)
    if (maxLen && el.value.length >= maxLen && el.selectionStart === el.selectionEnd) {
      e.preventDefault();
    }
  });

  const updateBadgeAndSanitize = () => {
    let raw = normalizeDigits(el.value);
    let clean = raw.replace(/\D/g, '');
    if (maxLen && clean.length > maxLen) {
      clean = clean.slice(0, maxLen);
    }
    if (el.value !== clean) {
      el.value = clean;
    }

    // Update live badge feedback
    if (badgeEl) {
      const len = clean.length;
      if (len === 0) {
        badgeEl.innerHTML = '';
        el.style.borderColor = '';
      } else if (len < maxLen) {
        badgeEl.innerHTML = `<span style="color:#e11d48; font-weight:700;"><i class="fa-solid fa-triangle-exclamation"></i> ${len}/${maxLen} (${maxLen - len} अंक बाकी)</span>`;
        el.style.borderColor = '#e11d48';
      } else if (len === maxLen) {
        badgeEl.innerHTML = `<span style="color:#16a34a; font-weight:700;"><i class="fa-solid fa-circle-check"></i> ${maxLen} अंक पूर्ण</span>`;
        el.style.borderColor = '#16a34a';
      }
    }
  };

  ['input', 'change', 'blur', 'keyup'].forEach(evt => {
    el.addEventListener(evt, updateBadgeAndSanitize);
  });
  el.addEventListener('paste', () => setTimeout(updateBadgeAndSanitize, 0));
}

function enforceUppercaseInput(el) {
  if (!el) return;
  el.style.textTransform = 'uppercase';

  const toUpper = () => {
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const upper = el.value.toUpperCase();
    if (el.value !== upper) {
      el.value = upper;
      if (start !== null && end !== null) {
        el.setSelectionRange(start, end);
      }
    }
  };

  el.addEventListener('input', toUpper);
  el.addEventListener('blur', toUpper);
}

function initUppercaseAndDigitsBindings() {
  // 1. Mobile inputs (strictly digits only, max 10 digits)
  const mobileConfigs = [
    { id: 'quick-mobile1', badgeId: 'quick-mobile1-badge' },
    { id: 'quick-mobile2', badgeId: 'quick-mobile2-badge' },
    { id: 'verif-mobile1', badgeId: 'verif-mobile1-badge' },
    { id: 'verif-mobile2', badgeId: 'verif-mobile2-badge' },
    { id: 'form-mobile1', badgeId: 'form-mobile1-badge' },
    { id: 'form-mobile2', badgeId: 'form-mobile2-badge' }
  ];
  mobileConfigs.forEach(({ id, badgeId }) => {
    const el = document.getElementById(id);
    const badgeEl = document.getElementById(badgeId);
    if (el) enforceDigitsOnly(el, 10, badgeEl);
  });

  // 2. Aadhaar inputs (strictly digits only, max 12 digits)
  const aadharConfigs = [
    { id: 'quick-aadharNo', badgeId: 'quick-aadharNo-badge' },
    { id: 'verif-aadharNo', badgeId: 'verif-aadharNo-badge' },
    { id: 'form-aadharNo', badgeId: 'form-aadharNo-badge' }
  ];
  aadharConfigs.forEach(({ id, badgeId }) => {
    const el = document.getElementById(id);
    const badgeEl = document.getElementById(badgeId);
    if (el) enforceDigitsOnly(el, 12, badgeEl);
  });

  // 3. English text inputs (strictly UPPERCASE letters)
  const englishInputIds = [
    'quick-nameEnglish', 'quick-fatherEnglish', 'quick-motherEnglish', 'quick-husbandEnglish', 'quick-epic',
    'verif-nameEnglish', 'verif-epic',
    'form-nameEnglish', 'form-fatherEnglish', 'form-motherEnglish', 'form-husbandEnglish', 'form-epic',
    'quickSearchInput'
  ];
  englishInputIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) enforceUppercaseInput(el);
  });
}

// ============================================================
// DOB TO AGE AUTO-CALCULATION (100% Client-Side)
// ============================================================
function calculateAgeFromDob(dobStr) {
  if (!dobStr) return null;
  let str = normalizeDigits(dobStr).trim();
  if (!str) return null;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  // 1. Continuous 8 digits DDMMYYYY e.g. 15081990
  const m8 = str.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (m8) {
    const day = parseInt(m8[1], 10);
    const month = parseInt(m8[2], 10);
    const year = parseInt(m8[3], 10);
    if (year >= 1900 && year <= currentYear && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      let age = currentYear - year;
      if (currentMonth < month || (currentMonth === month && currentDay < day)) {
        age--;
      }
      return age >= 0 ? age : null;
    }
  }

  // 2. Separated DD/MM/YYYY or YYYY-MM-DD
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
    } else if (p3 < 100 && parts[2].length === 2) {
      year = p3 + (p3 > 30 ? 1900 : 2000);
      month = p2; day = p1;
    }

    if (year && year >= 1900 && year <= currentYear) {
      if (month > 12 && day <= 12) {
        const tmp = day; day = month; month = tmp;
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        let age = currentYear - year;
        if (currentMonth < month || (currentMonth === month && currentDay < day)) {
          age--;
        }
        if (age >= 0 && age <= 130) return age;
      }
      return currentYear - year;
    }
  }

  // 3. Just 4-digit year anywhere in string, e.g. 1990
  const m = str.match(/\b(19\d{2}|20\d{2})\b/);
  if (m) {
    const year = parseInt(m[1], 10);
    if (year >= 1900 && year <= currentYear) {
      return currentYear - year;
    }
  }

  return null;
}

// Format DOB: if user enters only a year (e.g. 1985), automatically complete to 01/01/<year> on blur
function formatDobValue(rawStr, completeYearOnly = false) {
  if (!rawStr) return '';
  let str = normalizeDigits(String(rawStr)).trim();
  if (!str) return '';

  const currentYear = new Date().getFullYear();

  // If completeYearOnly is true and string is just a 4-digit year, e.g. "1985", "1992", "2004"
  if (completeYearOnly && /^\d{4}$/.test(str)) {
    const yr = parseInt(str, 10);
    if (yr >= 1900 && yr <= currentYear + 5) {
      return `01/01/${yr}`;
    }
  }

  // If completeYearOnly is true and string is month/year e.g. "05/1985" or "5/1985"
  if (completeYearOnly && /^(\d{1,2})[\/\-\.](\d{4})$/.test(str)) {
    const m = str.match(/^(\d{1,2})[\/\-\.](\d{4})$/);
    const mm = String(m[1]).padStart(2, '0');
    const yr = parseInt(m[2], 10);
    if (yr >= 1900 && yr <= currentYear + 5 && parseInt(mm, 10) >= 1 && parseInt(mm, 10) <= 12) {
      return `01/${mm}/${yr}`;
    }
  }

  // Auto-format continuous 8 digits DDMMYYYY -> DD/MM/YYYY e.g. 15081990
  if (/^\d{8}$/.test(str)) {
    return str.slice(0, 2) + '/' + str.slice(2, 4) + '/' + str.slice(4, 8);
  }

  return str;
}

function initDobAgeAutoCalculation() {
  const groups = [
    { dobId: 'quick-dob', ageId: 'quick-age', pickerId: null, ageBadgeId: 'quick-age-badge', dobBadgeId: 'quick-dob-badge' },
    { dobId: 'verif-dob', ageId: 'verif-age', pickerId: 'verif-dob-picker', ageBadgeId: 'verif-age-badge', dobBadgeId: 'verif-dob-badge' },
    { dobId: 'form-dob', ageId: 'form-age', pickerId: 'form-dob-picker', ageBadgeId: 'form-age-badge', dobBadgeId: 'form-dob-badge' }
  ];

  groups.forEach(({ dobId, ageId, pickerId, ageBadgeId, dobBadgeId }) => {
    const dobEl = document.getElementById(dobId);
    const ageEl = document.getElementById(ageId);
    const pickerEl = document.getElementById(pickerId);
    const ageBadge = document.getElementById(ageBadgeId);
    const dobBadge = document.getElementById(dobBadgeId);
    if (!dobEl || !ageEl) return;

    // Live typing handler: auto-format 8 continuous digits and calculate age live
    const handleDobInput = () => {
      let val = normalizeDigits(dobEl.value).trim();
      if (!val) {
        if (ageBadge) ageBadge.innerHTML = '';
        if (dobBadge) dobBadge.innerHTML = '';
        return;
      }

      // Auto-format continuous 8 digits DDMMYYYY -> DD/MM/YYYY
      if (/^\d{8}$/.test(val)) {
        val = val.slice(0, 2) + '/' + val.slice(2, 4) + '/' + val.slice(4, 8);
        dobEl.value = val;
      }

      const calcAge = calculateAgeFromDob(val);
      if (calcAge !== null && calcAge >= 0 && calcAge <= 130) {
        ageEl.value = calcAge;
        if (ageBadge) {
          ageBadge.innerHTML = `<span style="color:#16a34a; font-weight:700;"><i class="fa-solid fa-circle-check"></i> ${calcAge} वर्ष (Auto)</span>`;
        }
        if (dobBadge) {
          dobBadge.innerHTML = `<span style="color:#16a34a;"><i class="fa-solid fa-check"></i> मान्य</span>`;
        }
      } else {
        if (ageBadge) ageBadge.innerHTML = '';
        if (dobBadge) dobBadge.innerHTML = '';
      }
    };

    // When focus leaves DOB (blur/change) or user moves to next UI: auto-complete year-only to 01/01/<year>
    const handleDobBlur = () => {
      let val = normalizeDigits(dobEl.value).trim();
      if (!val) return;

      const completed = formatDobValue(val, true);
      if (completed !== val) {
        dobEl.value = completed;
      }

      // Sync calendar date picker if date is DD/MM/YYYY
      const mParts = dobEl.value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (mParts && pickerEl) {
        pickerEl.value = `${mParts[3]}-${mParts[2]}-${mParts[1]}`;
      }

      handleDobInput();
    };

    dobEl.addEventListener('input', handleDobInput);
    dobEl.addEventListener('keyup', handleDobInput);
    dobEl.addEventListener('blur', handleDobBlur);
    dobEl.addEventListener('change', handleDobBlur);
    dobEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        handleDobBlur();
      }
    });

    // Calendar Picker integration
    if (pickerEl) {
      pickerEl.addEventListener('change', () => {
        if (!pickerEl.value) return;
        const parts = pickerEl.value.split('-');
        if (parts.length === 3) {
          const ddmmyyyy = `${parts[2]}/${parts[1]}/${parts[0]}`;
          dobEl.value = ddmmyyyy;
          handleDobBlur();
        }
      });
    }
  });
}

// Fetch Stats
async function fetchStats() {
  try {
    const res = await fetch('/api/stats');
    const data = await res.json();
    document.getElementById('stat-total').textContent = (data.total || 0).toLocaleString('en-IN');
    document.getElementById('stat-male').textContent = (data.male || 0).toLocaleString('en-IN');
    document.getElementById('stat-female').textContent = (data.female || 0).toLocaleString('en-IN');
    document.getElementById('stat-disabled').textContent = (data.disabled || 0).toLocaleString('en-IN');
    document.getElementById('stat-houses').textContent = (data.totalHouses || 0).toLocaleString('en-IN');
    document.getElementById('print-total-count').textContent = (data.total || 0).toLocaleString('en-IN');

    // Update Mobile & Aadhaar count badges
    const statMobileEl = document.getElementById('stat-mobile');
    if (statMobileEl) statMobileEl.textContent = (data.withMobile || 0).toLocaleString('en-IN');
    const statAadharEl = document.getElementById('stat-aadhar');
    if (statAadharEl) statAadharEl.textContent = (data.withAadhar || 0).toLocaleString('en-IN');
    const statDeadEl = document.getElementById('stat-dead');
    if (statDeadEl) statDeadEl.textContent = (data.dead || 0).toLocaleString('en-IN');
    const statAliveEl = document.getElementById('stat-alive');
    if (statAliveEl) statAliveEl.textContent = (data.alive || (data.total || 0) - (data.dead || 0)).toLocaleString('en-IN');
    const unallottedCount = data.unallotted || 0;
    const statUnallottedEl = document.getElementById('stat-unallotted');
    if (statUnallottedEl) statUnallottedEl.textContent = unallottedCount.toLocaleString('en-IN');
    const navUnallottedBadge = document.getElementById('unallotted-nav-badge');
    if (navUnallottedBadge) navUnallottedBadge.textContent = unallottedCount.toLocaleString('en-IN');
    const topNavUnallottedBadge = document.getElementById('nav-unallotted-badge');
    if (topNavUnallottedBadge) topNavUnallottedBadge.textContent = unallottedCount.toLocaleString('en-IN');
    const approvalBadge = document.getElementById('nav-approval-badge');
    if (approvalBadge) approvalBadge.textContent = (data.pendingApprovals || 0).toLocaleString('en-IN');

    // Populate anubhag filter if options not present
    if (data.sections && data.sections.length > 0) {
      const select = document.getElementById('filterAnubhag');
      const curVal = select.value;
      select.innerHTML = '<option value="all">सभी अनुभाग (All Sections)</option>';
      data.sections.forEach(sec => {
        const opt = document.createElement('option');
        opt.value = sec;
        opt.textContent = `अनुभाग ${sec}`;
        select.appendChild(opt);
      });
      select.value = curVal;
    }
  } catch (err) {
    console.error('Error fetching stats:', err);
  }
}

// Fetch Voters
async function fetchVoters() {
  const tbody = document.getElementById('votersTableBody');
  tbody.innerHTML = `
    <tr>
      <td colspan="26" style="text-align: center; padding: 40px; color: #64748b;">
        <i class="fa-solid fa-spinner fa-spin" style="font-size: 24px; margin-bottom: 8px;"></i><br>
        डेटा लोड हो रहा है, कृपया प्रतीक्षा करें...
      </td>
    </tr>
  `;

  try {
    const params = new URLSearchParams({
      page: currentPage,
      limit: currentLimit,
      sortField: currentSortField,
      sortOrder: currentSortOrder,
      search: searchQuery,
      gender: selectedGender,
      anubhag: selectedAnubhag,
      disability: selectedDisability,
      mobile: selectedMobile,
      aadhar: selectedAadhar,
      status: selectedStatus,
      docStatus: selectedDocs
    });

    const res = await fetch(`/api/voters?${params.toString()}`);
    const data = await res.json();
    currentVoters = data.voters || [];
    paginationTotal = data.total || 0;

    // Update active filter badge & summary text
    const filterCountEl = document.getElementById('filterResultCount');
    if (filterCountEl) filterCountEl.textContent = paginationTotal.toLocaleString('en-IN');
    const summaryTextEl = document.getElementById('filterSummaryText');
    if (summaryTextEl) {
      const filtersActive = (selectedGender !== 'all' || selectedAnubhag !== 'all' || selectedDisability !== 'all' || selectedMobile !== 'all' || selectedAadhar !== 'all' || selectedStatus !== 'all' || selectedDocs !== 'all' || searchQuery.trim() !== '');
      summaryTextEl.textContent = filtersActive ? `(फ़िल्टर लागू: ${paginationTotal} रिकॉर्ड)` : `(कुल रिकॉर्ड: ${paginationTotal})`;
    }

    renderTable(currentVoters);
    renderPagination(data.total || 0, data.page || 1, data.limit || 50, data.totalPages || 1);
    updateSortIndicators();
  } catch (err) {
    console.error('Error fetching voters:', err);
    tbody.innerHTML = `
      <tr>
        <td colspan="23" style="text-align: center; padding: 30px; color: #dc2626;">
          <i class="fa-solid fa-triangle-exclamation" style="font-size: 24px;"></i><br>
          डेटा लोड करने में समस्या आई। कृपया पुनः प्रयास करें।
        </td>
      </tr>
    `;
  }
}

// Render Table Rows
function renderTable(voters) {
  const tbody = document.getElementById('votersTableBody');
  if (!voters || voters.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="25" style="text-align: center; padding: 40px; color: #64748b;">
          कोई रिकॉर्ड नहीं मिला।
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = voters.map(v => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const statusBadge = isDead 
      ? '<span class="badge badge-dead"><span class="screen-only-inline"><i class="fa-solid fa-xmark"></i> मृत</span><span class="print-only-inline">Dead</span></span>' 
      : '<span class="badge badge-alive"><span class="screen-only-inline"><i class="fa-solid fa-check"></i> जीवित</span><span class="print-only-inline">Alive</span></span>';

    const genderBadge = v.gender === 'महिला' 
      ? '<span class="badge badge-female"><span class="screen-only-inline">महिला</span><span class="print-only-inline">Female</span></span>' 
      : (v.gender === 'पुरुष'
          ? '<span class="badge badge-male"><span class="screen-only-inline">पुरुष</span><span class="print-only-inline">Male</span></span>'
          : `<span class="badge badge-male">${v.gender || '-'}</span>`);
    
    const disBadge = (v.disability && v.disability.toLowerCase() === 'yes')
      ? '<span class="badge badge-yes">Yes</span>'
      : '<span class="badge badge-no">No</span>';

    const photoSrc = getVoterPhotoUrl(v);
    const effAge = getEffectiveAge(v);
    const docColorCls = getRowDocColorClass(v);
    const docsStatusHtml = getDocStatusBadgesHTML(v);

    return `
      <tr id="row-${v.id || v.sno}" class="${isDead ? 'voter-dead' : ''} ${docColorCls}">
        <!-- 1. s.no. (Small & Red) -->
        <td style="font-weight: 900; color: #dc2626; text-align: center; font-size: 15px;">${v.sno || '-'}</td>

        <!-- 2. house no (Right after S.No, Small & Red) -->
        <td style="font-weight: 900; color: #dc2626; text-align: center; font-size: 15px;">${v.houseNo || '-'}</td>

        <!-- 3. voter status (जीवित / मृत) -->
        <td style="text-align: center;">${statusBadge}</td>

        <!-- 4. voter epic no (Clickable for EPIC Details Card & Print) -->
        <td>
          <span class="epic-badge" onclick="openVoterSlip('${v.id || v.sno}', 'slip')" title="EPIC Details Card देखने व प्रिंट करने के लिए क्लिक करें">
            ${v.epic || '-'}
          </span>
        </td>

        <!-- 5. voter photo (5x Big view on click) -->
        <td style="text-align: center;">
          <img src="${photoSrc}" class="voter-thumbnail" alt="Voter" onclick="showPhoto5x('${photoSrc}', '${(v.nameHindi || '').replace(/'/g, "\\'")}', '${v.epic || ''}', '${v.sno || ''}', '${v.houseNo || ''}', '${effAge !== null ? effAge : ''}', '${v.gender || ''}')" title="5 गुना बड़ा देखने के लिए क्लिक करें" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;">
        </td>

        <!-- 5b. Docs Status (Color coded P / D1 / D2) -->
        <td class="no-print" style="text-align: center;">${docsStatusHtml}</td>

        <!-- 6. mobile no 1 -->
        <td style="font-family: monospace; font-weight: 600; color: #1e3a8a;">
          ${v.mobile1 ? `<a href="tel:${v.mobile1}" style="color:#1e3a8a; text-decoration:none;"><i class="fa-solid fa-phone" style="font-size:10px; margin-right:3px;"></i>${v.mobile1}</a>` : '<span style="color:#94a3b8;">-</span>'}
        </td>

        <!-- 7. mobile no 2 -->
        <td style="font-family: monospace; color: #475569;">
          ${v.mobile2 ? `<a href="tel:${v.mobile2}" style="color:#475569; text-decoration:none;"><i class="fa-solid fa-phone" style="font-size:10px; margin-right:3px;"></i>${v.mobile2}</a>` : '<span style="color:#94a3b8;">-</span>'}
        </td>

        <!-- 8. nirvachak ka naam -->
        <td style="font-weight: 700; color: #0f172a;">${v.nameHindi || '-'}</td>

        <!-- 9. voter name (English) -->
        <td style="color: #334155;">${v.nameEnglish || '-'}</td>

        <!-- 10. age (calculated from DOB in years) -->
        <td style="font-weight: 700; text-align: center; white-space: nowrap; color: #1e3a8a;">${effAge !== null ? `${effAge} Years` : '-'}</td>

        <!-- 11. DOB -->
        <td style="white-space: nowrap;">${v.dob || '-'}</td>

        <!-- 11. gender -->
        <td>${genderBadge}</td>

        <!-- 11. pita ka naam -->
        <td class="col-hi-only">${v.fatherHindi || '-'}</td>

        <!-- 12. father name -->
        <td>${v.fatherEnglish || '-'}</td>

        <!-- 13. mata ka naam -->
        <td class="col-hi-only">${v.motherHindi || '-'}</td>

        <!-- 14. mother name -->
        <td>${v.motherEnglish || '-'}</td>

        <!-- 15. पति का नाम -->
        <td class="col-hi-only">${v.husbandHindi || '-'}</td>

        <!-- 16. husband name -->
        <td>${v.husbandEnglish || '-'}</td>

        <!-- 17. anubhag naam or pata -->
        <td title="${v.anubhagNameAddress || ''}">${v.anubhagNameAddress || '-'}</td>

        <!-- 19. aadhar no -->
        <td style="font-family: monospace;">${v.aadharNo || '-'}</td>

        <!-- 20. disability -->
        <td>${disBadge}</td>

        <!-- 21. disablity type -->
        <td>${v.disabilityType || '-'}</td>

        <!-- 22. disablity % -->
        <td>${v.disabilityPercent ? v.disabilityPercent + '%' : '-'}</td>

        <!-- 23. Actions (Update & Delete) -->
        <td class="no-print">
          <div class="action-btns">
            <button class="btn btn-secondary btn-sm" onclick="openEditModal('${v.id || v.sno}')" title="संशोधित करें">
              <i class="fa-solid fa-pen-to-square" style="color: #0284c7;"></i> Update
            </button>
            <button class="btn btn-secondary btn-sm" onclick="openDeleteModal('${v.id || v.sno}', '${(v.nameHindi || '').replace(/'/g, "\\'")}', '${v.epic || ''}')" title="हटाएं">
              <i class="fa-solid fa-trash-can" style="color: #dc2626;"></i> Delete
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// Pagination Controls
function renderPagination(total, page, limit, totalPages) {
  const info = document.getElementById('paginationInfo');
  const controls = document.getElementById('paginationControls');

  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  info.innerHTML = `दिखा रहे हैं <strong>${start}</strong> से <strong>${end}</strong> (कुल <strong>${total.toLocaleString('en-IN')}</strong> रिकॉर्ड्स)`;

  if (totalPages <= 1) {
    controls.innerHTML = '';
    return;
  }

  let html = `
    <button class="page-btn" onclick="goToPage(1)" ${page === 1 ? 'disabled' : ''}>« प्रथम</button>
    <button class="page-btn" onclick="goToPage(${page - 1})" ${page === 1 ? 'disabled' : ''}>‹ पिछला</button>
  `;

  const maxVisiblePages = 5;
  let startP = Math.max(1, page - 2);
  let endP = Math.min(totalPages, startP + maxVisiblePages - 1);
  if (endP - startP < maxVisiblePages - 1) {
    startP = Math.max(1, endP - maxVisiblePages + 1);
  }

  for (let i = startP; i <= endP; i++) {
    html += `<button class="page-btn ${i === page ? 'active' : ''}" onclick="goToPage(${i})">${i}</button>`;
  }

  html += `
    <button class="page-btn" onclick="goToPage(${page + 1})" ${page === totalPages ? 'disabled' : ''}>अगला ›</button>
    <button class="page-btn" onclick="goToPage(${totalPages})" ${page === totalPages ? 'disabled' : ''}>अंतिम »</button>
  `;

  controls.innerHTML = html;
}

function goToPage(p) {
  currentPage = p;
  fetchVoters();
  const container = document.getElementById('tableContainer');
  if (container) container.scrollTop = 0;
}

// Sorting
function handleSort(col) {
  if (currentSortField === col) {
    currentSortOrder = currentSortOrder === 'asc' ? 'desc' : 'asc';
  } else {
    currentSortField = col;
    currentSortOrder = 'asc';
  }
  currentPage = 1;
  fetchVoters();
}

function updateSortIndicators() {
  document.querySelectorAll('.voters-table th').forEach(th => {
    const col = th.getAttribute('data-col');
    const indicator = th.querySelector('.sort-indicator');
    if (!indicator) return;

    if (col === currentSortField) {
      th.classList.add('sorted');
      indicator.textContent = currentSortOrder === 'asc' ? '▲' : '▼';
    } else {
      th.classList.remove('sorted');
      indicator.textContent = '↕';
    }
  });
}

// Searching & Filtering
function handleSearch() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    searchQuery = document.getElementById('searchInput').value.trim();
    currentPage = 1;
    fetchVoters();
  }, 300);
}

function applyFilters() {
  selectedGender = document.getElementById('filterGender').value;
  selectedAnubhag = document.getElementById('filterAnubhag').value;
  selectedDisability = document.getElementById('filterDisability').value;
  selectedMobile = document.getElementById('filterMobile') ? document.getElementById('filterMobile').value : 'all';
  selectedAadhar = document.getElementById('filterAadhar') ? document.getElementById('filterAadhar').value : 'all';
  selectedStatus = document.getElementById('filterStatus') ? document.getElementById('filterStatus').value : 'all';
  selectedDocs = document.getElementById('filterDocs') ? document.getElementById('filterDocs').value : 'all';
  currentPage = 1;
  fetchVoters();
}

function changeLimit() {
  currentLimit = document.getElementById('recordsPerPage').value;
  currentPage = 1;
  fetchVoters();
}

function resetFilters() {
  document.getElementById('searchInput').value = '';
  document.getElementById('filterGender').value = 'all';
  document.getElementById('filterAnubhag').value = 'all';
  document.getElementById('filterDisability').value = 'all';
  if (document.getElementById('filterMobile')) document.getElementById('filterMobile').value = 'all';
  if (document.getElementById('filterAadhar')) document.getElementById('filterAadhar').value = 'all';
  if (document.getElementById('filterStatus')) document.getElementById('filterStatus').value = 'all';
  if (document.getElementById('filterDocs')) document.getElementById('filterDocs').value = 'all';
  document.getElementById('recordsPerPage').value = '50';
  searchQuery = '';
  selectedGender = 'all';
  selectedAnubhag = 'all';
  selectedDisability = 'all';
  selectedMobile = 'all';
  selectedAadhar = 'all';
  selectedStatus = 'all';
  selectedDocs = 'all';
  currentLimit = 50;
  currentSortField = 'sno';
  currentSortOrder = 'asc';
  currentPage = 1;
  fetchVoters();
}

function quickFilter(type) {
  if (type === 'mobile') {
    const el = document.getElementById('filterMobile');
    if (el) {
      el.value = el.value === 'yes' ? 'all' : 'yes';
      applyFilters();
    }
  } else if (type === 'aadhar') {
    const el = document.getElementById('filterAadhar');
    if (el) {
      el.value = el.value === 'yes' ? 'all' : 'yes';
      applyFilters();
    }
  }
}

// ============================================================
// ECI DIGITAL EPIC CARD & A4 SINGLE VOTER SLIP
// ============================================================
const ECI_EMBLEM_SVG = `<svg viewBox="0 0 36 36" width="22" height="22" xmlns="http://www.w3.org/2000/svg">
  <circle cx="18" cy="18" r="16" fill="#fff" stroke="#1e3a8a" stroke-width="1.5"/>
  <circle cx="18" cy="18" r="9.5" fill="none" stroke="#1e3a8a" stroke-width="1.3"/>
  <circle cx="18" cy="18" r="2.2" fill="#1e3a8a"/>
  <path d="M18 8.5V27.5M8.5 18H27.5M11.3 11.3L24.7 24.7M24.7 11.3L11.3 24.7" stroke="#1e3a8a" stroke-width="1"/>
</svg>`;

function getEpicRelationInfo(v) {
  if (v.husbandHindi || v.husbandEnglish) {
    return {
      label: "पति का नाम / Husband's Name",
      hi: v.husbandHindi || '-',
      en: v.husbandEnglish || ''
    };
  }
  if (v.fatherHindi || v.fatherEnglish) {
    return {
      label: "पिता का नाम / Father's Name",
      hi: v.fatherHindi || '-',
      en: v.fatherEnglish || ''
    };
  }
  return {
    label: "माता का नाम / Mother's Name",
    hi: v.motherHindi || '-',
    en: v.motherEnglish || ''
  };
}

function toAsciiSafe(str) {
  return String(str || '').replace(/[^\x20-\x7E\n]/g, '').replace(/\s+/g, ' ').trim();
}

function getEpicQrText(v) {
  const effAge = getEffectiveAge(v);
  const genderEn = v.gender === 'महिला' ? 'Female' : (v.gender === 'पुरुष' ? 'Male' : 'Other');
  const relEn = toAsciiSafe(v.husbandEnglish || v.fatherEnglish || v.motherEnglish || '-');
  const nameEn = toAsciiSafe(v.nameEnglish || '-');
  return [
    `ECI e-EPIC`,
    `EPIC:${toAsciiSafe(v.epic || '-')}`,
    `AC:23-Ratangarh Part:30`,
    `S.No:${toAsciiSafe(v.sno || '-')}`,
    `Name:${nameEn}`,
    `Rel:${relEn}`,
    `Gender:${genderEn} Age:${effAge !== null ? effAge : '-'}`,
    `DOB:${toAsciiSafe(v.dob || '-')}`,
    `House:${toAsciiSafe(v.houseNo || '-')}`
  ].join('\n');
}

function safeRenderQRCode(el, text, size = 120) {
  if (!el || typeof QRCode === 'undefined') return;
  el.innerHTML = '';
  const attempts = [
    { txt: text, level: QRCode.CorrectLevel.M },
    { txt: text, level: QRCode.CorrectLevel.L },
    { txt: toAsciiSafe(text).slice(0, 140), level: QRCode.CorrectLevel.L }
  ];
  for (const cfg of attempts) {
    try {
      el.innerHTML = '';
      new QRCode(el, {
        text: cfg.txt,
        width: size,
        height: size,
        colorDark: '#0f2942',
        colorLight: '#ffffff',
        correctLevel: cfg.level
      });
      // Convert canvas synchronously to <img> so Print Preview renders QR immediately
      const canvas = el.querySelector('canvas');
      if (canvas) {
        try {
          const dataUrl = canvas.toDataURL('image/png');
          el.innerHTML = `<img src="${dataUrl}" alt="EPIC QR" style="width:100%; height:100%; object-fit:contain; display:block;">`;
        } catch (e) {}
      }
      return;
    } catch (e) {
      el.innerHTML = '';
    }
  }
}

function renderEpicCardQR(qrId, v) {
  const el = document.getElementById(qrId);
  safeRenderQRCode(el, getEpicQrText(v), 120);
}

function generateEpicCardHTML(v, qrId) {
  const photoSrc = getVoterPhotoUrl(v);
  const rel = getEpicRelationInfo(v);
  const effAge = getEffectiveAge(v);
  const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
  const genderEn = v.gender === 'महिला' ? 'Female' : (v.gender === 'पुरुष' ? 'Male' : 'Other');
  const fullAddrHi = [
    v.houseNo ? `मकान नं. ${v.houseNo}` : '',
    v.anubhagNameAddress || v.address || 'वार्ड नं० 27 राजलदेसर, रतनगढ़, चूरू (राज.) - 331802'
  ].filter(Boolean).join(', ');
  const fullAddrEn = `H.No. ${v.houseNo || '-'}, Ward No. 27, Rajaldesar, Teh. Ratangarh, Dist. Churu (Raj.) - 331802`;
  const todayStr = new Date().toLocaleDateString('en-IN');

  return `
    <div class="epic-sheet-wrapper">
      <div class="epic-sheet-caption no-print">
        <span><i class="fa-solid fa-id-card" style="color:#1e3a8a;"></i> <strong>मतदाता फोटो पहचान पत्र (e-EPIC Digital Card)</strong> &bull; मानक PVC आकार (85.6mm &times; 54mm)</span>
        <span>क्र. सं.: <b>${escapeHtml(v.sno || '-')}</b> &bull; EPIC: <b style="font-family:monospace; color:#0369a1;">${escapeHtml(v.epic || '-')}</b></span>
      </div>
      <div class="epic-cards-pair">
        <!-- FRONT SIDE -->
        <div class="epic-card-slot">
          <div class="epic-card-side-label no-print">आगे का भाग (Front Side)</div>
          <div class="epic-card epic-card-front">
            <div class="epic-tricolor-bar"></div>
            <div class="epic-front-header">
              <div class="epic-emblem-box">${ECI_EMBLEM_SVG}</div>
              <div class="epic-header-titles">
                <div class="epic-header-hi">भारत निर्वाचन आयोग</div>
                <div class="epic-header-en">ELECTION COMMISSION OF INDIA</div>
              </div>
              <div class="epic-e-badge">e-EPIC</div>
            </div>
            <div class="epic-substrip">मतदाता फोटो पहचान पत्र &nbsp;|&nbsp; ELECTOR PHOTO IDENTITY CARD</div>
            <div class="epic-number-row">
              <span class="epic-number-value">${escapeHtml(v.epic || 'N/A')}</span>
              <span class="epic-part-chip">भाग / Part: 30</span>
            </div>
            ${isDead ? '<div class="epic-dead-overlay">मृत / DEAD</div>' : ''}
            <div class="epic-front-body">
              <div class="epic-photo-col">
                <div class="epic-photo-frame">
                  <img src="${photoSrc}" alt="Voter Photo" onclick="showPhoto5x('${photoSrc}', '${escapeHtml(v.nameHindi || '')}', '${escapeHtml(v.epic || '')}', '${escapeHtml(v.sno || '')}', '${escapeHtml(v.houseNo || '')}', '${escapeHtml(v.age || '')}', '${escapeHtml(v.gender || '')}')" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;">
                </div>
                <div class="epic-sno-mini">क्र.सं. / S.No: ${escapeHtml(v.sno || '-')}</div>
              </div>
              <div class="epic-details-col">
                <div class="epic-field-group">
                  <span class="epic-field-label">नाम / Name</span>
                  <div class="epic-field-val-hi">${escapeHtml(v.nameHindi || '-')}</div>
                  <div class="epic-field-val-en">${escapeHtml(v.nameEnglish || '-')}</div>
                </div>
                <div class="epic-field-group">
                  <span class="epic-field-label">${escapeHtml(rel.label)}</span>
                  <div class="epic-field-val-hi">${escapeHtml(rel.hi)}</div>
                  ${rel.en ? `<div class="epic-field-val-en">${escapeHtml(rel.en)}</div>` : ''}
                </div>
                <div class="epic-inline-row">
                  <div class="epic-field-group">
                    <span class="epic-field-label">लिंग / Gender</span>
                    <div class="epic-field-val-hi" style="font-size:10px;">${escapeHtml(v.gender || '-')} / ${genderEn}</div>
                  </div>
                  <div class="epic-field-group">
                    <span class="epic-field-label">जन्म तिथि / आयु (DOB / Age)</span>
                    <div class="epic-field-val-hi" style="font-size:10px;">${escapeHtml(v.dob || '-')} (${effAge !== null ? effAge : '-'} वर्ष / Yrs)</div>
                  </div>
                </div>
              </div>
              <div class="epic-ghost-box">
                <img src="${photoSrc}" alt="" onerror="this.style.display='none'">
              </div>
            </div>
          </div>
        </div>

        <!-- BACK SIDE -->
        <div class="epic-card-slot">
          <div class="epic-card-side-label no-print">पीछे का भाग (Back Side)</div>
          <div class="epic-card epic-card-back">
            <div class="epic-tricolor-bar"></div>
            <div class="epic-back-header">
              <span>भारत निर्वाचन आयोग &bull; ECI</span>
              <span style="font-family:monospace; color:#fde68a;">EPIC: ${escapeHtml(v.epic || 'N/A')}</span>
            </div>
            <div class="epic-back-body">
              <div class="epic-qr-col">
                <div class="epic-qr-frame" id="${escapeHtml(qrId)}"></div>
                <div class="epic-qr-meta">
                  <div>क्र.सं. / S.No: <b>${escapeHtml(v.sno || '-')}</b></div>
                  <div>मकान / H.No: <b>${escapeHtml(v.houseNo || '-')}</b></div>
                </div>
              </div>
              <div class="epic-back-details">
                <div>
                  <span class="epic-field-label">पता / Address</span>
                  <div class="epic-address-text">${escapeHtml(fullAddrHi)}<br><span style="color:#1e3a8a; font-weight:700;">${escapeHtml(fullAddrEn)}</span></div>
                </div>
                <div>
                  <span class="epic-field-label">विधान सभा व भाग / Assembly &amp; Part</span>
                  <div style="font-weight:700; color:#1e3a8a;">23-रतनगढ़ / Ratangarh &nbsp;|&nbsp; भाग / Part: 30-राजलदेसर / Rajaldesar</div>
                </div>
                <div>
                  <span class="epic-field-label">मतदान केंद्र / Polling Station</span>
                  <div style="font-weight:600; font-size:8.5px; color:#334155;">यूनियन क्लब रा.बा.उ.मा.वि., राजलदेसर / Union Club GGSSS, Rajaldesar</div>
                </div>
                <div class="epic-ero-row">
                  <div style="font-size:8px; color:#475569;">दिनांक / Date: ${todayStr}</div>
                  <div class="epic-ero-sig">
                    <div>निर्वाचक रजिस्ट्रीकरण अधिकारी</div>
                    <div style="font-weight:600; color:#475569;">ERO, 23-Ratangarh</div>
                  </div>
                </div>
              </div>
            </div>
            <div class="epic-back-footer">
              यह मतदाता पहचान पत्र का डिजिटल प्रतिरूप (e-EPIC) है &bull; सत्यापन हेतु QR कोड स्कैन करें
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function switchSlipModalView(mode) {
  currentSlipModalView = (mode === 'slip') ? 'slip' : 'epic';
  const epicBox = document.getElementById('epicCardViewContainer');
  const slipBox = document.getElementById('printableA4Slip');
  const titleEl = document.getElementById('slipModalTitle');
  const btnEpic = document.getElementById('btnViewModeEpic');
  const btnSlip = document.getElementById('btnViewModeSlip');
  const btnHeaderPrint = document.getElementById('btnModalPrintSlipOrEpic');
  const btnFooterPrint = document.getElementById('btnFooterPrintSlipOrEpic');

  if (currentSlipModalView === 'epic') {
    if (epicBox) epicBox.style.display = 'flex';
    if (slipBox) slipBox.style.display = 'none';
    if (titleEl) titleEl.innerHTML = '<i class="fa-solid fa-id-card"></i> मतदाता पहचान पत्र (ECI EPIC Card)';
    if (btnEpic) btnEpic.className = 'btn btn-sm btn-warning';
    if (btnSlip) btnSlip.className = 'btn btn-sm btn-secondary';
    if (btnHeaderPrint) btnHeaderPrint.innerHTML = '<i class="fa-solid fa-print"></i> EPIC प्रिंट करें';
    if (btnFooterPrint) btnFooterPrint.innerHTML = '<i class="fa-solid fa-print"></i> EPIC प्रिंट करें (Print)';
  } else {
    if (epicBox) epicBox.style.display = 'none';
    if (slipBox) slipBox.style.display = 'block';
    if (titleEl) titleEl.innerHTML = '<i class="fa-solid fa-address-card"></i> मतदाता विवरण कार्ड (EPIC Details Card - A4 Print)';
    if (btnEpic) btnEpic.className = 'btn btn-sm btn-secondary';
    if (btnSlip) btnSlip.className = 'btn btn-sm btn-warning';
    if (btnHeaderPrint) btnHeaderPrint.innerHTML = '<i class="fa-solid fa-print"></i> Details Card प्रिंट करें';
    if (btnFooterPrint) btnFooterPrint.innerHTML = '<i class="fa-solid fa-print"></i> Details Card प्रिंट करें (Print A4)';
  }
}

function waitForImagesInContainer(container, timeoutMs = 1500) {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    let pending = 0;
    imgs.forEach((img) => {
      if (img.complete && img.naturalWidth > 0) return;
      pending++;
      const onDone = () => {
        pending--;
        if (pending <= 0) {
          clearTimeout(timer);
          finish();
        }
      };
      img.addEventListener('load', onDone, { once: true });
      img.addEventListener('error', onDone, { once: true });
    });
    if (pending === 0) {
      clearTimeout(timer);
      finish();
    }
  });
}

async function openVoterSlip(idOrEpic, initialMode = 'epic', autoPrint = false) {
  try {
    const res = await fetch(`/api/voters/${encodeURIComponent(idOrEpic)}`);
    if (!res.ok) throw new Error('Voter not found');
    const v = await res.json();
    currentSlipVoter = v;

    // Render ECI EPIC Card (Front & Back)
    const epicContainer = document.getElementById('epicCardViewContainer');
    if (epicContainer) {
      epicContainer.innerHTML = generateEpicCardHTML(v, 'modal-epic-qrcode');
      renderEpicCardQR('modal-epic-qrcode', v);
    }

    document.getElementById('slip-sno').textContent = v.sno || '-';
    document.getElementById('slip-epic').textContent = v.epic || '-';
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    document.getElementById('slip-nameHindi').innerHTML = (v.nameHindi || '-') + (isDead ? ' <span style="background:#dc2626; color:white; font-size:14px; padding:2px 8px; border-radius:4px; font-weight:800; margin-left:8px;">❌ मृत (DEAD)</span>' : '');
    document.getElementById('slip-nameEnglish').textContent = v.nameEnglish || '-';
    document.getElementById('slip-gender').innerHTML = `<span class="screen-only-inline">${escapeHtml(v.gender || '-')}</span><span class="print-only-inline">${escapeHtml(getPrintGenderEnglish(v))}</span>`;
    const effSlipAge = getEffectiveAge(v);
    document.getElementById('slip-age').textContent = effSlipAge !== null ? effSlipAge : '-';
    document.getElementById('slip-dob').textContent = v.dob || '-';
    document.getElementById('slip-houseNo').textContent = v.houseNo || '-';
    document.getElementById('slip-mobile1').textContent = v.mobile1 || '-';
    document.getElementById('slip-mobile2').textContent = v.mobile2 || '-';

    document.getElementById('slip-fatherHindi').textContent = v.fatherHindi || '-';
    document.getElementById('slip-fatherEnglish').textContent = v.fatherEnglish || '-';
    document.getElementById('slip-fatherEpic').textContent = v.fatherEpic || '-';

    document.getElementById('slip-motherHindi').textContent = v.motherHindi || '-';
    document.getElementById('slip-motherEnglish').textContent = v.motherEnglish || '-';
    document.getElementById('slip-motherEpic').textContent = v.motherEpic || '-';

    document.getElementById('slip-husbandHindi').textContent = v.husbandHindi || '-';
    document.getElementById('slip-husbandEnglish').textContent = v.husbandEnglish || '-';
    document.getElementById('slip-husbandEpic').textContent = v.husbandEpic || '-';

    document.getElementById('slip-address').textContent = v.address || 'वार्ड नं० 27 राजलदेसर, रतनगढ़, चूरू (पिन: 331802)';
    document.getElementById('slip-anubhag').textContent = v.anubhag || '1';
    document.getElementById('slip-anubhagNameAddress').textContent = v.anubhagNameAddress || '1-मोहन लाल बारूपाल के घर के पास, वार्ड नं० 27 राजलदेसर';

    document.getElementById('slip-aadharNo').textContent = v.aadharNo || '-';
    document.getElementById('slip-disability').textContent = v.disability || 'No';
    document.getElementById('slip-disabilityType').textContent = v.disabilityType || '-';
    document.getElementById('slip-disabilityPercent').textContent = v.disabilityPercent ? v.disabilityPercent + '%' : '-';

    // Photo
    const slipPhoto = document.getElementById('slip-photo');
    slipPhoto.src = getVoterPhotoUrl(v);
    slipPhoto.onerror = () => { slipPhoto.onerror = null; slipPhoto.src = OFFLINE_PHOTO_FALLBACK; };
    slipPhoto.onclick = () => {
      showPhoto5x(slipPhoto.src, v.nameHindi, v.epic, v.sno, v.houseNo, v.age, v.gender);
    };

    // Aadhar Photos (optional DOM elements)
    const aadharRow = document.getElementById('slip-aadhar-photos-row');
    if (aadharRow) {
      if (v.aadharPhoto1 || v.aadharPhoto2) {
        aadharRow.style.display = 'flex';
        const af = document.getElementById('slip-aadharFront');
        const ab = document.getElementById('slip-aadharBack');
        if (af && v.aadharPhoto1) af.src = v.aadharPhoto1;
        if (ab && v.aadharPhoto2) ab.src = v.aadharPhoto2;
      } else {
        aadharRow.style.display = 'none';
      }
    }

    // Generate Scannable QR Code for Slip (ASCII-safe so qrcodejs never overflows)
    const qrContainer = document.getElementById('slip-qrcode');
    const slipQrData = `ECI VOTER SLIP\nAC:23-Ratangarh Part:30\nS.No:${v.sno || ''}\nEPIC:${toAsciiSafe(v.epic || '')}\nName:${toAsciiSafe(v.nameEnglish || '')}\nHouse:${toAsciiSafe(v.houseNo || '')}\nRel:${toAsciiSafe(v.husbandEnglish || v.fatherEnglish || '')}\nSec:${v.anubhag || '1'}`;
    safeRenderQRCode(qrContainer, slipQrData, 120);

    switchSlipModalView(initialMode);
    document.getElementById('voterSlipModal').style.display = 'flex';
    if (autoPrint) {
      const targetBox = initialMode === 'slip'
        ? document.getElementById('printableA4Slip')
        : document.getElementById('epicCardViewContainer');
      if (targetBox) await waitForImagesInContainer(targetBox, 1500);
      printVoterSlip();
    }
  } catch (err) {
    alert('मतदाता विवरण प्राप्त करने में त्रुटि हुई: ' + err.message);
  }
}

function closeVoterSlip() {
  document.getElementById('voterSlipModal').style.display = 'none';
  document.body.classList.remove('printing-slip', 'printing-epic');
  const printArea = document.getElementById('singleSlipPrintArea');
  if (printArea) printArea.innerHTML = '';
}

async function printVoterSlip() {
  const printArea = document.getElementById('singleSlipPrintArea');
  if (!printArea) {
    window.print();
    return;
  }

  const isEpicMode = currentSlipModalView === 'epic' && currentSlipVoter;
  if (isEpicMode) {
    printArea.innerHTML = generateEpicCardHTML(currentSlipVoter, 'print-epic-qrcode');
    renderEpicCardQR('print-epic-qrcode', currentSlipVoter);
  } else {
    const slipElement = document.getElementById('printableA4Slip');
    if (!slipElement) {
      window.print();
      return;
    }
    printArea.innerHTML = slipElement.outerHTML;
    const clonedSlip = printArea.querySelector('.a4-slip-container');
    if (clonedSlip) clonedSlip.style.display = 'block';
  }

  // Set portrait page orientation dynamically
  let styleEl = document.getElementById('printPageOrientationStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'printPageOrientationStyle';
    document.head.appendChild(styleEl);
  }
  styleEl.innerHTML = '@media print { @page { size: A4 portrait !important; margin: 8mm 10mm !important; } }';

  document.body.classList.remove('printing-list', 'printing-slip', 'printing-epic', 'printing-all-slips', 'printing-all-epics');
  document.body.classList.add(isEpicMode ? 'printing-epic' : 'printing-slip');

  await waitForImagesInContainer(printArea, 1500);

  const cleanupPrint = () => {
    document.body.classList.remove('printing-slip', 'printing-epic');
    printArea.innerHTML = '';
    if (styleEl) styleEl.innerHTML = '';
  };

  window.addEventListener('afterprint', cleanupPrint, { once: true });

  requestAnimationFrame(() => {
    window.print();
  });
}

// ============================================================
// PRINT FULL LIST (A4 LANDSCAPE)
// ============================================================
async function printFullListLandscape() {
  const originalLimit = currentLimit;
  const originalPage = currentPage;

  try {
    // Show loading
    const tbody = document.getElementById('votersTableBody');
    tbody.innerHTML = `
      <tr>
        <td colspan="25" style="text-align: center; padding: 40px;">
          <i class="fa-solid fa-spinner fa-spin" style="font-size: 24px;"></i><br>
          प्रिंट के लिए पूर्ण सूची तैयार की जा रही है...
        </td>
      </tr>
    `;

    // Fetch all records with current filters & sorting
    const params = new URLSearchParams({
      sortField: currentSortField,
      sortOrder: currentSortOrder,
      search: searchQuery,
      gender: selectedGender,
      anubhag: selectedAnubhag,
      disability: selectedDisability,
      mobile: selectedMobile,
      aadhar: selectedAadhar,
      status: selectedStatus,
      docStatus: selectedDocs
    });

    const res = await fetch(`/api/voters/all?${params.toString()}`);
    const data = await res.json();
    const allVoters = data.voters || [];

    document.getElementById('print-total-count').textContent = allVoters.length.toLocaleString('en-IN');
    renderTable(allVoters);

    // Set landscape page orientation dynamically
    let styleEl = document.getElementById('printPageOrientationStyle');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'printPageOrientationStyle';
      document.head.appendChild(styleEl);
    }
    styleEl.innerHTML = '@media print { @page { size: A4 landscape !important; margin: 6mm 8mm !important; } }';

    // Apply print landscape class
    document.body.classList.remove('printing-slip');
    document.body.classList.remove('printing-all-slips');
    document.body.classList.add('printing-list');

    // Trigger Print Dialog
    setTimeout(() => {
      window.print();

      // Restore view after printing dialog closes
      setTimeout(() => {
        document.body.classList.remove('printing-list');
        if (styleEl) styleEl.innerHTML = '';
        currentPage = originalPage;
        currentLimit = originalLimit;
        fetchVoters();
      }, 1000);
    }, 500);

  } catch (err) {
    alert('पूर्ण सूची प्रिंट करने में त्रुटि: ' + err.message);
    fetchVoters();
  }
}

// ============================================================
// BATCH ALL VOTER SLIPS PRINTING (A4 PORTRAIT)
// ============================================================
function generateSlipHTML(v) {
  const photoSrc = getVoterPhotoUrl(v);
  const qrSrc = `/qrcodes/qr_${v.sno}.png`;
  const aadharRow = (v.aadharPhoto1 || v.aadharPhoto2)
    ? `<div class="aadhar-cards-preview" style="display: flex; gap: 15px; margin-top: 8px;">
        ${v.aadharPhoto1 ? `<div class="aadhar-card-item"><div style="font-size: 11px; font-weight: bold; margin-bottom: 4px;">आधार फोटो (Front)</div><img src="${v.aadharPhoto1}" style="max-height: 90px; border: 1px solid #ccc; border-radius: 4px;"></div>` : ''}
        ${v.aadharPhoto2 ? `<div class="aadhar-card-item"><div style="font-size: 11px; font-weight: bold; margin-bottom: 4px;">आधार फोटो (Back)</div><img src="${v.aadharPhoto2}" style="max-height: 90px; border: 1px solid #ccc; border-radius: 4px;"></div>` : ''}
       </div>`
    : '';

  return `
    <div class="a4-slip-container">
      <div class="slip-outer-border">
        <!-- Header -->
        <div class="slip-header-emblem">
          <div style="font-size: 26px; color: #1e3a8a;"><i class="fa-solid fa-landmark-flag"></i></div>
          <div style="text-align: center;">
            <h2 style="font-size: 16px; margin: 0; font-weight: 800; color: #1e3a8a;">भारत निर्वाचन आयोग | ELECTION COMMISSION OF INDIA</h2>
            <h3 style="font-size: 13px; margin: 2px 0; font-weight: 700; color: #b91c1c;">मतदाता सूचना पर्ची (VOTER INFORMATION SLIP)</h3>
            <p style="font-size: 10px; margin: 0; color: #475569;">निर्वाचक नामावली 2027 S20 राजस्थान | भाग संख्या : 30-राजलदेसर</p>
          </div>
          <div style="font-size: 26px; color: #1e3a8a;"><i class="fa-solid fa-landmark-flag"></i></div>
        </div>

        <!-- Meta Bar -->
        <div class="slip-meta-bar" style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 600; background: #e0f2fe; padding: 4px 8px; border-radius: 4px; margin-bottom: 10px; border: 1px solid #bae6fd;">
          <div><strong>विधान सभा :</strong> 23 - रतनगढ़ (सामान्य)</div>
          <div><strong>संसदीय क्षेत्र :</strong> 3 - चूरू (सामान्य)</div>
          <div><strong>भाग संख्या :</strong> 30</div>
        </div>

        <!-- Profile & Media (Top Half) -->
        <div class="slip-profile-section" style="display: flex; gap: 15px; margin-bottom: 10px;">
          <div class="slip-left-details" style="flex: 1;">
            <table class="slip-table">
              <tbody>
                <tr>
                  <th style="width: 32%;">क्र. सं. (S.No.)</th>
                  <td style="font-size: 15px; color: #1e3a8a; font-weight: 700;">${v.sno || '-'}</td>
                </tr>
                <tr>
                  <th>EPIC संख्या</th>
                  <td style="font-size: 15px; font-family: monospace; font-weight: 700; color: #0284c7;">${v.epic || '-'}</td>
                </tr>
                <tr>
                  <th>निर्वाचक का नाम (Hindi)</th>
                  <td style="font-size: 14px; font-weight: 700;">${v.nameHindi || '-'}</td>
                </tr>
                <tr>
                  <th>Voter Name (English)</th>
                  <td style="font-size: 13px; font-weight: 600;">${v.nameEnglish || '-'}</td>
                </tr>
                <tr>
                  <th>लिंग / आयु (Gender / Age)</th>
                  <td>${escapeHtml(getPrintGenderEnglish(v))} &nbsp;|&nbsp; <strong>${getEffectiveAge(v) !== null ? getEffectiveAge(v) + ' Years' : '-'}</strong></td>
                </tr>
                <tr>
                  <th>जन्म तिथि (DOB)</th>
                  <td>${v.dob || '-'}</td>
                </tr>
                <tr>
                  <th>गृह संख्या (House No.)</th>
                  <td style="font-weight: 700;">${v.houseNo || '-'}</td>
                </tr>
                <tr>
                  <th>मोबाइल नं. 1 (Mobile 1)</th>
                  <td style="font-family: monospace; font-weight: 700; color: #1e3a8a;">${v.mobile1 || '-'}</td>
                </tr>
                <tr>
                  <th>मोबाइल नं. 2 (Mobile 2)</th>
                  <td style="font-family: monospace; color: #475569;">${v.mobile2 || '-'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Voter Photo & QR Code -->
          <div class="slip-right-media" style="width: 140px; display: flex; flex-direction: column; align-items: center; gap: 8px;">
            <div class="slip-photo-box" style="border: 2px solid #cbd5e1; border-radius: 6px; padding: 3px; background: white; text-align: center; width: 125px;">
              <img src="${photoSrc}" alt="Voter Photo" style="width: 115px; height: 135px; object-fit: cover; border-radius: 4px;" onerror="this.src='https://via.placeholder.com/135x160?text=No+Photo'">
              <div style="font-size: 10px; font-weight: bold; margin-top: 2px; color: #1e293b;">मतदाता फोटो</div>
            </div>
            <div class="slip-qr-box" style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px; background: white; text-align: center; width: 125px;">
              <img src="${qrSrc}" alt="QR Code" style="width: 100px; height: 100px; display: block; margin: 0 auto;" onerror="this.style.display='none'">
              <div style="font-size: 9px; font-weight: bold; margin-top: 2px; color: #64748b;">SCAN VERIFY</div>
            </div>
          </div>
        </div>

        <!-- Family Relations Section -->
        <div class="slip-section-banner">पारिवारिक विवरण (Family Details)</div>
        <table class="slip-table" style="margin-bottom: 8px;">
          <tbody>
            <tr>
              <th class="col-hi-only" style="width: 25%;">पिता का नाम</th>
              <td class="col-hi-only" style="width: 25%; font-weight: 600;">${v.fatherHindi || '-'}</td>
              <th style="width: 20%;">Father Name</th>
              <td style="width: 30%; font-weight: 600;">${v.fatherEnglish || '-'}</td>
            </tr>
            <tr>
              <th>Father EPIC No.</th>
              <td colspan="3" style="font-family: monospace; font-weight: 700; color: #1e3a8a;">${v.fatherEpic || '-'}</td>
            </tr>
            <tr>
              <th class="col-hi-only">माता का नाम</th>
              <td class="col-hi-only" style="font-weight: 600;">${v.motherHindi || '-'}</td>
              <th>Mother Name</th>
              <td style="font-weight: 600;">${v.motherEnglish || '-'}</td>
            </tr>
            <tr>
              <th>Mother EPIC No.</th>
              <td colspan="3" style="font-family: monospace; font-weight: 700; color: #1e3a8a;">${v.motherEpic || '-'}</td>
            </tr>
            <tr>
              <th class="col-hi-only">पति का नाम</th>
              <td class="col-hi-only" style="font-weight: 600;">${v.husbandHindi || '-'}</td>
              <th>Husband Name</th>
              <td style="font-weight: 600;">${v.husbandEnglish || '-'}</td>
            </tr>
            <tr>
              <th>Husband EPIC No.</th>
              <td colspan="3" style="font-family: monospace; font-weight: 700; color: #1e3a8a;">${v.husbandEpic || '-'}</td>
            </tr>
          </tbody>
        </table>

        <!-- Address & Polling Station Section -->
        <div class="slip-section-banner">निवास व मतदान केंद्र का विवरण (Address & Polling Station)</div>
        <table class="slip-table" style="margin-bottom: 8px;">
          <tbody>
            <tr>
              <th style="width: 25%;">पूर्ण पता (Address)</th>
              <td colspan="3">${v.address || 'वार्ड नं० 27 राजलदेसर, रतनगढ़, चूरू (पिन: 331802)'}</td>
            </tr>
            <tr>
              <th>अनुभाग (Section No.)</th>
              <td style="font-weight: 700;">${v.anubhag || '1'}</td>
              <th>अनुभाग का नाम व पता</th>
              <td>${v.anubhagNameAddress || '1-मोहन लाल बारूपाल के घर के पास, वार्ड नं० 27 राजलदेसर'}</td>
            </tr>
            <tr>
              <th>मतदान केंद्र का भवन व पता</th>
              <td colspan="3" style="color: #1e3a8a; font-weight: 700;">यूनियन क्लब राजकीय बालिका उच्च माध्यमिक विद्यालय, बायां भाग, राजलदेसर</td>
            </tr>
          </tbody>
        </table>

        <!-- Identity & Disability Section -->
        <div class="slip-section-banner">पहचान व विशेष स्थिति (Identity & Disability Details)</div>
        <table class="slip-table" style="margin-bottom: 8px;">
          <tbody>
            <tr>
              <th style="width: 25%;">आधार नंबर (Aadhar No.)</th>
              <td style="font-family: monospace; font-weight: 700;">${v.aadharNo || '-'}</td>
              <th style="width: 25%;">दिव्यांगता स्थिति (Disability)</th>
              <td><span>${v.disability || 'No'}</span> (प्रकार: ${v.disabilityType || '-'}, प्रतिशत: ${v.disabilityPercent ? v.disabilityPercent + '%' : '-'})</td>
            </tr>
          </tbody>
        </table>

        ${aadharRow}

        <!-- Footer & Signature Box -->
        <div class="slip-footer-notes" style="margin-top: 8px; display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px solid #cbd5e1; padding-top: 6px;">
          <div style="font-size: 10px; color: #475569;">
            <p style="margin: 0;"><strong>नोट:</strong> मतदान के समय यह पर्ची पहचान पत्र (EPIC/आधार/निर्धारित पहचान दस्तावेज) के साथ मान्य है।</p>
            <p style="margin: 2px 0 0 0;">प्रकाशन तिथि: 12-11-2026 &nbsp;|&nbsp; नियत तिथि को आयु: 01-01-2027</p>
          </div>
          <div class="slip-sig-box" style="text-align: center; font-size: 10px; font-weight: 700; color: #1e293b; border-top: 1px dashed #64748b; padding-top: 4px; min-width: 180px;">
            <div style="height: 25px;"></div>
            निर्वाचक रजिस्ट्रीकरण अधिकारी / BLO के हस्ताक्षर
          </div>
        </div>

      </div>
    </div>
  `;
}

function openBatchPrintModal() {
  const filteredCount = paginationTotal || (currentVoters ? currentVoters.length : 0);
  document.getElementById('batchFilteredCountDisplay').textContent = filteredCount.toLocaleString('en-IN');
  document.getElementById('batchAllCountDisplay').textContent = '941';
  document.getElementById('batchPrintProgress').style.display = 'none';
  document.getElementById('btnStartBatchPrint').disabled = false;
  document.getElementById('batchPrintModal').style.display = 'flex';
}

function closeBatchPrintModal(e) {
  if (e && e.target !== e.currentTarget && !e.target.classList.contains('close-btn')) return;
  document.getElementById('batchPrintModal').style.display = 'none';
}

async function executeBatchPrint() {
  const scope = document.querySelector('input[name="batchScope"]:checked').value;
  const layout = document.querySelector('input[name="batchLayout"]:checked').value;
  const startBtn = document.getElementById('btnStartBatchPrint');
  const progressBox = document.getElementById('batchPrintProgress');
  const progressBar = document.getElementById('batchProgressBar');
  const progressLabel = document.getElementById('batchProgressLabel');
  const progressPercent = document.getElementById('batchProgressPercent');
  const printArea = document.getElementById('allSlipsPrintArea');

  startBtn.disabled = true;
  progressBox.style.display = 'block';
  progressBar.style.width = '10%';
  progressPercent.textContent = '10%';
  progressLabel.textContent = 'मतदाता डेटा लोड किया जा रहा है...';

  try {
    let votersToPrint = [];

    if (scope === 'filtered') {
      const params = new URLSearchParams({
        sortField: currentSortField,
        sortOrder: currentSortOrder,
        search: searchQuery,
        gender: selectedGender,
        anubhag: selectedAnubhag,
        disability: selectedDisability,
        mobile: selectedMobile,
        aadhar: selectedAadhar
      });
      const res = await fetch(`/api/voters/all?${params.toString()}`);
      const data = await res.json();
      votersToPrint = data.voters || [];
    } else {
      const res = await fetch('/api/voters/all?sortField=sno&sortOrder=asc');
      const data = await res.json();
      votersToPrint = data.voters || [];
    }

    if (votersToPrint.length === 0) {
      alert('प्रिंट करने के लिए कोई मतदाता उपलब्ध नहीं है।');
      progressBox.style.display = 'none';
      startBtn.disabled = false;
      return;
    }

    progressBar.style.width = '45%';
    progressPercent.textContent = '45%';
    progressLabel.textContent = `${votersToPrint.length} मतदाताओं की पर्चियां तैयार की जा रही हैं...`;

    // Build slips or EPIC cards HTML
    let outputHTML = '';
    const isEpicBatch = layout === 'epicCards';
    if (isEpicBatch) {
      for (let i = 0; i < votersToPrint.length; i += 2) {
        const v1 = votersToPrint[i];
        const v2 = votersToPrint[i + 1];
        outputHTML += `
          <div class="batch-epic-page">
            ${generateEpicCardHTML(v1, `batch-epic-qr-${i}`)}
            ${v2 ? generateEpicCardHTML(v2, `batch-epic-qr-${i + 1}`) : ''}
          </div>
        `;
      }
    } else if (layout === '2perPage') {
      for (let i = 0; i < votersToPrint.length; i += 2) {
        const v1 = votersToPrint[i];
        const v2 = votersToPrint[i + 1];
        outputHTML += `
          <div class="batch-2per-wrapper">
            ${generateSlipHTML(v1)}
            ${v2 ? generateSlipHTML(v2) : ''}
          </div>
        `;
      }
    } else {
      for (let i = 0; i < votersToPrint.length; i++) {
        outputHTML += `
          <div class="batch-slip-page">
            ${generateSlipHTML(votersToPrint[i])}
          </div>
        `;
      }
    }

    printArea.innerHTML = outputHTML;
    if (isEpicBatch) {
      for (let i = 0; i < votersToPrint.length; i++) {
        renderEpicCardQR(`batch-epic-qr-${i}`, votersToPrint[i]);
      }
    }

    progressBar.style.width = '100%';
    progressPercent.textContent = '100%';
    progressLabel.textContent = isEpicBatch ? 'EPIC कार्ड तैयार हैं! प्रिंट विंडो खुल रही है...' : 'पर्चियां तैयार हैं! प्रिंट विंडो खुल रही है...';

    // Set portrait style dynamically
    let styleEl = document.getElementById('printPageOrientationStyle');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'printPageOrientationStyle';
      document.head.appendChild(styleEl);
    }
    styleEl.innerHTML = '@media print { @page { size: A4 portrait !important; margin: 8mm 10mm !important; } }';

    document.body.classList.remove('printing-list', 'printing-slip', 'printing-epic', 'printing-all-slips', 'printing-all-epics');
    document.body.classList.add(isEpicBatch ? 'printing-all-epics' : 'printing-all-slips');

    await waitForImagesInContainer(printArea, 2500);

    const cleanupBatchPrint = () => {
      document.body.classList.remove('printing-all-slips', 'printing-all-epics');
      printArea.innerHTML = '';
      if (styleEl) styleEl.innerHTML = '';
      progressBox.style.display = 'none';
      startBtn.disabled = false;
      closeBatchPrintModal();
    };
    window.addEventListener('afterprint', cleanupBatchPrint, { once: true });

    requestAnimationFrame(() => {
      window.print();
    });

  } catch (err) {
    alert('पर्चियां तैयार करने में त्रुटि हुई: ' + err.message);
    progressBox.style.display = 'none';
    startBtn.disabled = false;
  }
}

// ============================================================
// ADD / EDIT VOTER MODALS
// ============================================================
function openAddModal() {
  formMode = 'add';
  const titleEl = document.getElementById('formModalTitle');
  if (titleEl) titleEl.innerHTML = '<i class="fa-solid fa-user-plus"></i> नया मतदाता जोड़ें';
  
  const form = document.getElementById('voterForm');
  if (form) form.reset();
  
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setVal('form-id', '');
  setVal('form-photo', '');
  setVal('form-doc1', '');
  setVal('form-doc2', '');
  setVal('form-mobile1', '');
  setVal('form-mobile2', '');
  setVal('form-aadharNo', '');
  setVal('form-disability', 'No');
  setVal('form-disabilityType', '');
  setVal('form-disabilityPercent', '');
  setVal('form-voterStatus', 'जीवित');
  setVal('form-anubhagNameAddress', '1-मोहन लाल बारूपाल के घर के पास, वार्ड नं० 27 राजलदेसर');

  const photoBox = document.getElementById('photo-preview-box');
  if (photoBox) photoBox.innerHTML = '';
  const doc1Box = document.getElementById('doc1-preview-box');
  if (doc1Box) doc1Box.innerHTML = '';
  const doc2Box = document.getElementById('doc2-preview-box');
  if (doc2Box) doc2Box.innerHTML = '';

  // Clear live badges
  ['form-mobile1-badge', 'form-mobile2-badge', 'form-aadharNo-badge', 'form-dob-badge', 'form-age-badge'].forEach(bid => {
    const b = document.getElementById(bid);
    if (b) b.textContent = '';
  });

  // Leave S.No blank by default (Unique or Null allowed; hint next available S.No)
  const maxSno = (currentVoters || []).reduce((max, v) => Math.max(max, parseInt(v.sno) || 0), 0);
  const formSnoEl = document.getElementById('form-sno');
  if (formSnoEl) {
    formSnoEl.value = '';
    formSnoEl.placeholder = `वैकल्पिक (अगला: ${maxSno + 1})`;
  }

  const modal = document.getElementById('voterFormModal');
  if (modal) modal.style.display = 'flex';
}

async function openEditModal(idOrEpic) {
  formMode = 'edit';
  const titleEl = document.getElementById('formModalTitle');
  if (titleEl) titleEl.innerHTML = '<i class="fa-solid fa-user-pen"></i> मतदाता विवरण संशोधित करें';
  
  const form = document.getElementById('voterForm');
  if (form) form.reset();

  try {
    const res = await fetch(`/api/voters/${encodeURIComponent(idOrEpic)}`);
    if (!res.ok) throw new Error('Voter not found');
    const v = await res.json();

    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    setVal('form-id', v.id || v.sno);
    setVal('form-sno', v.sno || '');
    setVal('form-epic', v.epic || '');
    setVal('form-houseNo', v.houseNo || '');
    setVal('form-nameHindi', v.nameHindi || '');
    setVal('form-nameEnglish', v.nameEnglish ? v.nameEnglish.toUpperCase() : '');
    setVal('form-gender', v.gender || 'पुरुष');
    setVal('form-voterStatus', v.voterStatus || 'जीवित');
    setVal('form-dob', v.dob || '');
    
    const formCalcAge = calculateAgeFromDob(v.dob);
    setVal('form-age', (formCalcAge !== null ? formCalcAge : (v.age || '')));
    setVal('form-mobile1', v.mobile1 ? String(v.mobile1).replace(/\D/g, '').slice(0, 10) : '');
    setVal('form-mobile2', v.mobile2 ? String(v.mobile2).replace(/\D/g, '').slice(0, 10) : '');

    setVal('form-fatherHindi', v.fatherHindi || '');
    setVal('form-fatherEnglish', v.fatherEnglish ? v.fatherEnglish.toUpperCase() : '');

    setVal('form-motherHindi', v.motherHindi || '');
    setVal('form-motherEnglish', v.motherEnglish ? v.motherEnglish.toUpperCase() : '');

    setVal('form-husbandHindi', v.husbandHindi || '');
    setVal('form-husbandEnglish', v.husbandEnglish ? v.husbandEnglish.toUpperCase() : '');

    setVal('form-anubhagNameAddress', v.anubhagNameAddress || '');
    setVal('form-aadharNo', v.aadharNo || '');
    setVal('form-photo', v.photo || '');
    setVal('form-doc1', v.doc1 || '');
    setVal('form-doc2', v.doc2 || '');

    setVal('form-disability', v.disability || 'No');
    setVal('form-disabilityType', v.disabilityType || '');
    setVal('form-disabilityPercent', v.disabilityPercent || '');

    // Preview Photo, Doc 1, Doc 2 with View & Download options
    const previewBox = document.getElementById('photo-preview-box');
    if (previewBox) {
      previewBox.innerHTML = renderOldDocPreviewHTML(v.photo || '', 'मतदाता फोटो (Photo)', v.epic, v.id, 'photo', 'form-photo');
    }

    const doc1Box = document.getElementById('doc1-preview-box');
    if (doc1Box) {
      doc1Box.innerHTML = renderOldDocPreviewHTML(v.doc1 || '', 'दस्तावेज़ 1 (Document 1)', v.epic, v.id, 'document1', 'form-doc1');
    }

    const doc2Box = document.getElementById('doc2-preview-box');
    if (doc2Box) {
      doc2Box.innerHTML = renderOldDocPreviewHTML(v.doc2 || '', 'दस्तावेज़ 2 (Document 2)', v.epic, v.id, 'document2', 'form-doc2');
    }

    document.getElementById('voterFormModal').style.display = 'flex';
    ['form-mobile1', 'form-mobile2', 'form-aadharNo', 'form-dob'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.dispatchEvent(new Event('input'));
    });
  } catch (err) {
    alert('मतदाता लोड करने में त्रुटि: ' + err.message);
  }
}

function closeFormModal() {
  document.getElementById('voterFormModal').style.display = 'none';
}

function parseOptionalSnoInput(el) {
  const raw = el ? String(el.value || '').trim() : '';
  if (!raw) return { valid: true, value: null };
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return { valid: false, value: null };
  return { valid: true, value: n };
}

async function handleFormSubmit(event) {
  event.preventDefault();
  const submitBtn = document.getElementById('formSubmitBtn');

  // S.No can be null/empty or unique positive integer
  const snoInput = document.getElementById('form-sno');
  const parsedSno = parseOptionalSnoInput(snoInput);
  if (!parsedSno.valid) {
    alert('⚠️ कृपया वैध क्र. सं. (S.No.) दर्ज करें या खाली छोड़ें।');
    if (snoInput) snoInput.focus();
    return;
  }
  const snoVal = parsedSno.value;

  // Strict Validation: Mobile must be 10 digits if provided, Aadhaar must be 12 digits if provided
  const fm1 = document.getElementById('form-mobile1').value.replace(/\D/g, '');
  if (fm1 && fm1.length !== 10) {
    alert(`⚠️ मोबाइल नंबर 1 पूरे 10 अंकों का होना चाहिए! (आपने ${fm1.length} अंक लिखे हैं)`);
    document.getElementById('form-mobile1').focus();
    return;
  }
  const fm2 = document.getElementById('form-mobile2').value.replace(/\D/g, '');
  if (fm2 && fm2.length !== 10) {
    alert(`⚠️ मोबाइल नंबर 2 पूरे 10 अंकों का होना चाहिए! (आपने ${fm2.length} अंक लिखे हैं)`);
    document.getElementById('form-mobile2').focus();
    return;
  }
  const faadh = document.getElementById('form-aadharNo').value.replace(/\D/g, '');
  if (faadh && faadh.length !== 12) {
    alert(`⚠️ आधार नंबर पूरे 12 अंकों का होना चाहिए! (आपने ${faadh.length} अंक लिखे हैं)`);
    document.getElementById('form-aadharNo').focus();
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> सुरक्षित हो रहा है...';

  const id = document.getElementById('form-id').value;
  const epicRaw = (document.getElementById('form-epic').value || '').replace(/\s+/g, '').toUpperCase();
  const payload = {
    sno: snoVal,
    epic: epicRaw || null, // Optional: null or unique
    houseNo: document.getElementById('form-houseNo').value,
    nameHindi: document.getElementById('form-nameHindi').value.trim(),
    nameEnglish: document.getElementById('form-nameEnglish').value.trim().toUpperCase() || null,
    dob: formatDobValue(document.getElementById('form-dob').value.trim(), true) || null,
    age: parseInt(document.getElementById('form-age').value) || (calculateAgeFromDob(formatDobValue(document.getElementById('form-dob').value.trim(), true)) || null),
    gender: document.getElementById('form-gender').value,
    mobile1: document.getElementById('form-mobile1').value.replace(/\D/g, '').slice(0, 10) || null,
    mobile2: document.getElementById('form-mobile2').value.replace(/\D/g, '').slice(0, 10) || null,

    fatherHindi: document.getElementById('form-fatherHindi').value.trim() || null,
    fatherEnglish: document.getElementById('form-fatherEnglish').value.trim().toUpperCase() || null,

    motherHindi: document.getElementById('form-motherHindi').value.trim() || null,
    motherEnglish: document.getElementById('form-motherEnglish').value.trim().toUpperCase() || null,

    husbandHindi: document.getElementById('form-husbandHindi').value.trim() || null,
    husbandEnglish: document.getElementById('form-husbandEnglish').value.trim().toUpperCase() || null,

    anubhagNameAddress: document.getElementById('form-anubhagNameAddress').value || '',
    voterStatus: document.getElementById('form-voterStatus') ? document.getElementById('form-voterStatus').value : 'जीवित',
    aadharNo: document.getElementById('form-aadharNo').value.replace(/\D/g, '').slice(0, 12) || null,
    photo: document.getElementById('form-photo').value || null,
    doc1: document.getElementById('form-doc1') ? (document.getElementById('form-doc1').value || null) : null,
    doc2: document.getElementById('form-doc2') ? (document.getElementById('form-doc2').value || null) : null,

    disability: document.getElementById('form-disability').value || 'No',
    disabilityType: document.getElementById('form-disabilityType').value || null,
    disabilityPercent: document.getElementById('form-disabilityPercent').value || null
  };

  try {
    const isEdit = (formMode === 'edit' && id);
    const { snoDup, epicDup } = await findDuplicateSnoOrEpic({ sno: payload.sno, epic: payload.epic, excludeId: isEdit ? id : '' });
    if (snoDup) {
      alert(`⚠️ डुप्लीकेट एंट्री चेतावनी! S.No. ${payload.sno} पहले से "${snoDup.nameHindi || snoDup.nameEnglish || ''}" (EPIC: ${snoDup.epic || '-'}) पर दर्ज है। कृपया अलग S.No. दर्ज करें या खाली छोड़ें।`);
      document.getElementById('form-sno')?.focus();
      return;
    }
    if (epicDup) {
      alert(`⚠️ डुप्लीकेट एंट्री चेतावनी! EPIC ID "${payload.epic}" पहले से क्र.सं. ${epicDup.sno || 'Null'} ("${epicDup.nameHindi || epicDup.nameEnglish || ''}") पर दर्ज है। कृपया अलग EPIC ID दर्ज करें या खाली छोड़ें।`);
      document.getElementById('form-epic')?.focus();
      return;
    }
    const confirmed = await askActionConfirmation({
      title: isEdit ? 'संशोधन की पुष्टि करें (Confirm Update)' : 'नया मतदाता जोड़ने की पुष्टि करें (Confirm Insert)',
      headerBg: isEdit ? 'linear-gradient(135deg, #1d4ed8, #0284c7)' : 'linear-gradient(135deg, #15803d, #16a34a)',
      okText: isEdit ? 'हाँ, Update Approval में भेजें' : 'हाँ, Insert Approval में भेजें',
      okBtnClass: isEdit ? 'btn btn-primary' : 'btn btn-success',
      bodyHtml: `
        <div style="font-weight:700; margin-bottom:8px;">
          ${isEdit ? 'क्या आप इस मतदाता के संशोधन (Update) को Approval Queue में भेजना चाहते हैं?' : 'क्या आप इस नए मतदाता (Insert) को Approval Queue में भेजना चाहते हैं?'}
        </div>
        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px; font-size:13px;">
          <div><b>S.No.:</b> ${escapeHtml(payload.sno || 'Pending (Null)')} &nbsp;|&nbsp; <b>EPIC:</b> ${escapeHtml(payload.epic || 'Pending (Null)')}</div>
          <div><b>नाम:</b> ${escapeHtml(payload.nameHindi || '-')} (${escapeHtml(payload.nameEnglish || '-')})</div>
          <div><b>मकान नं.:</b> ${escapeHtml(payload.houseNo || '-')} &nbsp;|&nbsp; <b>DOB:</b> ${escapeHtml(payload.dob || '-')}</div>
        </div>
        <div style="font-size:12px; color:#475569; margin-top:8px;">
          <i class="fa-solid fa-circle-info"></i> Approval Tab में Approve करते ही यह डेटाबेस में ${isEdit ? 'अपडेट' : 'शामिल'} हो जाएगा।
        </div>
      `
    });
    if (!confirmed) return;

    const res = await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: isEdit ? 'update' : 'insert',
        targetId: isEdit ? id : null,
        payload
      })
    });

    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Server error');
    }

    closeFormModal();
    await fetchStats();
    if (document.getElementById('view-approval')?.classList.contains('active')) {
      initApprovalPage();
    }
    alert(isEdit
      ? '✅ संशोधन (Update) अनुरोध Approval Tab में भेज दिया गया है! Approve करते ही डेटाबेस में अपडेट होगा।'
      : '✅ नया मतदाता (Insert) अनुरोध Approval Tab में भेज दिया गया है! Approve करते ही डेटाबेस में जुड़ेगा।');
  } catch (err) {
    alert('सुरक्षित करने में त्रुटि: ' + err.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> सुरक्षित करें';
  }
}

// ============================================================
// PHOTO CROPPING & CAMERA / GALLERY HANDLER
// ============================================================
let currentCropTargetId = null;
let currentCropFile = null;
let cropImageObj = null;
let cropScale = 1;
let cropMinScale = 0.1;
let cropMaxScale = 4;
let cropOffsetX = 0;
let cropOffsetY = 0;
let cropRotation = 0;
let cropAspect = 3 / 4; // 3:4 default passport aspect ratio
let cropBox = { x: 0, y: 0, width: 210, height: 280 };
let isCropDragging = false;
let cropDragStartX = 0;
let cropDragStartY = 0;
let cropPinchStartDist = 0;
let cropPinchStartScale = 1;

function updateCropBoxDimensions() {
  const canvas = document.getElementById('cropperCanvas');
  if (!canvas) return;
  const cw = canvas.width;
  const ch = canvas.height;
  const pad = 20;
  const maxW = cw - pad * 2;
  const maxH = ch - pad * 2;

  let w = maxH * cropAspect;
  let h = maxH;
  if (w > maxW) {
    w = maxW;
    h = w / cropAspect;
  }
  cropBox.width = Math.round(w);
  cropBox.height = Math.round(h);
  cropBox.x = Math.round((cw - cropBox.width) / 2);
  cropBox.y = Math.round((ch - cropBox.height) / 2);
}

function handlePhotoSelect(fileInput, targetHiddenId) {
  if (!fileInput.files || fileInput.files.length === 0) return;
  const file = fileInput.files[0];
  openPhotoCropperFromFile(file, targetHiddenId);
  fileInput.value = ''; // Reset input so same file can be selected again
}

function openPhotoCropperFromFile(file, targetHiddenId) {
  currentCropFile = file;
  currentCropTargetId = targetHiddenId;
  const reader = new FileReader();
  reader.onload = (e) => {
    initCropWithImageSrc(e.target.result);
  };
  reader.readAsDataURL(file);
}

function reCropPhoto(imageSrc, targetHiddenId) {
  currentCropFile = null;
  currentCropTargetId = targetHiddenId;
  initCropWithImageSrc(imageSrc);
}

function initCropWithImageSrc(src) {
  const modal = document.getElementById('photoCropModal');
  const canvas = document.getElementById('cropperCanvas');
  if (!modal || !canvas) return;

  modal.style.display = 'flex';

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    cropImageObj = img;
    updateCropBoxDimensions();

    const sX = cropBox.width / img.width;
    const sY = cropBox.height / img.height;
    cropScale = Math.max(sX, sY) * 1.05;
    cropMinScale = cropScale * 0.25;
    cropMaxScale = cropScale * 4.5;

    cropOffsetX = 0;
    cropOffsetY = 0;
    cropRotation = 0;

    const slider = document.getElementById('cropZoomSlider');
    if (slider) {
      slider.min = cropMinScale;
      slider.max = cropMaxScale;
      slider.step = (cropMaxScale - cropMinScale) / 100;
      slider.value = cropScale;
    }

    setCropAspectRatio(3 / 4, 'cropAspectPassport');
    initCropperEvents();
    drawCropCanvas();
  };
  img.src = src;
}

function drawCropCanvas() {
  const canvas = document.getElementById('cropperCanvas');
  if (!canvas || !cropImageObj) return;
  const ctx = canvas.getContext('2d');
  const cw = canvas.width;
  const ch = canvas.height;

  ctx.clearRect(0, 0, cw, ch);

  // Dark background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, cw, ch);

  // Draw transformed image
  ctx.save();
  ctx.translate(cw / 2 + cropOffsetX, ch / 2 + cropOffsetY);
  ctx.rotate((cropRotation * Math.PI) / 180);
  ctx.drawImage(
    cropImageObj,
    (-cropImageObj.width * cropScale) / 2,
    (-cropImageObj.height * cropScale) / 2,
    cropImageObj.width * cropScale,
    cropImageObj.height * cropScale
  );
  ctx.restore();

  // Dark overlay outside crop box
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.fillRect(0, 0, cw, cropBox.y);
  ctx.fillRect(0, cropBox.y + cropBox.height, cw, ch - (cropBox.y + cropBox.height));
  ctx.fillRect(0, cropBox.y, cropBox.x, cropBox.height);
  ctx.fillRect(cropBox.x + cropBox.width, cropBox.y, cw - (cropBox.x + cropBox.width), cropBox.height);

  // Crop Box Border
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.strokeRect(cropBox.x, cropBox.y, cropBox.width, cropBox.height);

  // Grid lines (rule of thirds)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cropBox.x + cropBox.width / 3, cropBox.y);
  ctx.lineTo(cropBox.x + cropBox.width / 3, cropBox.y + cropBox.height);
  ctx.moveTo(cropBox.x + (cropBox.width * 2) / 3, cropBox.y);
  ctx.lineTo(cropBox.x + (cropBox.width * 2) / 3, cropBox.y + cropBox.height);

  ctx.moveTo(cropBox.x, cropBox.y + cropBox.height / 3);
  ctx.lineTo(cropBox.x + cropBox.width, cropBox.y + cropBox.height / 3);
  ctx.moveTo(cropBox.x, cropBox.y + (cropBox.height * 2) / 3);
  ctx.lineTo(cropBox.x + cropBox.width, cropBox.y + (cropBox.height * 2) / 3);
  ctx.stroke();

  // Corner markers
  const cLen = 16;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  // Top-Left
  ctx.moveTo(cropBox.x, cropBox.y + cLen);
  ctx.lineTo(cropBox.x, cropBox.y);
  ctx.lineTo(cropBox.x + cLen, cropBox.y);
  // Top-Right
  ctx.moveTo(cropBox.x + cropBox.width - cLen, cropBox.y);
  ctx.lineTo(cropBox.x + cropBox.width, cropBox.y);
  ctx.lineTo(cropBox.x + cropBox.width, cropBox.y + cLen);
  // Bottom-Left
  ctx.moveTo(cropBox.x, cropBox.y + cropBox.height - cLen);
  ctx.lineTo(cropBox.x, cropBox.y + cropBox.height);
  ctx.lineTo(cropBox.x + cLen, cropBox.y + cropBox.height);
  // Bottom-Right
  ctx.moveTo(cropBox.x + cropBox.width - cLen, cropBox.y + cropBox.height);
  ctx.lineTo(cropBox.x + cropBox.width, cropBox.y + cropBox.height);
  ctx.lineTo(cropBox.x + cropBox.width, cropBox.y + cropBox.height - cLen);
  ctx.stroke();
}

let cropperEventsBound = false;
function initCropperEvents() {
  const canvas = document.getElementById('cropperCanvas');
  if (!canvas || cropperEventsBound) return;
  cropperEventsBound = true;

  const getCanvasScale = () => {
    const rect = canvas.getBoundingClientRect();
    return {
      scaleX: canvas.width / (rect.width || canvas.width),
      scaleY: canvas.height / (rect.height || canvas.height)
    };
  };

  canvas.addEventListener('mousedown', (e) => {
    isCropDragging = true;
    cropDragStartX = e.clientX;
    cropDragStartY = e.clientY;
    canvas.style.cursor = 'grabbing';
  });

  window.addEventListener('mousemove', (e) => {
    if (!isCropDragging || !cropImageObj) return;
    const { scaleX, scaleY } = getCanvasScale();
    const dx = (e.clientX - cropDragStartX) * scaleX;
    const dy = (e.clientY - cropDragStartY) * scaleY;
    cropDragStartX = e.clientX;
    cropDragStartY = e.clientY;
    cropOffsetX += dx;
    cropOffsetY += dy;
    drawCropCanvas();
  });

  window.addEventListener('mouseup', () => {
    if (isCropDragging) {
      isCropDragging = false;
      const c = document.getElementById('cropperCanvas');
      if (c) c.style.cursor = 'grab';
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    adjustCropZoomByFactor(factor);
  }, { passive: false });

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      isCropDragging = true;
      cropDragStartX = e.touches[0].clientX;
      cropDragStartY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      isCropDragging = false;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      cropPinchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      cropPinchStartScale = cropScale;
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && isCropDragging) {
      e.preventDefault();
      const { scaleX, scaleY } = getCanvasScale();
      const dx = (e.touches[0].clientX - cropDragStartX) * scaleX;
      const dy = (e.touches[0].clientY - cropDragStartY) * scaleY;
      cropDragStartX = e.touches[0].clientX;
      cropDragStartY = e.touches[0].clientY;
      cropOffsetX += dx;
      cropOffsetY += dy;
      drawCropCanvas();
    } else if (e.touches.length === 2) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      if (cropPinchStartDist > 0) {
        const factor = dist / cropPinchStartDist;
        const newScale = Math.min(cropMaxScale, Math.max(cropMinScale, cropPinchStartScale * factor));
        cropScale = newScale;
        const slider = document.getElementById('cropZoomSlider');
        if (slider) slider.value = cropScale;
        drawCropCanvas();
      }
    }
  }, { passive: false });

  canvas.addEventListener('touchend', () => {
    isCropDragging = false;
    cropPinchStartDist = 0;
  });
}

function adjustCropZoom(delta) {
  const newScale = Math.min(cropMaxScale, Math.max(cropMinScale, cropScale + delta * (cropMaxScale - cropMinScale)));
  cropScale = newScale;
  const slider = document.getElementById('cropZoomSlider');
  if (slider) slider.value = cropScale;
  drawCropCanvas();
}

function adjustCropZoomByFactor(factor) {
  const newScale = Math.min(cropMaxScale, Math.max(cropMinScale, cropScale * factor));
  cropScale = newScale;
  const slider = document.getElementById('cropZoomSlider');
  if (slider) slider.value = cropScale;
  drawCropCanvas();
}

function onCropZoomSlider(val) {
  cropScale = parseFloat(val);
  drawCropCanvas();
}

function setCropAspectRatio(aspect, activeBtnId) {
  cropAspect = aspect;
  ['cropAspectPassport', 'cropAspectSquare'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) {
      if (id === activeBtnId) {
        btn.classList.remove('btn-secondary');
        btn.classList.add('btn-primary');
      } else {
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-secondary');
      }
    }
  });
  updateCropBoxDimensions();
  drawCropCanvas();
}

function rotateCropImage() {
  cropRotation = (cropRotation + 90) % 360;
  drawCropCanvas();
}

function resetCropTransform() {
  if (!cropImageObj) return;
  const sX = cropBox.width / cropImageObj.width;
  const sY = cropBox.height / cropImageObj.height;
  cropScale = Math.max(sX, sY) * 1.05;
  cropOffsetX = 0;
  cropOffsetY = 0;
  cropRotation = 0;
  const slider = document.getElementById('cropZoomSlider');
  if (slider) slider.value = cropScale;
  drawCropCanvas();
}

function closeCropModal() {
  const modal = document.getElementById('photoCropModal');
  if (modal) modal.style.display = 'none';
  cropImageObj = null;
  currentCropFile = null;
}

async function applyCroppedPhoto() {
  if (!cropImageObj) return;
  const applyBtn = document.getElementById('btnApplyCroppedPhoto');
  if (applyBtn) {
    applyBtn.disabled = true;
    applyBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> सुरक्षित हो रहा है...';
  }

  const canvas = document.getElementById('cropperCanvas');
  const targetW = 450;
  const targetH = Math.round(targetW * (cropBox.height / cropBox.width));
  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetW;
  outCanvas.height = targetH;
  const outCtx = outCanvas.getContext('2d');

  const sRatio = targetW / cropBox.width;
  outCtx.save();
  outCtx.scale(sRatio, sRatio);
  outCtx.translate(-cropBox.x, -cropBox.y);

  outCtx.translate(canvas.width / 2 + cropOffsetX, canvas.height / 2 + cropOffsetY);
  outCtx.rotate((cropRotation * Math.PI) / 180);
  outCtx.drawImage(
    cropImageObj,
    (-cropImageObj.width * cropScale) / 2,
    (-cropImageObj.height * cropScale) / 2,
    cropImageObj.width * cropScale,
    cropImageObj.height * cropScale
  );
  outCtx.restore();

  outCanvas.toBlob(async (blob) => {
    try {
      if (!blob) throw new Error('Canvas to Blob conversion failed');
      const isQuick = currentCropTargetId === 'quick-photo';
      const epicVal = (document.getElementById(isQuick ? 'quick-epic' : 'form-epic')?.value || '').trim().toUpperCase();
      const voterIdVal = document.getElementById(isQuick ? 'quick-id' : 'form-id')?.value || '';
      const formData = new FormData();
      formData.append('fieldType', 'photo');
      formData.append('epic', epicVal);
      formData.append('voterId', voterIdVal);
      formData.append('file', blob, `${epicVal || voterIdVal || 'voter_photo'}.jpg`);

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success && data.url) {
        setVoterPhotoUrl(data.url, currentCropTargetId);
        closeCropModal();
      } else {
        alert('फोटो अपलोड करने में समस्या आई: ' + (data.error || 'Unknown error'));
      }
    } catch (err) {
      alert('क्रॉप फोटो सुरक्षित करने में त्रुटि: ' + err.message);
    } finally {
      if (applyBtn) {
        applyBtn.disabled = false;
        applyBtn.innerHTML = '<i class="fa-solid fa-crop"></i> क्रॉप करके सुरक्षित करें';
      }
    }
  }, 'image/jpeg', 0.95);
}

async function applyOriginalPhotoWithoutCrop() {
  if (currentCropFile) {
    const isQuick = currentCropTargetId === 'quick-photo';
    const epicVal = (document.getElementById(isQuick ? 'quick-epic' : 'form-epic')?.value || '').trim().toUpperCase();
    const voterIdVal = document.getElementById(isQuick ? 'quick-id' : 'form-id')?.value || '';
    const formData = new FormData();
    formData.append('fieldType', 'photo');
    formData.append('epic', epicVal);
    formData.append('voterId', voterIdVal);
    formData.append('file', currentCropFile);
    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success && data.url) {
        setVoterPhotoUrl(data.url, currentCropTargetId);
        closeCropModal();
      } else {
        alert('फ़ाइल अपलोड करने में समस्या आई: ' + (data.error || 'Server error'));
      }
    } catch (e) {
      alert('अपलोड त्रुटि: ' + e.message);
    }
  } else if (cropImageObj && cropImageObj.src) {
    setVoterPhotoUrl(cropImageObj.src, currentCropTargetId);
    closeCropModal();
  }
}

function setVoterPhotoUrl(url, targetHiddenId) {
  const hiddenInput = document.getElementById(targetHiddenId);
  if (hiddenInput) hiddenInput.value = url;

  if (targetHiddenId === 'form-photo') {
    const box = document.getElementById('photo-preview-box');
    const epicVal = (document.getElementById('form-epic')?.value || '').trim().toUpperCase();
    const voterIdVal = document.getElementById('form-id')?.value || '';
    if (box) {
      box.innerHTML = renderOldDocPreviewHTML(url, 'मतदाता फोटो (Photo)', epicVal, voterIdVal, 'photo', 'form-photo');
    }
  } else if (targetHiddenId === 'quick-photo') {
    const box = document.getElementById('quick-photo-preview-box');
    const epicVal = (document.getElementById('quick-epic')?.value || '').trim().toUpperCase();
    const voterIdVal = document.getElementById('quick-id')?.value || '';
    if (box) {
      box.innerHTML = renderOldDocPreviewHTML(url, 'मतदाता फोटो (Photo)', epicVal, voterIdVal, 'photo', 'quick-photo');
    }
    const qHdr = document.getElementById('quick-header-photo');
    if (qHdr) qHdr.src = resolveAssetUrl(url, true);
    
    const toast = document.getElementById('quickStatusToast');
    if (toast) {
      toast.innerHTML = `<span style="color:#16a34a; font-weight:700;"><i class="fa-solid fa-circle-check"></i> मतदाता फोटो सफलतापूर्वक क्रॉप व सुरक्षित हो गई!</span>`;
      toast.style.display = 'block';
      clearTimeout(window._quickToastTimer);
      window._quickToastTimer = setTimeout(() => { toast.style.display = 'none'; }, 3500);
    }
    
    triggerQuickAutoSave();
  }
}

// Upload helper for Documents (saves into document1/, document2/, photo/ named by EPIC ID)
async function uploadFile(fileInputId, hiddenInputId) {
  const input = document.getElementById(fileInputId);
  if (!input || !input.files || input.files.length === 0) return;

  const isQuick = hiddenInputId.startsWith('quick-');
  const epicVal = (document.getElementById(isQuick ? 'quick-epic' : 'form-epic')?.value || '').trim().toUpperCase();
  const voterIdVal = document.getElementById(isQuick ? 'quick-id' : 'form-id')?.value || '';
  const fieldType = hiddenInputId.includes('doc1') ? 'document1' : (hiddenInputId.includes('doc2') ? 'document2' : 'photo');
  const boxMap = {
    'form-doc1': 'doc1-preview-box',
    'form-doc2': 'doc2-preview-box',
    'quick-doc1': 'quick-doc1-preview-box',
    'quick-doc2': 'quick-doc2-preview-box'
  };
  const previewBox = document.getElementById(boxMap[hiddenInputId]);
  if (previewBox) {
    previewBox.innerHTML = `<div class="old-doc-card"><span><i class="fa-solid fa-spinner fa-spin"></i> अपलोड हो रहा है (${fieldType})...</span></div>`;
  }

  const file = input.files[0];
  const formData = new FormData();
  formData.append('fieldType', fieldType);
  formData.append('epic', epicVal);
  formData.append('voterId', voterIdVal);
  formData.append('file', file);

  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (data.success && data.url) {
      const hiddenInput = document.getElementById(hiddenInputId);
      if (hiddenInput) hiddenInput.value = data.url;

      if (hiddenInputId === 'form-photo' || hiddenInputId === 'quick-photo') {
        setVoterPhotoUrl(data.url, hiddenInputId);
      } else {
        const label = fieldType === 'document1' ? 'दस्तावेज़ 1 (Document 1)' : 'दस्तावेज़ 2 (Document 2)';
        if (previewBox) {
          previewBox.innerHTML = renderOldDocPreviewHTML(data.url, label, epicVal, voterIdVal, fieldType, hiddenInputId);
        }
        if (isQuick) triggerQuickAutoSave();
      }
    } else {
      throw new Error(data.error || 'Upload failed');
    }
  } catch (err) {
    if (previewBox) previewBox.innerHTML = `<div class="old-doc-card missing">अपलोड त्रुटि: ${escapeHtml(err.message)}</div>`;
    alert('फ़ाइल अपलोड करने में त्रुटि: ' + err.message);
  }
}

// Delete Voter (also shows & allows downloading old Photo / Doc1 / Doc2 before delete)
async function openDeleteModal(id, name, epic) {
  document.getElementById('deleteVoterId').value = id;
  document.getElementById('deleteVoterInfo').textContent = `नाम: ${name || '-'} | EPIC: ${epic || '-'} (ID: ${id})`;
  const docsBox = document.getElementById('deleteVoterDocsPreview');
  if (docsBox) {
    docsBox.innerHTML = '<div style="font-size:12px; color:#64748b;"><i class="fa-solid fa-spinner fa-spin"></i> पुराने दस्तावेज़ लोड हो रहे हैं...</div>';
  }
  document.getElementById('deleteModal').style.display = 'flex';

  try {
    const res = await fetch(`/api/voters/${encodeURIComponent(id)}`);
    if (res.ok && docsBox) {
      const v = await res.json();
      document.getElementById('deleteVoterInfo').textContent = `क्र.सं. ${v.sno || '-'} | नाम: ${v.nameHindi || v.nameEnglish || name || '-'} | EPIC: ${v.epic || epic || '-'}`;
      docsBox.innerHTML = `
        <div style="font-size:12px; font-weight:700; color:#1e3a8a; margin-bottom:4px;">पुराने फोटो व दस्तावेज़ (हटाने से पहले देखें / डाउनलोड करें):</div>
        ${renderOldDocPreviewHTML(v.photo || '', 'Photo', v.epic, v.id, 'photo', '')}
        ${renderOldDocPreviewHTML(v.doc1 || '', 'Document 1', v.epic, v.id, 'document1', '')}
        ${renderOldDocPreviewHTML(v.doc2 || '', 'Document 2', v.epic, v.id, 'document2', '')}
      `;
    }
  } catch (e) {
    if (docsBox) docsBox.innerHTML = '';
  }
}

function closeDeleteModal() {
  document.getElementById('deleteModal').style.display = 'none';
}

function proceedToDeleteSecondConfirm() {
  const info = document.getElementById('deleteVoterInfo')?.textContent || '';
  document.getElementById('deleteModal').style.display = 'none';
  const step2Info = document.getElementById('deleteConfirm2Info');
  if (step2Info) step2Info.textContent = info;
  const modal2 = document.getElementById('deleteConfirm2Modal');
  if (modal2) modal2.style.display = 'flex';
}

function closeDeleteSecondConfirm() {
  const modal2 = document.getElementById('deleteConfirm2Modal');
  if (modal2) modal2.style.display = 'none';
}

async function confirmDelete() {
  const id = document.getElementById('deleteVoterId').value;
  try {
    const res = await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', targetId: id })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Delete request failed');
    closeDeleteSecondConfirm();
    closeDeleteModal();
    await fetchStats();
    if (document.getElementById('view-approval')?.classList.contains('active')) {
      initApprovalPage();
    }
    alert('✅ हटाने (Delete) का अनुरोध 2nd Confirmation के बाद Approval Tab में भेज दिया गया है! Approve करते ही डेटाबेस से हटेगा।');
  } catch (err) {
    alert('हटाने में त्रुटि: ' + err.message);
  }
}

// Lightbox
function showLightbox(src) {
  if (!src) return;
  document.getElementById('lightboxImg').src = src;
  document.getElementById('imageLightbox').style.display = 'flex';
}

function closeLightbox() {
  document.getElementById('imageLightbox').style.display = 'none';
}

// Tabs
function switchTab(tab) {
  if (tab === 'voters') {
    document.getElementById('tab-voters').classList.add('active');
    document.getElementById('tab-stats').classList.remove('active');
    document.getElementById('statsGrid').style.display = 'grid';
  } else if (tab === 'stats') {
    document.getElementById('tab-stats').classList.add('active');
    document.getElementById('tab-voters').classList.remove('active');
    document.getElementById('statsGrid').style.display = 'grid';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// ============================================================
// PHOTO 5X ZOOM MAGNIFIER
// ============================================================
let currentPhotoZoomMode = 'standard';

function showPhoto5x(src, name, epic, sno, house, age, gender) {
  if (!src) return;
  const modal = document.getElementById('photoZoomModal');
  const img = document.getElementById('zoomModalImg');
  const nameEl = document.getElementById('zoomVoterName');
  const metaEl = document.getElementById('zoomMetaInfo');
  const wrapper = document.getElementById('photo5xWrapper');

  img.src = src;
  nameEl.textContent = name ? `${name} (क्र. सं. ${sno || '-'})` : `मतदाता फोटो`;

  metaEl.innerHTML = `
    <div><strong>EPIC नं.:</strong> <span style="font-family:monospace; color:#0284c7; font-weight:700;">${epic || '-'}</span></div>
    <div><strong>क्र. सं. (S.No.):</strong> <span style="font-weight:700; color:#1e3a8a;">${sno || '-'}</span></div>
    <div><strong>मकान नं.:</strong> ${house || '-'}</div>
    <div><strong>आयु / लिंग:</strong> ${age ? age + ' वर्ष' : '-'} / ${gender || '-'}</div>
    <div><strong>मूल HD आकार:</strong> <span id="zoomScaleText" style="font-weight:700; color:#16a34a;">मूल स्पष्ट आकार (620px × 550px)</span></div>
    <div><strong>सूची थंबनेल:</strong> कॉम्पैक्ट (~24px × 28px)</div>
  `;

  currentPhotoZoomMode = 'standard';
  wrapper.className = 'photo-5x-wrapper';
  modal.style.display = 'flex';
}

function closePhotoZoom(e) {
  if (e && e.target && e.target !== document.getElementById('photoZoomModal') && !e.target.classList.contains('close-btn')) {
    return;
  }
  document.getElementById('photoZoomModal').style.display = 'none';
}

function toggleZoomMode() {
  const wrapper = document.getElementById('photo5xWrapper');
  const scaleText = document.getElementById('zoomScaleText');
  if (currentPhotoZoomMode === 'standard') {
    wrapper.classList.add('full-zoom');
    currentPhotoZoomMode = 'landscape';
    if (scaleText) scaleText.textContent = 'Landscape दृश्य (640px × 520px)';
  } else {
    wrapper.classList.remove('full-zoom');
    currentPhotoZoomMode = 'standard';
    if (scaleText) scaleText.textContent = 'Portrait मूल आकार (520px × 640px)';
  }
}


// ============================================================
// MULTI-TAB CONTROLLER (All, HousePrint, Sprint, QuickUpdate, Reports Hub)
// ============================================================

const TABS = ['all', 'voterlist', 'housewise', 'houseprint', 'sprint', 'verification', 'pwd', 'age', 'unallotted', 'approval', 'quickupdate', 'stats'];
const REPORT_SUBTABS = ['reports', 'age', 'pwd', 'voterlist', 'housewise', 'stats', 'verification'];
let lastReportSubTab = 'age';

function switchMainTab(tab) {
  if (tab === 'reports') {
    tab = lastReportSubTab || 'age';
  }
  const isReportTab = REPORT_SUBTABS.includes(tab);
  if (isReportTab && tab !== 'reports') {
    lastReportSubTab = tab;
  }

  TABS.forEach(t => {
    const navEl = document.getElementById(`nav-${t}`);
    const viewEl = document.getElementById(`view-${t}`);
    if (navEl) {
      if (t === tab) navEl.classList.add('active');
      else navEl.classList.remove('active');
    }
    if (viewEl) {
      if (t === tab) {
        viewEl.style.display = 'block';
        viewEl.classList.add('active');
      } else {
        viewEl.style.display = 'none';
        viewEl.classList.remove('active');
      }
    }
  });

  // Highlight Reports top tab & toggle Reports Hub sub-bar
  const navReports = document.getElementById('nav-reports');
  if (navReports) {
    if (isReportTab) navReports.classList.add('active');
    else navReports.classList.remove('active');
  }
  const reportsHubBar = document.getElementById('reportsHubBar');
  if (reportsHubBar) {
    reportsHubBar.style.display = isReportTab ? 'block' : 'none';
  }
  ['age', 'pwd', 'voterlist', 'housewise', 'stats', 'verification', 'unallotted'].forEach(st => {
    const subBtn = document.getElementById(`subnav-${st}`);
    if (subBtn) {
      if (st === tab) subBtn.classList.add('active');
      else subBtn.classList.remove('active');
    }
  });

  const statsGrid = document.getElementById('statsGrid');
  if (statsGrid) {
    if (tab === 'all' || tab === 'stats') statsGrid.style.display = 'grid';
    else statsGrid.style.display = 'none';
  }

  if (tab === 'voterlist') {
    initVoterListPage();
  } else if (tab === 'housewise') {
    initHouseWisePage();
  } else if (tab === 'houseprint') {
    initHousePrintPage();
  } else if (tab === 'sprint') {
    initSprintPage();
  } else if (tab === 'verification') {
    initVerificationPage();
  } else if (tab === 'pwd') {
    fetchPwDVoters();
  } else if (tab === 'age') {
    initAgeFilter();
  } else if (tab === 'unallotted') {
    initUnallottedPage();
  } else if (tab === 'approval') {
    initApprovalPage();
  } else if (tab === 'quickupdate') {
    setTimeout(() => {
      const qIn = document.getElementById('quickSearchInput');
      if (qIn) qIn.focus();
    }, 100);
  } else if (tab === 'all') {
    fetchVoters();
  }
}

// ============================================================
// TOP ACTION LOOKUP MODAL (Update / Delete / EPIC Print)
// ============================================================
let currentTopActionMode = 'edit'; // 'edit' | 'delete' | 'slip'

function openTopActionModal(mode) {
  currentTopActionMode = mode;
  const modal = document.getElementById('topActionLookupModal');
  const hdr = document.getElementById('topActionModalHeader');
  const title = document.getElementById('topActionModalTitle');
  const batchWrap = document.getElementById('topActionBatchWrap');
  const input = document.getElementById('topActionSearchInput');
  if (!modal) return;

  if (mode === 'edit') {
    if (hdr) hdr.style.background = 'linear-gradient(135deg, #1d4ed8, #0284c7)';
    if (title) title.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> मतदाता अपडेट करें (Update Voter)';
    if (batchWrap) batchWrap.style.display = 'none';
  } else if (mode === 'delete') {
    if (hdr) hdr.style.background = 'linear-gradient(135deg, #991b1b, #dc2626)';
    if (title) title.innerHTML = '<i class="fa-solid fa-trash-can"></i> मतदाता हटाएं (Delete Voter)';
    if (batchWrap) batchWrap.style.display = 'none';
  } else if (mode === 'slip') {
    if (hdr) hdr.style.background = 'linear-gradient(135deg, #b45309, #d97706)';
    if (title) title.innerHTML = '<i class="fa-solid fa-id-card"></i> EPIC / मतदाता पर्ची प्रिंट करें (EPIC Print)';
    if (batchWrap) batchWrap.style.display = 'flex';
  }

  modal.style.display = 'flex';
  if (input) {
    const prefill = currentQuickVoter ? String(currentQuickVoter.sno || '') : '';
    input.value = prefill;
    handleTopActionSearch(prefill);
    setTimeout(() => input.focus(), 60);
  }
}

function closeTopActionModal() {
  const modal = document.getElementById('topActionLookupModal');
  if (modal) modal.style.display = 'none';
}

async function handleTopActionSearch(val) {
  const resBox = document.getElementById('topActionResults');
  if (!resBox) return;
  const voters = await loadAllVotersForList();
  const q = (val || '').trim();
  let list = [];

  if (!q) {
    list = voters.slice(0, 8);
  } else {
    const qLow = q.toLowerCase();
    const qClean = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^\d{1,4}$/.test(q)) {
      const sNum = parseInt(q, 10);
      const exactSno = voters.find(v => v.sno === sNum);
      if (exactSno) list.push(exactSno);
    }
    voters.forEach(v => {
      if (list.includes(v)) return;
      const ep = (v.epic || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const nh = (v.nameHindi || '').toLowerCase();
      const ne = (v.nameEnglish || '').toLowerCase();
      if ((qClean && ep.includes(qClean)) || nh.includes(qLow) || ne.includes(qLow) || String(v.sno).includes(q)) {
        list.push(v);
      }
    });
    list = list.slice(0, 12);
  }

  if (list.length === 0) {
    resBox.innerHTML = '<div style="color:#dc2626; text-align:center; padding:14px; font-weight:600;">कोई मतदाता नहीं मिला।</div>';
    return;
  }

  const btnMeta = currentTopActionMode === 'edit'
    ? { cls: 'btn-primary', icon: 'fa-pen-to-square', text: 'Update' }
    : currentTopActionMode === 'delete'
      ? { cls: 'btn-danger', icon: 'fa-trash-can', text: 'Delete' }
      : { cls: 'btn-warning', icon: 'fa-print', text: 'EPIC Print' };

  resBox.innerHTML = list.map(v => {
    const safeId = (v.id || v.sno).toString().replace(/'/g, "\\'");
    const actionBtns = currentTopActionMode === 'slip'
      ? `
        <div style="display:flex; gap:6px; flex-shrink:0;">
          <button type="button" class="btn btn-sm btn-secondary" onclick="executeTopActionOnVoter('${safeId}', false)" style="white-space:nowrap; font-weight:700;" title="EPIC कार्ड देखें">
            <i class="fa-solid fa-eye"></i> देखें
          </button>
          <button type="button" class="btn btn-sm btn-warning" onclick="executeTopActionOnVoter('${safeId}', true)" style="white-space:nowrap; font-weight:700;" title="सीधे EPIC कार्ड प्रिंट करें">
            <i class="fa-solid fa-print"></i> EPIC Print
          </button>
        </div>
      `
      : `
        <button type="button" class="btn btn-sm ${btnMeta.cls}" onclick="executeTopActionOnVoter('${safeId}', false)" style="white-space:nowrap; font-weight:700;">
          <i class="fa-solid ${btnMeta.icon}"></i> ${btnMeta.text}
        </button>
      `;
    return `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid #e2e8f0; border-radius:6px; background:#f8fafc;">
      <div style="min-width:0;">
        <div style="font-weight:800; color:#0f172a; font-size:14px;">
          <span style="background:#1e3a8a; color:white; padding:1px 7px; border-radius:4px; font-size:12px; margin-right:6px;">क्र. ${v.sno}</span>
          ${v.nameHindi || '-'} <span style="font-weight:500; color:#475569; font-size:12px;">(${v.nameEnglish || '-'})</span>
        </div>
        <div style="font-size:12px; color:#64748b; margin-top:3px;">
          EPIC: <b style="color:#1e3a8a;">${v.epic || '-'}</b> | मकान: ${v.houseNo || '-'} | पिता/पति: ${v.fatherHindi || v.husbandHindi || '-'}
        </div>
      </div>
      ${actionBtns}
    </div>
  `;
  }).join('');
}

async function executeTopActionOnVoter(idOrSno, autoPrint = false) {
  closeTopActionModal();
  if (currentTopActionMode === 'edit') {
    openEditModal(idOrSno);
  } else if (currentTopActionMode === 'slip') {
    openVoterSlip(idOrSno, 'epic', autoPrint);
  } else if (currentTopActionMode === 'delete') {
    const voters = await loadAllVotersForList();
    const v = voters.find(x => String(x.id) === String(idOrSno) || String(x.sno) === String(idOrSno));
    if (v) openDeleteModal(v.id || v.sno, v.nameHindi || v.nameEnglish, v.epic);
  }
}

// ============================================================
// TAB 2: OFFICIAL VOTER LIST 24 VOTERS PER A4 PAGE PRINT
// ============================================================
let allVotersListCache = null;
let currentVoterListFiltered = [];

async function loadAllVotersForList() {
  if (!allVotersListCache) {
    try {
      const res = await fetch('/api/voters/all?sortField=sno&sortOrder=asc');
      const data = await res.json();
      allVotersListCache = data.voters || [];
      currentVoterListFiltered = [...allVotersListCache];
    } catch (e) {
      console.error('Error loading all voters for list:', e);
      return [];
    }
  }
  return currentVoterListFiltered;
}

async function initVoterListPage() {
  const voters = await loadAllVotersForList();
  const select = document.getElementById('voterListPageSelect');
  if (select && select.options.length <= 1) {
    const totalPages = Math.ceil(voters.length / 24) || 1;
    let opts = '<option value="all">सभी 40 पृष्ठ (All 40 Pages - पूरा सेट)</option>';
    for (let p = 1; p <= totalPages; p++) {
      const startSno = (p - 1) * 24 + 1;
      const endSno = Math.min(p * 24, voters.length);
      opts += `<option value="${p}" ${p === 1 ? 'selected' : ''}>पृष्ठ ${p} (क्र.सं. ${startSno} से ${endSno})</option>`;
    }
    select.innerHTML = opts;
  }
  renderVoterListPage(select ? select.value : 1);
}

function filterVoterListBySection(sec) {
  if (!allVotersListCache) return;
  if (sec === 'all') {
    currentVoterListFiltered = [...allVotersListCache];
  } else {
    currentVoterListFiltered = allVotersListCache.filter(v => String(v.anubhag) === String(sec) || (v.anubhagNameAddress && v.anubhagNameAddress.startsWith(sec + '-')));
  }
  const select = document.getElementById('voterListPageSelect');
  const totalPages = Math.ceil(currentVoterListFiltered.length / 24) || 1;
  let opts = '<option value="all">सभी पृष्ठ (All Pages)</option>';
  for (let p = 1; p <= totalPages; p++) {
    const startSno = (p - 1) * 24 + 1;
    const endSno = Math.min(p * 24, currentVoterListFiltered.length);
    opts += `<option value="${p}" ${p === 1 ? 'selected' : ''}>पृष्ठ ${p} (क्र.सं. ${startSno} से ${endSno})</option>`;
  }
  select.innerHTML = opts;
  renderVoterListPage(1);
}

function renderVoterListPage(pageVal) {
  const container = document.getElementById('voterList24Container');
  if (!container || !currentVoterListFiltered) return;

  const voters = currentVoterListFiltered;
  const totalPages = Math.ceil(voters.length / 24) || 1;

  let pagesToRender = [];
  if (pageVal === 'all') {
    for (let p = 1; p <= totalPages; p++) pagesToRender.push(p);
  } else {
    pagesToRender.push(parseInt(pageVal) || 1);
  }

  container.innerHTML = pagesToRender.map(pageNum => {
    const startIdx = (pageNum - 1) * 24;
    const pageVoters = voters.slice(startIdx, startIdx + 24);
    return generateA4PageHTML(pageVoters, pageNum, totalPages);
  }).join('');
}

function generateA4PageHTML(pageVoters, pageNum, totalPages) {
  const cardsHtml = pageVoters.map(v => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const photoSrc = getVoterPhotoUrl(v);
    const effAge = getEffectiveAge(v);
    const voterNameBoth = getPrintVoterName(v);
    const relText = escapeHtml(getPrintRelationEnglish(v));
    const genderEn = escapeHtml(getPrintGenderEnglish(v));
    const mobText = v.mobile1 ? v.mobile1 : (v.mobile2 ? v.mobile2 : '-');
    const aadText = v.aadharNo ? v.aadharNo : '-';

    return `
      <div class="voter-box-24 ${isDead ? 'vbox-dead' : ''}">
        ${isDead ? '<div class="vbox-dead-stamp">❌ DEAD</div>' : ''}
        <div class="vbox-head">
          <span class="vbox-sno">S.No: <b>${v.sno}</b></span>
          <span class="vbox-epic">${v.epic || '-'}${isDead ? ' <b style="color:#dc2626;">[DEAD]</b>' : ''}</span>
        </div>
        <div class="vbox-body">
          <div class="vbox-details">
            <div class="vbox-row">Name: <b>${escapeHtml(voterNameBoth)}</b></div>
            <div class="vbox-row">Father/Husband: <b>${relText}</b></div>
            <div class="vbox-row">House No: <b>${v.houseNo || '-'}</b></div>
            <div class="vbox-row">DOB: <b>${v.dob || '-'}</b> &nbsp;|&nbsp; Gender: <b>${genderEn}</b></div>
            <div class="vbox-row">Mob: <b style="font-family:monospace;">${mobText}</b></div>
            <div class="vbox-row">Aadhar: <b style="font-family:monospace;">${aadText}</b></div>
          </div>
          <div class="vbox-photo-wrap">
            <img src="${photoSrc}" alt="Photo" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'40\\' height=\\'50\\'><rect width=\\'40\\' height=\\'50\\' fill=\\'%23f1f5f9\\'/><text x=\\'50%\\' y=\\'50%\\' dominant-baseline=\\'middle\\' text-anchor=\\'middle\\' fill=\\'%2394a3b8\\' font-size=\\'9\\'>फोटो</text></svg>'">
          </div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="a4-voterlist-page">
      <div class="a4-voterlist-header">
        <div class="a4-voterlist-header-row1">
          <span>विधान सभा क्षेत्र : 23 - रतनगढ़ (सामान्य)</span>
          <span>भाग संख्या : 30 (राजलदेसर)</span>
          <span>संसदीय क्षेत्र : 3 - चूरू (सामान्य)</span>
        </div>
        <div class="a4-voterlist-header-row2">
          <span><b>मतदान केंद्र :</b> यूनियन क्लब राजकीय बालिका उच्च माध्यमिक विद्यालय, बायां भाग, राजलदेसर</span>
          <span><b>पृष्ठ संख्या :</b> ${pageNum} / ${totalPages}</span>
        </div>
      </div>

      <div class="a4-voterlist-grid">
        ${cardsHtml}
      </div>

      <div class="a4-voterlist-footer">
        <span>कुल मतदाता : ${pageVoters.length} (इस पृष्ठ पर)</span>
        <span>निर्वाचन नामावली 2027 S20 राजस्थान &bull; भाग संख्या 30</span>
        <span>पृष्ठ ${pageNum} / ${totalPages}</span>
      </div>
    </div>
  `;
}

function jumpToSno() {
  const val = parseInt(document.getElementById('jumpToSnoInput').value);
  if (!val || !allVotersListCache) return;
  const targetPage = Math.ceil(val / 24);
  const select = document.getElementById('voterListPageSelect');
  if (select) {
    select.value = targetPage;
    renderVoterListPage(targetPage);
  }
}

async function printOfficialVoterList24() {
  const printArea = document.getElementById('voterListPrintArea');
  if (!printArea) return;

  const voters = await loadAllVotersForList();
  const select = document.getElementById('voterListPageSelect');
  const pageVal = select ? select.value : 'all';
  const totalPages = Math.ceil(voters.length / 24) || 1;

  let pagesToRender = [];
  if (pageVal === 'all') {
    for (let p = 1; p <= totalPages; p++) pagesToRender.push(p);
  } else {
    pagesToRender.push(parseInt(pageVal) || 1);
  }

  printArea.innerHTML = pagesToRender.map(p => {
    const s = (p - 1) * 24;
    return generateA4PageHTML(voters.slice(s, s + 24), p, totalPages);
  }).join('');

  document.body.classList.add('printing-voterlist-24');
  window.print();
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-voterlist-24');
    printArea.innerHTML = '';
  }, { once: true });
}

// ============================================================
// TAB 3: PwD LIST (दिव्यांग मतदाता सूची)
// ============================================================
let pwdVotersCache = [];

async function fetchPwDVoters() {
  const tbody = document.getElementById('pwdTableBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="14" style="text-align:center; padding:30px;"><i class="fa-solid fa-spinner fa-spin"></i> दिव्यांग मतदाता लोड हो रहे हैं...</td></tr>';
  try {
    const res = await fetch('/api/voters/all?disability=Yes');
    const data = await res.json();
    pwdVotersCache = data.voters || [];
    document.getElementById('pwdTotalCount').textContent = pwdVotersCache.length;

    if (pwdVotersCache.length === 0) {
      tbody.innerHTML = '<tr><td colspan="14" style="text-align:center; padding:30px;">कोई दिव्यांग मतदाता नहीं मिला।</td></tr>';
      return;
    }

    tbody.innerHTML = pwdVotersCache.map(v => {
      const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
      const statusBadge = isDead 
        ? '<span class="badge badge-dead"><i class="fa-solid fa-xmark"></i> मृत</span>' 
        : '<span class="badge badge-alive"><i class="fa-solid fa-check"></i> जीवित</span>';
      const photoSrc = getVoterPhotoUrl(v);
    const effAge = getEffectiveAge(v);
      const relName = v.husbandHindi ? `पति: ${v.husbandHindi}` : (v.fatherHindi ? `पिता: ${v.fatherHindi}` : '-');
      return `
        <tr class="${isDead ? 'voter-dead' : ''}">
          <td style="font-weight:900; color:#dc2626; text-align:center;">${v.sno}</td>
          <td style="font-weight:900; color:#dc2626; text-align:center;">${v.houseNo || '-'}</td>
          <td style="text-align:center;">${statusBadge}</td>
          <td><span class="epic-badge" onclick="openVoterSlip('${v.id}', 'slip')" title="EPIC Details Card देखने व प्रिंट करने के लिए क्लिक करें">${v.epic || '-'}</span></td>
          <td style="text-align:center;"><img src="${photoSrc}" class="voter-thumbnail" alt="Voter" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;"></td>
          <td style="font-weight:700;">${v.nameHindi || '-'}</td>
          <td>${relName}</td>
          <td>${v.motherHindi || '-'}</td>
          <td style="font-weight:700;">${v.age || '-'}</td>
          <td>${v.gender === 'महिला' ? '<span class="badge badge-female">महिला</span>' : '<span class="badge badge-male">पुरुष</span>'}</td>
          <td style="font-family:monospace; font-weight:700; color:#1e3a8a;">${v.mobile1 || v.mobile2 || '-'}</td>
          <td style="font-family:monospace;">${v.aadharNo || '-'}</td>
          <td><span class="badge" style="background:#16a34a; color:white;">${v.disabilityType || 'दिव्यांग'}</span></td>
          <td style="font-weight:700;">${v.disabilityPercent || '-'}</td>
          <td class="no-print">
            <div class="action-btns">
              <button class="btn btn-secondary btn-sm" onclick="openVoterSlip('${v.id}')" title="पर्ची देखें"><i class="fa-solid fa-id-card"></i></button>
              <button class="btn btn-primary btn-sm" onclick="openEditModal('${v.id}')" title="संशोधित करें"><i class="fa-solid fa-pen"></i> Update</button>
              <button class="btn btn-danger btn-sm" onclick="openDeleteModal('${v.id}', '${(v.nameHindi || '').replace(/'/g, "\\'")}', '${v.epic || ''}')" title="हटाएं"><i class="fa-solid fa-trash-can"></i> Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (e) {
    console.error('Error fetching PwD voters:', e);
    tbody.innerHTML = '<tr><td colspan="15" style="text-align:center; color:#dc2626;">त्रुटि: डेटा लोड नहीं हो सका।</td></tr>';
  }
}

function printPwDList() {
  const printArea = document.getElementById('pwdPrintArea');
  if (!printArea || pwdVotersCache.length === 0) return;

  const rows = pwdVotersCache.map(v => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const genderShort = getPrintGenderShortEn(v);
    return `
      <tr style="${isDead ? 'text-decoration:line-through; color:#991b1b; background:#fef2f2;' : ''}">
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; font-weight:bold; white-space:nowrap; font-size:8pt;">${v.sno}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-family:monospace; text-align:center; white-space:nowrap; font-size:8pt;">${v.epic || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:8pt;">${escapeHtml(getPrintVoterName(v))}</td>
        <td style="border:1px solid #000; padding:2px 3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:8pt;">${escapeHtml(getPrintRelationEnglish(v))}</td>
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; white-space:nowrap; font-size:8pt;">${v.houseNo || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; white-space:nowrap; font-size:8pt;">${v.dob || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; white-space:nowrap; font-size:8pt;">${genderShort}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-family:monospace; text-align:center; white-space:nowrap; font-size:8pt;">${v.mobile1 || v.mobile2 || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-family:monospace; text-align:center; white-space:nowrap; font-size:8pt;">${v.aadharNo || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:8pt;">${v.disabilityType || 'PwD'} (${v.disabilityPercent || '-'})</td>
      </tr>
    `;
  }).join('');

  printArea.innerHTML = `
    <div style="padding:10px 15px; font-family:Arial, sans-serif;">
      <h2 style="text-align:center; margin-bottom:4px; font-size:16px;">Persons with Disabilities (PwD) Voter List</h2>
      <p style="text-align:center; font-size:11px; margin-bottom:8px;">AC: 23-Ratangarh | Part No: 30-Rajaldesar | Total PwD Voters: ${pwdVotersCache.length}</p>
      <table style="width:100%; border-collapse:collapse; font-size:8pt; table-layout:auto;">
        <thead>
          <tr style="background:#f1f5f9; font-size:8pt;">
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">S.No.</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">EPIC ID</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:left; width:auto; white-space:nowrap;">Voter Name (HI / EN)</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:left; width:auto; white-space:nowrap;">Father / Husband</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">House No</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">DOB</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">Gender</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">Mobile</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">Aadhar No</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:left; width:1%; white-space:nowrap;">Disability</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  const styleEl = setA4PrintOrientation('portrait', '6mm 8mm');
  document.body.classList.add('printing-pwd-list');
  window.print();
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-pwd-list');
    printArea.innerHTML = '';
    if (styleEl) styleEl.innerHTML = '';
  }, { once: true });
}

// ============================================================
// TAB 4: AGE FILTER & PRINT
// ============================================================
let currentAgeVoters = [];

function initAgeFilter() {
  applyCustomAgeFilter();
}

function setAgePreset(minAge, maxAge, gender) {
  document.getElementById('ageFilterMin').value = minAge;
  document.getElementById('ageFilterMax').value = maxAge;
  document.getElementById('ageFilterGender').value = gender;
  applyCustomAgeFilter();
}

function resetAgeFilter() {
  document.getElementById('ageFilterMin').value = 60;
  document.getElementById('ageFilterMax').value = 120;
  document.getElementById('ageFilterGender').value = 'all';
  applyCustomAgeFilter();
}

async function applyCustomAgeFilter() {
  const minAge = document.getElementById('ageFilterMin').value;
  const maxAge = document.getElementById('ageFilterMax').value;
  const gender = document.getElementById('ageFilterGender').value;
  const tbody = document.getElementById('ageTableBody');

  if (tbody) tbody.innerHTML = '<tr><td colspan="13" style="text-align:center; padding:30px;"><i class="fa-solid fa-spinner fa-spin"></i> डेटा लोड हो रहा है...</td></tr>';

  try {
    const params = new URLSearchParams({
      minAge: minAge || 0,
      maxAge: maxAge || 150,
      gender: gender || 'all',
      sortField: 'age',
      sortOrder: 'desc'
    });
    const res = await fetch(`/api/voters/all?${params.toString()}`);
    const data = await res.json();
    currentAgeVoters = data.voters || [];

    document.getElementById('ageFilterResultCount').textContent = currentAgeVoters.length;

    if (currentAgeVoters.length === 0) {
      tbody.innerHTML = '<tr><td colspan="13" style="text-align:center; padding:30px;">इस आयु सीमा में कोई मतदाता नहीं मिला।</td></tr>';
      return;
    }

    tbody.innerHTML = currentAgeVoters.map(v => {
      const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
      const statusBadge = isDead 
        ? '<span class="badge badge-dead"><i class="fa-solid fa-xmark"></i> मृत</span>' 
        : '<span class="badge badge-alive"><i class="fa-solid fa-check"></i> जीवित</span>';
      const photoSrc = getVoterPhotoUrl(v);
    const effAge = getEffectiveAge(v);
      const relName = v.husbandHindi ? `पति: ${v.husbandHindi}` : (v.fatherHindi ? `पिता: ${v.fatherHindi}` : '-');
      return `
        <tr class="${isDead ? 'voter-dead' : ''}">
          <td style="font-weight:900; color:#dc2626; text-align:center;">${v.sno}</td>
          <td style="font-weight:900; color:#dc2626; text-align:center;">${v.houseNo || '-'}</td>
          <td style="text-align:center;">${statusBadge}</td>
          <td><span class="epic-badge" onclick="openVoterSlip('${v.id}', 'slip')" title="EPIC Details Card देखने व प्रिंट करने के लिए क्लिक करें">${v.epic || '-'}</span></td>
          <td style="text-align:center;"><img src="${photoSrc}" class="voter-thumbnail" alt="Voter" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;"></td>
          <td style="font-weight:700;">${v.nameHindi || '-'}</td>
          <td>${relName}</td>
          <td>${v.motherHindi || '-'}</td>
          <td style="font-weight:800; color:#b45309; font-size:15px; text-align:center;">${v.age || '-'}</td>
          <td>${v.gender === 'महिला' ? '<span class="badge badge-female">महिला</span>' : '<span class="badge badge-male">पुरुष</span>'}</td>
          <td style="font-family:monospace; font-weight:700; color:#1e3a8a;">${v.mobile1 || v.mobile2 || '-'}</td>
          <td style="font-family:monospace;">${v.aadharNo || '-'}</td>
          <td>अनुभाग ${v.anubhag || '-'}</td>
          <td class="no-print">
            <div class="action-btns">
              <button class="btn btn-secondary btn-sm" onclick="openVoterSlip('${v.id}')" title="पर्ची देखें"><i class="fa-solid fa-id-card"></i></button>
              <button class="btn btn-primary btn-sm" onclick="openEditModal('${v.id}')" title="संशोधित करें"><i class="fa-solid fa-pen"></i> Update</button>
              <button class="btn btn-danger btn-sm" onclick="openDeleteModal('${v.id}', '${(v.nameHindi || '').replace(/'/g, "\\'")}', '${v.epic || ''}')" title="हटाएं"><i class="fa-solid fa-trash-can"></i> Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (e) {
    console.error('Error in applyCustomAgeFilter:', e);
    tbody.innerHTML = '<tr><td colspan="13" style="text-align:center; color:#dc2626;">डेटा लोड करने में त्रुटि।</td></tr>';
  }
}

function printAgeList() {
  const printArea = document.getElementById('agePrintArea');
  if (!printArea || currentAgeVoters.length === 0) return;

  const minAge = document.getElementById('ageFilterMin').value;
  const maxAge = document.getElementById('ageFilterMax').value;
  const gender = document.getElementById('ageFilterGender').value;

  const rows = currentAgeVoters.map(v => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const genderShort = getPrintGenderShortEn(v);
    return `
      <tr style="${isDead ? 'text-decoration:line-through; color:#991b1b; background:#fef2f2;' : ''}">
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; font-weight:bold; white-space:nowrap; font-size:8pt;">${v.sno}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-family:monospace; text-align:center; white-space:nowrap; font-size:8pt;">${v.epic || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:8pt;">${escapeHtml(getPrintVoterName(v))}</td>
        <td style="border:1px solid #000; padding:2px 3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:8pt;">${escapeHtml(getPrintRelationEnglish(v))}</td>
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; white-space:nowrap; font-size:8pt;">${v.houseNo || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; font-weight:bold; white-space:nowrap; font-size:8pt;">${v.dob || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; text-align:center; white-space:nowrap; font-size:8pt;">${genderShort}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-family:monospace; text-align:center; white-space:nowrap; font-size:8pt;">${v.mobile1 || v.mobile2 || '-'}</td>
        <td style="border:1px solid #000; padding:2px 3px; font-family:monospace; text-align:center; white-space:nowrap; font-size:8pt;">${v.aadharNo || '-'}</td>
      </tr>
    `;
  }).join('');

  printArea.innerHTML = `
    <div style="padding:10px 15px; font-family:Arial, sans-serif;">
      <h2 style="text-align:center; margin-bottom:4px; font-size:16px;">Age Filtered Voter List</h2>
      <p style="text-align:center; font-size:11px; margin-bottom:8px;">
        Age Range: ${minAge} - ${maxAge} Years &bull; Gender: ${gender} &bull; Total Voters: ${currentAgeVoters.length} &bull; Part No: 30
      </p>
      <table style="width:100%; border-collapse:collapse; font-size:8pt; table-layout:auto;">
        <thead>
          <tr style="background:#f1f5f9; font-size:8pt;">
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">S.No.</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">EPIC ID</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:left; width:auto; white-space:nowrap;">Voter Name (HI / EN)</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:left; width:auto; white-space:nowrap;">Father / Husband</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">House No</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">DOB</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">Gender</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">Mobile</th>
            <th style="border:1px solid #000; padding:2px 3px; text-align:center; width:1%; white-space:nowrap;">Aadhar No</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  const styleEl = setA4PrintOrientation('portrait', '6mm 8mm');
  document.body.classList.add('printing-age-list');
  window.print();
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-age-list');
    printArea.innerHTML = '';
    if (styleEl) styleEl.innerHTML = '';
  }, { once: true });
}

// ============================================================
// TAB: UNALLOTTED S.NO. / EPIC ID / NON-DIGIT HOUSE NO. REPORT & INLINE UPDATE
// ============================================================
let unallottedFilterMode = 'all'; // 'all' | 'nosno' | 'noepic' | 'badhouse' | 'both'
let unallottedAllVoters = [];
let unallottedCurrentList = [];

function hasVoterSno(v) {
  return v && v.sno !== undefined && v.sno !== null && String(v.sno).trim() !== '';
}

function hasVoterEpic(v) {
  return v && v.epic !== undefined && v.epic !== null && String(v.epic).trim() !== '';
}

async function initUnallottedPage() {
  const tbody = document.getElementById('unallottedTableBody');
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding:30px;"><i class="fa-solid fa-spinner fa-spin"></i> डेटा लोड हो रहा है...</td></tr>';
  }
  try {
    const res = await fetch('/api/voters/all?sortField=sno&sortOrder=asc');
    const data = await res.json();
    unallottedAllVoters = data.voters || [];
    allVotersListCache = [...unallottedAllVoters];
    renderUnallottedTable();
  } catch (e) {
    console.error('Error loading unallotted voters:', e);
    if (tbody) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#dc2626;">डेटा लोड करने में त्रुटि।</td></tr>';
  }
}

function setUnallottedFilter(mode) {
  unallottedFilterMode = mode;
  ['all', 'nosno', 'noepic', 'badhouse', 'both'].forEach(m => {
    const btn = document.getElementById(`unallotted-btn-${m}`);
    if (btn) {
      btn.className = `btn btn-sm unallotted-filter-btn ${m === mode ? 'btn-warning active' : 'btn-secondary'}`;
    }
  });
  renderUnallottedTable();
}

function renderUnallottedTable() {
  const tbody = document.getElementById('unallottedTableBody');
  if (!tbody) return;

  const missingAny = unallottedAllVoters.filter(v => !hasVoterSno(v) || !hasVoterEpic(v) || !hasDigitHouseStart(v.houseNo));
  const missingSno = unallottedAllVoters.filter(v => !hasVoterSno(v));
  const missingEpic = unallottedAllVoters.filter(v => !hasVoterEpic(v));
  const badHouse = unallottedAllVoters.filter(v => !hasDigitHouseStart(v.houseNo));
  const missingBoth = unallottedAllVoters.filter(v => !hasVoterSno(v) && !hasVoterEpic(v));

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTxt('unallotted-cnt-all', missingAny.length);
  setTxt('unallotted-cnt-nosno', missingSno.length);
  setTxt('unallotted-cnt-noepic', missingEpic.length);
  setTxt('unallotted-cnt-badhouse', badHouse.length);
  setTxt('unallotted-cnt-both', missingBoth.length);

  const maxSno = unallottedAllVoters.reduce((m, v) => Math.max(m, parseInt(v.sno, 10) || 0), 0);
  setTxt('unallotted-next-sno', maxSno + 1);

  let list = missingAny;
  if (unallottedFilterMode === 'nosno') list = missingSno;
  else if (unallottedFilterMode === 'noepic') list = missingEpic;
  else if (unallottedFilterMode === 'badhouse') list = badHouse;
  else if (unallottedFilterMode === 'both') list = missingBoth;

  const q = (document.getElementById('unallottedSearchInput')?.value || '').trim().toLowerCase();
  if (q) {
    list = list.filter(v =>
      String(v.nameHindi || '').toLowerCase().includes(q) ||
      String(v.nameEnglish || '').toLowerCase().includes(q) ||
      String(v.fatherEnglish || '').toLowerCase().includes(q) ||
      String(v.husbandEnglish || '').toLowerCase().includes(q) ||
      String(v.houseNo || '').toLowerCase().includes(q) ||
      String(v.mobile1 || '').includes(q) ||
      String(v.sno || '').includes(q) ||
      String(v.epic || '').toLowerCase().includes(q)
    );
  }

  unallottedCurrentList = list;

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" style="text-align:center; padding:40px; color:#16a34a; font-weight:700;">
          <i class="fa-solid fa-circle-check" style="font-size:28px; display:block; margin-bottom:8px;"></i>
          इस श्रेणी में सभी मतदाता पूर्ण हैं (S.No., EPIC ID और अंक से शुरू मकान नं. सही हैं)! (0 Pending)
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map((v, idx) => {
    const safeId = escapeHtml(v.id);
    const photoSrc = getVoterPhotoUrl(v);
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const snoMissing = !hasVoterSno(v);
    const epicMissing = !hasVoterEpic(v);
    const houseInvalid = !hasDigitHouseStart(v.houseNo);
    const snoStyle = snoMissing ? 'border:2px solid #dc2626; background:#fef2f2;' : 'border:1px solid #cbd5e1; background:#f8fafc;';
    const epicStyle = epicMissing ? 'border:2px solid #dc2626; background:#fef2f2;' : 'border:1px solid #cbd5e1; background:#f8fafc;';
    const houseStyle = houseInvalid ? 'border:2px solid #d97706; background:#fffbeb;' : 'border:1px solid #cbd5e1; background:#f8fafc;';

    return `
      <tr class="${isDead ? 'voter-dead' : ''} ${getRowDocColorClass(v)}">
        <td style="text-align:center; font-weight:700; color:#64748b;">${idx + 1}</td>
        <td style="text-align:center;">
          <img src="${photoSrc}" class="voter-thumbnail" alt="Voter" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;">
        </td>
        <td>
          <div style="font-weight:700; color:#0f172a;">${escapeHtml(v.nameHindi || '-')}</div>
          <div style="font-size:11px; color:#475569;">${escapeHtml(v.nameEnglish || '-')}</div>
        </td>
        <td>${escapeHtml(getPrintRelationEnglish(v))}</td>
        <td style="white-space:nowrap;">${escapeHtml(v.dob || '-')} / ${escapeHtml(getPrintGenderShortEn(v))}</td>
        <td style="font-family:monospace;">${escapeHtml(v.mobile1 || v.mobile2 || '-')}</td>
        <td style="text-align:center;">
          ${isDead ? '<span class="badge badge-dead">Dead</span>' : '<span class="badge badge-alive">Alive</span>'}
        </td>
        <td>
          <input type="text" id="unallotted-house-${safeId}" value="${escapeHtml(v.houseNo || '')}" placeholder="मकान नं. (अंक)" style="width:92px; padding:5px 7px; border-radius:5px; font-weight:800; ${houseStyle}">
        </td>
        <td>
          <input type="number" min="1" id="unallotted-sno-${safeId}" value="${snoMissing ? '' : escapeHtml(v.sno)}" placeholder="S.No." oninput="checkUnallottedRowDup('${safeId}')" style="width:84px; padding:5px 7px; border-radius:5px; font-weight:800; ${snoStyle}">
          <div id="unallotted-sno-warn-${safeId}" style="font-size:10px; color:#dc2626; font-weight:700;"></div>
        </td>
        <td>
          <input type="text" id="unallotted-epic-${safeId}" value="${epicMissing ? '' : escapeHtml(v.epic)}" placeholder="EPIC ID" oninput="this.value=this.value.replace(/\\s+/g,'').toUpperCase(); checkUnallottedRowDup('${safeId}')" style="width:128px; padding:5px 7px; border-radius:5px; font-family:monospace; font-weight:800; ${epicStyle}">
          <div id="unallotted-epic-warn-${safeId}" style="font-size:10px; color:#dc2626; font-weight:700;"></div>
        </td>
        <td class="no-print" style="white-space:nowrap;">
          <div class="action-btns">
            <button type="button" class="btn btn-success btn-sm" onclick="allotUnallottedVoter('${safeId}')" style="font-weight:700;" title="मकान नं. / S.No. / EPIC ID अपडेट करें">
              <i class="fa-solid fa-check"></i> Save
            </button>
            <button type="button" class="btn btn-primary btn-sm" onclick="openEditModal('${safeId}')" title="पूरा फॉर्म अपडेट करें">
              <i class="fa-solid fa-pen"></i> Update
            </button>
            <button type="button" class="btn btn-danger btn-sm" onclick="openDeleteModal('${safeId}', '${escapeHtml((v.nameHindi || '').replace(/'/g, "\\'"))}', '${escapeHtml(v.epic || '')}')" title="हटाएं">
              <i class="fa-solid fa-trash-can"></i> Delete
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function checkUnallottedRowDup(id) {
  const snoEl = document.getElementById(`unallotted-sno-${id}`);
  const epicEl = document.getElementById(`unallotted-epic-${id}`);
  const { snoDup, epicDup } = await findDuplicateSnoOrEpic({ sno: snoEl?.value, epic: epicEl?.value, excludeId: id });
  const sw = document.getElementById(`unallotted-sno-warn-${id}`);
  if (sw) sw.textContent = snoDup ? `⚠️ Dup: ${snoDup.nameHindi || snoDup.sno}` : '';
  const ew = document.getElementById(`unallotted-epic-warn-${id}`);
  if (ew) ew.textContent = epicDup ? `⚠️ Dup: S.No.${epicDup.sno || 'Null'}` : '';
}

async function allotUnallottedVoter(id) {
  const snoEl = document.getElementById(`unallotted-sno-${id}`);
  const epicEl = document.getElementById(`unallotted-epic-${id}`);
  const houseEl = document.getElementById(`unallotted-house-${id}`);
  if (!snoEl || !epicEl) return;

  const parsedSno = parseOptionalSnoInput(snoEl);
  if (!parsedSno.valid) {
    alert('⚠️ कृपया वैध S.No. (1 या उससे बड़ी संख्या) दर्ज करें या खाली छोड़ें।');
    snoEl.focus();
    return;
  }

  const cleanEpic = (epicEl.value || '').replace(/\s+/g, '').toUpperCase() || null;
  const cleanHouse = houseEl ? houseEl.value.trim() : undefined;

  const { snoDup, epicDup } = await findDuplicateSnoOrEpic({ sno: parsedSno.value, epic: cleanEpic, excludeId: id });
  if (snoDup) {
    alert(`⚠️ डुप्लीकेट एंट्री चेतावनी! S.No. ${parsedSno.value} पहले से "${snoDup.nameHindi || snoDup.nameEnglish || ''}" पर दर्ज है।`);
    snoEl.focus();
    return;
  }
  if (epicDup) {
    alert(`⚠️ डुप्लीकेट एंट्री चेतावनी! EPIC ID "${cleanEpic}" पहले से क्र.सं. ${epicDup.sno || 'Null'} ("${epicDup.nameHindi || ''}") पर दर्ज है।`);
    epicEl.focus();
    return;
  }

  try {
    const payload = { sno: parsedSno.value, epic: cleanEpic };
    if (cleanHouse !== undefined) payload.houseNo = cleanHouse;

    const confirmed = await askActionConfirmation({
      title: 'संशोधन की पुष्टि करें (Confirm Update)',
      headerBg: 'linear-gradient(135deg, #1d4ed8, #0284c7)',
      okText: 'हाँ, Approval में भेजें',
      okBtnClass: 'btn btn-primary',
      bodyHtml: `
        <div style="font-weight:700; margin-bottom:8px;">क्या आप इस अपडेट को Approval Queue में भेजना चाहते हैं?</div>
        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px; font-size:13px;">
          <div><b>मकान नं.:</b> ${escapeHtml(cleanHouse || '-')} &nbsp;|&nbsp; <b>S.No.:</b> ${escapeHtml(parsedSno.value || 'Pending')} &nbsp;|&nbsp; <b>EPIC:</b> ${escapeHtml(cleanEpic || 'Pending')}</div>
        </div>
      `
    });
    if (!confirmed) return;

    const res = await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', targetId: id, payload })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Update failed');
    }

    const toast = document.getElementById('unallottedToast');
    if (toast) {
      toast.style.display = 'block';
      toast.style.background = '#eff6ff';
      toast.style.color = '#1e3a8a';
      toast.style.border = '1px solid #93c5fd';
      toast.innerHTML = `<i class="fa-solid fa-clipboard-check"></i> बदलाव Approval Queue में भेजा गया! <b>Approval</b> टैब में जाकर Approve करें।`;
      clearTimeout(window._unallottedToastTimer);
      window._unallottedToastTimer = setTimeout(() => { toast.style.display = 'none'; }, 4500);
    }

    await fetchStats();
  } catch (err) {
    alert('आवंटन सुरक्षित करने में त्रुटि: ' + err.message);
  }
}

function printUnallottedList() {
  const printArea = document.getElementById('unallottedPrintArea');
  if (!printArea || unallottedCurrentList.length === 0) {
    alert('प्रिंट करने के लिए कोई अनअलॉटेड / अपूर्ण मतदाता उपलब्ध नहीं है।');
    return;
  }

  const rows = unallottedCurrentList.map((v, i) => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    return `
      <tr style="${isDead ? 'text-decoration:line-through; color:#991b1b; background:#fef2f2;' : ''}">
        <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:8pt;">${i + 1}</td>
        <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-weight:bold; font-size:8pt;">${hasVoterSno(v) ? v.sno : 'Pending'}</td>
        <td style="border:1px solid #000; padding:2px 4px; font-family:monospace; text-align:center; font-size:8pt;">${hasVoterEpic(v) ? escapeHtml(v.epic) : 'Pending'}</td>
        <td style="border:1px solid #000; padding:2px 4px; font-weight:bold; font-size:8pt;">${escapeHtml(getPrintVoterName(v))}</td>
        <td style="border:1px solid #000; padding:2px 4px; font-size:8pt;">${escapeHtml(getPrintRelationEnglish(v))}</td>
        <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:8pt;">${escapeHtml(v.houseNo || '-')}</td>
        <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:8pt;">${escapeHtml(v.dob || '-')} / ${escapeHtml(getPrintGenderShortEn(v))}</td>
        <td style="border:1px solid #000; padding:2px 4px; font-family:monospace; text-align:center; font-size:8pt;">${escapeHtml(v.mobile1 || v.mobile2 || '-')}</td>
      </tr>
    `;
  }).join('');

  printArea.innerHTML = `
    <div style="padding:10px 15px; font-family:Arial, sans-serif;">
      <h2 style="text-align:center; margin-bottom:4px; font-size:16px;">Incomplete S.No. / EPIC ID / Non-Digit House No. Voters Report</h2>
      <p style="text-align:center; font-size:11px; margin-bottom:8px;">AC: 23-Ratangarh | Part No: 30-Rajaldesar | Filter: ${unallottedFilterMode.toUpperCase()} | Total Pending: ${unallottedCurrentList.length}</p>
      <table style="width:100%; border-collapse:collapse; font-size:8pt; table-layout:auto;">
        <thead>
          <tr style="background:#f1f5f9; font-size:8pt;">
            <th style="border:1px solid #000; padding:2px 4px; text-align:center; width:1%;">#</th>
            <th style="border:1px solid #000; padding:2px 4px; text-align:center; width:1%;">S.No.</th>
            <th style="border:1px solid #000; padding:2px 4px; text-align:center; width:1%;">EPIC ID</th>
            <th style="border:1px solid #000; padding:2px 4px; text-align:left;">Voter Name (HI / EN)</th>
            <th style="border:1px solid #000; padding:2px 4px; text-align:left;">Father / Husband</th>
            <th style="border:1px solid #000; padding:2px 4px; text-align:center; width:1%;">House No</th>
            <th style="border:1px solid #000; padding:2px 4px; text-align:center; width:1%;">DOB / Gender</th>
            <th style="border:1px solid #000; padding:2px 4px; text-align:center; width:1%;">Mobile</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  const styleEl = setA4PrintOrientation('portrait', '6mm 8mm');
  document.body.classList.add('printing-unallotted-list');
  window.print();
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-unallotted-list');
    printArea.innerHTML = '';
    if (styleEl) styleEl.innerHTML = '';
  }, { once: true });
}

// ============================================================
// TAB 5: QUICK UPDATE (त्वरित संशोधन)
// ============================================================
let currentQuickVoter = null;
let quickSearchDebounce = null;

async function handleQuickSearchLive(val) {
  clearTimeout(quickSearchDebounce);
  const candContainer = document.getElementById('quickSearchCandidates');

  if (!val || val.trim() === '') {
    document.getElementById('quickUpdateCard').style.display = 'none';
    document.getElementById('quickEmptyState').style.display = 'block';
    if (candContainer) candContainer.innerHTML = '';
    return;
  }

  quickSearchDebounce = setTimeout(async () => {
    const voters = await loadAllVotersForList();
    const qRaw = val.trim();
    const qClean = qRaw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const qDigits = qRaw.replace(/\D/g, '');

    let matches = [];

    // 1. Exact S.No (if numeric and 1 to 3 digits)
    if (/^\d{1,3}$/.test(qRaw)) {
      const sVal = parseInt(qRaw, 10);
      const snoMatch = voters.find(v => v.sno === sVal);
      if (snoMatch) matches.push(snoMatch);
    }

    // 2. Exact EPIC match
    voters.forEach(v => {
      const epClean = (v.epic || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (epClean && epClean === qClean && !matches.includes(v)) {
        matches.push(v);
      }
    });

    // 3. EPIC ends with qClean OR EPIC digits end with qDigits (Last digits / suffix match)
    voters.forEach(v => {
      const epClean = (v.epic || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const epDigits = epClean.replace(/\D/g, '');
      if (!matches.includes(v)) {
        if (qClean.length >= 2 && epClean.endsWith(qClean)) {
          matches.push(v);
        } else if (qDigits.length >= 3 && epDigits.endsWith(qDigits)) {
          matches.push(v);
        }
      }
    });

    // 4. EPIC contains qClean (if length >= 3)
    if (matches.length === 0 && qClean.length >= 3) {
      voters.forEach(v => {
        const epClean = (v.epic || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (epClean.includes(qClean) && !matches.includes(v)) {
          matches.push(v);
        }
      });
    }

    // 5. Name contains (if letters and length >= 2)
    if (matches.length === 0 && qRaw.length >= 2 && /[a-zA-Z\u0900-\u097F]/.test(qRaw)) {
      const qLow = qRaw.toLowerCase();
      voters.forEach(v => {
        if (!matches.includes(v)) {
          const nh = (v.nameHindi || '').toLowerCase();
          const ne = (v.nameEnglish || '').toLowerCase();
          if (nh.includes(qLow) || ne.includes(qLow)) {
            matches.push(v);
          }
        }
      });
    }

    if (matches.length > 0) {
      // Open form immediately for best match
      loadVoterIntoQuickForm(matches[0]);

      if (candContainer) {
        if (matches.length > 1) {
          let html = `<span style="font-size: 12px; font-weight: 700; color: #1e3a8a; align-self: center;">कुल ${matches.length} परिणाम:</span>`;
          matches.slice(0, 8).forEach(m => {
            const isCur = currentQuickVoter && currentQuickVoter.sno === m.sno;
            html += `
              <button type="button" class="btn btn-sm" onclick="loadVoterIntoQuickFormBySno(${m.sno})" style="background: ${isCur ? '#1e3a8a' : '#eff6ff'}; color: ${isCur ? 'white' : '#1e3a8a'}; border: 1px solid #bfdbfe; font-size: 12px; padding: 3px 8px; font-weight: 600; border-radius: 4px; cursor: pointer;">
                क्र. ${m.sno} &bull; ${m.epic || '-'} (${m.nameHindi || '-'})
              </button>
            `;
          });
          if (matches.length > 8) {
            html += `<span style="font-size: 11px; color: #64748b; align-self: center;">+${matches.length - 8} और</span>`;
          }
          candContainer.innerHTML = html;
        } else {
          candContainer.innerHTML = `<span style="font-size: 12px; color: #16a34a; font-weight: 700;"><i class="fa-solid fa-circle-check"></i> सटीक मिलान: क्र.सं. ${matches[0].sno} &bull; ${matches[0].epic || ''} (${matches[0].nameHindi || ''})</span>`;
        }
      }
    } else {
      document.getElementById('quickUpdateCard').style.display = 'none';
      document.getElementById('quickEmptyState').style.display = 'block';
      if (candContainer) {
        candContainer.innerHTML = `<span style="font-size: 12px; color: #dc2626; font-weight: 600;"><i class="fa-solid fa-triangle-exclamation"></i> कोई मतदाता नहीं मिला (क्रमांक या EPIC के अंतिम अंक जांचें)</span>`;
      }
    }
  }, 120);
}

function handleQuickSearchEnter(val) {
  handleQuickSearchLive(val);
}

async function loadVoterIntoQuickFormBySno(sno) {
  const voters = await loadAllVotersForList();
  const v = voters.find(x => x.sno === sno);
  if (v) {
    loadVoterIntoQuickForm(v);
  }
}

async function loadVoterIntoQuickForm(v) {
  // Fetch latest state from server to guarantee instant sync across mobile & computer
  if (v && (v.id || v.sno)) {
    try {
      const res = await fetch(`/api/voters/${encodeURIComponent(v.id || v.sno)}`);
      if (res.ok) {
        const fresh = await res.json();
        v = fresh;
      }
    } catch (e) {}
  }
  currentQuickVoter = v;
  document.getElementById('quickEmptyState').style.display = 'none';
  const card = document.getElementById('quickUpdateCard');
  card.style.display = 'block';

  document.getElementById('quick-badge-sno').textContent = v.sno || '-';
  document.getElementById('quick-badge-epic').textContent = v.epic || '-';
  const qbHouse = document.getElementById('quick-badge-house');
  if (qbHouse) qbHouse.textContent = `मकान: ${v.houseNo || '-'}`;
  document.getElementById('quick-header-name').textContent = v.nameHindi || v.nameEnglish || 'मतदाता';
  const photoEl = document.getElementById('quick-header-photo');
  photoEl.src = getVoterPhotoUrl(v);

  document.getElementById('quick-id').value = v.id || '';
  document.getElementById('quick-sno').value = v.sno || '';
  document.getElementById('quick-epic').value = v.epic || '';
  document.getElementById('quick-houseNo').value = v.houseNo || '';
  document.getElementById('quick-nameHindi').value = v.nameHindi || '';
  document.getElementById('quick-nameEnglish').value = v.nameEnglish ? v.nameEnglish.toUpperCase() : '';
  document.getElementById('quick-dob').value = v.dob || '';
  const quickCalcAge = calculateAgeFromDob(v.dob);
  document.getElementById('quick-age').value = (quickCalcAge !== null ? quickCalcAge : (v.age || ''));
  document.getElementById('quick-gender').value = v.gender || 'पुरुष';

  const st = v.voterStatus || 'जीवित';
  const quickStatusEl = document.getElementById('quick-voterStatus');
  if (quickStatusEl) {
    quickStatusEl.value = st;
    updateQuickStatusStyling(st);
  }

  document.getElementById('quick-mobile1').value = v.mobile1 ? String(v.mobile1).replace(/\D/g, '').slice(0, 10) : '';
  document.getElementById('quick-mobile2').value = v.mobile2 ? String(v.mobile2).replace(/\D/g, '').slice(0, 10) : '';
  document.getElementById('quick-aadharNo').value = v.aadharNo ? String(v.aadharNo).replace(/\D/g, '').slice(0, 12) : '';
  document.getElementById('quick-photo').value = v.photo || '';
  
  const qDoc1 = document.getElementById('quick-doc1');
  if (qDoc1) qDoc1.value = v.doc1 || '';
  const qDoc2 = document.getElementById('quick-doc2');
  if (qDoc2) qDoc2.value = v.doc2 || '';

  // Quick Photo, Doc 1, Doc 2 Preview with View & Download
  const qPhotoBox = document.getElementById('quick-photo-preview-box');
  if (qPhotoBox) {
    qPhotoBox.innerHTML = renderOldDocPreviewHTML(v.photo || '', 'मतदाता फोटो (Photo)', v.epic, v.id, 'photo', 'quick-photo');
  }

  const qDoc1Box = document.getElementById('quick-doc1-preview-box');
  if (qDoc1Box) {
    qDoc1Box.innerHTML = renderOldDocPreviewHTML(v.doc1 || '', 'दस्तावेज़ 1 (Document 1)', v.epic, v.id, 'document1', 'quick-doc1');
  }

  const qDoc2Box = document.getElementById('quick-doc2-preview-box');
  if (qDoc2Box) {
    qDoc2Box.innerHTML = renderOldDocPreviewHTML(v.doc2 || '', 'दस्तावेज़ 2 (Document 2)', v.epic, v.id, 'document2', 'quick-doc2');
  }

  document.getElementById('quick-fatherHindi').value = v.fatherHindi || '';
  document.getElementById('quick-fatherEnglish').value = v.fatherEnglish ? v.fatherEnglish.toUpperCase() : '';
  document.getElementById('quick-motherHindi').value = v.motherHindi || '';
  document.getElementById('quick-motherEnglish').value = v.motherEnglish ? v.motherEnglish.toUpperCase() : '';
  document.getElementById('quick-husbandHindi').value = v.husbandHindi || '';
  document.getElementById('quick-husbandEnglish').value = v.husbandEnglish ? v.husbandEnglish.toUpperCase() : '';
  document.getElementById('quick-anubhagNameAddress').value = v.anubhagNameAddress || '';

  document.getElementById('quick-disability').value = v.disability || 'No';
  document.getElementById('quick-disabilityType').value = v.disabilityType || '';
  document.getElementById('quick-disabilityPercent').value = v.disabilityPercent || '';

  // Trigger input event to update live badges and age auto-calculation
  ['quick-mobile1', 'quick-mobile2', 'quick-aadharNo', 'quick-dob'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.dispatchEvent(new Event('input'));
  });
}

function updateQuickStatusStyling(status) {
  const badge = document.getElementById('quick-badge-status');
  const isDead = (status === 'मृत' || status === 'dead' || status === 'Dead');
  if (badge) {
    if (isDead) {
      badge.textContent = '❌ मृत (Dead)';
      badge.style.background = '#dc2626';
    } else {
      badge.textContent = '✅ जीवित (Alive)';
      badge.style.background = '#16a34a';
    }
  }
  const statusSelect = document.getElementById('quick-voterStatus');
  if (statusSelect) {
    if (isDead) {
      statusSelect.style.borderColor = '#ef4444';
      statusSelect.style.backgroundColor = '#fef2f2';
      statusSelect.style.color = '#dc2626';
    } else {
      statusSelect.style.borderColor = '#10b981';
      statusSelect.style.backgroundColor = '#ecfdf5';
      statusSelect.style.color = '#047857';
    }
  }
}

// ============================================================
// AUTO-SAVE ON TAB & CHANGE FOR QUICK UPDATE
// ============================================================
let quickAutoSaveTimer = null;
let isQuickAutoSaving = false;

function triggerQuickAutoSave() {
  if (!currentQuickVoter) return;
  const toast = document.getElementById('quickStatusToast');
  if (toast) {
    toast.innerHTML = `<span style="color:#d97706; font-weight:700;"><i class="fa-solid fa-pen"></i> बदलाव तैयार — Confirmation के लिए 'तुरंत सुरक्षित करें' दबाएं</span>`;
    toast.style.display = 'block';
  }
}

async function executeQuickAutoSave() {
  // Auto-save disabled when confirmation + Approval workflow is active; use saveQuickUpdate()
  triggerQuickAutoSave();
}

function setupQuickAutoSave() {
  const form = document.getElementById('quickUpdateForm');
  if (!form) return;

  // On Tab keydown anywhere in the form, trigger auto-save
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      triggerQuickAutoSave();
    }
  });

  // On change or blur of form controls, also auto-save
  form.addEventListener('change', (e) => {
    if (e.target && e.target.type === 'file') return; // File upload has separate handler
    triggerQuickAutoSave();
  });
}

async function saveQuickUpdate() {
  if (!currentQuickVoter) return;

      // S.No can be null/empty or unique positive integer
  const snoInput = document.getElementById('quick-sno');
  const parsedSno = parseOptionalSnoInput(snoInput);
  if (!parsedSno.valid) {
    alert('⚠️ कृपया वैध क्र. सं. (S.No.) दर्ज करें या खाली छोड़ें।');
    if (snoInput) snoInput.focus();
    return;
  }
  const snoVal = parsedSno.value;

  // Strict Validation: Mobile must be 10 digits if provided, Aadhaar must be 12 digits if provided
  const m1 = document.getElementById('quick-mobile1').value.replace(/\D/g, '');
  if (m1 && m1.length !== 10) {
    alert(`⚠️ मोबाइल नंबर 1 पूरे 10 अंकों का होना चाहिए! (आपने ${m1.length} अंक लिखे हैं)`);
    document.getElementById('quick-mobile1').focus();
    return;
  }
  const m2 = document.getElementById('quick-mobile2').value.replace(/\D/g, '');
  if (m2 && m2.length !== 10) {
    alert(`⚠️ मोबाइल नंबर 2 पूरे 10 अंकों का होना चाहिए! (आपने ${m2.length} अंक लिखे हैं)`);
    document.getElementById('quick-mobile2').focus();
    return;
  }
  const aadh = document.getElementById('quick-aadharNo').value.replace(/\D/g, '');
  if (aadh && aadh.length !== 12) {
    alert(`⚠️ आधार नंबर पूरे 12 अंकों का होना चाहिए! (आपने ${aadh.length} अंक लिखे हैं)`);
    document.getElementById('quick-aadharNo').focus();
    return;
  }

  const id = document.getElementById('quick-id').value;
  const epicVal = document.getElementById('quick-epic').value.trim().toUpperCase();
  const payload = {
    sno: snoVal,
    epic: epicVal || null, // Optional: null or unique
    houseNo: document.getElementById('quick-houseNo').value.trim(),
    nameHindi: document.getElementById('quick-nameHindi').value.trim(),
    nameEnglish: document.getElementById('quick-nameEnglish').value.trim().toUpperCase() || null,
    age: parseInt(document.getElementById('quick-age').value) || (calculateAgeFromDob(formatDobValue(document.getElementById('quick-dob').value.trim(), true)) || null),
    gender: document.getElementById('quick-gender').value,
    voterStatus: document.getElementById('quick-voterStatus') ? document.getElementById('quick-voterStatus').value : 'जीवित',
    dob: formatDobValue(document.getElementById('quick-dob').value.trim(), true) || null,
    mobile1: document.getElementById('quick-mobile1').value.replace(/\D/g, '').slice(0, 10) || null,
    mobile2: document.getElementById('quick-mobile2').value.replace(/\D/g, '').slice(0, 10) || null,
    aadharNo: document.getElementById('quick-aadharNo').value.replace(/\D/g, '').slice(0, 12) || null,
    photo: document.getElementById('quick-photo').value || currentQuickVoter.photo,
    doc1: document.getElementById('quick-doc1') ? (document.getElementById('quick-doc1').value || null) : null,
    doc2: document.getElementById('quick-doc2') ? (document.getElementById('quick-doc2').value || null) : null,
    fatherHindi: document.getElementById('quick-fatherHindi').value.trim() || null,
    fatherEnglish: document.getElementById('quick-fatherEnglish').value.trim().toUpperCase() || null,
    motherHindi: document.getElementById('quick-motherHindi').value.trim() || null,
    motherEnglish: document.getElementById('quick-motherEnglish').value.trim().toUpperCase() || null,
    husbandHindi: document.getElementById('quick-husbandHindi').value.trim() || null,
    husbandEnglish: document.getElementById('quick-husbandEnglish').value.trim().toUpperCase() || null,
    anubhagNameAddress: document.getElementById('quick-anubhagNameAddress').value.trim(),
    disability: document.getElementById('quick-disability').value,
    disabilityType: document.getElementById('quick-disabilityType').value.trim() || null,
    disabilityPercent: document.getElementById('quick-disabilityPercent').value.trim() || null
  };

  try {
    const { snoDup, epicDup } = await findDuplicateSnoOrEpic({ sno: payload.sno, epic: payload.epic, excludeId: id });
    if (snoDup) {
      alert(`⚠️ डुप्लीकेट एंट्री चेतावनी! S.No. ${payload.sno} पहले से "${snoDup.nameHindi || ''}" पर दर्ज है।`);
      document.getElementById('quick-sno')?.focus();
      return;
    }
    if (epicDup) {
      alert(`⚠️ डुप्लीकेट एंट्री चेतावनी! EPIC ID "${payload.epic}" पहले से क्र.सं. ${epicDup.sno || 'Null'} ("${epicDup.nameHindi || ''}") पर दर्ज है।`);
      document.getElementById('quick-epic')?.focus();
      return;
    }
    const confirmed = await askActionConfirmation({
      title: 'त्वरित संशोधन की पुष्टि करें (Confirm Update)',
      headerBg: 'linear-gradient(135deg, #1d4ed8, #0284c7)',
      okText: 'हाँ, Approval में भेजें',
      okBtnClass: 'btn btn-primary',
      bodyHtml: `
        <div style="font-weight:700; margin-bottom:8px;">क्या आप <b>${escapeHtml(payload.nameHindi || payload.nameEnglish || '')}</b> के बदलावों को Approval Queue में भेजना चाहते हैं?</div>
        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px; font-size:13px;">
          <b>S.No.:</b> ${escapeHtml(payload.sno || '-')} &nbsp;|&nbsp; <b>EPIC:</b> ${escapeHtml(payload.epic || '-')} &nbsp;|&nbsp; <b>मकान:</b> ${escapeHtml(payload.houseNo || '-')}
        </div>
      `
    });
    if (!confirmed) return;

    const res = await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', targetId: id, payload })
    });
    if (res.ok) {
      await fetchStats();
      const toast = document.getElementById('quickStatusToast');
      if (toast) {
        toast.innerHTML = `<span style="color:#1e3a8a;"><i class="fa-solid fa-clipboard-check"></i> क्र.सं. ${payload.sno || '-'} (${escapeHtml(payload.nameHindi)}) Approval Tab में भेजा गया! Approve होते ही सेव होगा।</span>`;
        toast.style.display = 'block';
        setTimeout(() => { toast.style.display = 'none'; }, 4500);
      }
      alert('✅ संशोधन अनुरोध Approval Tab में भेज दिया गया है! Approve करते ही डेटाबेस में अपडेट होगा।');
    } else {
      const err = await res.json();
      alert('अपडेट करने में समस्या आई: ' + (err.error || 'Server Error'));
    }
  } catch (e) {
    console.error('Save quick update error:', e);
    alert('त्रुटि: अपडेट नहीं हो सका। ' + e.message);
  }
}

function quickNavVoter(direction) {
  if (!currentQuickVoter) {
    handleQuickSearchLive('1');
    return;
  }
  const nextSno = Math.max(1, Math.min(941, (currentQuickVoter.sno || 1) + direction));
  document.getElementById('quickSearchInput').value = nextSno;
  handleQuickSearchLive(String(nextSno));
}


// ============================================================
// TAB 7: HOUSE-WISE VOTER & MOBILE LIST (मकान अनुसार सूची व प्रिंट)
// ============================================================
let isHouseCompact = false;

function toggleHouseCompactMode() {
  isHouseCompact = !isHouseCompact;
  const container = document.getElementById('houseWiseContainer');
  const btn = document.getElementById('btnHouseCompact');
  if (container) {
    if (isHouseCompact) {
      container.classList.add('compact-mode');
      if (btn) btn.innerHTML = '<i class="fa-solid fa-expand"></i> सामान्य मोड (Normal View)';
    } else {
      container.classList.remove('compact-mode');
      if (btn) btn.innerHTML = '<i class="fa-solid fa-compress"></i> सघन मोड (Compact View)';
    }
  }
}

async function initHouseWisePage() {
  const voters = await loadAllVotersForList();
  
  // Populate House filter dropdown
  const houseSelect = document.getElementById('hw-filter-house');
  if (houseSelect && houseSelect.options.length <= 1) {
    const houseMap = {};
    voters.forEach(v => {
      const h = (v.houseNo || '').trim() || 'अन्य / खाली';
      houseMap[h] = (houseMap[h] || 0) + 1;
    });

    const sortedHouses = Object.keys(houseMap).sort((a, b) => {
      if (a === 'अन्य / खाली') return 1;
      if (b === 'अन्य / खाली') return -1;
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    });

    let opts = '<option value="all">सभी मकान (All Houses - ' + sortedHouses.length + ' मकान)</option>';
    sortedHouses.forEach(h => {
      opts += `<option value="${h}">मकान नं. ${h} (${houseMap[h]} मतदाता)</option>`;
    });
    houseSelect.innerHTML = opts;
  }

  // Populate Anubhag filter
  const anubhagSelect = document.getElementById('hw-filter-anubhag');
  if (anubhagSelect && anubhagSelect.options.length <= 1) {
    const secSet = new Set(voters.map(v => v.anubhag).filter(Boolean));
    const sortedSec = [...secSet].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    let opts = '<option value="all">सभी अनुभाग (All Sections)</option>';
    sortedSec.forEach(s => {
      opts += `<option value="${s}">अनुभाग ${s}</option>`;
    });
    anubhagSelect.innerHTML = opts;
  }

  renderHouseWiseList();
}

async function renderHouseWiseList() {
  const voters = await loadAllVotersForList();
  const container = document.getElementById('houseWiseContainer');
  if (!container) return;

  const selHouse = document.getElementById('hw-filter-house')?.value || 'all';
  const selMobile = document.getElementById('hw-filter-mobile')?.value || 'all';
  const selAnubhag = document.getElementById('hw-filter-anubhag')?.value || 'all';
  const query = (document.getElementById('hw-search')?.value || '').trim().toLowerCase();

  // Filter
  const filtered = voters.filter(v => {
    const h = (v.houseNo || '').trim() || 'अन्य / खाली';
    if (selHouse !== 'all' && h !== selHouse) return false;
    if (selAnubhag !== 'all' && String(v.anubhag) !== String(selAnubhag)) return false;

    const hasMob = Boolean((v.mobile1 && v.mobile1.trim()) || (v.mobile2 && v.mobile2.trim()));
    if (selMobile === 'yes' && !hasMob) return false;
    if (selMobile === 'no' && hasMob) return false;

    if (query) {
      const q = query.replace(/[\s\-\+\(\)]/g, '');
      const m1 = String(v.mobile1 || '').replace(/\s+/g, '');
      const m2 = String(v.mobile2 || '').replace(/\s+/g, '');
      const epic = String(v.epic || '').replace(/\s+/g, '').toLowerCase();
      const matchText = (
        String(v.sno || '').includes(query) ||
        epic.includes(query) ||
        (q && epic.includes(q)) ||
        String(v.nameHindi || '').toLowerCase().includes(query) ||
        String(v.nameEnglish || '').toLowerCase().includes(query) ||
        String(v.fatherHindi || '').toLowerCase().includes(query) ||
        String(v.husbandHindi || '').toLowerCase().includes(query) ||
        String(v.houseNo || '').toLowerCase().includes(query) ||
        (q && (m1.includes(q) || m2.includes(q)))
      );
      if (!matchText) return false;
    }
    return true;
  });

  // Group by house
  const groups = {};
  filtered.forEach(v => {
    const h = (v.houseNo || '').trim() || 'अन्य / बिना मकान नं.';
    if (!groups[h]) groups[h] = [];
    groups[h].push(v);
  });

  const sortedHouseKeys = Object.keys(groups).sort((a, b) => {
    if (a.includes('अन्य')) return 1;
    if (b.includes('अन्य')) return -1;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });

  // Stats calculation
  const totalHouses = sortedHouseKeys.length;
  const totalVoters = filtered.length;
  let withMob = 0;
  filtered.forEach(v => {
    if ((v.mobile1 && v.mobile1.trim()) || (v.mobile2 && v.mobile2.trim())) withMob++;
  });
  const withoutMob = totalVoters - withMob;

  // Update pills
  if (document.getElementById('hw-stat-houses')) document.getElementById('hw-stat-houses').textContent = totalHouses.toLocaleString('en-IN');
  if (document.getElementById('hw-stat-voters')) document.getElementById('hw-stat-voters').textContent = totalVoters.toLocaleString('en-IN');
  if (document.getElementById('hw-stat-mobile')) document.getElementById('hw-stat-mobile').textContent = withMob.toLocaleString('en-IN');
  if (document.getElementById('hw-stat-nomobile')) document.getElementById('hw-stat-nomobile').textContent = withoutMob.toLocaleString('en-IN');

  if (sortedHouseKeys.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 50px 20px; background: white; border-radius: 8px; border: 1px dashed #cbd5e1;">
        <i class="fa-solid fa-house-chimney-crack" style="font-size: 40px; color: #94a3b8; margin-bottom: 10px;"></i>
        <h4 style="color: #475569;">कोई मतदाता नहीं मिला</h4>
        <p style="color: #64748b; font-size: 13px;">कृपया अपने फ़िल्टर या खोज शब्द बदलकर पुनः प्रयास करें।</p>
      </div>
    `;
    return;
  }

  let html = '';
  sortedHouseKeys.forEach(houseKey => {
    const houseVoters = groups[houseKey];
    houseVoters.sort((a, b) => (parseInt(a.sno) || 0) - (parseInt(b.sno) || 0));

    const maleCount = houseVoters.filter(v => (v.gender || '').includes('पुरुष')).length;
    const femaleCount = houseVoters.filter(v => (v.gender || '').includes('महिला')).length;
    let houseMobCount = 0;
    houseVoters.forEach(v => {
      if ((v.mobile1 && v.mobile1.trim()) || (v.mobile2 && v.mobile2.trim())) houseMobCount++;
    });

    html += `
      <div class="house-card">
        <div class="house-header">
          <div class="house-title">
            <i class="fa-solid fa-house"></i>
            <span>मकान नं. ${houseKey}</span>
            <span class="house-badge"><i class="fa-solid fa-users"></i> कुल मतदाता: ${houseVoters.length}</span>
            <span class="house-badge" style="background: rgba(22, 163, 74, 0.3);"><i class="fa-solid fa-phone"></i> मोबाइल उपलब्ध: ${houseMobCount}</span>
          </div>
          <div style="font-size: 12px; font-weight: 500;">
            पुरुष: ${maleCount} | महिला: ${femaleCount}
          </div>
        </div>

        <table class="house-table">
          <thead>
            <tr>
              <th class="col-auto-fit col-sno">क्र.सं.</th>
              <th class="col-auto-expand col-name">मतदाता का नाम (Voter Name)</th>
              <th class="col-auto-expand col-rel">संबंधी का नाम (Father / Husband)</th>
              <th class="col-auto-fit col-age"><span class="screen-only-inline">आयु/लिंग</span><span class="print-only-inline">DOB / Gender</span></th>
              <th class="col-auto-fit col-epic">EPIC पहचान पत्र</th>
              <th class="col-auto-fit col-mobile">मोबाइल नं. 1</th>
              <th class="col-auto-fit col-mobile">मोबाइल नं. 2</th>
              <th class="col-auto-fit col-aadhar">आधार नंबर</th>
              <th class="col-auto-fit col-sign no-print">Actions (Update / Delete)</th>
            </tr>
          </thead>
          <tbody>
    `;

    houseVoters.forEach(v => {
      const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
      const effAge = getEffectiveAge(v);
      const relationName = v.husbandHindi ? `पति: ${v.husbandHindi}` : (v.fatherHindi ? `पिता: ${v.fatherHindi}` : (v.motherHindi ? `माता: ${v.motherHindi}` : '-'));
      const relationEn = getPrintRelationEnglish(v);
      const m1 = v.mobile1 ? `<span style="color:#1e3a8a; font-weight:700;"><i class="fa-solid fa-phone" style="font-size:9px;"></i> ${v.mobile1}</span>` : `<span style="color:#94a3b8;">-</span>`;
      const m2 = v.mobile2 ? `<span style="color:#475569;"><i class="fa-solid fa-phone" style="font-size:9px;"></i> ${v.mobile2}</span>` : `<span style="color:#94a3b8;">-</span>`;
      const aadhar = v.aadharNo ? `<span style="font-family:monospace; color:#059669; font-weight:600;">${v.aadharNo}</span>` : `<span style="color:#94a3b8;">-</span>`;
      const genderShort = v.gender === 'पुरुष' ? 'पु' : (v.gender === 'महिला' ? 'म' : (v.gender || '-'));
      const genderShortEn = getPrintGenderShortEn(v);

      html += `
        <tr class="${isDead ? 'voter-dead' : ''} ${getRowDocColorClass(v)}">
          <td class="col-sno">${v.sno || '-'}</td>
          <td class="col-name">
            <span style="font-weight: 700; color: #0f172a;">${v.nameHindi || '-'}</span>${v.nameEnglish ? ` <span style="font-size:9.5px; color:#64748b;">(${v.nameEnglish})</span>` : ''}${isDead ? ' <span class="hp-dead-badge" style="background:#dc2626; color:white; font-size:9px; padding:1px 4px; border-radius:3px; margin-left:3px;">❌DEAD</span>' : ''}
          </td>
          <td class="col-rel"><span class="screen-only-inline">${escapeHtml(relationName)}</span><span class="print-only-inline">${escapeHtml(relationEn)}</span></td>
          <td class="col-age"><span class="screen-only-inline">${effAge !== null ? effAge : '-'} / ${genderShort}</span><span class="print-only-inline">${v.dob || '-'} / ${genderShortEn}</span></td>
          <td class="col-epic">${v.epic || '-'}</td>
          <td class="col-mobile">${m1}</td>
          <td class="col-mobile">${m2}</td>
          <td class="col-aadhar">${aadhar}</td>
          <td class="col-sign no-print">
            <div class="action-btns">
              <button type="button" class="btn btn-primary btn-sm" onclick="openEditModal('${escapeHtml(v.id)}')" title="संशोधित करें"><i class="fa-solid fa-pen"></i> Update</button>
              <button type="button" class="btn btn-danger btn-sm" onclick="openDeleteModal('${escapeHtml(v.id)}', '${escapeHtml((v.nameHindi || '').replace(/'/g, "\\'"))}', '${escapeHtml(v.epic || '')}')" title="हटाएं"><i class="fa-solid fa-trash-can"></i> Delete</button>
            </div>
          </td>
        </tr>
      `;
    });

    html += `
          </tbody>
        </table>
      </div>
    `;
  });

  container.innerHTML = html;
}

function printHouseWiseList() {
  let styleEl = document.getElementById('printPageOrientationStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'printPageOrientationStyle';
    document.head.appendChild(styleEl);
  }
  styleEl.innerHTML = '@media print { @page { size: A4 portrait !important; margin: 8mm 10mm !important; } }';

  document.body.classList.remove('printing-list', 'printing-slip', 'printing-all-slips', 'printing-voterlist-24', 'printing-pwd-list', 'printing-age-list');
  document.body.classList.add('printing-housewise-list');

  setTimeout(() => {
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-housewise-list');
      if (styleEl) styleEl.innerHTML = '';
    }, 1000);
  }, 400);
}

// ============================================================
// TAB: HOUSE-WISE 20-25 PER A4 PAGE PRINT (मकान अनुसार सघन A4 प्रिंट)
// ============================================================
let currentHpPage = 1;
let hpPerPage = 25;
let hpFilteredVoters = [];
let hpTotalPages = 1;

function sortVotersByHouseNo(voters) {
  return [...voters].sort((a, b) => {
    const hA = (a.houseNo || '').trim();
    const hB = (b.houseNo || '').trim();

    if (hA !== hB) {
      if (!hA) return 1;
      if (!hB) return -1;
      const cmp = hA.localeCompare(hB, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) return cmp;
    }

    return (parseInt(a.sno, 10) || 0) - (parseInt(b.sno, 10) || 0);
  });
}

async function initHousePrintPage() {
  const voters = await loadAllVotersForList();
  hpFilteredVoters = sortVotersByHouseNo(voters);
  currentHpPage = 1;
  updateHpPageSelectOptions();
  renderHousePrintPreview();
}

function updateHpPageSelectOptions() {
  const select = document.getElementById('hp-page-select');
  if (!select) return;

  hpTotalPages = Math.ceil(hpFilteredVoters.length / hpPerPage) || 1;
  let opts = `<option value="all">सभी ${hpTotalPages} पृष्ठ (All ${hpTotalPages} Pages - पूरा सेट)</option>`;

  for (let p = 1; p <= hpTotalPages; p++) {
    const startIdx = (p - 1) * hpPerPage;
    const endIdx = Math.min(p * hpPerPage, hpFilteredVoters.length);
    const slice = hpFilteredVoters.slice(startIdx, endIdx);
    const startH = slice.length > 0 ? (slice[0].houseNo || '-') : '-';
    const endH = slice.length > 0 ? (slice[slice.length - 1].houseNo || '-') : '-';
    opts += `<option value="${p}" ${p === currentHpPage ? 'selected' : ''}>पृष्ठ ${p} (मकान ${startH} से ${endH} &bull; ${slice.length} मतदाता)</option>`;
  }

  select.innerHTML = opts;
  const counter = document.getElementById('hp-page-counter');
  if (counter) {
    counter.textContent = `पृष्ठ ${currentHpPage} / ${hpTotalPages}`;
  }
}

function hpGoToPage(val) {
  if (val === 'all') {
    currentHpPage = 1;
    renderHousePrintPreview(true);
  } else {
    currentHpPage = parseInt(val, 10) || 1;
    renderHousePrintPreview(false);
  }
  const counter = document.getElementById('hp-page-counter');
  if (counter) {
    counter.textContent = val === 'all' ? `सभी ${hpTotalPages} पृष्ठ` : `पृष्ठ ${currentHpPage} / ${hpTotalPages}`;
  }
}

function hpNavPage(delta) {
  const select = document.getElementById('hp-page-select');
  let next = currentHpPage + delta;
  if (next < 1) next = 1;
  if (next > hpTotalPages) next = hpTotalPages;
  currentHpPage = next;
  if (select) select.value = String(currentHpPage);
  hpGoToPage(String(currentHpPage));
}

function hpChangePerPage(val) {
  hpPerPage = parseInt(val, 10) || 25;
  currentHpPage = 1;
  updateHpPageSelectOptions();
  renderHousePrintPreview();
}

async function hpFilterSection(sec) {
  const voters = await loadAllVotersForList();
  let list = sortVotersByHouseNo(voters);
  if (sec !== 'all') {
    list = list.filter(v => String(v.anubhag) === String(sec));
  }
  const q = (document.getElementById('hp-search-house')?.value || '').trim().toLowerCase();
  if (q) {
    list = list.filter(v => 
      String(v.houseNo || '').toLowerCase().includes(q) ||
      String(v.nameHindi || '').toLowerCase().includes(q) ||
      String(v.sno || '').includes(q) ||
      String(v.epic || '').toLowerCase().includes(q)
    );
  }
  hpFilteredVoters = list;
  currentHpPage = 1;
  updateHpPageSelectOptions();
  renderHousePrintPreview();
}

function hpSearchLive(q) {
  const sec = document.getElementById('hp-section-select')?.value || 'all';
  hpFilterSection(sec);
}

function generateContinuousA4FlowHTML(votersList, modeTitle, prefix) {
  const rowsHtml = votersList.map((v) => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const relation = getPrintRelationEnglish(v);
    const m1 = v.mobile1 ? `<span style="color:#1e3a8a; font-weight:800;">${v.mobile1}</span>` : `<span style="color:#94a3b8;">-</span>`;
    const aadh = v.aadharNo ? `<span style="color:#059669; font-weight:700; font-family:monospace;">${v.aadharNo}</span>` : `<span style="color:#94a3b8;">-</span>`;
    const photoSrc = getVoterPhotoUrl(v);
    return `
      <tr class="${isDead ? `${prefix}-voter-dead` : ''}">
        <td style="text-align:center;"><span class="${prefix}-badge-sno" style="color:#dc2626 !important; font-weight:900;">${v.sno || '-'}</span></td>
        <td style="text-align:center;"><span class="${prefix}-badge-house">${v.houseNo || '-'}</span></td>
        <td style="text-align:center; padding:1px;">
          <img src="${photoSrc}" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;" style="width:20px; height:24px; object-fit:cover; border-radius:2px; border:1px solid #cbd5e1; display:inline-block; vertical-align:middle;">
        </td>
        <td style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          <span class="${prefix}-name-hi">${v.nameHindi || '-'}</span>${v.nameEnglish ? ` <span class="${prefix}-name-en">(${v.nameEnglish})</span>` : ''}${isDead ? ` <span class="${prefix}-dead-badge">❌DEAD</span>` : ''}
        </td>
        <td style="color:#1e293b; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(relation)}</td>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${v.dob || '-'} / ${getPrintGenderShortEn(v)}</td>
        <td style="font-family:monospace; font-weight:800; color:#0369a1; text-align:center; white-space:nowrap;">${v.epic || '-'}</td>
        <td style="text-align:center; white-space:nowrap;">${m1}</td>
        <td style="text-align:center; white-space:nowrap;">${aadh}</td>
      </tr>
    `;
  }).join('');

  return `
    <div class="${prefix}-flow-wrap">
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #1e3a8a; padding-bottom:4px; margin-bottom:4px;">
        <div style="font-size:12.5px; font-weight:900; color:#1e3a8a;">
          भारत निर्वाचन आयोग &bull; निर्वाचक नामावली 2027 S20 राजस्थान &bull; भाग संख्या 30-राजलदेसर &bull; <span>${modeTitle}</span>
        </div>
        <div style="font-size:11px; font-weight:800; color:#0f172a;">कुल मतदाता: ${votersList.length}</div>
      </div>
      <table class="${prefix}-table">
        <thead>
          <tr>
            <th class="col-auto-fit">S.No.</th>
            <th class="col-auto-fit">House No</th>
            <th class="col-auto-fit">Photo</th>
            <th class="col-auto-expand" style="text-align:left;">Voter Name (HI / EN)</th>
            <th class="col-auto-expand" style="text-align:left;">Father / Husband</th>
            <th class="col-auto-fit">DOB / Gender</th>
            <th class="col-auto-fit">EPIC ID</th>
            <th class="col-auto-fit">Mob No</th>
            <th class="col-auto-fit">Aadhar No</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function generateHpSingleA4PageHTML(pageVoters, pageNo, totalPages) {
  const firstHouse = pageVoters.length > 0 ? (pageVoters[0].houseNo || '-') : '-';
  const lastHouse = pageVoters.length > 0 ? (pageVoters[pageVoters.length - 1].houseNo || '-') : '-';

  let rowsHtml = '';
  pageVoters.forEach((v) => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const relation = getPrintRelationEnglish(v);
    const m1 = v.mobile1 ? `<span style="color:#1e3a8a; font-weight:800;">${v.mobile1}</span>` : `<span style="color:#94a3b8;">-</span>`;
    const aadh = v.aadharNo ? `<span style="color:#059669; font-weight:700; font-family:monospace;">${v.aadharNo}</span>` : `<span style="color:#94a3b8;">-</span>`;
    const photoSrc = getVoterPhotoUrl(v);
    const safeId = escapeHtml(v.id);

    rowsHtml += `
      <tr class="${isDead ? 'hp-voter-dead' : ''}">
        <td style="text-align:center;"><span class="hp-badge-sno" style="color:#dc2626 !important; font-weight:900;">${v.sno || '-'}</span></td>
        <td style="text-align:center;"><span class="hp-badge-house">${v.houseNo || '-'}</span></td>
        <td style="text-align:center; padding:1px;">
          <img src="${photoSrc}" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;" style="width:20px; height:24px; object-fit:cover; border-radius:2px; border:1px solid #cbd5e1; display:inline-block; vertical-align:middle;">
        </td>
        <td style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          <span class="hp-name-hi">${v.nameHindi || '-'}</span>${v.nameEnglish ? ` <span class="hp-name-en">(${v.nameEnglish})</span>` : ''}${isDead ? ' <span class="hp-dead-badge">❌DEAD</span>' : ''}
        </td>
        <td style="color:#1e293b; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(relation)}</td>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${v.dob || '-'} / ${getPrintGenderShortEn(v)}</td>
        <td style="font-family:monospace; font-weight:800; color:#0369a1; text-align:center; white-space:nowrap;">${v.epic || '-'}</td>
        <td style="text-align:center; white-space:nowrap;">${m1}</td>
        <td style="text-align:center; white-space:nowrap;">${aadh}</td>
        <td class="no-print" style="text-align:center; white-space:nowrap;">
          <button type="button" class="btn btn-primary btn-sm" onclick="openEditModal('${safeId}')" style="padding:1px 5px; font-size:10px;" title="Update"><i class="fa-solid fa-pen"></i></button>
          <button type="button" class="btn btn-danger btn-sm" onclick="openDeleteModal('${safeId}', '${escapeHtml((v.nameHindi || '').replace(/'/g, "\\'"))}', '${escapeHtml(v.epic || '')}')" style="padding:1px 5px; font-size:10px;" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
        </td>
      </tr>
    `;
  });

  return `
    <div class="hp-a4-page">
      <div class="hp-header">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2.5px solid #1e3a8a; padding-bottom:5px; margin-bottom:5px;">
          <div>
            <div style="font-size:13.5px; font-weight:900; color:#1e3a8a; letter-spacing:0.3px;">
              भारत निर्वाचन आयोग &bull; निर्वाचक नामावली 2027 S20 राजस्थान &bull; भाग संख्या 30-राजलदेसर
            </div>
            <div style="font-size:11px; font-weight:700; color:#334155; margin-top:2px;">
              विधान सभा: 23-रतनगढ़ | संसदीय: 3-चूरू | <b>मकान अनुसार सघन नामावली (20-25 प्रति पृष्ठ)</b>
            </div>
          </div>
          <div style="text-align:right;">
            <span style="background:#1e3a8a; color:white; font-size:12px; font-weight:900; padding:3px 10px; border-radius:4px; display:inline-block;">
              पृष्ठ ${pageNo} / ${totalPages}
            </span>
            <div style="font-size:11px; color:#065f46; font-weight:800; margin-top:3px;">
              मकान: <b>${firstHouse}</b> से <b>${lastHouse}</b>
            </div>
          </div>
        </div>
      </div>

      <div style="flex:1;">
        <table class="hp-table">
          <thead>
            <tr>
              <th class="col-auto-fit">S.No.</th>
              <th class="col-auto-fit">House No</th>
              <th class="col-auto-fit">Photo</th>
              <th class="col-auto-expand" style="text-align:left;">Voter Name (HI / EN)</th>
              <th class="col-auto-expand" style="text-align:left;">Father / Husband</th>
              <th class="col-auto-fit">DOB / Gender</th>
              <th class="col-auto-fit">EPIC ID</th>
              <th class="col-auto-fit">Mob No</th>
              <th class="col-auto-fit">Aadhar No</th>
              <th class="col-auto-fit no-print">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>

      <div class="hp-footer" style="display:flex; justify-content:space-between; align-items:center; border-top:1.5px solid #cbd5e1; padding-top:4px; margin-top:4px; font-size:10px; color:#475569;">
        <div><b>भाग संख्या 30-राजलदेसर</b> &bull; पृष्ठ ${pageNo} / ${totalPages} &bull; इस पृष्ठ पर कुल: <b>${pageVoters.length}</b> मतदाता</div>
        <div>प्रकाशन: 12-11-2026 &bull; हस्ताक्षर BLO / निर्वाचक रजिस्ट्रीकरण अधिकारी: .................................</div>
      </div>
    </div>
  `;
}

function renderHousePrintPreview(renderAll = false) {
  const container = document.getElementById('housePrintScreenContainer');
  if (!container) return;

  if (hpFilteredVoters.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 50px 20px; background: white; border-radius: 8px; border: 1px dashed #cbd5e1; width: 100%; max-width: 600px;">
        <i class="fa-solid fa-house-chimney-crack" style="font-size: 40px; color: #94a3b8; margin-bottom: 10px;"></i>
        <h4 style="color: #475569;">कोई मतदाता नहीं मिला</h4>
        <p style="color: #64748b; font-size: 13px;">कृपया फ़िल्टर या मकान नंबर बदलकर पुनः प्रयास करें।</p>
      </div>
    `;
    return;
  }

  hpTotalPages = Math.ceil(hpFilteredVoters.length / hpPerPage) || 1;

  if (renderAll) {
    let pagesHtml = '';
    for (let p = 1; p <= hpTotalPages; p++) {
      const s = (p - 1) * hpPerPage;
      const slice = hpFilteredVoters.slice(s, s + hpPerPage);
      pagesHtml += generateHpSingleA4PageHTML(slice, p, hpTotalPages);
    }
    container.innerHTML = pagesHtml;
  } else {
    const s = (currentHpPage - 1) * hpPerPage;
    const slice = hpFilteredVoters.slice(s, s + hpPerPage);
    container.innerHTML = generateHpSingleA4PageHTML(slice, currentHpPage, hpTotalPages);
  }
}

function printHousePrintAll() {
  const printArea = document.getElementById('housePrintArea');
  if (!printArea || hpFilteredVoters.length === 0) return;

  const styleEl = setA4PrintOrientation('portrait', '5mm 6mm');
  // Continuous A4 flow: fills the entire printable A4 sheet before breaking to the next page
  printArea.innerHTML = generateContinuousA4FlowHTML(hpFilteredVoters, 'मकान अनुसार मतदाता सूची (A4 Auto-Fill)', 'hp');

  document.body.classList.remove('printing-list', 'printing-slip', 'printing-all-slips', 'printing-voterlist-24', 'printing-pwd-list', 'printing-age-list', 'printing-housewise-list', 'printing-sprint');
  document.body.classList.add('printing-houseprint');

  setTimeout(() => {
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-houseprint');
      printArea.innerHTML = '';
      if (styleEl) styleEl.innerHTML = '';
    }, 1000);
  }, 400);
}

function printHousePrintCurrent() {
  const printArea = document.getElementById('housePrintArea');
  if (!printArea) return;

  let styleEl = document.getElementById('printPageOrientationStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'printPageOrientationStyle';
    document.head.appendChild(styleEl);
  }
  styleEl.innerHTML = '@media print { @page { size: A4 portrait !important; margin: 5mm 6mm !important; } }';

  const totalPages = Math.ceil(hpFilteredVoters.length / hpPerPage) || 1;
  const s = (currentHpPage - 1) * hpPerPage;
  const slice = hpFilteredVoters.slice(s, s + hpPerPage);

  printArea.innerHTML = generateHpSingleA4PageHTML(slice, currentHpPage, totalPages);

  document.body.classList.remove('printing-list', 'printing-slip', 'printing-all-slips', 'printing-voterlist-24', 'printing-pwd-list', 'printing-age-list', 'printing-housewise-list', 'printing-sprint');
  document.body.classList.add('printing-houseprint');

  setTimeout(() => {
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-houseprint');
      printArea.innerHTML = '';
      if (styleEl) styleEl.innerHTML = '';
    }, 1000);
  }, 400);
}

// ============================================================
// TAB: SERIAL NUMBER WISE 20-25 PER A4 PAGE PRINT (क्रमांक अनुसार सघन A4 प्रिंट)
// ============================================================
let currentSpPage = 1;
let spPerPage = 25;
let spFilteredVoters = [];
let spTotalPages = 1;

function sortVotersBySno(voters) {
  return [...voters].sort((a, b) => (parseInt(a.sno, 10) || 0) - (parseInt(b.sno, 10) || 0));
}

async function initSprintPage() {
  const voters = await loadAllVotersForList();
  spFilteredVoters = sortVotersBySno(voters);
  currentSpPage = 1;
  updateSpPageSelectOptions();
  renderSprintPreview();
}

function updateSpPageSelectOptions() {
  const select = document.getElementById('sp-page-select');
  if (!select) return;

  spTotalPages = Math.ceil(spFilteredVoters.length / spPerPage) || 1;
  let opts = `<option value="all">सभी ${spTotalPages} पृष्ठ (All ${spTotalPages} Pages - पूरा सेट)</option>`;

  for (let p = 1; p <= spTotalPages; p++) {
    const startIdx = (p - 1) * spPerPage;
    const endIdx = Math.min(p * spPerPage, spFilteredVoters.length);
    const slice = spFilteredVoters.slice(startIdx, endIdx);
    const startSno = slice.length > 0 ? slice[0].sno : '-';
    const endSno = slice.length > 0 ? slice[slice.length - 1].sno : '-';
    opts += `<option value="${p}" ${p === currentSpPage ? 'selected' : ''}>पृष्ठ ${p} (क्र. ${startSno} से ${endSno} &bull; ${slice.length} मतदाता)</option>`;
  }

  select.innerHTML = opts;
  const counter = document.getElementById('sp-page-counter');
  if (counter) {
    counter.textContent = `पृष्ठ ${currentSpPage} / ${spTotalPages}`;
  }
}

function spGoToPage(val) {
  if (val === 'all') {
    currentSpPage = 1;
    renderSprintPreview(true);
  } else {
    currentSpPage = parseInt(val, 10) || 1;
    renderSprintPreview(false);
  }
  const counter = document.getElementById('sp-page-counter');
  if (counter) {
    counter.textContent = val === 'all' ? `सभी ${spTotalPages} पृष्ठ` : `पृष्ठ ${currentSpPage} / ${spTotalPages}`;
  }
}

function spNavPage(delta) {
  const select = document.getElementById('sp-page-select');
  let next = currentSpPage + delta;
  if (next < 1) next = 1;
  if (next > spTotalPages) next = spTotalPages;
  currentSpPage = next;
  if (select) select.value = String(currentSpPage);
  spGoToPage(String(currentSpPage));
}

function spChangePerPage(val) {
  spPerPage = parseInt(val, 10) || 25;
  currentSpPage = 1;
  updateSpPageSelectOptions();
  renderSprintPreview();
}

async function spFilterSection(sec) {
  const voters = await loadAllVotersForList();
  let list = sortVotersBySno(voters);
  if (sec !== 'all') {
    list = list.filter(v => String(v.anubhag) === String(sec));
  }
  const status = document.getElementById('sp-status-select')?.value || 'all';
  if (status !== 'all') {
    if (status === 'जीवित') {
      list = list.filter(v => v.voterStatus !== 'मृत' && v.voterStatus !== 'dead' && v.voterStatus !== 'Dead');
    } else if (status === 'मृत') {
      list = list.filter(v => v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    }
  }
  const q = (document.getElementById('sp-search-input')?.value || '').trim().toLowerCase();
  if (q) {
    list = list.filter(v => 
      String(v.sno || '').includes(q) ||
      String(v.houseNo || '').toLowerCase().includes(q) ||
      String(v.nameHindi || '').toLowerCase().includes(q) ||
      String(v.nameEnglish || '').toLowerCase().includes(q) ||
      String(v.epic || '').toLowerCase().includes(q) ||
      String(v.mobile1 || '').includes(q)
    );
  }
  spFilteredVoters = list;
  currentSpPage = 1;
  updateSpPageSelectOptions();
  renderSprintPreview();
}

function spFilterStatus(status) {
  const sec = document.getElementById('sp-section-select')?.value || 'all';
  spFilterSection(sec);
}

function spSearchLive(q) {
  const sec = document.getElementById('sp-section-select')?.value || 'all';
  spFilterSection(sec);
}

function generateSpSingleA4PageHTML(pageVoters, pageNo, totalPages) {
  const firstSno = pageVoters.length > 0 ? pageVoters[0].sno : '-';
  const lastSno = pageVoters.length > 0 ? pageVoters[pageVoters.length - 1].sno : '-';

  let rowsHtml = '';
  pageVoters.forEach((v) => {
    const isDead = (v.voterStatus === 'मृत' || v.voterStatus === 'dead' || v.voterStatus === 'Dead');
    const relation = getPrintRelationEnglish(v);
    const m1 = v.mobile1 ? `<span style="color:#1e3a8a; font-weight:800;">${v.mobile1}</span>` : `<span style="color:#94a3b8;">-</span>`;
    const aadh = v.aadharNo ? `<span style="color:#059669; font-weight:700; font-family:monospace;">${v.aadharNo}</span>` : `<span style="color:#94a3b8;">-</span>`;
    const photoSrc = getVoterPhotoUrl(v);

    rowsHtml += `
      <tr class="${isDead ? 'sp-voter-dead' : ''}">
        <td style="text-align:center;"><span class="sp-badge-sno" style="color:#dc2626 !important; font-weight:900;">${v.sno || '-'}</span></td>
        <td style="text-align:center;"><span class="sp-badge-house">${v.houseNo || '-'}</span></td>
        <td style="text-align:center; padding:1px;">
          <img src="${photoSrc}" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;" style="width:20px; height:24px; object-fit:cover; border-radius:2px; border:1px solid #cbd5e1; display:inline-block; vertical-align:middle;">
        </td>
        <td style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          <span class="sp-name-hi">${v.nameHindi || '-'}</span>${v.nameEnglish ? ` <span class="sp-name-en">(${v.nameEnglish})</span>` : ''}${isDead ? ' <span class="sp-dead-badge">❌DEAD</span>' : ''}
        </td>
        <td style="color:#1e293b; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(relation)}</td>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${v.dob || '-'} / ${getPrintGenderShortEn(v)}</td>
        <td style="font-family:monospace; font-weight:800; color:#0369a1; text-align:center; white-space:nowrap;">${v.epic || '-'}</td>
        <td style="text-align:center; white-space:nowrap;">${m1}</td>
        <td style="text-align:center; white-space:nowrap;">${aadh}</td>
        <td class="no-print" style="text-align:center; white-space:nowrap;">
          <button type="button" class="btn btn-primary btn-sm" onclick="openEditModal('${escapeHtml(v.id)}')" style="padding:1px 5px; font-size:10px;" title="Update"><i class="fa-solid fa-pen"></i></button>
          <button type="button" class="btn btn-danger btn-sm" onclick="openDeleteModal('${escapeHtml(v.id)}', '${escapeHtml((v.nameHindi || '').replace(/'/g, "\\'"))}', '${escapeHtml(v.epic || '')}')" style="padding:1px 5px; font-size:10px;" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
        </td>
      </tr>
    `;
  });

  return `
    <div class="sp-a4-page">
      <div class="sp-header">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2.5px solid #1e3a8a; padding-bottom:5px; margin-bottom:5px;">
          <div>
            <div style="font-size:13.5px; font-weight:900; color:#1e3a8a; letter-spacing:0.3px;">
              भारत निर्वाचन आयोग &bull; निर्वाचक नामावली 2027 S20 राजस्थान &bull; भाग संख्या 30-राजलदेसर
            </div>
            <div style="font-size:11px; font-weight:700; color:#334155; margin-top:2px;">
              विधान सभा: 23-रतनगढ़ | संसदीय: 3-चूरू | <b>सरल क्रमांक अनुसार सघन नामावली (20-25 प्रति पृष्ठ)</b>
            </div>
          </div>
          <div style="text-align:right;">
            <span style="background:#2563eb; color:white; font-size:12px; font-weight:900; padding:3px 10px; border-radius:4px; display:inline-block;">
              पृष्ठ ${pageNo} / ${totalPages}
            </span>
            <div style="font-size:11px; color:#1e40af; font-weight:800; margin-top:3px;">
              क्रमांक: <b>${firstSno}</b> से <b>${lastSno}</b>
            </div>
          </div>
        </div>
      </div>

      <div style="flex:1;">
        <table class="sp-table">
          <thead>
            <tr>
              <th class="col-auto-fit">S.No.</th>
              <th class="col-auto-fit">House No</th>
              <th class="col-auto-fit">Photo</th>
              <th class="col-auto-expand" style="text-align:left;">Voter Name (HI / EN)</th>
              <th class="col-auto-expand" style="text-align:left;">Father / Husband</th>
              <th class="col-auto-fit">DOB / Gender</th>
              <th class="col-auto-fit">EPIC ID</th>
              <th class="col-auto-fit">Mob No</th>
              <th class="col-auto-fit">Aadhar No</th>
              <th class="col-auto-fit no-print">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>

      <div class="sp-footer" style="display:flex; justify-content:space-between; align-items:center; border-top:1.5px solid #cbd5e1; padding-top:4px; margin-top:4px; font-size:10px; color:#475569;">
        <div><b>भाग संख्या 30-राजलदेसर</b> &bull; पृष्ठ ${pageNo} / ${totalPages} &bull; इस पृष्ठ पर कुल: <b>${pageVoters.length}</b> मतदाता</div>
        <div>प्रकाशन: 12-11-2026 &bull; हस्ताक्षर BLO / निर्वाचक रजिस्ट्रीकरण अधिकारी: .................................</div>
      </div>
    </div>
  `;
}

function renderSprintPreview(renderAll = false) {
  const container = document.getElementById('sprintScreenContainer');
  if (!container) return;

  if (spFilteredVoters.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 50px 20px; background: white; border-radius: 8px; border: 1px dashed #cbd5e1; width: 100%; max-width: 600px;">
        <i class="fa-solid fa-users-slash" style="font-size: 40px; color: #94a3b8; margin-bottom: 10px;"></i>
        <h4 style="color: #475569;">कोई मतदाता नहीं मिला</h4>
        <p style="color: #64748b; font-size: 13px;">कृपया फ़िल्टर या खोज शब्द बदलकर पुनः प्रयास करें।</p>
      </div>
    `;
    return;
  }

  spTotalPages = Math.ceil(spFilteredVoters.length / spPerPage) || 1;

  if (renderAll) {
    let pagesHtml = '';
    for (let p = 1; p <= spTotalPages; p++) {
      const s = (p - 1) * spPerPage;
      const slice = spFilteredVoters.slice(s, s + spPerPage);
      pagesHtml += generateSpSingleA4PageHTML(slice, p, spTotalPages);
    }
    container.innerHTML = pagesHtml;
  } else {
    const s = (currentSpPage - 1) * spPerPage;
    const slice = spFilteredVoters.slice(s, s + spPerPage);
    container.innerHTML = generateSpSingleA4PageHTML(slice, currentSpPage, spTotalPages);
  }
}

function printSprintAll() {
  const printArea = document.getElementById('sprintPrintArea');
  if (!printArea || spFilteredVoters.length === 0) return;

  const styleEl = setA4PrintOrientation('portrait', '5mm 6mm');
  // Continuous A4 flow: fills the entire printable A4 sheet before breaking to the next page
  printArea.innerHTML = generateContinuousA4FlowHTML(spFilteredVoters, 'सरल क्रमांक अनुसार मतदाता सूची (A4 Auto-Fill)', 'sp');

  document.body.classList.remove('printing-list', 'printing-slip', 'printing-all-slips', 'printing-voterlist-24', 'printing-pwd-list', 'printing-age-list', 'printing-housewise-list', 'printing-houseprint');
  document.body.classList.add('printing-sprint');

  setTimeout(() => {
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-sprint');
      printArea.innerHTML = '';
      if (styleEl) styleEl.innerHTML = '';
    }, 1000);
  }, 400);
}

function printSprintCurrent() {
  const printArea = document.getElementById('sprintPrintArea');
  if (!printArea) return;

  let styleEl = document.getElementById('printPageOrientationStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'printPageOrientationStyle';
    document.head.appendChild(styleEl);
  }
  styleEl.innerHTML = '@media print { @page { size: A4 portrait !important; margin: 5mm 6mm !important; } }';

  const totalPages = Math.ceil(spFilteredVoters.length / spPerPage) || 1;
  const s = (currentSpPage - 1) * spPerPage;
  const slice = spFilteredVoters.slice(s, s + spPerPage);

  printArea.innerHTML = generateSpSingleA4PageHTML(slice, currentSpPage, totalPages);

  document.body.classList.remove('printing-list', 'printing-slip', 'printing-all-slips', 'printing-voterlist-24', 'printing-pwd-list', 'printing-age-list', 'printing-housewise-list', 'printing-houseprint');
  document.body.classList.add('printing-sprint');

  setTimeout(() => {
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-sprint');
      printArea.innerHTML = '';
      if (styleEl) styleEl.innerHTML = '';
    }, 1000);
  }, 400);
}

// ============================================================
// TAB 8: DATA VERIFICATION & IMAGE MATCH (डेटा मिलान व सत्यापन)
// ============================================================
let currentVerifIndex = 0;
let currentVerifVoter = null;
let sirImagesList = [];
let sirMapping = {};
let verifZoom = 1.0;
let verifRotate = 0;
let isVerifKeyBound = false;

async function initVerificationPage() {
  const voters = await loadAllVotersForList();
  voters.sort((a, b) => (parseInt(a.sno) || 0) - (parseInt(b.sno) || 0));

  // Load sir images list
  try {
    const res = await fetch('/api/sir/images');
    const data = await res.json();
    sirImagesList = data.files || [];
    populateVerifImagesDropdown();
  } catch (e) {
    console.error('Error loading sir images:', e);
  }

  // Load sir mapping
  try {
    const res = await fetch('/api/sir/mapping');
    const data = await res.json();
    sirMapping = data.mapping || {};
  } catch (e) {
    console.error('Error loading sir mapping:', e);
  }

  // Keyboard navigation
  if (!isVerifKeyBound) {
    document.addEventListener('keydown', (e) => {
      const verifTab = document.getElementById('view-verification');
      if (!verifTab || verifTab.style.display === 'none') return;

      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        verifNavVoter(-1);
      } else if (e.key === 'ArrowRight') {
        verifNavVoter(1);
      }
    });
    isVerifKeyBound = true;
  }

  if (currentVerifIndex >= voters.length) currentVerifIndex = 0;
  verifLoadVoter(currentVerifIndex);
}

function populateVerifImagesDropdown() {
  const select = document.getElementById('verifImageSelect');
  if (!select) return;
  let opts = '<option value="">(सर फ़ोल्डर इमेज चुनें / Select Image...)</option>';
  sirImagesList.forEach((fname, i) => {
    opts += `<option value="${fname}">[${i + 1}] ${fname}</option>`;
  });
  select.innerHTML = opts;
}

async function verifLoadVoter(index) {
  const voters = await loadAllVotersForList();
  if (index < 0) index = 0;
  if (index >= voters.length) index = voters.length - 1;

  currentVerifIndex = index;
  const v = voters[index];
  currentVerifVoter = v;

  document.getElementById('verif-current-pos').textContent = `क्रमांक: ${v.sno} (${index + 1} / ${voters.length})`;
  document.getElementById('verifDispNameHindi').textContent = v.nameHindi || '-';
  document.getElementById('verifDispNameEng').textContent = v.nameEnglish ? `(${v.nameEnglish})` : '';
  document.getElementById('verifDispSno').textContent = `क्र.सं. ${v.sno || '-'}`;
  document.getElementById('verifDispEpic').textContent = `EPIC: ${v.epic || '-'}`;
  document.getElementById('verifDispHouse').textContent = `मकान: ${v.houseNo || '-'}`;

  const imgEl = document.getElementById('verifVoterImg');
  if (imgEl) {
    imgEl.src = getVoterPhotoUrl(v);
  }

  document.getElementById('verif-id').value = v.id || '';
  document.getElementById('verif-nameHindi').value = v.nameHindi || '';
  document.getElementById('verif-nameEnglish').value = v.nameEnglish ? v.nameEnglish.toUpperCase() : '';
  document.getElementById('verif-epic').value = v.epic || '';
  document.getElementById('verif-houseNo').value = v.houseNo || '';
  document.getElementById('verif-fatherHindi').value = v.fatherHindi || '';
  document.getElementById('verif-husbandHindi').value = v.husbandHindi || '';
  document.getElementById('verif-motherHindi').value = v.motherHindi || '';
  document.getElementById('verif-dob').value = v.dob || '';
  const verifCalcAge = calculateAgeFromDob(v.dob);
  document.getElementById('verif-age').value = (verifCalcAge !== null ? verifCalcAge : (v.age || ''));
  document.getElementById('verif-gender').value = v.gender || 'पुरुष';
  if (document.getElementById('verif-voterStatus')) document.getElementById('verif-voterStatus').value = v.voterStatus || 'जीवित';
  document.getElementById('verif-mobile1').value = v.mobile1 ? String(v.mobile1).replace(/\D/g, '').slice(0, 10) : '';
  document.getElementById('verif-mobile2').value = v.mobile2 ? String(v.mobile2).replace(/\D/g, '').slice(0, 10) : '';
  document.getElementById('verif-aadharNo').value = v.aadharNo ? String(v.aadharNo).replace(/\D/g, '').slice(0, 12) : '';
  document.getElementById('verif-disability').value = v.disability || 'No';
  document.getElementById('verif-anubhag').value = v.anubhagNameAddress || `अनुभाग ${v.anubhag || '-'}`;

  // Trigger input event to update live badges and age auto-calculation
  ['verif-mobile1', 'verif-mobile2', 'verif-aadharNo', 'verif-dob'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.dispatchEvent(new Event('input'));
  });

  let linkedImage = v.sirImage || sirMapping[String(v.sno)] || null;
  const badge = document.getElementById('verifMatchBadge');
  const select = document.getElementById('verifImageSelect');
  const imgWrapper = document.getElementById('verifImgWrapper');
  const noImgNotice = document.getElementById('verifNoImageNotice');
  const nameLabel = document.getElementById('verifImgFilename');

  if (linkedImage && sirImagesList.includes(linkedImage)) {
    // Show image ONLY when matched!
    badge.className = 'badge';
    badge.style.background = '#16a34a';
    badge.style.color = 'white';
    badge.innerHTML = `<i class="fa-solid fa-circle-check"></i> EPIC मैच इमेज लिंक है`;
    if (select) select.value = linkedImage;
    if (imgWrapper) imgWrapper.style.display = 'inline-block';
    if (noImgNotice) noImgNotice.style.display = 'none';
    verifDisplayImage(linkedImage);
  } else {
    // Blank state when NOT matched!
    badge.className = 'badge';
    badge.style.background = '#475569';
    badge.style.color = '#cbd5e1';
    badge.innerHTML = `<i class="fa-solid fa-eye-slash"></i> कोई इमेज मैच नहीं (Blank)`;
    
    if (select) select.value = '';
    if (imgWrapper) imgWrapper.style.display = 'none';
    if (noImgNotice) {
      noImgNotice.style.display = 'flex';
      const desc = document.getElementById('verifNoImgDesc');
      if (desc) {
        desc.innerHTML = `क्र.सं. <strong>${v.sno}</strong> (${v.nameHindi}) &bull; EPIC: <strong style="font-family:monospace; color:#38bdf8;">${v.epic || '-'}</strong> की कोई इमेज अभी मैच नहीं हुई है।`;
      }
    }
    const img = document.getElementById('verifSirImg');
    if (img) img.src = '';
    if (nameLabel) nameLabel.textContent = '(कोई इमेज लिंक नहीं)';
  }

  const jumpSno = document.getElementById('verifJumpSno');
  if (jumpSno) jumpSno.value = v.sno || '';
  const jumpEpic = document.getElementById('verifJumpEpic');
  if (jumpEpic) jumpEpic.value = v.epic || '';
}

function verifDisplayImage(filename) {
  if (!filename) return;
  const img = document.getElementById('verifSirImg');
  const nameLabel = document.getElementById('verifImgFilename');
  const imgWrapper = document.getElementById('verifImgWrapper');
  const noImgNotice = document.getElementById('verifNoImageNotice');

  if (imgWrapper) imgWrapper.style.display = 'inline-block';
  if (noImgNotice) noImgNotice.style.display = 'none';

  if (img) {
    img.src = `/sir-images/${encodeURIComponent(filename)}`;
  }
  if (nameLabel) {
    nameLabel.textContent = filename;
    nameLabel.title = filename;
  }
  verifResetZoom();
}

function verifOnImageSelectChange() {
  const select = document.getElementById('verifImageSelect');
  if (select && select.value) {
    verifDisplayImage(select.value);
  }
}

async function verifLinkCurrentImage() {
  if (!currentVerifVoter) return;
  const select = document.getElementById('verifImageSelect');
  const filename = select ? select.value : '';
  if (!filename) {
    alert('कृपया पहले कोई इमेज चुनें।');
    return;
  }

  try {
    const res = await fetch('/api/sir/mapping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sno: currentVerifVoter.sno, filename })
    });
    if (res.ok) {
      sirMapping[String(currentVerifVoter.sno)] = filename;
      currentVerifVoter.sirImage = filename;
      
      const badge = document.getElementById('verifMatchBadge');
      if (badge) {
        badge.className = 'badge';
        badge.style.background = '#16a34a';
        badge.style.color = 'white';
        badge.innerHTML = `<i class="fa-solid fa-circle-check"></i> इमेज लिंक हो गई`;
      }
      alert(`क्र.सं. ${currentVerifVoter.sno} (${currentVerifVoter.nameHindi}) को इमेज '${filename}' से सफलतापूर्वक लिंक कर दिया गया है।`);
    } else {
      alert('इमेज लिंक करने में समस्या आई।');
    }
  } catch (e) {
    console.error('Error linking image:', e);
    alert('त्रुटि: इमेज लिंक नहीं हो सकी।');
  }
}

function verifNavVoter(delta) {
  verifLoadVoter(currentVerifIndex + delta);
}

async function verifJumpToSno() {
  const snoVal = parseInt(document.getElementById('verifJumpSno')?.value);
  if (!snoVal) return;
  const voters = await loadAllVotersForList();
  const idx = voters.findIndex(v => v.sno === snoVal);
  if (idx !== -1) {
    verifLoadVoter(idx);
  } else {
    alert(`क्रमांक ${snoVal} नहीं मिला।`);
  }
}

async function verifJumpToEpic() {
  const epicVal = (document.getElementById('verifJumpEpic')?.value || '').trim().toUpperCase();
  if (!epicVal) return;
  const voters = await loadAllVotersForList();
  const cleanEpic = epicVal.replace(/\s+/g, '');
  const idx = voters.findIndex(v => (v.epic || '').replace(/\s+/g, '').toUpperCase().includes(cleanEpic));
  if (idx !== -1) {
    verifLoadVoter(idx);
  } else {
    alert(`EPIC नंबर '${epicVal}' नहीं मिला।`);
  }
}

async function verifSaveVoter(e) {
  if (e) e.preventDefault();
  if (!currentVerifVoter) return;

  // Strict Validation: Mobile must be 10 digits, Aadhaar must be 12 digits
  const vm1 = document.getElementById('verif-mobile1').value.replace(/\D/g, '');
  if (vm1 && vm1.length !== 10) {
    alert(`⚠️ मोबाइल नंबर 1 पूरे 10 अंकों का होना चाहिए! (आपने ${vm1.length} अंक लिखे हैं)`);
    document.getElementById('verif-mobile1').focus();
    return;
  }
  const vm2 = document.getElementById('verif-mobile2').value.replace(/\D/g, '');
  if (vm2 && vm2.length !== 10) {
    alert(`⚠️ मोबाइल नंबर 2 पूरे 10 अंकों का होना चाहिए! (आपने ${vm2.length} अंक लिखे हैं)`);
    document.getElementById('verif-mobile2').focus();
    return;
  }
  const vaadh = document.getElementById('verif-aadharNo').value.replace(/\D/g, '');
  if (vaadh && vaadh.length !== 12) {
    alert(`⚠️ आधार नंबर पूरे 12 अंकों का होना चाहिए! (आपने ${vaadh.length} अंक लिखे हैं)`);
    document.getElementById('verif-aadharNo').focus();
    return;
  }

  const id = document.getElementById('verif-id').value;
  const payload = {
    sno: currentVerifVoter.sno,
    nameHindi: document.getElementById('verif-nameHindi').value.trim(),
    nameEnglish: document.getElementById('verif-nameEnglish').value.trim().toUpperCase() || null,
    epic: document.getElementById('verif-epic').value.trim().toUpperCase(),
    houseNo: document.getElementById('verif-houseNo').value.trim(),
    fatherHindi: document.getElementById('verif-fatherHindi').value.trim() || null,
    husbandHindi: document.getElementById('verif-husbandHindi').value.trim() || null,
    motherHindi: document.getElementById('verif-motherHindi').value.trim() || null,
    dob: formatDobValue(document.getElementById('verif-dob').value.trim(), true) || null,
    age: parseInt(document.getElementById('verif-age').value) || (calculateAgeFromDob(formatDobValue(document.getElementById('verif-dob').value.trim(), true)) || null),
    gender: document.getElementById('verif-gender').value,
    voterStatus: document.getElementById('verif-voterStatus') ? document.getElementById('verif-voterStatus').value : 'जीवित',
    mobile1: document.getElementById('verif-mobile1').value.replace(/\D/g, '').slice(0, 10) || null,
    mobile2: document.getElementById('verif-mobile2').value.replace(/\D/g, '').slice(0, 10) || null,
    aadharNo: document.getElementById('verif-aadharNo').value.replace(/\D/g, '').slice(0, 12) || null,
    disability: document.getElementById('verif-disability').value
  };

  try {
    const confirmed = await askActionConfirmation({
      title: 'सत्यापन संशोधन पुष्टि (Confirm Update)',
      headerBg: 'linear-gradient(135deg, #1d4ed8, #0284c7)',
      okText: 'हाँ, Approval में भेजें',
      okBtnClass: 'btn btn-primary',
      bodyHtml: `<div style="font-weight:700;">क्या आप <b>क्र.सं. ${escapeHtml(payload.sno || '-')} (${escapeHtml(payload.nameHindi)})</b> के बदलावों को Approval Tab में भेजना चाहते हैं?</div>`
    });
    if (!confirmed) return false;

    const res = await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', targetId: id, payload })
    });
    if (res.ok) {
      await fetchStats();
      alert(`✅ क्र.सं. ${payload.sno || '-'} (${payload.nameHindi}) का Update अनुरोध Approval Tab में भेज दिया गया है!`);
      return true;
    } else {
      const err = await res.json();
      alert('अपडेट सुरक्षित करने में समस्या आई: ' + (err.error || ''));
      return false;
    }
  } catch (err) {
    console.error('Error saving verif voter:', err);
    alert('त्रुटि: ' + err.message);
    return false;
  }
}

async function verifSaveAndNext() {
  const success = await verifSaveVoter();
  if (success) {
    verifNavVoter(1);
  }
}

function verifApplyTransform() {
  const wrapper = document.getElementById('verifImgWrapper');
  const zoomText = document.getElementById('verifImgZoomLevel');
  if (wrapper) {
    wrapper.style.transform = `scale(${verifZoom}) rotate(${verifRotate}deg)`;
  }
  if (zoomText) {
    zoomText.textContent = `ज़ूम: ${Math.round(verifZoom * 100)}%`;
  }
}

function verifZoomImage(delta) {
  verifZoom = Math.max(0.3, Math.min(4.0, verifZoom + delta));
  verifApplyTransform();
}

function verifRotateImage(deg) {
  verifRotate = (verifRotate + deg) % 360;
  verifApplyTransform();
}

function verifResetZoom() {
  verifZoom = 1.0;
  verifRotate = 0;
  verifApplyTransform();
}

function verifOpenImageNewTab() {
  const select = document.getElementById('verifImageSelect');
  const filename = select ? select.value : '';
  if (filename) {
    window.open(`/sir-images/${encodeURIComponent(filename)}`, '_blank');
  }
}

function verifNavImage(delta) {
  if (sirImagesList.length === 0) return;
  const select = document.getElementById('verifImageSelect');
  const curFname = select ? select.value : '';
  let curIdx = sirImagesList.indexOf(curFname);
  if (curIdx === -1) curIdx = 0;

  let nextIdx = curIdx + delta;
  if (nextIdx < 0) nextIdx = sirImagesList.length - 1;
  if (nextIdx >= sirImagesList.length) nextIdx = 0;

  const nextFile = sirImagesList[nextIdx];
  if (select) select.value = nextFile;
  verifDisplayImage(nextFile);
}


// ============================================================
// AUTOMATIC ENGLISH TO HINDI TRANSLITERATION BINDINGS
// ============================================================
function initTransliterationBindings() {
  if (typeof bindTransliteration !== 'function') return;

  // 1. Quick Update Form
  bindTransliteration('quick-nameEnglish', 'quick-nameHindi');
  bindTransliteration('quick-fatherEnglish', 'quick-fatherHindi');
  bindTransliteration('quick-motherEnglish', 'quick-motherHindi');
  bindTransliteration('quick-husbandEnglish', 'quick-husbandHindi');

  // 2. Verification Form
  bindTransliteration('verif-nameEnglish', 'verif-nameHindi');
  bindTransliteration('verif-fatherEnglish', 'verif-fatherHindi');
  bindTransliteration('verif-motherEnglish', 'verif-motherHindi');
  bindTransliteration('verif-husbandEnglish', 'verif-husbandHindi');

  // 3. Add / Edit Modal Form
  bindTransliteration('form-nameEnglish', 'form-nameHindi');
  bindTransliteration('form-fatherEnglish', 'form-fatherHindi');
  bindTransliteration('form-motherEnglish', 'form-motherHindi');
  bindTransliteration('form-husbandEnglish', 'form-husbandHindi');
}

// ============================================================
// BACKUP EXPORT & IMPORT (WITH PHOTO, DOCUMENT 1, DOCUMENT 2)
// ============================================================
let parsedBackupPayload = null;

function openBackupModal() {
  parsedBackupPayload = null;
  const f = document.getElementById('backupImportFile');
  if (f) f.value = '';
  const prev = document.getElementById('backupImportPreview');
  if (prev) { prev.style.display = 'none'; prev.innerHTML = ''; }
  const prog = document.getElementById('backupProgressBox');
  if (prog) { prog.style.display = 'none'; prog.innerHTML = ''; }
  const btn = document.getElementById('btnImportBackup');
  if (btn) btn.disabled = true;
  const modal = document.getElementById('backupModal');
  if (modal) modal.style.display = 'flex';
}

function closeBackupModal() {
  const modal = document.getElementById('backupModal');
  if (modal) modal.style.display = 'none';
}

function setBackupProgress(msg, isError = false) {
  const prog = document.getElementById('backupProgressBox');
  if (!prog) return;
  prog.style.display = 'block';
  prog.style.background = isError ? '#fef2f2' : '#fefce8';
  prog.style.borderColor = isError ? '#fca5a5' : '#fde047';
  prog.style.color = isError ? '#b91c1c' : '#854d0e';
  prog.innerHTML = msg;
}

async function exportBackupBundle(includePhotos = true) {
  setBackupProgress(`<i class="fa-solid fa-spinner fa-spin"></i> बैकअप तैयार किया जा रहा है (${includePhotos ? 'Data + Photos + Doc1 + Doc2' : 'Data + Doc1 + Doc2'})... कृपया प्रतीक्षा करें।`);
  try {
    const res = await fetch(`/api/backup/export?includePhotos=${includePhotos ? '1' : '0'}`);
    if (!res.ok) throw new Error('बैकअप एक्सपोर्ट विफल रहा');
    const text = await res.text();
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voter_portal_backup_${includePhotos ? 'full_' : 'fast_'}${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setBackupProgress(`✅ बैकअप सफलतापूर्वक डाउनलोड हो गया! (फ़ाइल आकार: ${(blob.size / (1024 * 1024)).toFixed(2)} MB)`);
  } catch (err) {
    setBackupProgress(`❌ बैकअप एक्सपोर्ट त्रुटि: ${escapeHtml(err.message)}`, true);
  }
}

async function previewBackupFile(input) {
  parsedBackupPayload = null;
  const prev = document.getElementById('backupImportPreview');
  const btn = document.getElementById('btnImportBackup');
  if (btn) btn.disabled = true;
  if (!input || !input.files || input.files.length === 0) return;

  try {
    setBackupProgress('<i class="fa-solid fa-spinner fa-spin"></i> बैकअप फ़ाइल पढ़ी जा रही है...');
    const text = await input.files[0].text();
    const parsed = JSON.parse(text);
    const votersArr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.voters) ? parsed.voters : null);
    if (!votersArr) throw new Error('अमान्य बैकअप JSON फ़ाइल');

    // Preview Backup & Check for Duplicates (Single Entry Guarantee)
    const filesObj = (!Array.isArray(parsed) && parsed.files && typeof parsed.files === 'object') ? parsed.files : {};
    const fileKeys = Object.keys(filesObj);
    const photoCnt = votersArr.filter(v => Boolean(v.photo)).length;
    const doc1Cnt = votersArr.filter(v => Boolean(v.doc1)).length;
    const doc2Cnt = votersArr.filter(v => Boolean(v.doc2)).length;

    const seenInFileSno = new Set();
    const seenInFileEpic = new Set();
    let inFileDups = 0;
    votersArr.forEach(v => {
      const ep = v.epic ? String(v.epic).replace(/\s+/g, '').toUpperCase() : null;
      const sn = (v.sno !== null && v.sno !== undefined && String(v.sno).trim() !== '') ? parseInt(v.sno, 10) : null;
      if ((ep && seenInFileEpic.has(ep)) || (sn && seenInFileSno.has(sn))) inFileDups++;
      if (ep) seenInFileEpic.add(ep);
      if (sn) seenInFileSno.add(sn);
    });

    const curList = await loadAllVotersForList();
    const curSnos = new Set(curList.filter(v => v.sno !== null && v.sno !== undefined && String(v.sno).trim() !== '').map(v => parseInt(v.sno, 10)));
    const curEpics = new Set(curList.filter(v => v.epic).map(v => String(v.epic).replace(/\s+/g, '').toUpperCase()));
    let overlapCount = 0;
    votersArr.forEach(v => {
      const ep = v.epic ? String(v.epic).replace(/\s+/g, '').toUpperCase() : null;
      const sn = (v.sno !== null && v.sno !== undefined && String(v.sno).trim() !== '') ? parseInt(v.sno, 10) : null;
      if ((ep && curEpics.has(ep)) || (sn && curSnos.has(sn))) overlapCount++;
    });

    parsedBackupPayload = { voters: votersArr, files: filesObj };
    if (prev) {
      prev.style.display = 'block';
      prev.innerHTML = `
        <b>फ़ाइल जाँच सफल:</b><br>
        &bull; फ़ाइल में कुल रिकॉर्ड: <b>${votersArr.length}</b> (फ़ाइल के भीतर डुप्लीकेट: <b>${inFileDups}</b>)<br>
        &bull; मौजूदा डेटाबेस से मैच होने वाले रिकॉर्ड: <b>${overlapCount}</b> (Merge करने पर सिंगल एंट्री रहेगी — डुप्लीकेट नहीं बनेगा)<br>
        &bull; एम्बेडेड फ़ाइलें (Photos/Docs): <b>${fileKeys.length}</b><br>
        &bull; रिकॉर्ड्स: Photo (<b>${photoCnt}</b>), Document 1 (<b>${doc1Cnt}</b>), Document 2 (<b>${doc2Cnt}</b>)
      `;
    }
    if (btn) btn.disabled = false;
    setBackupProgress(inFileDups > 0
      ? `⚠️ फ़ाइल में ${inFileDups} डुप्लीकेट S.No./EPIC पाए गए — रीस्टोर/मर्ज करने पर सभी को सिंगल एंट्री में बदला जाएगा।`
      : '✅ बैकअप रीस्टोर के लिए तैयार है। कोई डुप्लीकेट टकराव नहीं।');
  } catch (err) {
    if (prev) prev.style.display = 'none';
    setBackupProgress(`❌ फ़ाइल पढ़ने में त्रुटि: ${escapeHtml(err.message)}`, true);
  }
}

async function importBackupBundle() {
  if (!parsedBackupPayload) return;
  const modeEl = document.querySelector('input[name="backupImportMode"]:checked');
  const mode = modeEl ? modeEl.value : 'replace';
  const btn = document.getElementById('btnImportBackup');
  if (btn) btn.disabled = true;
  setBackupProgress('<i class="fa-solid fa-spinner fa-spin"></i> डेटा व सभी दस्तावेज़ (photo, document1, document2) सिंगल-एंट्री जांच के साथ रीस्टोर हो रहे हैं...');

  try {
    const res = await fetch('/api/backup/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        voters: parsedBackupPayload.voters,
        files: parsedBackupPayload.files,
        mode
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Restore failed');

    allVotersListCache = null;
    await fetchStats();
    await fetchVoters();
    if (document.getElementById('view-unallotted')?.classList.contains('active')) {
      initUnallottedPage();
    }
    const warnHtml = (data.duplicateWarnings && data.duplicateWarnings.length)
      ? `<div style="margin-top:6px; font-size:12px; color:#9a3412;">⚠️ ${data.duplicateWarnings.slice(0, 3).map(escapeHtml).join('<br>')}</div>`
      : '';
    setBackupProgress(`✅ ${escapeHtml(data.message || 'रीस्टोर सफल!')}${warnHtml}`);
    alert(data.message || 'बैकअप सफलतापूर्वक रीस्टोर हो गया!');
  } catch (err) {
    setBackupProgress(`❌ रीस्टोर त्रुटि: ${escapeHtml(err.message)}`, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ============================================================
// LIVE S.NO. & EPIC DUPLICATE WARNING CHECKER
// ============================================================
async function findDuplicateSnoOrEpic({ sno, epic, excludeId }) {
  const list = await loadAllVotersForList();
  const sId = excludeId ? String(excludeId) : '';
  const cleanEpic = epic ? String(epic).replace(/\s+/g, '').toUpperCase() : '';
  const cleanSno = (sno !== null && sno !== undefined && String(sno).trim() !== '') ? parseInt(sno, 10) : null;

  let snoDup = null;
  let epicDup = null;
  if (cleanSno !== null && Number.isInteger(cleanSno) && cleanSno >= 1) {
    snoDup = list.find(v => v.sno !== null && v.sno !== undefined && parseInt(v.sno, 10) === cleanSno && String(v.id) !== sId) || null;
  }
  if (cleanEpic) {
    epicDup = list.find(v => v.epic && String(v.epic).trim().toUpperCase() === cleanEpic && String(v.id) !== sId) || null;
  }
  return { snoDup, epicDup };
}

function initLiveDuplicateChecks() {
  const pairs = [
    { snoId: 'form-sno', epicId: 'form-epic', idEl: 'form-id', snoWarn: 'form-sno-dup-warn', epicWarn: 'form-epic-dup-warn' },
    { snoId: 'quick-sno', epicId: 'quick-epic', idEl: 'quick-id', snoWarn: 'quick-sno-dup-warn', epicWarn: 'quick-epic-dup-warn' }
  ];
  pairs.forEach(({ snoId, epicId, idEl, snoWarn, epicWarn }) => {
    const snoEl = document.getElementById(snoId);
    const epicEl = document.getElementById(epicId);
    const runCheck = async () => {
      const exId = document.getElementById(idEl)?.value || '';
      const { snoDup, epicDup } = await findDuplicateSnoOrEpic({
        sno: snoEl ? snoEl.value : null,
        epic: epicEl ? epicEl.value : null,
        excludeId: exId
      });
      const sw = document.getElementById(snoWarn);
      if (sw && snoEl) {
        if (snoDup) {
          snoEl.style.borderColor = '#dc2626';
          sw.innerHTML = `<span style="color:#dc2626;"><i class="fa-solid fa-triangle-exclamation"></i> Duplicate S.No.! पहले से <b>${escapeHtml(snoDup.nameHindi || snoDup.nameEnglish || '')}</b> (${escapeHtml(snoDup.epic || '-')}) पर दर्ज है।</span>`;
        } else {
          snoEl.style.borderColor = '';
          sw.innerHTML = '';
        }
      }
      const ew = document.getElementById(epicWarn);
      if (ew && epicEl) {
        if (epicDup) {
          epicEl.style.borderColor = '#dc2626';
          ew.innerHTML = `<span style="color:#dc2626;"><i class="fa-solid fa-triangle-exclamation"></i> Duplicate EPIC! पहले से क्र.सं. <b>${escapeHtml(epicDup.sno || 'Null')}</b> (${escapeHtml(epicDup.nameHindi || '')}) पर दर्ज है।</span>`;
        } else {
          epicEl.style.borderColor = '';
          ew.innerHTML = '';
        }
      }
    };
    if (snoEl) { snoEl.addEventListener('input', runCheck); snoEl.addEventListener('blur', runCheck); }
    if (epicEl) { epicEl.addEventListener('input', runCheck); epicEl.addEventListener('blur', runCheck); }
  });
}

// ============================================================
// CONFIRMATION DIALOG & APPROVAL QUEUE CONTROLLER
// ============================================================
let pendingConfirmResolve = null;

function askActionConfirmation({ title, bodyHtml, okText = 'हाँ, Confirm करें', okBtnClass = 'btn btn-success', headerBg = 'linear-gradient(135deg, #1e3a8a, #0284c7)' }) {
  const modal = document.getElementById('actionConfirmModal');
  if (!modal) {
    return Promise.resolve(window.confirm(title || 'Confirm action?'));
  }
  const hdr = document.getElementById('actionConfirmHeader');
  if (hdr) hdr.style.background = headerBg;
  const ttl = document.getElementById('actionConfirmTitle');
  if (ttl) ttl.innerHTML = `<i class="fa-solid fa-circle-question"></i> ${escapeHtml(title)}`;
  const body = document.getElementById('actionConfirmBody');
  if (body) body.innerHTML = bodyHtml || '';
  const okBtn = document.getElementById('actionConfirmOkBtn');
  if (okBtn) {
    okBtn.className = okBtnClass;
    okBtn.innerHTML = `<i class="fa-solid fa-check"></i> ${escapeHtml(okText)}`;
  }
  modal.style.display = 'flex';
  return new Promise((resolve) => {
    pendingConfirmResolve = resolve;
  });
}

function resolveActionConfirm(result) {
  const modal = document.getElementById('actionConfirmModal');
  if (modal) modal.style.display = 'none';
  if (typeof pendingConfirmResolve === 'function') {
    const fn = pendingConfirmResolve;
    pendingConfirmResolve = null;
    fn(Boolean(result));
  }
}

let approvalAllItems = [];
let approvalFilterMode = 'all';

async function initApprovalPage() {
  const tbody = document.getElementById('approvalTableBody');
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:30px;"><i class="fa-solid fa-spinner fa-spin"></i> Approval अनुरोध लोड हो रहे हैं...</td></tr>';
  }
  try {
    const res = await fetch('/api/approvals');
    const data = await res.json();
    approvalAllItems = data.approvals || [];
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('approval-cnt-all', approvalAllItems.length);
    setTxt('approval-all-cnt', approvalAllItems.length);
    setTxt('approval-cnt-insert', data.counts?.insert || 0);
    setTxt('approval-cnt-update', data.counts?.update || 0);
    setTxt('approval-cnt-delete', data.counts?.delete || 0);
    const topBadge = document.getElementById('nav-approval-badge');
    if (topBadge) topBadge.textContent = approvalAllItems.length.toLocaleString('en-IN');
    renderApprovalTable();
  } catch (err) {
    console.error('Approval load error:', err);
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#dc2626;">लोड करने में त्रुटि।</td></tr>';
  }
}

function setApprovalFilter(mode) {
  approvalFilterMode = mode;
  ['all', 'insert', 'update', 'delete'].forEach((m) => {
    const btn = document.getElementById(`approval-filter-${m}`);
    if (btn) btn.className = `btn btn-sm approval-filter-btn ${m === mode ? 'btn-warning active' : 'btn-secondary'}`;
  });
  renderApprovalTable();
}

function renderApprovalTable() {
  const tbody = document.getElementById('approvalTableBody');
  if (!tbody) return;
  const selectAll = document.getElementById('approvalSelectAll');
  if (selectAll) selectAll.checked = false;

  let list = approvalFilterMode === 'all' ? approvalAllItems : approvalAllItems.filter(a => a.action === approvalFilterMode);
  const q = (document.getElementById('approvalSearchInput')?.value || '').trim().toLowerCase();
  if (q) {
    list = list.filter(a => {
      const ref = a.payload || a.beforeData || {};
      return (
        String(ref.nameHindi || '').toLowerCase().includes(q) ||
        String(ref.nameEnglish || '').toLowerCase().includes(q) ||
        String(ref.epic || '').toLowerCase().includes(q) ||
        String(ref.sno || '').includes(q) ||
        String(ref.houseNo || '').toLowerCase().includes(q) ||
        String(a.action || '').includes(q)
      );
    });
  }

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding:40px; color:#16a34a; font-weight:700;">
          <i class="fa-solid fa-circle-check" style="font-size:28px; display:block; margin-bottom:8px;"></i>
          कोई भी Insert / Update / Delete अनुरोध पेंडिंग नहीं है! (0 Pending)
        </td>
      </tr>
    `;
    updateApprovalSelectedCount();
    return;
  }

  tbody.innerHTML = list.map((a, idx) => {
    const ref = a.payload || a.beforeData || {};
    const safeId = escapeHtml(a.id);
    const photoSrc = getVoterPhotoUrl(ref);
    const actionBadge = a.action === 'insert'
      ? '<span class="badge" style="background:#dcfce7; color:#166534; border:1px solid #86efac; font-weight:800;">🟢 INSERT</span>'
      : (a.action === 'update'
        ? '<span class="badge" style="background:#dbeafe; color:#1e40af; border:1px solid #93c5fd; font-weight:800;">🔵 UPDATE</span>'
        : '<span class="badge" style="background:#fee2e2; color:#991b1b; border:1px solid #fca5a5; font-weight:800;">🔴 DELETE</span>');

    let diffHtml = '';
    if (a.action === 'insert') {
      diffHtml = `<div style="font-size:12px; color:#166534; font-weight:700;">नया मतदाता जोड़ना — DOB: ${escapeHtml(ref.dob || '-')}, Mob: ${escapeHtml(ref.mobile1 || '-')}</div>`;
    } else if (a.action === 'delete') {
      diffHtml = `<div style="font-size:12px; color:#991b1b; font-weight:700;">डेटाबेस से हटाने का अनुरोध (2x Confirmed)</div>`;
    } else {
      const diffs = a.changedFields || [];
      diffHtml = diffs.length === 0
        ? '<span style="color:#64748b; font-size:12px;">कोई फ़ील्ड परिवर्तन नहीं</span>'
        : diffs.map(d => `<div style="font-size:11.5px; margin-bottom:2px;"><b>${escapeHtml(d.label)}:</b> <span style="color:#dc2626; text-decoration:line-through;">${escapeHtml(String(d.oldVal).slice(0, 40))}</span> → <span style="color:#166534; font-weight:700;">${escapeHtml(String(d.newVal).slice(0, 40))}</span></div>`).join('');
    }

    const reqTime = a.requestedAt ? new Date(a.requestedAt).toLocaleString('en-IN') : '-';

    return `
      <tr>
        <td style="text-align:center;">
          <input type="checkbox" class="approval-row-cb" value="${safeId}" onchange="updateApprovalSelectedCount()" style="width:16px; height:16px; cursor:pointer;">
        </td>
        <td style="text-align:center; font-weight:700;">${idx + 1}</td>
        <td style="text-align:center;">${actionBadge}</td>
        <td style="text-align:center;"><img src="${photoSrc}" class="voter-thumbnail" alt="Voter" onerror="this.onerror=null; this.src=OFFLINE_PHOTO_FALLBACK;"></td>
        <td>
          <div style="font-weight:800; color:#0f172a;">${escapeHtml(ref.nameHindi || '-')} <span style="font-weight:600; color:#475569; font-size:11.5px;">(${escapeHtml(ref.nameEnglish || '-')})</span></div>
          <div style="font-size:12px; color:#1e3a8a; margin-top:2px;">
            <b>S.No.:</b> ${escapeHtml(ref.sno || 'Null')} &bull; <b>EPIC:</b> <span style="font-family:monospace;">${escapeHtml(ref.epic || 'Null')}</span> &bull; <b>मकान:</b> ${escapeHtml(ref.houseNo || '-')}
          </div>
        </td>
        <td style="max-width:340px;">${diffHtml}</td>
        <td style="font-size:11.5px; color:#475569; white-space:nowrap;">${escapeHtml(reqTime)}</td>
        <td class="no-print" style="white-space:nowrap;">
          <div class="action-btns">
            <button type="button" class="btn btn-success btn-sm" onclick="approveSingleItem('${safeId}')" style="font-weight:700;" title="Approve कर डेटाबेस में लागू करें">
              <i class="fa-solid fa-check"></i> Approve
            </button>
            <button type="button" class="btn btn-danger btn-sm" onclick="rejectSingleItem('${safeId}')" style="font-weight:700;" title="रद्द करें">
              <i class="fa-solid fa-xmark"></i> Reject
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
  updateApprovalSelectedCount();
}

function toggleAllApprovalCheckboxes(checked) {
  document.querySelectorAll('.approval-row-cb').forEach(cb => { cb.checked = checked; });
  updateApprovalSelectedCount();
}

function updateApprovalSelectedCount() {
  const checked = document.querySelectorAll('.approval-row-cb:checked').length;
  const el = document.getElementById('approval-selected-cnt');
  if (el) el.textContent = checked;
}

function getSelectedApprovalIds() {
  return Array.from(document.querySelectorAll('.approval-row-cb:checked')).map(cb => cb.value);
}

async function approveSingleItem(id) {
  const confirmed = await askActionConfirmation({
    title: 'Approve करने की पुष्टि करें',
    headerBg: 'linear-gradient(135deg, #15803d, #16a34a)',
    okText: 'हाँ, Approve करें',
    okBtnClass: 'btn btn-success',
    bodyHtml: '<div style="font-weight:700;">क्या आप इस अनुरोध को <b>Approve</b> करके डेटाबेस में लागू करना चाहते हैं?</div>'
  });
  if (!confirmed) return;
  await executeApproveRequest([id], false);
}

async function approveSelectedItems(approveAll = false) {
  const ids = approveAll ? approvalAllItems.map(a => a.id) : getSelectedApprovalIds();
  if (ids.length === 0) {
    alert('⚠️ कृपया Approve करने के लिए कम से कम एक आइटम चुनें (या "सभी Approve करें" चुनें)।');
    return;
  }
  const confirmed = await askActionConfirmation({
    title: `Multiple Approve पुष्टि (${ids.length} अनुरोध)`,
    headerBg: 'linear-gradient(135deg, #15803d, #16a34a)',
    okText: `हाँ, ${ids.length} Approve करें`,
    okBtnClass: 'btn btn-success',
    bodyHtml: `<div style="font-weight:700;">क्या आप चुने गए <b>${ids.length}</b> Insert/Update/Delete अनुरोधों को एक साथ <b>Approve</b> करके डेटाबेस में लागू करना चाहते हैं?</div>`
  });
  if (!confirmed) return;
  await executeApproveRequest(ids, approveAll);
}

async function executeApproveRequest(ids, approveAll) {
  try {
    const res = await fetch('/api/approvals/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, approveAll })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Approve failed');

    allVotersListCache = null;
    await fetchStats();
    fetchVoters();
    await initApprovalPage();
    if (document.getElementById('view-unallotted')?.classList.contains('active')) initUnallottedPage();

    const toast = document.getElementById('approvalToast');
    if (toast) {
      toast.style.display = 'block';
      toast.style.background = '#dcfce7';
      toast.style.color = '#166534';
      toast.style.border = '1px solid #86efac';
      toast.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${escapeHtml(data.message || 'Approved!')}${data.failed?.length ? ` (${data.failed.length} विफल: ${escapeHtml(data.failed[0].error)})` : ''}`;
      setTimeout(() => { toast.style.display = 'none'; }, 5000);
    }
  } catch (err) {
    alert('Approve त्रुटि: ' + err.message);
  }
}

async function rejectSingleItem(id) {
  const confirmed = await askActionConfirmation({
    title: 'अनुरोध रद्द (Reject) करें?',
    headerBg: '#991b1b',
    okText: 'हाँ, Reject करें',
    okBtnClass: 'btn btn-danger',
    bodyHtml: '<div style="font-weight:700;">क्या आप इस पेंडिंग अनुरोध को रद्द (Reject) करना चाहते हैं? (डेटाबेस में कोई बदलाव नहीं होगा)</div>'
  });
  if (!confirmed) return;
  await executeRejectRequest([id]);
}

async function rejectSelectedItems() {
  const ids = getSelectedApprovalIds();
  if (ids.length === 0) {
    alert('⚠️ कृपया Reject करने के लिए कम से कम एक आइटम चुनें।');
    return;
  }
  const confirmed = await askActionConfirmation({
    title: `${ids.length} अनुरोध Reject करें?`,
    headerBg: '#991b1b',
    okText: `हाँ, ${ids.length} Reject करें`,
    okBtnClass: 'btn btn-danger',
    bodyHtml: `<div style="font-weight:700;">क्या आप चुने गए <b>${ids.length}</b> पेंडिंग अनुरोधों को Reject करना चाहते हैं?</div>`
  });
  if (!confirmed) return;
  await executeRejectRequest(ids);
}

async function executeRejectRequest(ids) {
  try {
    const res = await fetch('/api/approvals/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Reject failed');
    await fetchStats();
    await initApprovalPage();
  } catch (err) {
    alert('Reject त्रुटि: ' + err.message);
  }
}
