// ====== CONFIG ======
const SUPABASE_PROJECT_URL = "https://mfabyvsxeloooedaozsp.supabase.co"; // replace if different
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1mYWJ5dnN4ZWxvb29lZGFvenNwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTYxNDY4NjMsImV4cCI6MjA3MTcyMjg2M30.q6R5OvVs192xfPu9vtNVyus7ga5u2-rkJ4L9K6gGb-4"; // set your anon key
const VERIFY_USER_URL = `${SUPABASE_PROJECT_URL}/functions/v1/license-verify-user`; // optional info
const TRACK_URL = ""; // optional telemetry endpoint

async function track(event, payload = {}) {
  if (!TRACK_URL) return;
  try {
    const { jwt } = await getSession();
    await fetch(TRACK_URL, {
      method: "POST",
      headers: { "content-type": "application/json", ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
      body: JSON.stringify({ event, payload, ts: Date.now() })
    });
  } catch { }
}

async function getDeviceId() {
  let { deviceId } = await chrome.storage.local.get("deviceId");
  if (!deviceId) { deviceId = crypto.randomUUID(); await chrome.storage.local.set({ deviceId }); }
  return deviceId;
}

// ====== Supabase Auth (email/password) ======
async function supaSignUp(email, password, metaData = {}) {
  const url = `${SUPABASE_PROJECT_URL}/auth/v1/signup`;
  const body = { email, password };
  if (metaData && Object.keys(metaData).length > 0) {
    body.data = metaData;
  }

  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": SUPABASE_ANON_KEY },
    body: JSON.stringify(body)
  });
  const json = await r.json().catch(() => ({}));
  console.debug('[BG] signup status', r.status, json);
  track('signup_attempt', { ok: r.ok, status: r.status });
  return json;
}
async function supaSignIn(email, password) {
  const url = `${SUPABASE_PROJECT_URL}/auth/v1/token?grant_type=password`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": SUPABASE_ANON_KEY },
    body: JSON.stringify({ email, password })
  });
  const json = await r.json().catch(() => ({}));
  console.debug('[BG] signin status', r.status, json);
  track('signin_attempt', { ok: r.ok, status: r.status });
  return json;
}
async function supaRefresh(refresh_token) {
  const url = `${SUPABASE_PROJECT_URL}/auth/v1/token?grant_type=refresh_token`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": SUPABASE_ANON_KEY },
    body: JSON.stringify({ refresh_token })
  });
  const json = await r.json().catch(() => ({}));
  console.debug('[BG] refresh status', r.status, json);
  return json;
}
async function supaResetPassword(email) {
  const url = `${SUPABASE_PROJECT_URL}/auth/v1/recover?redirect_to=https://people-opener-reset-flow.netlify.app/reset-password.html`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": SUPABASE_ANON_KEY },
    body: JSON.stringify({ email })
  });
  const json = await r.json().catch(() => ({}));
  console.debug('[BG] reset password status', r.status, json);
  return { ok: r.ok, status: r.status, ...json };
}
async function getSession() {
  const { jwt, jwt_expires_at, refresh_token } = await chrome.storage.local.get(["jwt", "jwt_expires_at", "refresh_token"]);
  const now = Math.floor(Date.now() / 1000);
  if (jwt && jwt_expires_at && now < jwt_expires_at - 60) return { jwt, refresh_token };
  if (refresh_token) {
    const ref = await supaRefresh(refresh_token);
    if (ref?.access_token) {
      const exp = Math.floor(Date.now() / 1000) + (ref.expires_in || 3600);
      await chrome.storage.local.set({
        jwt: ref.access_token,
        jwt_expires_at: exp,
        refresh_token: ref.refresh_token || null,
        user: ref.user || null
      });
      return { jwt: ref.access_token, refresh_token: ref.refresh_token || refresh_token };
    }
  }
  return { jwt: null, refresh_token: null };
}

/**
 * Updates the 'profiles' table with the last active timestamp.
 */
