(() => {
  const token = localStorage.getItem('mas.session');
  if (!token) {
    window.location.replace('/index.html');
    return;
  }
  const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  // Elements
  const userName = document.getElementById('userName');
  const userEmail = document.getElementById('userEmail');
  const avatar = document.getElementById('avatar');

  const totpBadge = document.getElementById('totpBadge');
  const totpLabel = document.getElementById('totpLabel');
  const totpHint = document.getElementById('totpHint');
  const totpSetupBtn = document.getElementById('totpSetupBtn');
  const totpDisableBtn = document.getElementById('totpDisableBtn');

  const pinBadge = document.getElementById('pinBadge');
  const pinHint = document.getElementById('pinHint');
  const pinSetBtn = document.getElementById('pinSetBtn');
  const pinRemoveBtn = document.getElementById('pinRemoveBtn');

  const recoveryBadge = document.getElementById('recoveryBadge');
  const recoveryHint = document.getElementById('recoveryHint');
  const recoveryGenBtn = document.getElementById('recoveryGenBtn');

  const devicesList = document.getElementById('devicesList');
  const activityList = document.getElementById('activityList');

  const modal = document.getElementById('modal');
  const modalBody = document.getElementById('modalBody');

  // ----- Modal helpers -----
  function openModal(html, onMount) {
    modalBody.innerHTML = html;
    modal.classList.add('show');
    if (onMount) onMount();
  }
  function closeModal() {
    modal.classList.remove('show');
    modalBody.innerHTML = '';
  }
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  // ----- Loaders -----
  async function loadMe() {
    const res = await fetch('/api/auth/me', { headers: authHeaders });
    if (res.status === 401) return logoutLocal();
    const { user } = await res.json();
    userName.textContent = user.name;
    userEmail.textContent = user.email;
    avatar.textContent = (user.name || '?')[0].toUpperCase();

    // Authenticator app status
    if (user.otp_method === 'app') {
      totpBadge.classList.remove('off'); totpBadge.textContent = '✓';
      totpLabel.textContent = 'Authenticator app linked';
      totpHint.textContent = 'Codes generated offline by your TOTP app.';
      totpSetupBtn.style.display = 'none';
      totpDisableBtn.style.display = '';
    } else {
      totpBadge.classList.add('off'); totpBadge.textContent = '·';
      totpLabel.textContent = 'Authenticator app (recommended)';
      totpHint.textContent = 'Currently using email OTP. Set up an app for offline codes.';
      totpSetupBtn.style.display = '';
      totpDisableBtn.style.display = 'none';
    }

    // PIN status
    if (user.has_pin) {
      pinBadge.classList.remove('off'); pinBadge.textContent = '✓';
      pinHint.textContent = 'PIN required at sign-in. You can change or remove it below.';
      pinSetBtn.textContent = 'Change PIN';
      pinRemoveBtn.style.display = '';
    } else {
      pinBadge.classList.add('off'); pinBadge.textContent = '·';
      pinHint.textContent = 'No PIN configured. Add one for an extra knowledge factor.';
      pinSetBtn.textContent = 'Set PIN';
      pinRemoveBtn.style.display = 'none';
    }

    // Recovery codes
    const rem = user.recoveryRemaining || 0;
    if (rem > 0) {
      recoveryBadge.classList.remove('off');
      recoveryBadge.textContent = String(rem);
      recoveryBadge.classList.toggle('warn', rem <= 3);
      recoveryHint.textContent = `${rem} unused codes remaining.`;
      recoveryGenBtn.textContent = 'Regenerate';
    } else {
      recoveryBadge.classList.add('off'); recoveryBadge.textContent = '·';
      recoveryHint.textContent = 'No backup codes generated. Generate 10 single-use codes now.';
      recoveryGenBtn.textContent = 'Generate';
    }
  }

  async function loadDevices() {
    const res = await fetch('/api/account/devices', { headers: authHeaders });
    if (res.status === 401) return logoutLocal();
    const { devices } = await res.json();
    if (!devices.length) {
      devicesList.innerHTML = `<p style="color:var(--text-faint);font-size:13px;">No trusted devices yet. Check the "Trust this device" box at sign-in to add one.</p>`;
      return;
    }
    devicesList.innerHTML = devices.map((d) => `
      <div class="device-row">
        <div class="info">
          <strong>${escape(d.label || 'Unknown device')}</strong>
          <small>IP ${escape(d.ip || '—')} · last used ${fmt(d.last_used_at)} · expires ${fmt(d.expires_at)}</small>
        </div>
        <button class="btn btn-danger" data-revoke="${d.id}">Revoke</button>
      </div>
    `).join('');
    devicesList.querySelectorAll('[data-revoke]').forEach((b) => {
      b.addEventListener('click', async () => {
        b.disabled = true;
        const r = await fetch(`/api/account/devices/${b.dataset.revoke}`, {
          method: 'DELETE', headers: authHeaders,
        });
        if (r.ok) loadDevices();
        else b.disabled = false;
      });
    });
  }

  async function loadActivity() {
    const res = await fetch('/api/account/activity', { headers: authHeaders });
    if (res.status === 401) return logoutLocal();
    const { events } = await res.json();
    if (!events.length) {
      activityList.innerHTML = `<p style="color:var(--text-faint);font-size:13px;">No recent activity.</p>`;
      return;
    }
    activityList.innerHTML = events.map((e) => `
      <div class="activity-row ${e.success ? '' : 'fail'}">
        <div>
          <strong>${e.success ? 'Sign-in success' : 'Sign-in failed'}</strong>
          <div class="meta">${escape(e.device)} · ${escape(e.ip || '—')}</div>
        </div>
        <div class="meta">${fmt(e.at)}</div>
      </div>
    `).join('');
  }

  function fmt(iso) {
    if (!iso) return '—';
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString();
  }
  function escape(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }
  function logoutLocal() {
    localStorage.removeItem('mas.session');
    window.location.replace('/index.html');
  }

  // ===== TOTP app setup =====
  totpSetupBtn.addEventListener('click', async () => {
    const r = await fetch('/api/account/totp-app/setup', { method: 'POST', headers: authHeaders });
    const data = await r.json();
    if (!r.ok) return alert(data.error || 'Setup failed.');

    openModal(`
      <h2>Set up authenticator app</h2>
      <p style="color:var(--text-dim);font-size:14px;">
        Scan this QR code with Google Authenticator, Authy, 1Password, or any TOTP app.
        Then enter the current 6-digit code to confirm.
      </p>
      <div class="qr-panel"><img src="${data.qrDataUrl}" alt="TOTP QR code" /></div>
      <p class="hint" style="text-align:center;">Can't scan? Manually enter this secret:</p>
      <div class="secret-box">${data.secret}</div>
      <div class="field" style="margin-top:14px;">
        <label for="confirmCode">Code from app</label>
        <input id="confirmCode" class="input otp-input" type="text" inputmode="numeric"
               pattern="[0-9]{6}" maxlength="6" placeholder="••••••" />
      </div>
      <div id="totpMsg" class="message"></div>
      <div class="actions">
        <button class="btn btn-ghost" id="cancelTotp">Cancel</button>
        <button class="btn btn-primary" id="confirmTotp">Confirm &amp; enable</button>
      </div>
    `, () => {
      document.getElementById('cancelTotp').onclick = closeModal;
      document.getElementById('confirmTotp').onclick = async () => {
        const code = document.getElementById('confirmCode').value.trim();
        const m = document.getElementById('totpMsg');
        if (!/^\d{6}$/.test(code)) {
          m.textContent = 'Enter the 6-digit code from the app.';
          m.className = 'message show error';
          return;
        }
        const cr = await fetch('/api/account/totp-app/confirm', {
          method: 'POST', headers: authHeaders,
          body: JSON.stringify({ secret: data.secret, token: code }),
        });
        const cd = await cr.json();
        if (!cr.ok) {
          m.textContent = cd.error || 'Could not enable.';
          m.className = 'message show error';
          return;
        }
        closeModal();
        loadMe();
      };
      document.getElementById('confirmCode').focus();
    });
  });

  totpDisableBtn.addEventListener('click', async () => {
    if (!confirm('Disable authenticator app and revert to email OTP?')) return;
    const r = await fetch('/api/account/totp-app/disable', { method: 'POST', headers: authHeaders });
    if (r.ok) loadMe();
  });

  // ===== PIN setup =====
  pinSetBtn.addEventListener('click', () => {
    const hasPin = pinSetBtn.textContent.includes('Change');
    openModal(`
      <h2>${hasPin ? 'Change' : 'Set'} security PIN</h2>
      <p style="color:var(--text-dim);font-size:14px;">A 4 to 6 digit PIN required after your OTP at sign-in.</p>
      ${hasPin ? `
        <div class="field">
          <label for="currentPin">Current PIN</label>
          <input id="currentPin" class="input pin-input" type="password" inputmode="numeric"
                 pattern="[0-9]{4,6}" maxlength="6" placeholder="••••" />
        </div>` : ''}
      <div class="field">
        <label for="newPin">${hasPin ? 'New ' : ''}PIN</label>
        <input id="newPin" class="input pin-input" type="password" inputmode="numeric"
               pattern="[0-9]{4,6}" maxlength="6" placeholder="••••" />
      </div>
      <div class="field">
        <label for="confirmPin">Confirm PIN</label>
        <input id="confirmPin" class="input pin-input" type="password" inputmode="numeric"
               pattern="[0-9]{4,6}" maxlength="6" placeholder="••••" />
      </div>
      <div id="pinMsg" class="message"></div>
      <div class="actions">
        <button class="btn btn-ghost" id="cancelPin">Cancel</button>
        <button class="btn btn-primary" id="confirmPinBtn">${hasPin ? 'Update' : 'Set'} PIN</button>
      </div>
    `, () => {
      document.getElementById('cancelPin').onclick = closeModal;
      const newPin = document.getElementById('newPin');
      const confirmPin = document.getElementById('confirmPin');
      [newPin, confirmPin].forEach((el) =>
        el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').slice(0, 6); })
      );
      const cur = document.getElementById('currentPin');
      if (cur) cur.addEventListener('input', () => { cur.value = cur.value.replace(/\D/g, '').slice(0, 6); });

      document.getElementById('confirmPinBtn').onclick = async () => {
        const m = document.getElementById('pinMsg');
        const pin = newPin.value;
        const cp = confirmPin.value;
        const currentPin = cur ? cur.value : undefined;
        if (!/^\d{4,6}$/.test(pin)) {
          m.textContent = 'PIN must be 4 to 6 digits.';
          m.className = 'message show error';
          return;
        }
        if (pin !== cp) {
          m.textContent = 'PIN entries do not match.';
          m.className = 'message show error';
          return;
        }
        const r = await fetch('/api/account/pin', {
          method: 'POST', headers: authHeaders,
          body: JSON.stringify({ pin, currentPin }),
        });
        const d = await r.json();
        if (!r.ok) {
          m.textContent = d.error || 'Could not set PIN.';
          m.className = 'message show error';
          return;
        }
        closeModal();
        loadMe();
      };
    });
  });

  pinRemoveBtn.addEventListener('click', () => {
    openModal(`
      <h2>Remove security PIN</h2>
      <p style="color:var(--text-dim);font-size:14px;">Confirm with your current PIN or account password.</p>
      <div class="field">
        <label for="rmPin">Current PIN (or leave blank)</label>
        <input id="rmPin" class="input pin-input" type="password" inputmode="numeric"
               pattern="[0-9]{4,6}" maxlength="6" placeholder="••••" />
      </div>
      <div class="field">
        <label for="rmPw">Account password (alternative)</label>
        <input id="rmPw" class="input" type="password" placeholder="••••••••" />
      </div>
      <div id="rmMsg" class="message"></div>
      <div class="actions">
        <button class="btn btn-ghost" id="cancelRm">Cancel</button>
        <button class="btn btn-danger" id="confirmRm">Remove PIN</button>
      </div>
    `, () => {
      document.getElementById('cancelRm').onclick = closeModal;
      document.getElementById('confirmRm').onclick = async () => {
        const m = document.getElementById('rmMsg');
        const currentPin = document.getElementById('rmPin').value || undefined;
        const password = document.getElementById('rmPw').value || undefined;
        const r = await fetch('/api/account/pin', {
          method: 'DELETE', headers: authHeaders,
          body: JSON.stringify({ currentPin, password }),
        });
        const d = await r.json();
        if (!r.ok) {
          m.textContent = d.error || 'Could not remove PIN.';
          m.className = 'message show error';
          return;
        }
        closeModal();
        loadMe();
      };
    });
  });

  // ===== Recovery codes =====
  recoveryGenBtn.addEventListener('click', async () => {
    const isRegen = recoveryGenBtn.textContent === 'Regenerate';
    if (isRegen && !confirm('Regenerating will invalidate all previous recovery codes. Continue?')) return;

    const r = await fetch('/api/account/recovery-codes/generate', {
      method: 'POST', headers: authHeaders,
    });
    const d = await r.json();
    if (!r.ok) return alert(d.error || 'Could not generate codes.');

    const grid = d.codes.map((c) => `<div class="code-pill">${c}</div>`).join('');
    openModal(`
      <h2>Save these recovery codes</h2>
      <p style="color:var(--text-dim);font-size:14px;">
        Each code works once. Store them in a password manager — you won't see them again.
      </p>
      <div class="codes-grid">${grid}</div>
      <div class="actions" style="justify-content:space-between;">
        <button class="btn btn-ghost" id="copyCodes">Copy all</button>
        <button class="btn btn-primary" id="doneCodes">I've saved them</button>
      </div>
    `, () => {
      document.getElementById('copyCodes').onclick = async () => {
        try {
          await navigator.clipboard.writeText(d.codes.join('\n'));
          document.getElementById('copyCodes').textContent = 'Copied ✓';
        } catch {
          alert(d.codes.join('\n'));
        }
      };
      document.getElementById('doneCodes').onclick = () => {
        closeModal();
        loadMe();
      };
    });
  });

  // Boot
  loadMe();
  loadDevices();
  loadActivity();
})();
