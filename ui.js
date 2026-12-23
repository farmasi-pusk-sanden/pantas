/**
 * PANTAS v3.9.0 — Utilitas UI Bersama untuk Semua Halaman Multi-Page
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
  const version = () => (window.PANTAS_CONFIG && window.PANTAS_CONFIG.VERSION) || 'v3.9.0';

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
      navigator.serviceWorker.register('./sw.js?v=3.9.0', { updateViaCache: 'none' }).then((reg) => {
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

  let _html2pdfLoading = null;
  function loadHtml2Pdf() {
    if (window.html2pdf) return Promise.resolve(window.html2pdf);
    if (_html2pdfLoading) return _html2pdfLoading;
    _html2pdfLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
      s.async = true;
      s.onload = () => window.html2pdf ? resolve(window.html2pdf) : reject(new Error('html2pdf tidak tersedia.'));
      s.onerror = () => { _html2pdfLoading = null; reject(new Error('Gagal memuat pembuat PDF (cek koneksi internet).')); };
      document.head.appendChild(s);
    });
    return _html2pdfLoading;
  }

  async function downloadPdfF4(html, isLand) {
    const h2p = await loadHtml2Pdf();
    const wrap = document.createElement('div');
    wrap.style.position = 'fixed';
    wrap.style.left = '-99999px';
    wrap.style.top = '0';
    wrap.style.background = '#fff';
    wrap.style.color = '#000';
    wrap.style.width = isLand ? '310mm' : '191mm';
    wrap.style.padding = '0';
    wrap.style.margin = '0';
    wrap.innerHTML = html;
    document.body.appendChild(wrap);

    // Ensure all images inside wrapper are decoded
    const imgs = Array.from(wrap.querySelectorAll('img'));
    await Promise.all(imgs.map((img) => new Promise((res) => {
      img.style.width = '100%';
      img.style.height = 'auto';
      img.style.maxHeight = 'none';
      img.style.display = 'block';
      if (img.complete) return res();
      img.onload = res;
      img.onerror = res;
    })));

    const titleEl = wrap.querySelector('.f4-title');
    const rawTitle = (titleEl && titleEl.textContent || 'Laporan_PANTAS').trim().replace(/[^A-Za-z0-9]+/g, '_').slice(0, 42);
    const filename = `${rawTitle}_F4_${todayStr()}.pdf`;

    try {
      await h2p().set({
        margin: isLand ? [8, 10, 12, 10] : [10, 12, 14, 12],
        filename,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: {
          unit: 'mm',
          format: [215, 330],
          orientation: isLand ? 'landscape' : 'portrait'
        },
        pagebreak: { mode: ['css', 'legacy'] }
      }).from(wrap).save();
      toast(`PDF F4 terkunci (${isLand ? '330×215mm' : '215×330mm'}) berhasil diunduh.`, 'ok');
    } finally {
      wrap.remove();
    }
  }

  function printHtml(html, pageSizeCss) {
    ensureShellContainers();
    const raw = String(pageSizeCss || 'F4 portrait').trim().toLowerCase();
    const isEtiket = raw.includes('60mm') || raw.includes('40mm');
    const isLand = !isEtiket && (raw.includes('landscape') || raw.includes('330mm 215mm') || raw.includes('330mm 210mm') || raw.includes('297mm 210mm'));

    const doNativePrint = () => {
      const oldStyle = document.getElementById('pantasDynamicPageStyle');
      if (oldStyle) oldStyle.remove();
      const st = document.createElement('style');
      st.id = 'pantasDynamicPageStyle';
      if (isEtiket) {
        st.textContent = `@media print { @page { size: 60mm 40mm; margin: 0; } }`;
      } else if (isLand) {
        st.textContent = `@media print { @page { size: 330mm 215mm; margin: 8mm 10mm 12mm 10mm; } }`;
      } else {
        st.textContent = `@media print { @page { size: 215mm 330mm; margin: 10mm 12mm 14mm 12mm; } }`;
      }
      document.head.appendChild(st);
      document.getElementById('printArea').innerHTML = html;
      setTimeout(() => window.print(), 120);
    };

    if (isEtiket) {
      doNativePrint();
      return;
    }

    const orientLabel = isLand ? 'F4 Landscape (330 × 215 mm)' : 'F4 Portrait (215 × 330 mm)';
    ensureShellContainers();
    const root = document.getElementById('modalRoot');
    root.classList.remove('hidden');
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-box" role="dialog" aria-modal="true">
          <h3>Pilih Output Dokumen</h3>
          <p class="muted small" style="margin-top:4px;">Ukuran terkunci <strong>${esc(orientLabel)}</strong> — pilih <strong>Unduh PDF F4</strong> agar tidak berubah menjadi Letter di dialog cetak laptop.</p>
          <div style="display:flex; flex-direction:column; gap:8px; margin:14px 0;">
            <button type="button" class="btn btn-primary btn-block" id="btnOptPdfF4">Unduh PDF F4 Terkunci</button>
            <button type="button" class="btn btn-block" id="btnOptPrintNative">Cetak Biasa (Dialog Browser)</button>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-sm" id="mdlCancel">Tutup</button>
          </div>
        </div>
      </div>`;
    document.getElementById('mdlCancel').onclick = closeModal;
    document.getElementById('btnOptPrintNative').onclick = () => {
      closeModal();
      doNativePrint();
    };
    const pdfBtn = document.getElementById('btnOptPdfF4');
    pdfBtn.onclick = () => withLoader(pdfBtn, 'Membuat PDF F4...', async () => {
      await downloadPdfF4(html, isLand);
      closeModal();
    });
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

  /* ---- PWA Install Manager (v3.9.0) ---- */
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


  return {
    esc, todayStr, thisMonth, fmtTime, fmtDateTime, version,
    ensureShellContainers, toast, showModal, closeModal, withLoader,
    requireLogin, renderTopbar, ensureKop, setKopCache: (k) => { _kopCache = k; },
    buildKopHeaderHtml, getKopLandscapeLocal, setKopLandscapeLocal, printHtml, downloadPdfF4, compressImage, isStandalone, triggerInstall, renderInstallBanner
  };
})();
