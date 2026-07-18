// Welcome to the Jungle: on Apply/Postuler, open Company → People (recruiters)
(function () {
  if (window.__wttjApplyWired) return; window.__wttjApplyWired = true;
  const APPLY = ['apply', 'postuler', 'je postule', 'candidater', 'postulez', 'resume', 'continue', 'reprendre', 'continuer'];
  let lastTS = 0, firing = false;

  function includesAny(text, arr) { if (!text) return false; const t = text.trim().toLowerCase(); return arr.some(k => t.includes(k)); }
  function extractLinkedinUrl(href) {
    if (!href) return null;
    try {
      const u = new URL(href, location.href);
      const raw = u.href;
      if (/linkedin\.com/i.test(raw)) return raw;
      const params = ['to', 'url', 'u', 'redirect', 'dest', 'destination', 'target', 'r', 'link'];
      for (const p of params) {
        const v = u.searchParams.get(p);
        if (!v) continue;
        const dec = decodeURIComponent(v);
        if (/linkedin\.com/i.test(dec)) return dec;
      }
    } catch { }
    return null;
  }
  function toPeople(liUrl) {
    if (!liUrl) return null;
    try {
      const u = new URL(liUrl);
      const m = u.pathname.match(/\/company\/([^\/?#]+)/i);
      if (m && m[1]) return `https://www.linkedin.com/company/${m[1]}/people/?keywords=recruiter`;
    } catch { }
    return null;
  }
  function companyPeopleFromPage(fallbackName) {
    const anchors = Array.from(document.querySelectorAll('a[href*="linkedin"]'));
    for (const a of anchors) {
      const li = extractLinkedinUrl(a.getAttribute('href') || a.href || '');
      const people = toPeople(li);
      if (people) return people;
    }
    const nameEl = document.querySelector('[data-testid*="company-name"], a[href*="/companies/"], h1, h2, .c-companyHeader_name, [class*="Company"] [class*="name"]');
    const companyName = (nameEl && nameEl.textContent && nameEl.textContent.trim()) || fallbackName;
    if (companyName) return `https://www.linkedin.com/search/results/people/?keywords=recruiter%20${encodeURIComponent(companyName)}`;
    return 'https://www.linkedin.com/search/results/people/?keywords=recruiter';
  }

  function handler(e) {
    const ts = e.timeStamp || Date.now();
    if (ts - lastTS < 500) return;
    const el = e.target && e.target.closest('button, a, div[role="button"]');
    if (!el) return;
    const label = (el.innerText || el.getAttribute('aria-label') || '').toLowerCase();
    if (!includesAny(label, APPLY)) return;
    lastTS = ts;
    if (firing) return; firing = true;

    // Scrape context for custom message
    let jobTitleEl = document.querySelector('h1, [class*="JobHeader_title"]');
    let jobTitle = jobTitleEl ? jobTitleEl.innerText.trim() : '';

    let nameEl = document.querySelector('[data-testid*="company-name"], a[href*="/companies/"], .c-companyHeader_name, [class*="Company"] [class*="name"]');
    let companyName = nameEl ? nameEl.innerText.trim() : '';

    // Fallback: Try to find a LinkedIn URL on the page and extract the company name from it
    if (!companyName) {
      const anchors = Array.from(document.querySelectorAll('a[href*="linkedin"]'));
      for (const a of anchors) {
        const li = extractLinkedinUrl(a.getAttribute('href') || a.href);
        if (li) {
          const m = li.match(/\/company\/([^\/?#]+)/i);
          if (m && m[1]) {
            // "theodo-france" -> "Theodo France"
            companyName = m[1].replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
            break;
          }
        }
      }
    }

    // Fallback: Parse document title (e.g. "Job Title - Company - Welcome to the Jungle")
    if (!jobTitle || !companyName) {
      const title = document.title || '';
      const parts = title.split(' - ');
      if (parts.length >= 2) {
        if (!jobTitle) jobTitle = parts[0].replace('Offre d\'emploi ', '').trim();
        if (!companyName) companyName = parts[1].trim();
      }
    }

    if (jobTitle || companyName) {
      chrome.storage.local.set({ jobContext: { jobTitle, jobCompany: companyName } });
    } else {
      // Clear stale context if scraping fails
      chrome.storage.local.set({ jobContext: { jobTitle: '', jobCompany: '' } });
    }

    setTimeout(() => {
      try {
        const url = companyPeopleFromPage(companyName);
        chrome.runtime.sendMessage({ type: 'OPEN_PEOPLE', url }).catch(() => { });
      } catch (e) {
        // Context invalidated or other error
      } finally { setTimeout(() => { firing = false; }, 0); }
    }, 0);
  }

  ['pointerdown', 'mousedown', 'click', 'keydown'].forEach(evt => {
    document.addEventListener(evt, (e) => {
      if (evt === 'keydown') { const k = (e.key || '').toLowerCase(); if (k !== 'enter' && k !== ' ') return; }
      handler(e);
    }, { capture: true, passive: true });
  });
})();