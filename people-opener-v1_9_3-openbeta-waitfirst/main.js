const toggleEl = document.getElementById('toggle');
const autoCloseEl = document.getElementById('autoclose');
const connectionLimitEl = document.getElementById('connectionLimit');
const signoutBtn = document.getElementById('signout');
const whoEl = document.getElementById('who');
const licStatus = document.getElementById('lic-status');
const customMessageEnabledEl = document.getElementById('customMessageEnabled');
const customMessageTextEl = document.getElementById('customMessageText');

// Check if logged in
async function checkAuth() {
    const { user } = await chrome.storage.local.get(['user']);
    if (!user) {
        window.location.href = 'login.html';
        return;
    }
    whoEl.textContent = user.email || user.id || 'User';
    licStatus.innerHTML = `<span class="ok">Access enabled</span>`;
}
checkAuth();

async function applyToggleConstraints(checked) {
    if (!checked) {
        autoCloseEl.checked = false;
        autoCloseEl.setAttribute('disabled', 'true');

        if (customMessageEnabledEl) {
            customMessageEnabledEl.checked = false;
            customMessageEnabledEl.setAttribute('disabled', 'true');
        }
        updateCustomMessageState();

        await chrome.storage.local.set({ autoConnectEnabled: false, autoCloseEnabled: false, customMessageEnabled: false });
    } else {
        autoCloseEl.removeAttribute('disabled');
        autoCloseEl.checked = true; // AutoClose forcé

        if (customMessageEnabledEl) {
            customMessageEnabledEl.removeAttribute('disabled');
        }

        await chrome.storage.local.set({ autoConnectEnabled: true, autoCloseEnabled: true });
    }
}

async function refreshToggles() {
    // Valeurs par défaut = true
    const { autoConnectEnabled = true, autoCloseEnabled = true, connectionLimit = 3 } = await chrome.storage.local.get(['autoConnectEnabled', 'autoCloseEnabled', 'connectionLimit']);
    toggleEl.checked = !!autoConnectEnabled;
    if (connectionLimitEl) connectionLimitEl.value = connectionLimit;
    if (!autoConnectEnabled) {
        autoCloseEl.checked = false;
        autoCloseEl.setAttribute('disabled', 'true');
        if (customMessageEnabledEl) customMessageEnabledEl.setAttribute('disabled', 'true');
    } else {
        autoCloseEl.checked = !!autoCloseEnabled;
        autoCloseEl.removeAttribute('disabled');
        if (customMessageEnabledEl) customMessageEnabledEl.removeAttribute('disabled');
    }
}
refreshToggles();

toggleEl.addEventListener('change', async () => {
    await applyToggleConstraints(toggleEl.checked);
});

autoCloseEl.addEventListener('change', async () => {
    const v = !!autoCloseEl.checked;
    await chrome.storage.local.set({ autoCloseEnabled: v });
});

connectionLimitEl?.addEventListener('change', async () => {
    const v = parseInt(connectionLimitEl.value, 10);
    await chrome.storage.local.set({ connectionLimit: v });
});

signoutBtn?.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: "SIGN_OUT" });
    window.location.href = 'login.html';
});

const DEFAULT_MESSAGE = `Bonjour {firstName},

J’espère que vous allez bien.

J’ai remarqué que vous recrutez un {jobTitle} chez {company}, et j’aimerais beaucoup en apprendre davantage sur le rôle.

Seriez-vous disponible pour un court échange dans les prochains jours ?

Merci beaucoup,`;

async function refreshCustomMessage() {
    let { customMessageEnabled = false, customMessageText = '' } = await chrome.storage.local.get(['customMessageEnabled', 'customMessageText']);

    // Initialize with default if empty
    if (!customMessageText) {
        customMessageText = DEFAULT_MESSAGE;
        await chrome.storage.local.set({ customMessageText });
    }

    if (customMessageEnabledEl) customMessageEnabledEl.checked = !!customMessageEnabled;
    if (customMessageTextEl) customMessageTextEl.value = customMessageText;
    updateCustomMessageState();
}
refreshCustomMessage();

function updateCustomMessageState() {
    const isEnabled = customMessageEnabledEl?.checked;
    if (customMessageTextEl) {
        customMessageTextEl.disabled = !isEnabled;
        customMessageTextEl.style.opacity = isEnabled ? '1' : '0.5';
    }
    document.querySelectorAll('.chip, #reset-message').forEach(btn => {
        btn.disabled = !isEnabled;
        btn.style.opacity = isEnabled ? '1' : '0.5';
        btn.style.cursor = isEnabled ? 'pointer' : 'not-allowed';
    });
}

// Custom message handlers
customMessageEnabledEl?.addEventListener('change', async () => {
    await chrome.storage.local.set({ customMessageEnabled: !!customMessageEnabledEl.checked });
    updateCustomMessageState();
});
customMessageTextEl?.addEventListener('input', async () => {
    await chrome.storage.local.set({ customMessageText: customMessageTextEl.value });
});

// Chip handlers
document.querySelectorAll('.chip').forEach(btn => {
    btn.addEventListener('click', async () => {
        if (!customMessageTextEl) return;
        const val = btn.getAttribute('data-val');
        const start = customMessageTextEl.selectionStart;
        const end = customMessageTextEl.selectionEnd;
        const text = customMessageTextEl.value;

        // Insert text at cursor
        customMessageTextEl.value = text.substring(0, start) + val + text.substring(end);

        // Move cursor after inserted text
        customMessageTextEl.selectionStart = customMessageTextEl.selectionEnd = start + val.length;
        customMessageTextEl.focus();

        // Save
        await chrome.storage.local.set({ customMessageText: customMessageTextEl.value });
    });
});

// Reset to default message
const resetMessageBtn = document.getElementById('reset-message');
resetMessageBtn?.addEventListener('click', async () => {
    if (customMessageTextEl) {
        customMessageTextEl.value = DEFAULT_MESSAGE;
        await chrome.storage.local.set({ customMessageText: DEFAULT_MESSAGE });
    }
});
