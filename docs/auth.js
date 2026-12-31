// Login and registration logic (email + password and OAuth providers).
const emailEl = document.getElementById('email');
const passwordEl = document.getElementById('password');
const messageEl = document.getElementById('message');
const consentEl = document.getElementById('age-consent');
const consentMessage = 'Confirm that you are 13 or older and have permission if you are under 18.';
const invalidPasswordShakeClass = 'invalid-password-shake';
const captchaSelector = '#auth-captcha';
const query = new URLSearchParams(window.location.search);
const returnPage = query.get('returnTo') === 'checklist.html'
  ? 'checklist.html'
  : 'home.html';
const returnUrl = new URL(returnPage, window.location.href).href;

document.querySelectorAll('[data-auth-link]').forEach((link) => {
  const url = new URL(link.href, window.location.href);
  if (returnPage === 'checklist.html') {
    url.searchParams.set('returnTo', returnPage);
  }
  link.href = url.href;
});

function shakeInvalidPassword() {
  passwordEl.classList.remove(invalidPasswordShakeClass);
  void passwordEl.offsetWidth;
  passwordEl.classList.add(invalidPasswordShakeClass);
}

function hasRequiredConsent() {
  if (!consentEl || consentEl.checked) return true;
  messageEl.textContent = consentMessage;
  consentEl.focus();
  return false;
}

// If the user is already logged in, skip the login page
supabaseClient.auth.getSession().then(({ data: { session } }) => {
  if (session) window.location.href = returnUrl;
});

// Email sign-up and login (sends the Turnstile token; Supabase Auth must verify it)
const emailForm = document.getElementById('email-form');
const emailSubmitButton = emailForm.querySelector('button[type="submit"]');
let authRequestInFlight = false;

emailForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (authRequestInFlight) return;
  messageEl.textContent = '';
  const isSignup = e.currentTarget.dataset.authAction === 'signup';

  if (isSignup && (!emailEl.value || passwordEl.value.length < 8)) {
    messageEl.textContent = 'Add your email and choose a password with at least 8 characters.';
    return;
  }

  if (isSignup && !hasRequiredConsent()) return;

  const captchaToken = window.turnstile?.getResponse(captchaSelector);
  if (!captchaToken) {
    messageEl.textContent = 'Please wait for the security check to finish, then try again.';
    return;
  }

  authRequestInFlight = true;
  if (emailSubmitButton) emailSubmitButton.disabled = true;
  try {
    if (isSignup) {
      const { data, error } = await supabaseClient.auth.signUp({
        email: emailEl.value,
        password: passwordEl.value,
        options: { emailRedirectTo: returnUrl, captchaToken },
      });
      window.turnstile.reset(captchaSelector);
      if (error) {
        messageEl.textContent = error.message;
      } else if (data.session) {
        window.location.href = returnUrl;
      } else {
        messageEl.textContent = 'Check your inbox and spam folder to confirm your account.';
      }
      return;
    }

    const { error } = await supabaseClient.auth.signInWithPassword({
      email: emailEl.value,
      password: passwordEl.value,
      options: { captchaToken },
    });
    window.turnstile.reset(captchaSelector);
    if (error) {
      messageEl.textContent = error.message;
      const invalidCredentials = error.code === 'invalid_credentials'
        || String(error.message || '').toLowerCase() === 'invalid login credentials';
      if (invalidCredentials) shakeInvalidPassword();
    } else {
      window.location.href = returnUrl;
    }
  } finally {
    authRequestInFlight = false;
    if (emailSubmitButton) emailSubmitButton.disabled = false;
  }
});

// Continue with Google
document.getElementById('google-btn')?.addEventListener('click', async () => {
  messageEl.textContent = '';
  if (!hasRequiredConsent()) return;
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: returnUrl,
    },
  });
  if (error) messageEl.textContent = error.message;
});

// Continue with Microsoft
document.getElementById('microsoft-btn')?.addEventListener('click', async () => {
  messageEl.textContent = '';
  if (!hasRequiredConsent()) return;
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: 'azure',
    options: {
      redirectTo: returnUrl,
      scopes: 'email',
    },
  });
  if (error) messageEl.textContent = error.message;
});