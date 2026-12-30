// Completes an email confirmation link opened in any browser or on a phone.
// The Confirm signup email template links here with token_hash and type.
const params = new URLSearchParams(window.location.search);
const tokenHash = params.get('token_hash');
const tokenType = params.get('type');
const messageEl = document.getElementById('message');
const homeUrl = new URL('home.html', window.location.href).href;

function showMessage(text) {
  if (messageEl) messageEl.textContent = text;
}

async function confirmEmail() {
  if (!tokenHash || !tokenType) {
    showMessage('This confirmation link is incomplete. Sign in or sign up to get a new link.');
    return;
  }

  try {
    const { error } = await supabaseClient.auth.verifyOtp({
      token_hash: tokenHash,
      type: tokenType,
    });
    if (error) {
      showMessage('This confirmation link is invalid or has expired. Sign up again to get a new link.');
      return;
    }
    showMessage('Your email is confirmed. Taking you to the site…');
    window.location.replace(homeUrl);
  } catch (error) {
    showMessage('This confirmation link could not be completed. Try again or sign up for a new link.');
  }
}

confirmEmail();
