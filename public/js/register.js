(() => {
  const form = document.getElementById('registerForm');
  const nameEl = document.getElementById('name');
  const emailEl = document.getElementById('email');
  const pwEl = document.getElementById('password');
  const confirmEl = document.getElementById('confirm');
  const msg = document.getElementById('msg');
  const btn = document.getElementById('submitBtn');
  const toggle = document.getElementById('togglePw');
  const strength = document.getElementById('strength');
  const strengthHint = document.getElementById('strengthHint');

  toggle.addEventListener('click', () => {
    pwEl.type = pwEl.type === 'text' ? 'password' : 'text';
  });

  function rate(pw) {
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw) && pw.length >= 10) score++;
    return score;
  }
  const labels = ['Too weak', 'Weak', 'Okay', 'Strong', 'Excellent'];
  pwEl.addEventListener('input', () => {
    const score = rate(pwEl.value);
    strength.setAttribute('data-level', score);
    strengthHint.textContent = pwEl.value
      ? labels[score]
      : 'Use upper + lower case, numbers, and symbols. We check against known breaches.';
  });

  function showMessage(text, kind = 'error') {
    msg.textContent = text;
    msg.className = `message show ${kind}`;
  }
  function clearMessage() { msg.className = 'message'; }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();

    const name = nameEl.value.trim();
    const email = emailEl.value.trim();
    const password = pwEl.value;
    const confirm = confirmEl.value;

    if (!name || !email || !password) {
      showMessage('All fields are required.');
      return;
    }
    if (password.length < 8) {
      showMessage('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      showMessage('Passwords do not match.');
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Creating account…';

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        showMessage(data.error || 'Registration failed.');
        return;
      }

      if (data.verificationRequired) {
        showMessage('Account created. Check your inbox for the verification link.', 'success');
      } else {
        showMessage('Account created — redirecting to sign in…', 'success');
        setTimeout(() => { window.location.href = '/index.html'; }, 1100);
      }
    } catch (err) {
      showMessage('Network error. Please try again.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Create account';
    }
  });
})();
