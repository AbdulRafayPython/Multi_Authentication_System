(() => {
  const title = document.getElementById('title');
  const subtitle = document.getElementById('subtitle');
  const msg = document.getElementById('msg');
  const continueBtn = document.getElementById('continueBtn');

  function showMessage(text, kind) {
    msg.textContent = text;
    msg.className = `message show ${kind}`;
  }

  const params = new URLSearchParams(window.location.search);
  const token = params.get('token');

  if (!token) {
    title.textContent = 'Link is missing a token';
    subtitle.textContent = 'Please use the link from your email.';
    showMessage('No verification token in URL.', 'error');
    return;
  }

  fetch('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
    .then(async (res) => {
      const data = await res.json();
      if (!res.ok) {
        title.textContent = 'Link invalid or expired';
        subtitle.textContent = 'Sign in and request a new verification email.';
        showMessage(data.error || 'Verification failed.', 'error');
        continueBtn.style.display = 'block';
      } else {
        title.textContent = 'Email verified ✓';
        subtitle.textContent = 'You can now sign in to your MAS account.';
        showMessage(data.message || 'Email verified.', 'success');
        continueBtn.style.display = 'block';
      }
    })
    .catch(() => {
      showMessage('Network error. Please try again.', 'error');
      continueBtn.style.display = 'block';
    });
})();
