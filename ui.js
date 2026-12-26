/**
 * PANTAS v4.16.0 — Utilitas UI Bersama untuk Semua Halaman Multi-Page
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
  const version = () => (window.PANTAS_CONFIG && window.PANTAS_CONFIG.VERSION) || 'v4.16.0';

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
      navigator.serviceWorker.register('./sw.js?v=4.16.0', { updateViaCache: 'none' }).then((reg) => {
        reg.update().catch(() => {});
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              toast('Versi baru tersedia. Muat ulang halaman untuk memperbarui.', 'ok');
            }
          });
        });
      }).catch(() => {});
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
    const p = location.pathname.toLowerCase();
    const isHome = p.endsWith('/') || p.endsWith('/index.html') || p === '';
    header.className = 'topbar topbar-clean no-print';
    header.innerHTML = `
      <div class="topbar-left">
        ${isHome
          ? `<a href="./index.html" class="topbar-logo" style="text-decoration:none;" aria-label="PANTAS">P</a>`
          : `<a href="./index.html" class="topbar-back" aria-label="Kembali ke menu utama" title="Kembali ke menu">
               <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
             </a>`}
        <div class="topbar-title-wrap">
          <div class="topbar-title">${esc(pageTitle || 'PANTAS Farmasi')} <span class="ver-badge">${esc(version())}</span></div>
        </div>
      </div>
      <div class="topbar-right">
        <button type="button" class="topbar-logout-btn" id="btnGlobalLogout" title="Keluar dari akun" aria-label="Keluar">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          <span class="topbar-logout-txt">Keluar</span>
        </button>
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
  function clearKopCache() {
    _kopCache = null;
    try { if (window.PantasAPI && PantasAPI.invalidateCache) PantasAPI.invalidateCache('kop_global'); } catch (_) {}
  }

  async function ensureKop(force) {
    if (!force && _kopCache) return _kopCache;
    const KOP_TTL = 12 * 60 * 60 * 1000; // 12 jam — hemat kuota GAS
    if (!force && window.PantasAPI && PantasAPI.getLocalCache) {
      const local = PantasAPI.getLocalCache('kop_global', KOP_TTL);
      if (local) {
        _kopCache = local;
        return _kopCache;
      }
    }
    try {
      const res = await PantasAPI.request('kop.get', {});
      _kopCache = res.data;
      try { if (window.PantasAPI && PantasAPI.setLocalCache) PantasAPI.setLocalCache('kop_global', _kopCache); } catch (_) {}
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

  function getKopLandscapeLocal() {
    try { return localStorage.getItem('pantas_kop_landscape') || ''; } catch (_) { return ''; }
  }

  function setKopLandscapeLocal(dataUrl) {
    try {
      if (dataUrl) localStorage.setItem('pantas_kop_landscape', dataUrl);
      else localStorage.removeItem('pantas_kop_landscape');
    } catch (_) {}
  }

  function buildKopHeaderHtml(kop, orientation) {
    const isLand = String(orientation || '').toLowerCase() === 'landscape';
    const landImg = (kop && kop.kopLandscapeDataUrl) || getKopLandscapeLocal();
    const portImg = (kop && kop.kopImageDataUrl) || '';
    const imgSrc = isLand ? (landImg || portImg) : portImg;
    if (imgSrc) {
      return `<div class="doc-kop ${isLand ? 'is-landscape' : 'is-portrait'}"><img src="${imgSrc}" alt="KOP Surat"></div>`;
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
    const raw = String(pageSizeCss || 'F4 portrait').trim().toLowerCase();
    const isEtiket = raw.includes('60mm') || raw.includes('40mm');
    const isLand = !isEtiket && (raw.includes('landscape') || raw.includes('330mm 215mm') || raw.includes('330mm 210mm') || raw.includes('297mm 210mm'));
    if (isEtiket) {
      st.textContent = `@media print { @page { size: 60mm 40mm; margin: 0; } }`;
    } else if (isLand) {
      st.textContent = `@media print { @page { size: 330mm 215mm; margin: 8mm 10mm 12mm 10mm; } }`;
    } else {
      st.textContent = `@media print { @page { size: 215mm 330mm; margin: 10mm 12mm 14mm 12mm; } }`;
    }
    document.head.appendChild(st);
    const pa = document.getElementById('printArea');
    pa.innerHTML = html;
    const imgs = Array.from(pa.querySelectorAll('img'));
    const waitImgs = imgs.map((img) => {
      if (img.complete) return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
      return new Promise((res) => { img.onload = img.onerror = () => res(); });
    });
    return Promise.race([
      Promise.all(waitImgs),
      new Promise((res) => setTimeout(res, 1200))
    ]).then(() => new Promise((res) => {
      setTimeout(() => {
        try { window.print(); } finally { res(); }
      }, 60);
    }));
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

  /* ---- PWA Install Manager (v4.16.0) ---- */
  let _deferredPrompt = null;
  let _pwaDismissed = false;
  try { _pwaDismissed = sessionStorage.getItem('pantas_pwa_dismissed') === '1'; } catch (_) {}

  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  function updateInstallBanners() {
    document.querySelectorAll('[data-pwa-banner]').forEach((el) => {
      if (isStandalone() || _pwaDismissed) {
        el.classList.add('hidden');
        return;
      }
      if (_deferredPrompt || isIos()) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    _deferredPrompt = e;
    updateInstallBanners();
  });

  window.addEventListener('appinstalled', () => {
    _deferredPrompt = null;
    updateInstallBanners();
    toast('Aplikasi PANTAS berhasil dipasang!', 'ok');
  });

  async function triggerInstall() {
    if (_deferredPrompt) {
      _deferredPrompt.prompt();
      try {
        const res = await _deferredPrompt.userChoice;
        if (res && res.outcome === 'accepted') {
          _deferredPrompt = null;
          updateInstallBanners();
        }
      } catch (_) {}
      return;
    }
    if (isIos()) {
      showModal('Install PANTAS di iPhone / iPad', `
        <ol style="margin:6px 0 0 18px; padding:0; font-size:0.88rem; line-height:1.6;">
          <li>Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah Safari.</li>
          <li>Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
          <li>Ketuk <strong>Tambah</strong> — ikon PANTAS siap dibuka seperti aplikasi.</li>
        </ol>`);
      return;
    }
    toast('Buka menu browser (⋮) lalu pilih "Install aplikasi".', 'warn');
  }

  function renderInstallBanner(containerEl) {
    if (!containerEl) return;
    containerEl.setAttribute('data-pwa-banner', '1');
    containerEl.className = 'pwa-install-banner hidden no-print';
    containerEl.innerHTML = `
      <div class="pwa-install-left">
        <img src="./icon-192.png" alt="PANTAS" class="pwa-install-icon">
        <div>
          <div class="pwa-install-title">Pasang Aplikasi PANTAS</div>
          <div class="pwa-install-sub">Akses lebih cepat &amp; tampilan layar penuh</div>
        </div>
      </div>
      <div class="pwa-install-actions">
        <button type="button" class="pwa-install-btn" data-pwa-go>Install</button>
        <button type="button" class="pwa-install-close" data-pwa-close aria-label="Tutup">&times;</button>
      </div>`;
    containerEl.querySelector('[data-pwa-go]').onclick = triggerInstall;
    containerEl.querySelector('[data-pwa-close]').onclick = () => {
      _pwaDismissed = true;
      try { sessionStorage.setItem('pantas_pwa_dismissed', '1'); } catch (_) {}
      updateInstallBanners();
    };
    updateInstallBanners();
  }



  /* ---- Custom-Themed Dropdown Enhancer (v4.16.0) ---- */
  let _openSelMenu = null;
  let _openSelWrap = null;

  function closeCustomSelect() {
    if (_openSelMenu) { _openSelMenu.remove(); _openSelMenu = null; }
    if (_openSelWrap) { _openSelWrap.classList.remove('open'); _openSelWrap = null; }
  }

  function enhanceSelect(sel) {
    if (!sel || sel.dataset.pEnhanced === '1' || sel.multiple || sel.dataset.native === '1') return;
    if (!sel.parentNode || sel.classList.contains('p-sel-native')) return;
    sel.dataset.pEnhanced = '1';

    const wrap = document.createElement('div');
    wrap.className = 'p-sel-wrap';
    if (sel.style && sel.style.width === 'auto') {
      wrap.style.width = 'auto';
      wrap.style.minWidth = '150px';
    }
    sel.parentNode.insertBefore(wrap, sel);
    sel.classList.add('p-sel-native');
    wrap.appendChild(sel);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'p-sel-btn';
    btn.disabled = !!sel.disabled;
    const lbl = document.createElement('span');
    lbl.className = 'p-sel-label';
    btn.appendChild(lbl);
    btn.insertAdjacentHTML('beforeend', '<svg class="p-sel-chev" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>');
    wrap.appendChild(btn);

    const syncLabel = () => {
      btn.disabled = !!sel.disabled;
      const opt = sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
      lbl.textContent = opt ? opt.text : '— Pilih —';
    };
    syncLabel();
    sel.addEventListener('change', syncLabel);

    const mo = new MutationObserver(syncLabel);
    mo.observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'value'] });

    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (sel.disabled) return;
      if (_openSelWrap === wrap) { closeCustomSelect(); return; }
      closeCustomSelect();

      const menu = document.createElement('div');
      menu.className = 'p-sel-menu is-inline no-print';
      const opts = Array.from(sel.options || []);
      opts.forEach((opt, idx) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'p-sel-opt' + (idx === sel.selectedIndex ? ' selected' : '');
        item.disabled = !!opt.disabled;
        const txtSpan = document.createElement('span');
        txtSpan.textContent = opt.text;
        item.appendChild(txtSpan);
        if (idx === sel.selectedIndex) {
          item.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>');
        }
        item.addEventListener('click', (e2) => {
          e2.preventDefault();
          e2.stopPropagation();
          if (opt.disabled) return;
          sel.selectedIndex = idx;
          sel.value = opt.value;
          syncLabel();
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          closeCustomSelect();
        });
        menu.appendChild(item);
      });

      wrap.appendChild(menu);
      wrap.classList.add('open');
      _openSelMenu = menu;
      _openSelWrap = wrap;
    });
  }

  function initCustomSelects(root) {
    try {
      const scope = root && root.querySelectorAll ? root : document;
      scope.querySelectorAll('select').forEach(enhanceSelect);
    } catch (_) {}
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', (e) => {
      if (_openSelMenu && !_openSelMenu.contains(e.target) && (!_openSelWrap || !_openSelWrap.contains(e.target))) {
        closeCustomSelect();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeCustomSelect();
    });
    window.addEventListener('resize', closeCustomSelect);
    const bootSelects = () => {
      initCustomSelects(document);
      if (typeof MutationObserver !== 'undefined' && document.body) {
        const bodyObs = new MutationObserver((muts) => {
          muts.forEach((m) => {
            m.addedNodes && m.addedNodes.forEach((n) => {
              if (n.nodeType !== 1) return;
              if (n.tagName === 'SELECT') enhanceSelect(n);
              else if (n.querySelectorAll) n.querySelectorAll('select').forEach(enhanceSelect);
            });
          });
        });
        bodyObs.observe(document.body, { childList: true, subtree: true });
      }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSelects);
    else setTimeout(bootSelects, 0);
  }


  function renderPager(el, opts) {
    if (!el) return;
    const total = Math.max(0, Number(opts.total) || 0);
    const pageSize = Math.max(1, Number(opts.pageSize) || 25);
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(pages, Math.max(1, Number(opts.page) || 1));
    if (total <= pageSize) {
      el.innerHTML = total ? `<div class="small muted">Menampilkan ${total} data</div>` : '';
      return;
    }
    const start = (page - 1) * pageSize + 1;
    const end = Math.min(total, page * pageSize);
    el.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-top:10px;">
      <span class="small muted">${start}–${end} dari ${total} data</span>
      <div style="display:flex; gap:6px; align-items:center;">
        <button type="button" class="btn btn-sm" data-pg="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹ Prev</button>
        <span class="small"><strong>${page}</strong> / ${pages}</span>
        <button type="button" class="btn btn-sm" data-pg="${page + 1}" ${page >= pages ? 'disabled' : ''}>Next ›</button>
      </div>
    </div>`;
    el.querySelectorAll('[data-pg]').forEach((b) => {
      b.onclick = () => {
        const next = Number(b.dataset.pg);
        if (next >= 1 && next <= pages && typeof opts.onPage === 'function') opts.onPage(next);
      };
    });
  }

  return {
    esc, todayStr, thisMonth, fmtTime, fmtDateTime, version,
    ensureShellContainers, toast, showModal, closeModal, withLoader,
    requireLogin, renderTopbar, ensureKop, clearKopCache, renderPager, setKopCache: (k) => { _kopCache = k; },
    buildKopHeaderHtml, getKopLandscapeLocal, setKopLandscapeLocal, printHtml, compressImage, isStandalone, triggerInstall, renderInstallBanner, initCustomSelects
  };
})();
