/**
 * PANTAS App Shell — SPA Router, SSO, Setting KOP, Manajemen Akun & TV Preview
 * Tanpa dialog native browser (alert/confirm/prompt).
 */
(() => {
  const state = {
    user: null,
    modules: [],
    summary: null,
    kop: null,
    kopPendingDataUrl: '',
    kopClearFlag: false,
    users: [],
    tvTimer: null
  };

  const READY_MODULES = new Set(['kop']);
  const $ = (id) => document.getElementById(id);

  /* ---------------- Custom Toast & Modal ---------------- */
  function toast(msg, type) {
    const stack = $('toastStack');
    const el = document.createElement('div');
    el.className = `toast ${type || ''}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = '0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  function showModal(title, htmlBody, onConfirm, confirmLabel) {
    const root = $('modalRoot');
    root.classList.remove('hidden');
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-box" role="dialog" aria-modal="true">
          <h3>${escapeHtml(title)}</h3>
          <div>${htmlBody}</div>
          <div class="modal-actions">
            <button type="button" class="btn" id="mdlCancel">Tutup</button>
            ${onConfirm ? `<button type="button" class="btn btn-primary" id="mdlOk">${escapeHtml(confirmLabel || 'Lanjutkan')}</button>` : ''}
          </div>
        </div>
      </div>`;
    $('mdlCancel').onclick = closeModal;
    if (onConfirm) {
      $('mdlOk').onclick = async () => {
        try {
          await onConfirm();
          closeModal();
        } catch (err) {
          toast(err.message, 'err');
        }
      };
    }
  }

  function closeModal() {
    const root = $('modalRoot');
    root.classList.add('hidden');
    root.innerHTML = '';
  }

  function escapeHtml(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------------- Client-Side Image Compressor (WebP/JPEG) ---------------- */
  function compressKopImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak valid.'));
        img.onload = () => {
          const maxW = 1100;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let out = canvas.toDataURL('image/webp', 0.82);
          if (!out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', 0.82);
          }
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- Router ---------------- */
  function stopTvPolling() {
    if (state.tvTimer) {
      clearInterval(state.tvTimer);
      state.tvTimer = null;
    }
  }

  function navigate(hash) {
    location.hash = hash;
  }

  function renderRoute() {
    stopTvPolling();
    const hash = location.hash || (state.user ? '#dashboard' : '#login');

    if (hash === '#tv') {
      renderTvView();
      return;
    }

    if (!state.user) {
      showAuthView();
      return;
    }

    showAppShell();
    if (hash === '#kop') {
      renderKopView();
    } else if (hash === '#users') {
      renderUsersView();
    } else if (hash.startsWith('#modul/')) {
      const modId = hash.split('/')[1];
      renderModulePlaceholder(modId);
    } else {
      renderDashboardView();
    }
  }

  /* ---------------- Auth View ---------------- */
  function showAuthView() {
    $('viewAuth').classList.remove('hidden');
    $('viewApp').classList.add('hidden');
    $('viewTv').classList.add('hidden');
    $('authStatusNotice').textContent = PantasAPI.isConfigured()
      ? 'Terhubung ke API Gateway GAS'
      : 'Mode demo UI: isi GAS_API_URL di config.js setelah deploy backend GAS.';
  }

  function showAppShell() {
    $('viewAuth').classList.add('hidden');
    $('viewTv').classList.add('hidden');
    $('viewApp').classList.remove('hidden');
    $('userNameLabel').textContent = state.user.nama || state.user.username;
    $('userRolePill').textContent = state.user.role;
    $('btnUsersNav').classList.toggle('hidden', state.user.role !== 'ADMIN');
    $('btnKopNav').classList.toggle('hidden', state.user.role !== 'ADMIN');
  }

  /* ---------------- Dashboard View ---------------- */
  function renderDashboardView() {
    const s = state.summary || PantasAPI.getLocalCache('dashboard_summary') || {
      antrianMenunggu: '–', psikoBelumKembali: '–', tasDipinjam: '–',
      suhuAlertHariIni: '–', ranapAktif: '–', totalMasterObat: '–'
    };

    const grouped = {};
    (state.modules || []).forEach((m) => {
      if (!grouped[m.group]) grouped[m.group] = [];
      grouped[m.group].push(m);
    });

    const groupsHtml = Object.keys(grouped).map((gName) => {
      const cards = grouped[gName].map((m) => {
        const isReady = READY_MODULES.has(m.id);
        return `
          <button type="button" class="mod-card" data-mod="${escapeHtml(m.id)}">
            <div class="mod-top">
              <span class="mod-code">${escapeHtml(m.code)}</span>
              <span class="mod-status ${isReady ? 'ready' : 'next'}">${isReady ? 'Aktif' : 'Tahap 2+'}</span>
            </div>
            <div class="mod-title">${escapeHtml(m.title)}</div>
            <div class="mod-desc">${escapeHtml(m.desc)}</div>
          </button>`;
      }).join('');
      return `
        <div class="section-head"><h2>${escapeHtml(gName)}</h2></div>
        <div class="mod-grid">${cards}</div>`;
    }).join('');

    $('appContent').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Antrian Aktif</div>
          <div class="kpi-value">${escapeHtml(s.antrianMenunggu)}</div>
        </div>
        <div class="kpi-card ${Number(s.psikoBelumKembali) > 0 ? 'warn' : 'ok'}">
          <div class="kpi-label">Kunci Psiko</div>
          <div class="kpi-value">${escapeHtml(s.psikoBelumKembali)}</div>
        </div>
        <div class="kpi-card ${Number(s.tasDipinjam) > 0 ? 'warn' : ''}">
          <div class="kpi-label">MedBag Keluar</div>
          <div class="kpi-value">${escapeHtml(s.tasDipinjam)}</div>
        </div>
        <div class="kpi-card ${Number(s.suhuAlertHariIni) > 0 ? 'danger' : 'ok'}">
          <div class="kpi-label">Alert Suhu</div>
          <div class="kpi-value">${escapeHtml(s.suhuAlertHariIni)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pasien Ranap</div>
          <div class="kpi-value">${escapeHtml(s.ranapAktif)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Master Obat</div>
          <div class="kpi-value">${escapeHtml(s.totalMasterObat)}</div>
        </div>
      </div>
      ${groupsHtml}`;

    $('appContent').querySelectorAll('[data-mod]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-mod');
        if (id === 'kop') navigate('#kop');
        else navigate('#modul/' + id);
      };
    });

    if (PantasAPI.isConfigured()) {
      PantasAPI.request('dashboard.summary', {}).then((res) => {
        state.summary = res.data;
        PantasAPI.setLocalCache('dashboard_summary', res.data);
        if ((location.hash || '#dashboard') === '#dashboard') {
          renderDashboardValuesOnly(res.data);
        }
      }).catch((err) => {
        console.warn('Gagal memuat KPI:', err.message);
      });
    }
  }

  function renderDashboardValuesOnly(s) {
    const vals = $('appContent').querySelectorAll('.kpi-value');
    if (vals.length === 6) {
      vals[0].textContent = s.antrianMenunggu;
      vals[1].textContent = s.psikoBelumKembali;
      vals[2].textContent = s.tasDipinjam;
      vals[3].textContent = s.suhuAlertHariIni;
      vals[4].textContent = s.ranapAktif;
      vals[5].textContent = s.totalMasterObat;
    }
  }

  /* ---------------- Setting KOP Surat View (Modul N — Aktif) ---------------- */
  async function renderKopView() {
    $('appContent').innerHTML = `
      <div class="section-head">
        <h2>N. Setting KOP Surat & Pejabat Pengesahan</h2>
        <button type="button" class="btn btn-sm" id="btnBackDash">← Kembali</button>
      </div>
      <div class="panel" id="kopPanel"><p class="muted">Memuat pengaturan KOP...</p></div>`;
    $('btnBackDash').onclick = () => navigate('#dashboard');

    let kop = state.kop || {
      namaInstansi: 'UPTD PUSKESMAS SANDEN',
      dinasInduk: 'PEMERINTAH KABUPATEN BANTUL — DINAS KESEHATAN',
      alamat: 'Sanden, Bantul, Daerah Istimewa Yogyakarta',
      waInfoObat: '089525652646',
      kopImageDataUrl: ''
    };

    if (PantasAPI.isConfigured()) {
      try {
        const res = await PantasAPI.request('kop.get', {});
        kop = res.data;
        state.kop = kop;
      } catch (err) {
        toast(err.message, 'err');
      }
    }

    state.kopPendingDataUrl = '';
    state.kopClearFlag = false;

    $('kopPanel').innerHTML = `
      <div class="kop-preview" id="kopPreviewBox">
        ${kop.kopImageDataUrl
          ? `<img src="${kop.kopImageDataUrl}" alt="KOP Puskesmas Sanden" id="kopPreviewImg">`
          : `<div class="muted small">Belum ada gambar KOP diunggah. Gunakan file <strong>KOP Puskesmas Sanden 2.png</strong>.</div>`}
      </div>
      <form id="kopForm">
        <div class="grid-2">
          <div class="field">
            <label>Upload Gambar KOP (otomatis dikompres WebP/JPEG)</label>
            <input type="file" id="kopFileInput" accept="image/*">
          </div>
          <div class="field">
            <label>WA Informasi Obat (Etiket 60×40mm)</label>
            <input type="text" id="kopWa" value="${escapeHtml(kop.waInfoObat || '')}" required>
          </div>
          <div class="field">
            <label>Nama Instansi</label>
            <input type="text" id="kopInstansi" value="${escapeHtml(kop.namaInstansi || '')}" required>
          </div>
          <div class="field">
            <label>Dinas Induk</label>
            <input type="text" id="kopDinas" value="${escapeHtml(kop.dinasInduk || '')}">
          </div>
        </div>
        <div class="field">
          <label>Alamat Lengkap</label>
          <input type="text" id="kopAlamat" value="${escapeHtml(kop.alamat || '')}">
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary">Simpan Setting KOP</button>
          <button type="button" class="btn btn-danger" id="btnClearKop">Hapus Gambar KOP</button>
        </div>
      </form>`;

    $('kopFileInput').onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const compressed = await compressKopImage(f);
        state.kopPendingDataUrl = compressed;
        state.kopClearFlag = false;
        $('kopPreviewBox').innerHTML = `<img src="${compressed}" alt="Preview KOP Baru">`;
        toast('Gambar KOP berhasil dikompres & siap disimpan.', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      }
    };

    $('btnClearKop').onclick = () => {
      state.kopPendingDataUrl = '';
      state.kopClearFlag = true;
      $('kopPreviewBox').innerHTML = `<div class="muted small">Gambar KOP akan dihapus saat disimpan.</div>`;
    };

    $('kopForm').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const payload = {
          namaInstansi: $('kopInstansi').value.trim(),
          dinasInduk: $('kopDinas').value.trim(),
          alamat: $('kopAlamat').value.trim(),
          waInfoObat: $('kopWa').value.trim(),
          kopImageDataUrl: state.kopPendingDataUrl,
          clearImage: state.kopClearFlag
        };
        const res = await PantasAPI.enqueueWrite('kop.save', payload);
        state.kop = res.data;
        toast('Setting KOP berhasil disimpan ke DB_CORE.', 'ok');
      } catch (err) {
        toast(err.message, 'err');
      }
    };
  }

  /* ---------------- User Management (Admin SSO) ---------------- */
  async function renderUsersView() {
    $('appContent').innerHTML = `
      <div class="section-head">
        <h2>Manajemen Akun SSO (1 Pintu)</h2>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-primary btn-sm" id="btnAddUser">+ Tambah Akun</button>
          <button type="button" class="btn btn-sm" id="btnBackDash">← Kembali</button>
        </div>
      </div>
      <div class="panel table-wrap" id="usersTableBox"><p class="muted">Memuat daftar akun...</p></div>`;
    $('btnBackDash').onclick = () => navigate('#dashboard');
    $('btnAddUser').onclick = () => openUserModal(null);

    try {
      const res = await PantasAPI.request('users.list', {});
      state.users = res.data || [];
      $('usersTableBox').innerHTML = `
        <table>
          <thead><tr><th>Username</th><th>Nama</th><th>NIP / Institusi</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>
            ${state.users.map((u) => `
              <tr>
                <td class="mono">${escapeHtml(u.username)}</td>
                <td>${escapeHtml(u.nama)}</td>
                <td>${escapeHtml(u.nip || u.institusi || '-')}</td>
                <td><span class="role-pill">${escapeHtml(u.role)}</span></td>
                <td>${u.aktif ? 'Aktif' : 'Nonaktif'}</td>
                <td><button type="button" class="btn btn-sm" data-edit-user="${escapeHtml(u.userId)}">Edit</button></td>
              </tr>`).join('')}
          </tbody>
        </table>`;
      $('usersTableBox').querySelectorAll('[data-edit-user]').forEach((b) => {
        b.onclick = () => {
          const found = state.users.find((x) => x.userId === b.getAttribute('data-edit-user'));
          openUserModal(found);
        };
      });
    } catch (err) {
      $('usersTableBox').innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
    }
  }

  function openUserModal(existing) {
    const u = existing || { username: '', nama: '', nip: '', role: 'PETUGAS', institusi: '', kategoriPkl: '', aktif: true };
    showModal(
      existing ? 'Edit Akun SSO' : 'Tambah Akun SSO',
      `<div class="field"><label>Username</label><input id="uUsername" value="${escapeHtml(u.username)}" ${existing ? 'disabled' : ''}></div>
       <div class="field"><label>Nama Lengkap</label><input id="uNama" value="${escapeHtml(u.nama)}"></div>
       <div class="grid-2">
         <div class="field"><label>Role</label>
           <select id="uRole">
             ${['ADMIN','PETUGAS','VIEWER','PKL'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
           </select>
         </div>
         <div class="field"><label>NIP (Opsional)</label><input id="uNip" value="${escapeHtml(u.nip)}"></div>
       </div>
       <div class="field"><label>Password ${existing ? '(kosongkan jika tidak diubah)' : '(min. 6 karakter)'}</label><input id="uPass" type="password"></div>`,
      async () => {
        await PantasAPI.enqueueWrite('users.upsert', {
          userId: existing ? existing.userId : '',
          username: $('uUsername').value.trim(),
          nama: $('uNama').value.trim(),
          nip: $('uNip').value.trim(),
          role: $('uRole').value,
          password: $('uPass').value,
          aktif: true
        });
        toast('Data akun SSO berhasil disimpan.', 'ok');
        renderUsersView();
      },
      'Simpan Akun'
    );
  }

  /* ---------------- Module Placeholder (Tahap 2+) ---------------- */
  function renderModulePlaceholder(modId) {
    const m = (state.modules || []).find((x) => x.id === modId) || { code: '?', title: modId, desc: '' };
    $('appContent').innerHTML = `
      <div class="section-head">
        <h2>${escapeHtml(m.code)}. ${escapeHtml(m.title)}</h2>
        <button type="button" class="btn btn-sm" id="btnBackDash">← Kembali</button>
      </div>
      <div class="panel">
        <p>${escapeHtml(m.desc)}</p>
        <p class="muted small">Kerangka routing SSO, otorisasi role, dan skema tabel database di 5 Spreadsheet sudah siap. Logika CRUD penuh modul ini dipasang pada Tahap 2+.</p>
      </div>`;
    $('btnBackDash').onclick = () => navigate('#dashboard');
  }

  /* ---------------- Layar TV Antrian Apotek Induk (Read-Only) ---------------- */
  async function renderTvView() {
    $('viewAuth').classList.add('hidden');
    $('viewApp').classList.add('hidden');
    $('viewTv').classList.remove('hidden');

    const load = async () => {
      if (!PantasAPI.isConfigured()) {
        $('tvGrid').innerHTML = `<div class="tv-card"><div class="tv-num">A-01</div><div class="tv-name">B*** S***</div><div>Sanden, Bantul</div><div class="small muted">Menunggu Panggilan (Contoh Preview)</div></div>`;
        return;
      }
      try {
        const token = PantasAPI.getToken() || window.PANTAS_CONFIG.TV_TOKEN_DEFAULT;
        const res = await PantasAPI.request('tv.queue', {}, { token, skipAuthEvent: true });
        const d = res.data;
        $('tvRunning').textContent = d.runningText;
        $('tvClock').textContent = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        if (!d.items || d.items.length === 0) {
          $('tvGrid').innerHTML = `<div class="tv-card"><div class="tv-name">Tidak ada antrean aktif</div><div class="small">Apotek Induk Puskesmas Sanden</div></div>`;
          return;
        }
        $('tvGrid').innerHTML = d.items.map((it) => `
          <div class="tv-card">
            <div class="tv-num">${escapeHtml(it.noUrut)} <span class="role-pill">${escapeHtml(it.kategori)}</span></div>
            <div class="tv-name">${escapeHtml(it.namaSensor)}</div>
            <div class="small">${escapeHtml(it.alamat)}</div>
            <div class="small" style="margin-top:8px; color:#5eead4;">Status: ${escapeHtml(it.status)}</div>
          </div>`).join('');
      } catch (err) {
        $('tvGrid').innerHTML = `<div class="tv-card">${escapeHtml(err.message)}</div>`;
      }
    };

    load();
    state.tvTimer = setInterval(load, 8000);
  }

  /* ---------------- Event Bindings ---------------- */
  function init() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    window.addEventListener('hashchange', renderRoute);
    window.addEventListener('pantas:unauthorized', () => {
      PantasAPI.clearSession();
      state.user = null;
      state.modules = [];
      toast('Sesi berakhir, silakan login kembali.', 'warn');
      navigate('#login');
    });

    $('btnHome').onclick = () => navigate('#dashboard');
    $('btnKopNav').onclick = () => navigate('#kop');
    $('btnUsersNav').onclick = () => navigate('#users');
    $('btnOpenTv').onclick = () => navigate('#tv');
    $('btnTvBack').onclick = () => navigate(state.user ? '#dashboard' : '#login');

    $('btnLogout').onclick = () => {
      showModal('Keluar dari PANTAS?', '<p class="muted small">Sesi Anda di perangkat ini akan diakhiri.</p>', async () => {
        try {
          if (PantasAPI.isConfigured()) {
            await PantasAPI.enqueueWrite('auth.logout', {});
          }
        } catch (_) {}
        PantasAPI.clearSession();
        state.user = null;
        state.modules = [];
        navigate('#login');
      }, 'Keluar');
    };

    $('loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const username = $('loginUser').value.trim();
      const password = $('loginPass').value;
      const btn = $('btnLoginSubmit');
      btn.disabled = true;
      btn.textContent = 'Memverifikasi...';
      try {
        const res = await PantasAPI.request('auth.login', { username, password }, { skipAuthEvent: true });
        state.user = res.data.user;
        state.modules = res.data.modules;
        PantasAPI.setSession(res.data.token, res.data.user, res.data.modules);
        toast(`Selamat datang, ${state.user.nama}`, 'ok');
        navigate('#dashboard');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Masuk Portal';
      }
    };

    // Pulihkan sesi lokal jika ada
    const saved = PantasAPI.getCachedSession();
    if (saved && saved.user && PantasAPI.getToken()) {
      state.user = saved.user;
      state.modules = saved.modules || [];
    }

    renderRoute();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
