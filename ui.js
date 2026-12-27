/**
 * PANTAS v4.50.0 — Utilitas UI Bersama untuk Semua Halaman Multi-Page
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
  const version = () => (window.PANTAS_CONFIG && window.PANTAS_CONFIG.VERSION) || 'v4.50.0';

  let _kopCache = null;
  let _swRegistered = false;
  let _swNotified = false;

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
    if (!_swRegistered && 'serviceWorker' in navigator) {
      _swRegistered = true;
      navigator.serviceWorker.register('./sw.js?v=4.50.0', { updateViaCache: 'none' }).then((reg) => {
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (!_swNotified && nw.state === 'installed' && navigator.serviceWorker.controller) {
              _swNotified = true;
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
    const stack = document.getElementById('toastStack');
    const text = String(msg || '').trim();
    if (!text) return;
    // Deduplicate: jangan tampilkan pesan identik yang masih aktif
    if (Array.from(stack.children).some((c) => c.dataset.msg === text)) return;
    // Batasi maksimal 3 toast sekaligus
    while (stack.children.length >= 3) stack.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = `toast ${type || ''}`;
    el.dataset.msg = text;
    el.textContent = text;
    stack.appendChild(el);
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
    const role = String((session.user && session.user.role) || '').toUpperCase();
    const roleLabel = role === 'KOORDINATOR' ? 'KOOR' : (role === 'PETUGAS' ? 'FARMASI' : (role || '-'));
    const userLabel = (session.user && (session.user.nama || session.user.username)) || 'UPTD Puskesmas Sanden';
    const title = pageTitle || 'PANTAS Farmasi';
    const mainEl = document.querySelector('main.container') || document.querySelector('main');
    const footerEl = document.querySelector('footer.app-footer');

    // Wrap page into unified neutral .app-shell once (preserving all DOM IDs, JS events, prints & CSV downloads)
    if (!document.querySelector('.app-shell')) {
      document.body.classList.add('app-body', 'app-legacy-shell');
      const shell = document.createElement('div');
      shell.className = 'app-shell';

      const aside = document.createElement('aside');
      aside.className = 'app-sidebar no-print';
      aside.setAttribute('aria-label', 'Navigasi ' + title);
      aside.innerHTML = `
        <div class="app-brand">
          <div class="app-brand-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 12h6"/><path d="M12 9v6"/></svg>
          </div>
          <div style="min-width:0;">
            <div style="font-weight:800; font-size:0.94rem; color:#0f172a; line-height:1.15;">${esc(title)}</div>
            <div class="small muted" style="font-size:0.74rem;">Puskesmas Sanden</div>
          </div>
        </div>
        <nav class="app-nav-list" id="appLegacySidebarNav" style="display:flex; flex-direction:column; gap:4px;"></nav>
        <div style="border-top:1px solid #f1f5f9; padding-top:12px; margin-top:auto;">
          <a href="./index.html" class="app-back-link" style="width:100%; justify-content:center; box-sizing:border-box;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
            <span>Kembali ke PANTAS</span>
          </a>
        </div>`;

      const mainWrap = document.createElement('div');
      mainWrap.className = 'app-main';
      header.parentNode.insertBefore(shell, header);
      mainWrap.appendChild(header);
      if (mainEl) {
        mainEl.classList.add('app-content');
        mainWrap.appendChild(mainEl);
      }
      if (footerEl) {
        footerEl.classList.add('no-print');
        mainWrap.appendChild(footerEl);
      }
      shell.appendChild(aside);
      shell.appendChild(mainWrap);
    }

    // Populate clean single-row .app-topbar (zero Keluar button, zero duplicate version badge)
    header.className = 'app-topbar no-print';
    header.innerHTML = `
      <div class="app-topbar-left">
        <div style="min-width:0;">
          <div style="font-weight:800; font-size:1rem; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(title)}</div>
          <div class="small muted" style="font-size:0.74rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(userLabel)}</div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
        <span class="chip chip-info" style="font-size:0.72rem;">${esc(roleLabel)}</span>
        <a href="./index.html" class="app-back-link" title="Kembali ke Portal PANTAS">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          <span>PANTAS</span>
        </a>
      </div>`;

    // Mirror existing page .tabs .tab-btn[data-tab] into the desktop sidebar automatically
    const sideNav = document.getElementById('appLegacySidebarNav');
    const tabBtns = mainEl ? Array.from(mainEl.querySelectorAll('.tabs .tab-btn[data-tab]')) : [];
    if (sideNav) {
      if (tabBtns.length) {
        document.body.classList.add('has-legacy-tabs');
        const dotSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 10h8M8 14h5"/></svg>';
        sideNav.innerHTML = tabBtns.map(tb => {
          const id = tb.dataset.tab;
          const lbl = tb.textContent.trim();
          const act = tb.classList.contains('active') ? 'active' : '';
          return `<button type="button" class="app-nav-btn ${act}" data-side-tab="${esc(id)}">${dotSvg}<span>${esc(lbl)}</span></button>`;
        }).join('');
        const syncSide = () => {
          tabBtns.forEach(tb => {
            const sb = sideNav.querySelector(`[data-side-tab="${tb.dataset.tab}"]`);
            if (sb) sb.classList.toggle('active', tb.classList.contains('active'));
          });
        };
        sideNav.querySelectorAll('[data-side-tab]').forEach(sb => {
          sb.onclick = () => {
            const target = tabBtns.find(tb => tb.dataset.tab === sb.dataset.sideTab);
            if (target) {
              target.click();
              syncSide();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          };
        });
        tabBtns.forEach(tb => tb.addEventListener('click', () => setTimeout(syncSide, 0)));
      } else {
        sideNav.innerHTML = `<button type="button" class="app-nav-btn active"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg><span>${esc(title)}</span></button>`;
      }
    }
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
      st.textContent = `@media print { @page { size: 330mm 215mm landscape; margin: 6mm 7mm 7mm 7mm; } }`;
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

  /* ---- PWA Install Manager (v4.50.0) ---- */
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



  /* ---- Custom-Themed Dropdown Enhancer (v4.50.0) ---- */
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

  /* ---- Shared Indonesian Date Formatters & Neutral App Shell (v4.50.0) ---- */
  const _BULAN_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const _BULAN_SHORT = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];

  function formatBulanId(ym) {
    const [y, m] = String(ym || '').split('-').map(Number);
    if (!y || !m || m < 1 || m > 12) return String(ym || '-');
    return `${_BULAN_ID[m - 1]} ${y}`;
  }

  function formatTanggalId(iso) {
    if (!iso) return '-';
    const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    if (!y || !m || !d || m < 1 || m > 12) return String(iso);
    return `${d} ${_BULAN_ID[m - 1]} ${y}`;
  }

  function formatTglPendek(iso) {
    if (!iso) return '-';
    const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    if (!y || !m || !d || m < 1 || m > 12) return String(iso);
    return `${d} ${_BULAN_SHORT[m - 1]} ${y}`;
  }

  function formatWaktuId(iso) {
    if (!iso) return '-';
    const s = String(iso).trim();
    const tgl = formatTglPendek(s);
    const m = s.match(/[T\s](\d{2}:\d{2})/);
    return m ? `${tgl}, ${m[1]}` : tgl;
  }

  function isDesktop() {
    return typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(min-width: 768px)').matches
      : true;
  }

  function mountAppShell(opts) {
    const cfg = opts || {};
    const mode = cfg.mode === 'hub' ? 'hub' : 'tabs';
    const title = cfg.title || 'PANTAS';
    const subtitle = cfg.subtitle || 'Puskesmas Sanden';
    const splashTitle = cfg.splashTitle || `Memuat ${title}`;
    const splashSub = cfg.splashSub || 'Memverifikasi sesi SSO & menyiapkan data...';
    const iconSvg = cfg.iconSvg || '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 12h6"/><path d="M12 9v6"/></svg>';
    const sess = cfg.session || { user: {} };
    const role = String((sess.user && sess.user.role) || '').toUpperCase();
    const roleLabel = role === 'KOORDINATOR' ? 'KOOR' : (role === 'PETUGAS' ? 'FARMASI' : (role || '-'));
    const userLabel = (sess.user && (sess.user.nama || sess.user.username)) || 'UPTD Puskesmas Sanden';
    const navItems = Array.isArray(cfg.navItems) ? cfg.navItems : [];
    let currentTab = cfg.initialTab || (navItems[0] ? navItems[0].id : 'beranda');

    document.body.classList.add('app-body');
    if (mode === 'hub') document.body.classList.add('app-mode-hub');
    const mountHtml = `
      <div id="appSplash" class="app-splash" role="status" aria-live="polite">
        <div class="app-splash-icon">${iconSvg}</div>
        <div class="app-splash-ring"></div>
        <div style="font-size:1.15rem; font-weight:700; letter-spacing:-0.01em;">${esc(splashTitle)}</div>
        <div style="font-size:0.86rem; opacity:0.88;">${esc(splashSub)}</div>
      </div>
      <div class="app-shell">
        <aside class="app-sidebar" aria-label="Navigasi ${esc(title)}">
          <div class="app-brand">
            <div class="app-brand-icon">${iconSvg}</div>
            <div>
              <div style="font-weight:800; font-size:0.96rem; color:#0f172a; line-height:1.15;">${esc(title)}</div>
              <div class="small muted" style="font-size:0.74rem;">${esc(subtitle)}</div>
            </div>
          </div>
          <nav class="app-nav-list" id="appSidebarNav"></nav>
          <div style="border-top:1px solid #f1f5f9; padding-top:12px; margin-top:auto;">
            <a href="./index.html" class="app-back-link" style="width:100%; justify-content:center; box-sizing:border-box;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
              <span>Kembali ke PANTAS</span>
            </a>
          </div>
        </aside>
        <div class="app-main">
          <header class="app-topbar">
            <div class="app-topbar-left">
              ${mode === 'hub' ? '<button type="button" class="app-mobile-menu-btn hidden" id="appMobileMenuBtn" aria-label="Kembali ke menu">&lsaquo; Menu</button>' : ''}
              <div style="min-width:0;">
                <div id="appPageTitle" style="font-weight:800; font-size:1rem; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(title)}</div>
                <div class="small muted" style="font-size:0.74rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(userLabel)}</div>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
              <span class="chip chip-info" style="font-size:0.72rem;">${esc(roleLabel)}</span>
              <a href="./index.html" class="app-back-link" title="Kembali ke Portal PANTAS">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                <span>PANTAS</span>
              </a>
            </div>
          </header>
          <main class="app-content" id="appBody"></main>
        </div>
      </div>
      <nav class="app-bottom-nav" id="appBottomNav" aria-label="Menu bawah"></nav>
    `;
    const root = document.getElementById('appRoot') || document.body;
    if (root === document.body) {
      document.body.insertAdjacentHTML('afterbegin', mountHtml);
    } else {
      root.innerHTML = mountHtml;
    }

    function renderNav(activeId) {
      if (activeId) currentTab = activeId;
      const act = navItems.find(n => n.id === currentTab) || navItems[0];
      const titleEl = document.getElementById('appPageTitle');
      if (titleEl && act) titleEl.textContent = act.label;
      const side = document.getElementById('appSidebarNav');
      const btm = document.getElementById('appBottomNav');
      if (side) side.innerHTML = navItems.map(n => `<button type="button" class="app-nav-btn ${currentTab === n.id ? 'active' : ''}" data-app-nav="${esc(n.id)}">${n.icon || ''}<span>${esc(n.label)}</span></button>`).join('');
      if (btm) btm.innerHTML = navItems.map(n => `<button type="button" class="app-bnav-btn ${currentTab === n.id ? 'active' : ''}" data-app-nav="${esc(n.id)}">${n.icon || ''}<span>${esc(n.label)}</span></button>`).join('');
      document.querySelectorAll('[data-app-nav]').forEach(btn => {
        btn.onclick = () => {
          currentTab = btn.dataset.appNav;
          renderNav(currentTab);
          if (typeof cfg.onTab === 'function') cfg.onTab(currentTab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        };
      });
    }

    function hideSplash() {
      const sp = document.getElementById('appSplash');
      if (sp) sp.classList.add('is-hidden');
    }

    renderNav(currentTab);
    return {
      bodyEl: document.getElementById('appBody'),
      menuBtnEl: document.getElementById('appMobileMenuBtn'),
      mode,
      renderNav,
      setTab: (id) => { renderNav(id); if (typeof cfg.onTab === 'function') cfg.onTab(id); },
      hideSplash
    };
  }

  return {
    esc, todayStr, thisMonth, fmtTime, fmtDateTime, formatBulanId, formatTanggalId, formatTglPendek, formatWaktuId, isDesktop, mountAppShell, version,
    ensureShellContainers, toast, showModal, closeModal, withLoader,
    requireLogin, renderTopbar, ensureKop, clearKopCache, renderPager, setKopCache: (k) => { _kopCache = k; },
    buildKopHeaderHtml, getKopLandscapeLocal, setKopLandscapeLocal, printHtml, compressImage, isStandalone, triggerInstall, renderInstallBanner, initCustomSelects
  };
})();
