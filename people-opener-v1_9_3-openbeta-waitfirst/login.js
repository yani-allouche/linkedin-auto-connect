const emailEl = document.getElementById('email');
const passwordEl = document.getElementById('password');
const signupBtn = document.getElementById('signup');
const signinBtn = document.getElementById('signin');
const authMsg = document.getElementById('auth-msg');

const authReset = document.getElementById('auth-reset');
const authOff = document.getElementById('auth-off');
const forgotLink = document.getElementById('forgot-link');
const backToAuthBtn = document.getElementById('back-to-auth');
const sendResetBtn = document.getElementById('send-reset');
const resetEmailEl = document.getElementById('reset-email');
const resetMsg = document.getElementById('reset-msg');

// Check if already logged in
async function checkAuth() {
    const { user } = await chrome.storage.local.get(['user']);
    if (user) {
        window.location.href = 'main.html';
    }
}
checkAuth();

const primaryBtn = document.getElementById('primary-btn');
const toggleModeBtn = document.getElementById('toggle-mode');
const toggleText = document.getElementById('toggle-text');
const loginFields = document.getElementById('login-fields'); // Wrapper if you added one, but I used granular specific IDs above. 
// Actually, looking at my HTML edit, I wrapped email/pass in login-fields too, so I need to grab that.
// But wait, the previous file didn't have 'login-fields' ID for the container of email/pass. 
// I *added* <div id="login-fields"> in the HTML edit. 
// However, the existing variable declarations at the top of the file (lines 1-5) are:
// const emailEl = document.getElementById('email');
// const passwordEl = document.getElementById('password');
// ...
// I need to update the top declarations too? 
// The tool `replace_file_content` works on a block. 
// I will replace the button logic first.

const signupFields = document.getElementById('signup-fields');
const fnameEl = document.getElementById('fname');
const lnameEl = document.getElementById('lname');
const linkedinEl = document.getElementById('linkedin');

let isSignup = false;

toggleModeBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    isSignup = !isSignup;
    if (isSignup) {
        signupFields.style.display = 'block';
        primaryBtn.textContent = 'Create Account';
        toggleText.textContent = 'Already have an account?';
        toggleModeBtn.textContent = 'Sign In';
        authMsg.textContent = '';
        // Move email/pass inputs into the view if they were separate? 
        // In my HTML structure they are always visible (in #login-fields), which is good.
    } else {
        signupFields.style.display = 'none';
        primaryBtn.textContent = 'Sign In';
        toggleText.textContent = 'New here?';
        toggleModeBtn.textContent = 'Create an account';
        authMsg.textContent = '';
    }
});

primaryBtn?.addEventListener('click', async () => {
    const email = (emailEl.value || '').trim();
    const password = (passwordEl.value || '').trim();

    if (!email || password.length < 6) {
        authMsg.textContent = 'Invalid email or password (min. 6).';
        return;
    }

    if (isSignup) {
        // Signup Flow
        const firstName = (fnameEl.value || '').trim();
        const lastName = (lnameEl.value || '').trim();
        const linkedin = (linkedinEl.value || '').trim();

        if (!firstName || !lastName) {
            authMsg.textContent = 'Please fill in all fields (LinkedIn is optional).';
            return;
        }

        authMsg.textContent = 'Creating account…';
        const res = await chrome.runtime.sendMessage({
            type: "SIGN_UP",
            email,
            password,
            data: {
                first_name: firstName,
                last_name: lastName,
                linkedin_profile: linkedin
            }
        });

        const msg = res?.error?.message || res?.msg || res?.message;
        const code = (res?.error_code || res?.code || '').toString().toLowerCase();

        if (res?.user || res?.id) {
            authMsg.textContent = 'Account created. Please sign in.';
            // Optional: Auto switch to sign in or auto login?
            // For now, let's keep it simple as per original logic, just ask to sign in.
            // Or better, switch UI back to signin
            setTimeout(() => toggleModeBtn.click(), 1500);
            return;
        }

        if (code.includes('user_already_exists') || /already.*exist/i.test(msg || '')) { authMsg.textContent = 'Account already exists. Please sign in.'; return; }
        if (code.includes('email_address_invalid')) { authMsg.textContent = 'Invalid email address.'; return; }
        if (/confirmation/i.test(msg || '')) { authMsg.textContent = 'Created. Check your email to confirm, then sign in.'; return; }
        if (/password.*6/i.test(msg || '')) { authMsg.textContent = 'Password too short (min. 6).'; return; }
        authMsg.textContent = 'Error: ' + (msg || JSON.stringify(res));

    } else {
        // Signin Flow
        authMsg.textContent = 'Signing in…';
        const res = await chrome.runtime.sendMessage({ type: "SIGN_IN", email, password });
        if (res?.access_token) {
            authMsg.textContent = 'Signed in.';
            await chrome.runtime.sendMessage({ type: "VERIFY_USER_NOW" });
            window.location.href = 'main.html';
        } else {
            authMsg.textContent = 'Error: ' + (res?.error_description || res?.error || res?.message || JSON.stringify(res));
        }
    }
});

forgotLink?.addEventListener('click', (e) => {
    e.preventDefault();
    authOff.style.display = 'none';
    authReset.style.display = '';
    if (emailEl.value) resetEmailEl.value = emailEl.value;
});

backToAuthBtn?.addEventListener('click', () => {
    authReset.style.display = 'none';
    authOff.style.display = '';
    resetMsg.textContent = '';
});

sendResetBtn?.addEventListener('click', async () => {
    const email = (resetEmailEl.value || '').trim();
    if (!email) {
        resetMsg.textContent = 'Please enter your email.';
        return;
    }
    resetMsg.textContent = 'Sending...';
    const res = await chrome.runtime.sendMessage({ type: "RESET_PASSWORD", email });
    if (res?.ok || res?.status === 200) {
        resetMsg.innerHTML = '<span class="ok">Link sent! Check your email.</span>';
    } else {
        const err = res?.error?.message || res?.msg || res?.message || 'Error sending link.';
        resetMsg.innerHTML = `<span class="bad">${err}</span>`;
    }
});
