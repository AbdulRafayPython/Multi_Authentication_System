(() => {
  const form = document.getElementById('pinForm');
  const pinEl = document.getElementById('pin');
  const msg = document.getElementById('msg');
  const btn = document.getElementById('submitBtn');
  const rememberDevice = document.getElementById('rememberDevice');
  const rememberRow = document.getElementById('rememberRow');

  const tempToken = sessionStorage.getItem('mas.tempToken');
  const trusted = sessionStorage.getItem('mas.trustedDevice') === 'true';

  if (!tempToken) {
    window.location.href = '/index.html';
    return;
  }

  // If we arrived directly (trusted device skip), show the remember toggle.
  if (trusted) rememberRow.style.display = 'flex';

  pinEl.addEventListener('input', () => {
    pinEl.value = pinEl.value.replace(/\D/g, '').slice(0, 6);
  });
  pinEl.focus();

  function showMessage(text, kind = 'error') {
    msg.textContent = text;
    msg.className = `message show ${kind}`;
  }
  function clearMessage() { msg.className = 'message'; }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();

    const pin = pinEl.value;
    if (!/^\d{4,6}$/.test(pin)) {
      showMessage('Enter your 4–6 digit PIN.');
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Verifying…';

    try {
      const res = await fetch('/api/auth/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempToken,
          pin,
          rememberDevice: rememberDevice.checked,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        showMessage(data.error || 'PIN verification failed.');
        pinEl.value = '';
        pinEl.focus();
        return;
      }

      sessionStorage.removeItem('mas.tempToken');
      sessionStorage.removeItem('mas.maskedEmail');
      sessionStorage.removeItem('mas.otpMethod');
      sessionStorage.removeItem('mas.pinRequired');
      sessionStorage.removeItem('mas.trustedDevice');

      localStorage.setItem('mas.session', data.token);
      localStorage.setItem('mas.user', JSON.stringify(data.user));
      window.location.href = '/dashboard.html';
    } catch {
      showMessage('Network error. Please try again.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Verify PIN';
    }
  });
})();
