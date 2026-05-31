(() => {
  const form = document.getElementById('loginForm');
  const emailEl = document.getElementById('email');
  const pwEl = document.getElementById('password');
  const msg = document.getElementById('msg');
  const btn = document.getElementById('submitBtn');
  const toggle = document.getElementById('togglePw');
  const captchaContainer = document.getElementById('captchaContainer');
  const googleBtn = document.getElementById('googleBtn');
  const orDivider = document.getElementById('orDivider');

  // OAuth error from redirect
  const params = new URLSearchParams(window.location.search);
  const oauthError = params.get('oauth_error');
  if (oauthError) {
    showMessage(`Google sign-in failed: ${oauthError.replace(/_/g, ' ')}.`, 'error');
    history.replaceState(null, '', '/index.html');
  }

  toggle.addEventListener('click', () => {
    const showing = pwEl.type === 'text';
    pwEl.type = showing ? 'password' : 'text';
    toggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });

  function showMessage(text, kind = 'error') {
    msg.textContent = text;
    msg.className = `message show ${kind}`;
  }
  function clearMessage() { msg.className = 'message'; }

  // --- Wire up Google + Turnstile based on server config ---
  let captchaWidgetId = null;
  let captchaSiteKey = null;

  fetch('/api/auth/turnstile-config')
    .then((r) => r.json())
    .then((cfg) => {
      if (cfg.siteKey) {
        captchaSiteKey = cfg.siteKey;
        renderCaptcha();
      }
    })
    .catch(() => {});

  function renderCaptcha() {
    function tryRender() {
      if (window.turnstile && captchaSiteKey) {
        captchaWidgetId = window.turnstile.render(captchaContainer, {
          sitekey: captchaSiteKey,
          theme: 'dark',
        });
      } else {
        setTimeout(tryRender, 200);
      }
    }
    tryRender();
  }

  // Show Google button if configured. Cheapest check: try the redirect endpoint
  // and see if it's a 501.
  fetch('/api/auth/google', { method: 'HEAD', redirect: 'manual' })
    .then((res) => {
      // A redirect or 0-status (opaque) means OAuth is wired up.
      if (res.status === 0 || res.status === 302 || res.type === 'opaqueredirect') {
        googleBtn.style.display = 'flex';
        orDivider.style.display = 'flex';
      }
    })
    .catch(() => {
      // Most browsers throw on opaque redirects from HEAD; treat as success.
      googleBtn.style.display = 'flex';
      orDivider.style.display = 'flex';
    });

  googleBtn.addEventListener('click', () => {
    window.location.href = '/api/auth/google';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage();

    const email = emailEl.value.trim();
    const password = pwEl.value;
    if (!email || !password) {
      showMessage('Please enter your email and password.');
      return;
    }

    const captchaToken = captchaWidgetId !== null
      ? (window.turnstile?.getResponse(captchaWidgetId) || '')
      : '';

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Signing in…';

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, captchaToken }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.needsVerification) {
          showMessage('Please verify your email. Check your inbox for the confirmation link.', 'warning');
        } else {
          showMessage(data.error || 'Login failed.');
        }
        if (captchaWidgetId !== null) window.turnstile.reset(captchaWidgetId);
        return;
      }

      sessionStorage.setItem('mas.tempToken', data.tempToken);
      sessionStorage.setItem('mas.maskedEmail', data.maskedEmail || email);
      sessionStorage.setItem('mas.otpMethod', data.otpMethod || 'email');
      sessionStorage.setItem('mas.pinRequired', String(!!data.pinRequired));
      sessionStorage.setItem('mas.trustedDevice', String(!!data.trustedDevice));

      // Trusted device + no PIN already handled server-side (token === session token).
      // Otherwise go to OTP unless we skipped straight to PIN.
      if (data.nextStep === 'pin') {
        window.location.href = '/pin.html';
      } else if (data.token) {
        // Fully signed in (trusted device, no PIN configured)
        localStorage.setItem('mas.session', data.token);
        window.location.href = '/dashboard.html';
      } else {
        window.location.href = '/otp.html';
      }
    } catch (err) {
      showMessage('Network error. Please try again.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Continue';
    }
  });
})();
