(() => {
  const nameEl = document.getElementById('userName');
  const emailEl = document.getElementById('userEmail');
  const avatarEl = document.getElementById('avatar');
  const createdAtEl = document.getElementById('createdAt');
  const expiresEl = document.getElementById('expires');
  const logoutBtn = document.getElementById('logoutBtn');
  const otpFactorText = document.getElementById('otpFactorText');
  const pinFactor = document.getElementById('pinFactor');

  const token = localStorage.getItem('mas.session');
  if (!token) {
    window.location.replace('/index.html');
    return;
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function decodeJwtExp(t) {
    try {
      const payload = JSON.parse(atob(t.split('.')[1]));
      return payload.exp ? new Date(payload.exp * 1000) : null;
    } catch { return null; }
  }

  async function loadMe() {
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) return clearAndRedirect();
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load user');

      const user = data.user;
      nameEl.textContent = user.name;
      emailEl.textContent = user.email;
      avatarEl.textContent = (user.name || '?').trim()[0].toUpperCase();
      createdAtEl.textContent = fmtDate(user.created_at);

      const exp = decodeJwtExp(token);
      if (exp) {
        expiresEl.textContent = exp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }

      // Adjust factor descriptions
      if (user.otp_method === 'app') {
        otpFactorText.innerHTML = 'Authenticator app (TOTP · RFC 6238)<small>Something you have — offline-capable.</small>';
      } else {
        otpFactorText.innerHTML = 'Email one-time code (TOTP · RFC 6238)<small>Something you have — delivered to your inbox.</small>';
      }
      if (user.has_pin) pinFactor.style.display = '';
    } catch {
      clearAndRedirect();
    }
  }

  function clearAndRedirect() {
    localStorage.removeItem('mas.session');
    localStorage.removeItem('mas.user');
    window.location.replace('/index.html');
  }

  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
    clearAndRedirect();
  });

  loadMe();
})();
