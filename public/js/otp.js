(() => {
  const form = document.getElementById('otpForm');
  const otpEl = document.getElementById('otp');
  const msg = document.getElementById('msg');
  const btn = document.getElementById('submitBtn');
  const timerEl = document.getElementById('timer');
  const timerLine = document.getElementById('timerLine');
  const resendBtn = document.getElementById('resendBtn');
  const emailHint = document.getElementById('emailHint');
  const instruction = document.getElementById('instruction');
  const rememberDevice = document.getElementById('rememberDevice');
  const useRecoveryBtn = document.getElementById('useRecoveryBtn');

  const tempToken = sessionStorage.getItem('mas.tempToken');
  const maskedEmail = sessionStorage.getItem('mas.maskedEmail');
  const otpMethod = sessionStorage.getItem('mas.otpMethod') || 'email';

  if (!tempToken) {
    window.location.href = '/index.html';
    return;
  }
  if (maskedEmail) emailHint.textContent = maskedEmail;

  // Adjust copy for authenticator app
  if (otpMethod === 'app') {
    instruction.innerHTML = 'Open your <strong>authenticator app</strong> and enter the current 6-digit code.';
    timerLine.style.display = 'none';
    resendBtn.style.display = 'none';
  }

  // Numeric-only + auto-submit on 6 digits
  otpEl.addEventListener('input', () => {
    otpEl.value = otpEl.value.replace(/\D/g, '').slice(0, 6);
    if (otpEl.value.length === 6) form.requestSubmit();
  });
  otpEl.focus();

  useRecoveryBtn.addEventListener('click', () => {
    window.location.href = '/recovery.html';
  });

  // Email-OTP countdown
  let remaining = 30;
  let interval = null;
  function tick() {
    timerEl.textContent = `${remaining}s`;
    timerEl.classList.toggle('danger', remaining <= 5);
    if (remaining <= 0) {
      resendBtn.disabled = false;
      clearInterval(interval);
      timerEl.textContent = 'expired';
      return;
    }
    remaining--;
  }
  if (otpMethod === 'email') {
    interval = setInterval(tick, 1000);
    tick();
  }

  function showMessage(text, kind = 'error') {
    msg.textContent = text;
    msg.className = `message show ${kind}`;
  }
  function clearMessage() { msg.className = 'message'; }

  resendBtn.addEventListener('click', async () => {
    clearMessage();
    resendBtn.disabled = true;
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        showMessage(data.error || 'Could not resend code.');
        resendBtn.disabled = false;
        return;
      }
      showMessage('A new code is on its way.', 'success');
      remaining = 30;
      clearInterval(interval);
      interval = setInterval(tick, 1000);
      tick();
    } catch {
      showMessage('Network error. Please try again.');
      resendBtn.disabled = false;
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();

    const otp = otpEl.value.trim();
    if (!/^\d{6}$/.test(otp)) {
      showMessage('Enter the 6-digit code.');
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Verifying…';

    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tempToken,
          otp,
          rememberDevice: rememberDevice.checked,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        showMessage(data.error || 'Verification failed.');
        otpEl.value = '';
        otpEl.focus();
        return;
      }

      // PIN required?
      if (data.nextStep === 'pin') {
        sessionStorage.setItem('mas.tempToken', data.tempToken);
        // remember-device choice flows through via the token
        window.location.href = '/pin.html';
        return;
      }

      // Otherwise — fully signed in
      sessionStorage.removeItem('mas.tempToken');
      sessionStorage.removeItem('mas.maskedEmail');
      sessionStorage.removeItem('mas.otpMethod');
      sessionStorage.removeItem('mas.pinRequired');
      localStorage.setItem('mas.session', data.token);
      localStorage.setItem('mas.user', JSON.stringify(data.user));
      window.location.href = '/dashboard.html';
    } catch {
      showMessage('Network error. Please try again.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Verify & continue';
    }
  });
})();