async function supaUpdateActivity() {
  const { jwt } = await getSession();
  if (!jwt) {
    console.debug('[BG] Activity update skipped: no JWT');
    return;
  }

  const { user } = await chrome.storage.local.get("user");
  if (!user?.id) {
    console.debug('[BG] Activity update skipped: no user ID in storage');
    return;
  }

  console.debug('[BG] Updating activity for user:', user.id);
  const url = `${SUPABASE_PROJECT_URL}/rest/v1/profiles`;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${jwt}`,
        "Prefer": "action=upsert,resolution=merge-duplicates"
      },
      body: JSON.stringify({
        id: user.id,
        email: user.email,
        last_active_at: new Date().toISOString()
      })
    });

    if (r.ok) {
      console.debug('[BG] Activity updated successfully', r.status);
    } else {
      const text = await r.text();
      console.warn('[BG] Activity update failed', r.status, text);
    }
  } catch (e) {
    console.warn('[BG] Activity update exception', e);
  }
}

// Open beta: signed-in is enough
async function verifyUserOpenBeta() {
  const { jwt } = await getSession();
  if (!jwt) return { ok: false, message: "no_jwt" };
  try {
    const r = await fetch(VERIFY_USER_URL, { headers: { Authorization: `Bearer ${jwt}` } });
    const js = await r.json().catch(() => ({}));
    return { ok: true, meta: js };
  } catch {
    return { ok: true, meta: null };
  }
}

// recheck every 6h
const VERIFY_INTERVAL = 6 * 60 * 60 * 1000;
let lastVerify = 0;
async function scheduledVerify() {
  const now = Date.now();
  if (now - lastVerify < VERIFY_INTERVAL) return;
  lastVerify = now;
  const res = await verifyUserOpenBeta();
  await chrome.storage.local.set({ userLicenseMeta: res });
}
scheduledVerify();
setInterval(scheduledVerify, VERIFY_INTERVAL);

// ====== Messaging ======
let lastOpen = { url: null, fromTabId: null, ts: 0 };
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg?.type === "OPEN_PEOPLE" && msg.url) {
      // Check auth first
      const { jwt } = await getSession();
      if (!jwt) {
        console.debug('[BG] OPEN_PEOPLE blocked: user not logged in');
        return sendResponse?.({ ok: false, error: "not_logged_in" });
      }

      const now = Date.now();
      const fromId = sender?.tab?.id ?? -1;
      if (lastOpen.url === msg.url && lastOpen.fromTabId === fromId && (now - lastOpen.ts) < 1500) {
        return sendResponse?.({ ok: true, deduped: true });
      }
      lastOpen = { url: msg.url, fromTabId: fromId, ts: now };
      chrome.tabs.create({
        url: msg.url,
        index: (typeof sender?.tab?.index === "number") ? sender.tab.index + 1 : undefined,
        openerTabId: sender?.tab?.id,
        active: false
      });
      track('open_people', { url: msg.url });
      supaUpdateActivity(); // Track meaningful action
      return sendResponse?.({ ok: true });
    }
    if (msg?.type === "CLOSE_ME") {
      const id = sender?.tab?.id;
      if (typeof id === "number") { try { chrome.tabs.remove(id, () => { }); } catch (e) { } }
      return sendResponse?.({ ok: true });
    }

    if (msg?.type === "SIGN_UP") {
      // Pass the extra data (firstName, lastName, linkedin) to supaSignUp
      const res = await supaSignUp(msg.email, msg.password, msg.data);
      return sendResponse?.(res);
    }
    if (msg?.type === "SIGN_IN") {
      const res = await supaSignIn(msg.email, msg.password);
      if (res?.access_token) {
        const exp = Math.floor(Date.now() / 1000) + (res.expires_in || 3600);
        await chrome.storage.local.set({
          jwt: res.access_token,
          jwt_expires_at: exp,
          refresh_token: res.refresh_token || null,
          user: res.user || null
        });
        const lic = await verifyUserOpenBeta();
        await chrome.storage.local.set({ userLicenseMeta: lic });
        supaUpdateActivity(); // Track sign-in
      }
      return sendResponse?.(res);
    }
    if (msg?.type === "REPORT_CONNECTION") {
      supaUpdateActivity(); // Track successful connection request
      return sendResponse?.({ ok: true });
    }
    if (msg?.type === "SIGN_OUT") {
      await chrome.storage.local.remove(["jwt", "jwt_expires_at", "refresh_token", "user", "userLicenseMeta"]);
      return sendResponse?.({ ok: true });
    }
    if (msg?.type === "RESET_PASSWORD") {
      const res = await supaResetPassword(msg.email);
      return sendResponse?.(res);
    }
    if (msg?.type === "GET_USER_STATUS") {
      const data = await chrome.storage.local.get(["user", "jwt", "jwt_expires_at", "userLicenseMeta"]);
      return sendResponse?.(data);
    }
    if (msg?.type === "VERIFY_USER_NOW") {
      const res = await verifyUserOpenBeta();
      await chrome.storage.local.set({ userLicenseMeta: res });
      return sendResponse?.(res);
    }
  })();
  return true;
});

// Hot Reload: Refresh existing tabs on install/update
chrome.runtime.onInstalled.addListener(async () => {
  console.log('[BG] Extension installed/updated. Refreshing LinkedIn tabs...');
  const manifest = chrome.runtime.getManifest();
  for (const cs of manifest.content_scripts) {
    const matches = cs.matches.map(m => m.replace('<all_urls>', '*://*/*'));
    const tabs = await chrome.tabs.query({ url: matches });
    for (const tab of tabs) {
      if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) continue;
      console.log(`[BG] Reloading tab ${tab.id} (${tab.url})`);
      try {
        chrome.tabs.reload(tab.id);
      } catch (e) {
        console.warn(`[BG] Failed to reload tab ${tab.id}:`, e);
      }
    }
  }
});
