document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const errorAlert = document.getElementById('errorAlert');

  errorAlert.style.display = 'none';
  errorAlert.textContent = '';

  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to sign in');
    }

    // Success - redirect to upcoming meetings page
    window.location.href = '/meetings.html';
  } catch (err) {
    errorAlert.textContent = err.message;
    errorAlert.style.display = 'block';
  }
});

const googleMessages = {
  'not-linked': 'This Google account is not linked yet. Sign in with your password first, then link it from Account.',
  unavailable: 'Google sign-in is not configured yet.',
  failed: 'Google sign-in failed. Please try again.',
  invalid: 'Google could not verify the sign-in request. Please try again.',
  cancelled: 'Google sign-in was cancelled.',
  reauthenticate: 'Please sign in with your password before linking a Google account.'
};

const googleResult = new URLSearchParams(window.location.search).get('google');
if (googleResult && googleMessages[googleResult]) {
  const errorAlert = document.getElementById('errorAlert');
  errorAlert.textContent = googleMessages[googleResult];
  errorAlert.style.display = 'block';
}
