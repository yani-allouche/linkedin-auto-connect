// People page auto-connect (limit 5, keep clicking "Show more", optional auto-close; open beta: any signed-in user)
(function () {
  if (window.__peopleAutoConnectArmed) return; window.__peopleAutoConnectArmed = true;
  const LIMIT = 5;

  const SHOW_MORE_LABELS = [
    "Show more results", "Voir plus de résultats", "Afficher plus de résultats", "Mostrar más resultados", "Weitere Ergebnisse anzeigen", "Afficher plus de résultats"
  ];
  const I18N = {
    CONNECT: ['Connect', 'Se connecter', 'Conectar', 'Connetti', 'Verbinden', 'Connecter'],
    PENDING: ['Pending', 'En attente', 'Enviado', 'In sospeso', 'Wartet', 'Invité', 'Sent'],
    SEND: ['Send', 'Envoyer', 'Enviar', 'Senden', 'Invia', 'Send now', 'Envoyer maintenant'],
    SEND_WO_NOTE: ['Send without a note', 'Envoyer sans note', 'Enviar sin nota', 'Ohne Notiz senden', 'Invia senza nota'],
    DISMISS: ['Dismiss', 'Fermer', 'Close', 'Done', 'Terminé', 'Ignorer']
  };


  async function waitForPeopleList() {
    for (let i = 0; i < 50; i++) { // ~5 secondes max
      if (document.querySelector('.reusable-search__entity-result')) return true;
      await wait(100);
    }
    return false;
  }

  const state = { running: false, sent: 0, processed: new WeakSet(), stop: false };
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const txt = (el) => (el?.innerText || el?.textContent || el?.getAttribute?.('aria-label') || '').trim();
  const includesAny = (t, arr) => !!t && arr.some(k => t.toLowerCase().includes(k.toLowerCase()));
  const isPeoplePath = () => /\/company\/[^\/]+\/people/i.test(location.pathname);

  // Open beta: only require a signed-in user (no plan gating)
  async function licenseOK() {
    const user = await new Promise(res => chrome.runtime.sendMessage({ type: "GET_USER_STATUS" }, r => res(r)));
    return !!(user && user.jwt);
  }

  function buttons(scope) { return Array.from((scope || document).querySelectorAll('button, div[role="button"], li[role="menuitem"]')); }
  function connectButtons() {
    return buttons().filter(b => {
      const t = txt(b);
      if (!t) return false;
      if (includesAny(t, I18N.PENDING)) return false;
      return includesAny(t, I18N.CONNECT);
    }).filter(b => !state.processed.has(b));
  }
  async function clickSendConfirm(clickedBtn) {
    try {
      const settings = await chrome.storage.local.get(['customMessageEnabled', 'customMessageText']);
      if (settings && settings.customMessageEnabled) {
        console.log('[People] Custom message mode ON');
        const modal = document.querySelector('.artdeco-modal, [role="dialog"]') || document;

        // 1. Try modal (best for accuracy if open)
        let fullName = __getText(modal.querySelector('.artdeco-modal__content p span strong'))
          || __getText(modal.querySelector('.artdeco-entity-lockup__title'));

        // 2. Fallback: Scoped to the clicked card (robust against multiple results)
        if (!fullName && clickedBtn) {
          const card = clickedBtn.closest('.entity-result__item, .reusable-search__result-container, li');
          if (card) {
            fullName = __getText(card.querySelector('.entity-result__title-text span'))
              || __getText(card.querySelector('.app-aware-link span[aria-hidden="true"]'));
          }
        }

        // 3. Last resort: Global selector (risky, but better than nothing)
        if (!fullName) {
          fullName = __getText(document.querySelector('.entity-result__title-text span'))
            || __getText(document.querySelector('.app-aware-link span[aria-hidden="true"]'));
        }

        const parts = fullName.split(/\s+/);
        const firstName = parts[0];
        const lastName = parts.slice(1).join(' ') || '';

        let jobTitle = __getText(modal.querySelector('.artdeco-entity-lockup__subtitle'))
          || __getText(document.querySelector('.entity-result__primary-subtitle'));

        // 3. Company
        // On a Company People page, the company name is in the main header.
        let company = __getText(document.querySelector('.org-top-card-summary__title'))
          || __getText(document.querySelector('.org-top-card__primary-content h1'))
          || __getText(document.querySelector('.org-top-card__title'))
          || __getText(document.querySelector('.topcard__org-name-link'))
          || __getText(document.querySelector('a[data-test-company-url]'))
          || __getText(document.querySelector('.entity-result__secondary-subtitle'));

        const { jobContext } = await chrome.storage.local.get(['jobContext']);
        const finalMsg = __renderCustomMessage(settings.customMessageText || '', {
          firstName, lastName,
          jobTitle: jobContext?.jobTitle || '',
          company: company || ''
        });

        console.group(`[People] Contacting ${fullName || 'Unknown'}`);
        console.log('Extracted:', { fullName, firstName, lastName, jobTitle, company });
        console.log('Job Context:', jobContext);
        console.log('Template:', settings.customMessageText);
        console.log('Final Message:', finalMsg);
        console.groupEnd();

        // Fill textarea in modal (some modals have it visible immediately)
        const textarea = modal.querySelector('textarea');
        if (textarea) {
          textarea.value = finalMsg;
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        }

        // Open "Add a note" if present
        const addNote = __findButtonByText(modal, ['add a note', 'ajouter une note']);
        if (addNote) {
          addNote.click();
          await wait(250);
        }

        // Fill textarea (re-check in case modal structure changed after "Add a note")
        const ta = (modal.querySelector('textarea') || document.querySelector('textarea'));
        if (ta) {
          ta.focus();
          ta.value = finalMsg;
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          await wait(150);
        }

        // Click Send
        const sendBtn = __findButtonByText(modal, ['send', 'envoyer', 'send now', 'send invitation', 'envoyer maintenant']);
        if (sendBtn) {
          sendBtn.click();
          await wait(300);
          return true;
        }
        console.log('[People] Custom message: send button not found, fallback to default flow');
      }
    } catch (e) { console.warn('[People] Custom message block error', e); }

    try {
      const modal = document.querySelector('.artdeco-modal, [role="dialog"]');
      if (modal && isEmailGateModal(modal)) {
        console.log('[People] Email required, skipping recruiter');
        closeModalSafely(modal);
        await wait(200);
        return false;
      }
    } catch (e) { console.warn('skip-email guard error', e); }

    for (let i = 0; i < 100; i++) {
      const all = buttons();
      const without = all.find(b => includesAny(txt(b), I18N.SEND_WO_NOTE));
      if (without) { without.click(); return true; }
      const send = all.find(b => includesAny(txt(b), I18N.SEND));
      if (send) { send.click(); return true; }
      await wait(80);
    }
    return false;
  }
  function clickShowMoreIfAny() {
    const all = buttons();
    const more = all.find(b => SHOW_MORE_LABELS.some(lbl => (txt(b) || '').toLowerCase() === lbl.toLowerCase()));
    if (more) { more.click(); console.log('[People] clicking "Show more results"'); return true; }
    return false;
  }
  function closeAnyModal() {
    const b = buttons().find(x => includesAny(txt(x), I18N.DISMISS));
    if (b) b.click();
  }

  async function process() {
    if (state.running || state.stop) return;
    state.running = true;
    try {
      if (!await licenseOK()) { console.log('[People] sign-in required (open beta)'); return; }
      const { autoConnectEnabled = true, autoCloseEnabled = true, connectionLimit = 3 } = await chrome.storage.local.get(['autoConnectEnabled', 'autoCloseEnabled', 'connectionLimit']);
      const LIMIT = connectionLimit;
      if (!autoConnectEnabled) {
        console.log('[People] toggle OFF - will repoll for ON');
        let __tries = 0; const __guard = setInterval(async () => { const v = await chrome.storage.local.get(['autoConnectEnabled']); if (v && (v.autoConnectEnabled === true)) { clearInterval(__guard); try { process && process(); } catch (e) { } } if (++__tries > 10) { clearInterval(__guard); } }, 600); return;
      }
      if (!isPeoplePath()) { console.log('[People] waiting for people page...'); for (let i = 0; i < 20 && !isPeoplePath(); i++) { await wait(250); } if (!isPeoplePath()) { console.log('[People] still not people page, abort'); return; } }

      console.log('[People] start (limit', LIMIT, ', keep show more). AutoClose:', !!autoCloseEnabled);

      while (state.sent < LIMIT && isPeoplePath()) {
        let btns = connectButtons();
        if (btns.length === 0) {
          if (!clickShowMoreIfAny()) {
            window.scrollBy(0, Math.floor(window.innerHeight * 0.6));
            await wait(200);
          } else {
            await wait(200);
          }
          btns = connectButtons();
        }
        if (btns.length === 0) {
          if (!clickShowMoreIfAny()) { await wait(400); continue; }
          await wait(200);
          continue;
        }
        for (const b of btns) {
          if (state.sent >= LIMIT) break;
          state.processed.add(b);
          b.scrollIntoView({ behavior: 'smooth', block: 'center' });
          b.click();
          await wait(140);
          const ok = await clickSendConfirm(b);
          if (ok === false) { console.log('[People] skipped recruiter (email gate)'); closeAnyModal(); await wait(100); continue; }
          await wait(120);
          closeAnyModal();
          if (ok) {
            state.sent++;
            console.log('[People] sent', state.sent);
            chrome.runtime.sendMessage({ type: 'REPORT_CONNECTION' }).catch(() => { });
          }
        }
      }

      console.log('[People] stop. total sent =', state.sent);
      if (state.sent >= LIMIT && autoCloseEnabled) {
        try { chrome.runtime.sendMessage({ type: 'CLOSE_ME' }); } catch (e) { }
      }
    } finally {
      state.running = false;
    }
  }

  setTimeout(process, 700);
  const urlWatch = setInterval(() => {
    if (!isPeoplePath()) { state.stop = true; console.log('[People] left /people — stopping'); clearInterval(urlWatch); }
  }, 500);

  function isEmailGateModal(modal) {
    const t = ((modal && (modal.textContent || modal.innerText)) || '').toLowerCase();
    if (!t) return false;
    if (t.includes('pour vérifier que ce membre vous connaît') || t.includes('pour verifier que ce membre vous connait')) return true;
    if ((t.includes('enter') && t.includes('email') && (t.includes('connect') || t.includes('connecter')))) return true;
    if (t.includes('adresse e-mail') || t.includes('adresse email')) return true;
    const emailInput = modal.querySelector && modal.querySelector('input[type="email"], input[autocomplete="email"], input[name*="mail" i]');
    return !!emailInput;
  }

  function closeModalSafely(modal) {
    if (!modal) return false;
    const closers = [
      'button[aria-label*="Dismiss"]',
      'button[aria-label*="Fermer"]',
      '.artdeco-modal__dismiss',
      'button[aria-label*="Close"]',
      'button[aria-label*="Annuler"]'
    ];
    for (const sel of closers) {
      const el = modal.querySelector(sel);
      if (el) { el.click(); return true; }
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27, bubbles: true }));
    return false;
  }


  function __renderCustomMessage(template, data) {
    try {
      return (template || '')
        .replace(/{firstName}/gi, data.firstName || '')
        .replace(/{lastName}/gi, data.lastName || '')
        .replace(/{company}/gi, data.company || '')
        .replace(/{jobTitle}/gi, data.jobTitle || '');
    } catch (e) {
      console.warn('[People] renderCustomMessage error', e);
      return template || '';
    }
  }

  function __getText(el) {
    if (!el) return '';
    const txt = (el.innerText || el.textContent || (el.getAttribute && el.getAttribute('aria-label')) || '');
    return (txt || '').trim();
  }

  function __findButtonByText(scope, words) {
    const btns = Array.from((scope || document).querySelectorAll('button, a[role="button"]'));
    const lower = (s) => (s || '').toLowerCase();
    return btns.find(b => {
      const t = lower(__getText(b));
      return words.some(w => t.includes(lower(w)));
    });
  }
})();