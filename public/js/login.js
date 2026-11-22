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
