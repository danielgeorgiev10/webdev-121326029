const accountAlert = document.getElementById('accountAlert');
const googleStatus = document.getElementById('googleStatus');
const linkGoogleButton = document.getElementById('linkGoogleButton');

const googleMessages = {
  linked: 'Google account linked. You can now sign in with Google.',
  'already-linked': 'That Google account is already linked to another StudyGroups account.',
  cancelled: 'Google account linking was cancelled.',
  unavailable: 'Google sign-in is not configured yet.',
  failed: 'Google account linking failed. Please try again.',
  invalid: 'Google could not verify the linking request. Please try again.',
  reauthenticate: 'Please sign in again before linking a Google account.'
};

const result = new URLSearchParams(window.location.search).get('google');
if (result && googleMessages[result]) {
  accountAlert.className = result === 'linked' ? 'alert-success' : 'alert-error';
  accountAlert.textContent = googleMessages[result];
  accountAlert.style.display = 'block';
}

fetch('/api/auth/google/status')
  .then(async (response) => {
    if (!response.ok) {
      throw new Error('Could not load account status.');
    }
    return response.json();
  })
  .then(({ linked }) => {
    googleStatus.textContent = linked
      ? 'A Google account is linked to this profile.'
      : 'No Google account is linked to this profile.';
    linkGoogleButton.hidden = linked;
  })
  .catch((error) => {
    googleStatus.textContent = error.message;
  });

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' });
  window.location.href = '/login.html';
});
