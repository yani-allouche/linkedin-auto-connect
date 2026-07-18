// LinkedIn Jobs: on Apply/Postuler, open Company → People (recruiters) next to job tab
(function () {
  if (window.__liApplyWired_v197) return; window.__liApplyWired_v197 = true;
  const APPLY = ['apply', 'postuler', 'postulez', 'je postule', 'candidater', 'candidature', 'easy apply', 'solliciter'];
  let lastTS = 0, firing = false;

  function includesAny(text, arr) { if (!text) return false; const t = text.trim().toLowerCase(); return arr.some(k => t.includes(k)); }

  function buildPeopleUrl() {
    // Preferred: company link on job top card
    const a = document.querySelector('a[href*="/company/"]');
    if (a) {
      const href = a.getAttribute('href') || '';
      const m = href.match(/\/company\/([^\/\?]+)/);
      if (m) return `https://www.linkedin.com/company/${m[1]}/people/?keywords=recruiter`;
    }
    // Fallback: company name element
    const nameEl = document.querySelector('.topcard__org-name-link, .topcard__flavor-row a, a[data-test-company-url]');
    if (nameEl && nameEl.textContent) {
      const q = encodeURIComponent(nameEl.textContent.trim());
      return `https://www.linkedin.com/search/results/people/?keywords=recruiter%20${q}`;
    }
    // Final fallback: generic recruiter search
    return 'https://www.linkedin.com/search/results/people/?keywords=recruiter';
  }

  function handler(e) {
    const ts = e.timeStamp || Date.now();
    if (ts - lastTS < 500) return;
    const btn = e.target && e.target.closest('button, a, div[role="button"]');
    if (!btn) return;
    const label = (btn.innerText || btn.getAttribute('aria-label') || '').toLowerCase();
    if (!includesAny(label, APPLY)) return;
    console.log('[Jobs] Apply Button Clicked:', label);
    lastTS = ts;
    if (firing) return; firing = true;
    setTimeout(() => {
      try {
        try {
          const jobTitle = document.querySelector('.job-details-jobs-unified-top-card__job-title h1')?.innerText.trim() || '';
          const jobCompany = document.querySelector('.job-details-jobs-unified-top-card__company-name a')?.innerText.trim() || '';
          chrome.storage.local.set({ jobContext: { jobTitle, jobCompany } });
          console.log('[Jobs] Stored jobContext:', { jobTitle, jobCompany });
        } catch (e) { console.warn('[Jobs] Could not extract job context', e); }
        chrome.runtime.sendMessage({ type: 'OPEN_PEOPLE', url: buildPeopleUrl() });
      }
      finally { setTimeout(() => { firing = false; }, 0); }
    }, 0);
  }

  ['pointerdown', 'mousedown', 'click', 'keydown'].forEach(evt => {
    document.addEventListener(evt, (e) => {
      if (evt === 'keydown') { const k = (e.key || '').toLowerCase(); if (k !== 'enter' && k !== ' ') return; }
      handler(e);
    }, { capture: true, passive: true });
  });
})();