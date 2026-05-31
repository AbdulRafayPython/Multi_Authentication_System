(() => {
  const form = document.getElementById('recoveryForm');
  const codeEl = document.getElementById('code');
  const msg = document.getElementById('msg');
  const btn = document.getElementById('submitBtn');

  const tempToken = sessionStorage.getItem('mas.tempToken');
  if (!tempToken) {
    window.location.href = '/index.html';
    return;
  }

  // Auto-format as user types (insert dash after 5 chars)
  codeEl.addEventListener('input', () => {
    let v = codeEl.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    v = v.replace(/-/g, '');
    if (v.length > 10) v = v.slice(0, 10);
    if (v.length > 5) v = `${v.slice(0, 5)}-${v.slice(5)}`;
    codeEl.value = v;
  });
  codeEl.focus();

  function showMessage(text, kind = 'error') {
    msg.textContent = text;
    msg.className = `message show ${kind}`;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const code = codeEl.value.trim();
    if (!/^[A-Z0-9]{5}-?[A-Z0-9]{5}$/.test(code)) {
      showMessage('Recovery codes are 10 letters/digits, like XXXXX-XXXXX.');
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Verifying…';

    try {
      const res = await fetch('/api/auth/verify-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken, code }),
      });
      const data = await res.json();

      if (!res.ok) {
        showMessage(data.error || 'Recovery code verification failed.');
        return;
      }

      sessionStorage.clear();
      localStorage.setItem('mas.session', data.token);
      localStorage.setItem('mas.user', JSON.stringify(data.user));
      if (typeof data.recoveryRemaining === 'number' && data.recoveryRemaining <= 3) {
        alert(`Heads up — you only have ${data.recoveryRemaining} unused recovery codes left. Generate new ones from the Security page.`);
      }
      window.location.href = '/dashboard.html';
    } catch {
      showMessage('Network error. Please try again.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign in with recovery code';
    }
  });
})();
