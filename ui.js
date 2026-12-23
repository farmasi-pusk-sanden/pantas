/**
 * PANTAS v3.2.0 — Utilitas UI Bersama untuk Semua Halaman Multi-Page
 * Berisi: Auth Guard SSO, Topbar, Toast, Modal, Button Loader (anti dobel klik),
 *         Kompresi Gambar, Cetak F4 & Etiket 60x40mm. Zero native dialogs!
 */
window.PantasUI = (() => {
  const esc = (s) => String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const thisMonth = () => todayStr().slice(0, 7);
  const fmtTime = (iso) => (iso ? String(iso).slice(11, 16) : '-');
  const fmtDateTime = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '-');
  const version = () => (window.PANTAS_CONFIG && window.PANTAS_CONFIG.VERSION) || 'v3.2.0';

  let _kopCache = null;

  function ensureShellContainers() {
    if (!document.getElementById('toastStack')) {
      const d = document.createElement('div');
      d.id = 'toastStack';
      d.className = 'toast-stack no-print';
      document.body.appendChild(d);
    }
    if (!document.getElementById('modalRoot')) {
      const d = document.createElement('div');
      d.id = 'modalRoot';
      d.className = 'hidden no-print';
      document.body.appendChild(d);
    }
    if (!document.getElementById('printArea')) {
      const d = document.createElement('div');
      d.id = 'printArea';
      d.className = 'print-only';
      document.body.appendChild(d);
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  /* ---- Toast & Modal Kustom (Zero alert/confirm/prompt) ---- */
  function toast(msg, type) {
    ensureShellContainers();
    const el = document.createElement('div');
    el.className = `toast ${type || ''}`;
    el.textContent = msg;
    document.getElementById('toastStack').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = '0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3600);
  }

  function closeModal() {
    const root = document.getElementById('modalRoot');
    if (!root) return;
    root.classList.add('hidden');
    root.innerHTML = '';
  }

  function showModal(title, htmlBody, onConfirm, confirmLabel) {
    ensureShellContainers();
    const root = document.getElementById('modalRoot');
    root.classList.remove('hidden');
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-box" role="dialog" aria-modal="true">
          <h3>${esc(title)}</h3>
          <div>${htmlBody}</div>
          <div class="modal-actions">
            <button type="button" class="btn" id="mdlCancel">Tutup</button>
            ${onConfirm ? `<button type="button" class="btn btn-primary" id="mdlOk">${esc(confirmLabel || 'Lanjutkan')}</button>` : ''}
          </div>
        </div>
      </div>`;
    document.getElementById('mdlCancel').onclick = closeModal;
    if (onConfirm) {
      const okBtn = document.getElementById('mdlOk');
      okBtn.onclick = () => withLoader(okBtn, 'Memproses...', async () => {
        await onConfirm();
        closeModal();
      });
    }
  }

  /* ---- Global Loader Anti Dobel Klik ---- */
  async function withLoader(btn, busyLabel, asyncFn) {
    if (!btn) return asyncFn();
    if (btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    const origHtml = btn.innerHTML;
    const origDisabled = btn.disabled;
    btn.disabled = true;
    btn.innerHTML = `<span class="btn-spinner"></span><span>${esc(busyLabel || 'Memproses...')}</span>`;
    try {
      return await asyncFn();
    } catch (err) {
      toast((err && err.message) || 'Terjadi kesalahan.', 'err');
    } finally {
      btn.dataset.busy = '0';
      btn.disabled = origDisabled;
      btn.innerHTML = origHtml;
    }
  }

  /* ---- Auth Guard SSO (1 Pintu di semua halaman) ---- */
  function requireLogin(allowedRoles) {
    ensureShellContainers();
    const saved = PantasAPI.getCachedSession();
    const token = PantasAPI.getToken();
    if (!saved || !saved.user || !token) {
      location.replace('./index.html');
      return null;
    }
    if (Array.isArray(allowedRoles) && allowedRoles.length && !allowedRoles.includes(saved.user.role)) {
      toast(`Peran ${saved.user.role} tidak memiliki akses ke halaman ini.`, 'warn');
      setTimeout(() => location.replace('./index.html'), 900);
      return null;
    }
    window.addEventListener('pantas:unauthorized', () => {
      PantasAPI.clearSession();
      toast('Sesi berakhir, silakan login kembali.', 'warn');
      setTimeout(() => location.replace('./index.html'), 800);
    });
    return saved;
  }

  function renderTopbar(pageTitle, session) {
    const header = document.getElementById('pantasTopbar');
    if (!header || !session) return;
    const u = session.user;
    header.className = 'topbar no-print';
    header.innerHTML = `
      <div class="topbar-left">
        <a href="./index.html" class="topbar-logo" style="text-decoration:none;">P</a>
        <div>
          <div class="topbar-title">${esc(pageTitle || 'PANTAS Farmasi')} <span class="ver-badge">${esc(version())}</span></div>
          <div class="topbar-sub">${esc(u.nama || u.username)}</div>
        </div>
      </div>
      <div class="topbar-right">
        <span class="role-pill">${esc(u.role)}</span>
        <a href="./index.html" class="btn btn-sm" style="text-decoration:none;">Menu</a>
        ${u.role === 'ADMIN' ? `<a href="./kop.html" class="btn btn-sm" style="text-decoration:none;">KOP</a>` : ''}
        ${u.role === 'ADMIN' ? `<a href="./users.html" class="btn btn-sm" style="text-decoration:none;">Akun</a>` : ''}
        <button type="button" class="btn btn-sm btn-danger" id="btnGlobalLogout">Keluar</button>
      </div>`;
    document.getElementById('btnGlobalLogout').onclick = () => {
      showModal('Keluar dari PANTAS?', '<p class="muted small">Sesi Anda di perangkat ini akan diakhiri.</p>', async () => {
        try { if (PantasAPI.isConfigured()) await PantasAPI.enqueueWrite('auth.logout', {}); } catch (_) {}
        PantasAPI.clearSession();
        location.replace('./index.html');
      }, 'Keluar');
    };
  }

  /* ---- Helper KOP & Cetak F4 / Etiket 60x40mm ---- */
  async function ensureKop() {
    if (_kopCache) return _kopCache;
    try {
      const res = await PantasAPI.request('kop.get', {});
      _kopCache = res.data;
      return _kopCache;
    } catch (_) {
      return {
        namaInstansi: 'UPTD PUSKESMAS SANDEN',
        dinasInduk: 'DINAS KESEHATAN KAB. BANTUL',
        alamat: 'Sanden, Bantul, DI Yogyakarta',
        waInfoObat: (window.PANTAS_CONFIG && window.PANTAS_CONFIG.WA_INFO_OBAT) || '089525652646',
        kopImageDataUrl: ''
      };
    }
  }

  function buildKopHeaderHtml(kop) {
    if (kop && kop.kopImageDataUrl) {
      return `<div class="f4-kop"><img src="${kop.kopImageDataUrl}" alt="KOP"></div>`;
    }
    return `<div style="text-align:center; border-bottom:2px solid #000; padding-bottom:6px; margin-bottom:10px;">
      <div style="font-size:10pt; font-weight:700;">${esc((kop && kop.dinasInduk) || 'PEMERINTAH KABUPATEN BANTUL — DINAS KESEHATAN')}</div>
      <div style="font-size:14pt; font-weight:800;">${esc((kop && kop.namaInstansi) || 'UPTD PUSKESMAS SANDEN')}</div>
      <div style="font-size:8.5pt;">${esc((kop && kop.alamat) || 'Sanden, Bantul, DI Yogyakarta')}</div>
    </div>`;
  }

  function printHtml(html, pageSizeCss) {
    ensureShellContainers();
    const oldStyle = document.getElementById('pantasDynamicPageStyle');
    if (oldStyle) oldStyle.remove();
    const st = document.createElement('style');
    st.id = 'pantasDynamicPageStyle';
    st.textContent = `@media print { @page { size: ${pageSizeCss}; margin: 0; } }`;
    document.head.appendChild(st);
    document.getElementById('printArea').innerHTML = html;
    setTimeout(() => window.print(), 120);
  }

  function compressImage(file, maxW, quality, mimePref) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      r.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak valid.'));
        img.onload = () => {
          const mw = maxW || 1000;
          const sc = img.width > mw ? mw / img.width : 1;
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.width * sc);
          cv.height = Math.round(img.height * sc);
          const ctx = cv.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cv.width, cv.height);
          ctx.drawImage(img, 0, 0, cv.width, cv.height);
          let out = cv.toDataURL(mimePref || 'image/jpeg', quality || 0.8);
          if (mimePref === 'image/webp' && !out.startsWith('data:image/webp')) {
            out = cv.toDataURL('image/jpeg', quality || 0.8);
          }
          resolve(out);
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }

  return {
    esc, todayStr, thisMonth, fmtTime, fmtDateTime, version,
    ensureShellContainers, toast, showModal, closeModal, withLoader,
    requireLogin, renderTopbar, ensureKop, setKopCache: (k) => { _kopCache = k; },
    buildKopHeaderHtml, printHtml, compressImage
  };
})();
