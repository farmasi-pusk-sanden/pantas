/**
 * PANTAS Tahap 2 — Modul D (Antrian/Etiket/Klinis/Laporan + #cek),
 * Modul H (PsychoKey), dan Modul I (Monitoring Suhu 11 Ruangan + Grafik SVG F4)
 */
window.PantasT2 = (() => {
  const esc = (s) => String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const thisMonth = () => todayStr().slice(0, 7);
  const fmtTime = (iso) => iso ? String(iso).slice(11, 16) : '-';
  const fmtDateTime = (iso) => iso ? String(iso).slice(0, 16).replace('T', ' ') : '-';

  let cekTimer = null;
  let antState = { tab: 'queue', rows: [], masterObat: [], selected: null, klinis: [], laporan: null, bulan: thisMonth() };
  let suhuState = { ruang: [], logs: [], bulan: thisMonth(), ruangId: '' };

  function stopPublicTimers() {
    if (cekTimer) { clearInterval(cekTimer); cekTimer = null; }
  }

  function printHtml(html, pageSizeCss) {
    const oldStyle = document.getElementById('pantasDynamicPageStyle');
    if (oldStyle) oldStyle.remove();
    const st = document.createElement('style');
    st.id = 'pantasDynamicPageStyle';
    st.textContent = `@media print { @page { size: ${pageSizeCss}; margin: 0; } }`;
    document.head.appendChild(st);
    const area = document.getElementById('printArea');
    area.innerHTML = html;
    setTimeout(() => window.print(), 120);
  }

  async function ensureKopCached() {
    if (window.PantasUI.getKop()) return window.PantasUI.getKop();
    try {
      const res = await PantasAPI.request('kop.get', {});
      window.PantasUI.setKop(res.data);
      return res.data;
    } catch (_) {
      return { namaInstansi: 'UPTD PUSKESMAS SANDEN', dinasInduk: 'DINAS KESEHATAN KAB. BANTUL', waInfoObat: '089525652646', kopImageDataUrl: '' };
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

  function compressPhoto(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('Gagal membaca foto.'));
      r.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format foto tidak valid.'));
        img.onload = () => {
          const maxW = 1000;
          const sc = img.width > maxW ? maxW / img.width : 1;
          const cv = document.createElement('canvas');
          cv.width = Math.round(img.width * sc);
          cv.height = Math.round(img.height * sc);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL('image/jpeg', 0.78));
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }

  /* ===================== 1. HALAMAN UMUM #cek (CARI NAMA) ===================== */
  function renderPublicCek() {
    stopPublicTimers();
    const root = document.getElementById('viewCek');
    root.innerHTML = `
      <div class="cek-box">
        <div class="cek-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;">
            <div>
              <h1 style="margin:0; font-size:1.3rem;">Cek Status Obat</h1>
              <div class="muted small">Farmasi UPTD Puskesmas Sanden (Hari ini: ${esc(todayStr())})</div>
            </div>
            <button type="button" class="btn btn-sm" id="cekBackBtn">Portal</button>
          </div>
          <form id="cekForm" style="display:flex; gap:8px;">
            <input id="cekInput" type="search" placeholder="Ketik minimal 3 huruf nama pasien..." required autocomplete="off">
            <button type="submit" class="btn btn-primary" id="cekSubmitBtn">Cari</button>
          </form>
          <div class="small muted" style="margin-top:8px;">Demi privasi, nama ditampilkan disensor per kata. Status otomatis diperbarui tiap 15 detik.</div>
        </div>
        <div id="cekResults"></div>
        <div class="cek-card" style="text-align:center;">
          <div class="small muted" style="margin-bottom:8px;">Ada pertanyaan tentang aturan minum obat?</div>
          <a class="btn btn-primary btn-sm" href="https://wa.me/6289525652646" target="_blank" rel="noopener">WA Informasi Obat (089525652646)</a>
        </div>
      </div>`;

    document.getElementById('cekBackBtn').onclick = () => { location.hash = '#login'; };

    const doSearch = async (showLoaderBtn) => {
      const q = document.getElementById('cekInput').value.trim();
      const box = document.getElementById('cekResults');
      if (q.length < 3) {
        box.innerHTML = `<div class="cek-card muted small">Ketik minimal 3 huruf nama pasien.</div>`;
        return;
      }
      const run = async () => {
        const res = await PantasAPI.request('public.searchQueue', { query: q }, { token: '', skipAuthEvent: true });
        const items = (res.data && res.data.items) || [];
        if (!items.length) {
          box.innerHTML = `<div class="cek-card"><strong>Belum ditemukan</strong><p class="muted small" style="margin:6px 0 0;">Pastikan ejaan nama sesuai resep hari ini atau hubungi loket farmasi.</p></div>`;
          return;
        }
        const statusOrder = ['ENTRI_ETIKET', 'PENYIAPAN_OBAT', 'MENUNGGU_PANGGILAN', 'SELESAI'];
        const labels = ['Diterima', 'Entri Etiket', 'Penyiapan', 'Siap/Selesai'];
        box.innerHTML = items.map((it) => {
          const idx = Math.max(0, statusOrder.indexOf(it.status));
          const steps = labels.map((lb, i) =>
            `<div class="step-item ${i < idx ? 'done' : (i === idx ? 'current' : '')}">${lb}</div>`
          ).join('');
          return `<div class="cek-card">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
              <div>
                <div style="font-size:1.1rem; font-weight:800;">${esc(it.namaSensor)}</div>
                <div class="small muted">${esc(it.alamatSingkat || '-')} · ${esc(it.lokasiApotek)} · Daftar ${esc(it.waktuDaftar)}</div>
              </div>
              <span class="chip ${it.isPrb ? 'chip-prb' : 'chip-info'}">${esc(it.kategori)}</span>
            </div>
            ${it.isPrb ? `<div class="alert-banner warn" style="margin:10px 0 0; font-size:0.8rem;">Mohon kesabarannya, khusus resep PRB membutuhkan waktu verifikasi lebih lama.</div>` : ''}
            <div class="steps-bar">${steps}</div>
          </div>`;
        }).join('');
      };

      if (showLoaderBtn) {
        await PantasUI.withLoader(document.getElementById('cekSubmitBtn'), 'Mencari...', run);
      } else {
        try { await run(); } catch (_) {}
      }
    };

    document.getElementById('cekForm').onsubmit = (e) => {
      e.preventDefault();
      stopPublicTimers();
      doSearch(true);
      cekTimer = setInterval(() => doSearch(false), 15000);
    };
  }

  /* ===================== 2. MODUL D: ANTRIAN FARMASI ===================== */
  async function renderAntrian(container) {
    container.innerHTML = `
      <div class="section-head">
        <h2>D. Antrian Farmasi, Etiket 60×40 &amp; Klinis</h2>
        <div class="row-actions">
          <button type="button" class="btn btn-sm" id="btnCopyCekLink">Salin Link #cek Pasien</button>
          <button type="button" class="btn btn-sm" id="btnOpenTvMod">Buka TV Induk</button>
          <button type="button" class="btn btn-sm" id="btnBackAnt">← Kembali</button>
        </div>
      </div>
      <div class="tabs" id="antTabs">
        <button type="button" class="tab-btn" data-t="queue">Antrian Harian</button>
        <button type="button" class="tab-btn" data-t="etiket">Etiket &amp; Penyerahan</button>
        <button type="button" class="tab-btn" data-t="obat">Master Obat Global</button>
        <button type="button" class="tab-btn" data-t="klinis">Rekap &amp; Klinis</button>
        <button type="button" class="tab-btn" data-t="laporan">Laporan Bulanan F4</button>
      </div>
      <div id="antBody"><div class="panel muted">Memuat data antrian...</div></div>`;

    document.getElementById('btnBackAnt').onclick = () => { location.hash = '#dashboard'; };
    document.getElementById('btnOpenTvMod').onclick = () => { location.hash = '#tv'; };
    document.getElementById('btnCopyCekLink').onclick = () => {
      const link = location.origin + location.pathname + '#cek';
      navigator.clipboard?.writeText(link).then(
        () => PantasUI.toast('Link halaman umum #cek disalin. Buat QR statis dari link ini untuk ditempel di loket!', 'ok'),
        () => PantasUI.showModal('Link Halaman Cek Status Obat', `<p class="mono small" style="word-break:break-all;">${esc(link)}</p>`)
      );
    };

    const setTab = async (t) => {
      antState.tab = t;
      container.querySelectorAll('#antTabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.t === t));
      const body = document.getElementById('antBody');
      if (t === 'queue') await renderAntQueueTab(body);
      else if (t === 'etiket') await renderAntEtiketTab(body);
      else if (t === 'obat') await renderAntObatTab(body);
      else if (t === 'klinis') await renderAntKlinisTab(body);
      else if (t === 'laporan') await renderAntLaporanTab(body);
    };

    container.querySelectorAll('#antTabs .tab-btn').forEach(b => { b.onclick = () => setTab(b.dataset.t); });

    try {
      const [qRes, oRes] = await Promise.all([
        PantasAPI.request('antrian.list', { tanggal: todayStr() }),
        PantasAPI.request('obat.list', {})
      ]);
      antState.rows = qRes.data || [];
      antState.masterObat = oRes.data || [];
    } catch (err) {
      PantasUI.toast(err.message, 'err');
    }
    setTab(antState.tab);
  }

  async function renderAntQueueTab(body) {
    body.innerHTML = `
      <div class="panel">
        <h3 style="margin:0 0 12px; font-size:1rem;">Tambah Pasien ke Antrian (${esc(todayStr())})</h3>
        <form id="antAddForm">
          <div class="grid-4">
            <div class="field"><label>Lokasi Apotek</label>
              <select id="qLokasi">
                <option value="APOTEK_INDUK">Apotek Induk (Tampil TV)</option>
                <option value="APOTEK_INFEKSIUS">Apotek Poli Infeksius</option>
              </select>
            </div>
            <div class="field"><label>Kategori</label>
              <select id="qKategori">
                <option value="REGULER">Reguler</option>
                <option value="RACIKAN">Racikan</option>
                <option value="PRB">Resep PRB</option>
              </select>
            </div>
            <div class="field"><label>Nama Pasien</label><input id="qNama" required placeholder="Nama lengkap pasien"></div>
            <div class="field"><label>Alamat Lengkap</label><input id="qAlamat" placeholder="Dusun, Desa, Kec."></div>
          </div>
          <div class="row-actions">
            <button type="submit" class="btn btn-primary" id="btnAddQueue">Simpan ke Antrian</button>
            <button type="button" class="btn" id="btnRefreshQueue">Refresh Daftar</button>
          </div>
        </form>
      </div>
      <div class="panel table-wrap">
        <table>
          <thead><tr><th>No</th><th>Pasien &amp; Alamat</th><th>Lokasi</th><th>Kategori</th><th>Status</th><th>Waktu</th><th>Aksi</th></tr></thead>
          <tbody>
            ${antState.rows.length ? antState.rows.map(r => `
              <tr>
                <td class="mono"><strong>${esc(r.noUrut)}</strong></td>
                <td><strong>${esc(r.namaPasien)}</strong><div class="small muted">${esc(r.alamat || '-')}</div></td>
                <td>${r.lokasiApotek === 'APOTEK_INFEKSIUS' ? 'Infeksius' : 'Induk'}</td>
                <td><span class="chip ${r.kategori === 'PRB' ? 'chip-prb' : 'chip-info'}">${esc(r.kategori)}</span>${r.isPsikoOot ? ' <span class="chip chip-danger">Psiko/OOT</span>' : ''}</td>
                <td><span class="chip ${r.status === 'SELESAI' ? 'chip-ok' : 'chip-warn'}">${esc(r.status)}</span></td>
                <td class="small">${esc(fmtTime(r.waktuDaftar))}${r.waktuTungguMenit !== '' ? `<div class="muted">${esc(r.waktuTungguMenit)} mnt</div>` : ''}</td>
                <td><button type="button" class="btn btn-sm btn-primary" data-pick="${esc(r.id)}">Etiket / Serahkan</button></td>
              </tr>`).join('') : `<tr><td colspan="7" class="muted">Belum ada antrian hari ini.</td></tr>`}
          </tbody>
        </table>
      </div>`;

    document.getElementById('btnRefreshQueue').onclick = () =>
      PantasUI.withLoader(document.getElementById('btnRefreshQueue'), 'Memuat...', async () => {
        const res = await PantasAPI.request('antrian.list', { tanggal: todayStr() });
        antState.rows = res.data || [];
        renderAntQueueTab(body);
      });

    document.getElementById('antAddForm').onsubmit = (e) => {
      e.preventDefault();
      PantasUI.withLoader(document.getElementById('btnAddQueue'), 'Menyimpan...', async () => {
        const res = await PantasAPI.enqueueWrite('antrian.create', {
          lokasiApotek: document.getElementById('qLokasi').value,
          kategori: document.getElementById('qKategori').value,
          namaPasien: document.getElementById('qNama').value.trim(),
          alamat: document.getElementById('qAlamat').value.trim()
        });
        antState.rows.push(res.data);
        PantasUI.toast(`Antrian ${res.data.noUrut} (${res.data.namaPasien}) berhasil ditambahkan.`, 'ok');
        renderAntQueueTab(body);
      });
    };

    body.querySelectorAll('[data-pick]').forEach(btn => {
      btn.onclick = () => {
        antState.selected = antState.rows.find(x => x.id === btn.dataset.pick) || null;
        document.querySelector('#antTabs [data-t="etiket"]').click();
      };
    });
  }

  async function renderAntEtiketTab(body) {
    const sel = antState.selected || antState.rows.find(x => x.status !== 'SELESAI') || antState.rows[0] || null;
    if (!sel) {
      body.innerHTML = `<div class="panel muted">Pilih atau tambahkan pasien terlebih dahulu di tab <strong>Antrian Harian</strong>.</div>`;
      return;
    }
    antState.selected = sel;

    let hist = { latestRev: 0, latestItems: [], history: [] };
    try {
      const hRes = await PantasAPI.request('etiket.history', { antrianId: sel.id });
      hist = hRes.data || hist;
    } catch (_) {}

    // 3 baris kosong otomatis jika belum ada riwayat
    const initialRows = hist.latestItems.length ? hist.latestItems.slice() : [
      { kodeObat: '', namaObat: '', jumlah: '', aturanMinum: '', aturanPakai: '', keterangan: '', tglEd: '' },
      { kodeObat: '', namaObat: '', jumlah: '', aturanMinum: '', aturanPakai: '', keterangan: '', tglEd: '' },
      { kodeObat: '', namaObat: '', jumlah: '', aturanMinum: '', aturanPakai: '', keterangan: '', tglEd: '' }
    ];

    const optsHtml = `<datalist id="obatDatalist">${antState.masterObat.map(o => `<option value="${esc(o.nama)}"></option>`).join('')}</datalist>`;

    const buildItemRow = (it, i) => `
      <tr class="etk-row">
        <td><input list="obatDatalist" class="e-nama" value="${esc(it.namaObat || '')}" placeholder="Ketik / pilih obat"></td>
        <td style="width:90px;"><input class="e-jml" value="${esc(it.jumlah || '')}" placeholder="Jml"></td>
        <td><input class="e-minum" value="${esc(it.aturanMinum || '')}" placeholder="mis. 3 x 1 Tablet"></td>
        <td><input class="e-pakai" value="${esc(it.aturanPakai || '')}" placeholder="Sesudah makan"></td>
        <td><input class="e-ket" value="${esc(it.keterangan || '')}" placeholder="Keterangan"></td>
        <td style="width:125px;"><input type="date" class="e-ed" value="${esc(String(it.tglEd || '').slice(0, 10))}"></td>
        <td><button type="button" class="btn btn-sm btn-danger e-del">×</button></td>
      </tr>`;

    body.innerHTML = `${optsHtml}
      <div class="panel">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
          <div>
            <h3 style="margin:0;">${esc(sel.noUrut)} — ${esc(sel.namaPasien)} <span class="chip ${sel.status === 'SELESAI' ? 'chip-ok' : 'chip-warn'}">${esc(sel.status)}</span></h3>
            <div class="small muted">${esc(sel.alamat || '-')} · ${esc(sel.kategori)} · ${sel.revisiCount ? `Revisi ke-${sel.revisiCount}` : 'Belum revisi'}</div>
          </div>
          <select id="switchPatientSel" style="max-width:260px;">
            ${antState.rows.map(r => `<option value="${esc(r.id)}" ${r.id === sel.id ? 'selected' : ''}>${esc(r.noUrut)} - ${esc(r.namaPasien)} (${esc(r.status)})</option>`).join('')}
          </select>
        </div>

        <div class="table-wrap">
          <table>
            <thead><tr><th>Nama Obat</th><th>Jumlah</th><th>Aturan Minum (Bold)</th><th>Aturan Pakai</th><th>Keterangan</th><th>Tgl ED</th><th></th></tr></thead>
            <tbody id="etkRowsBody">${initialRows.map(buildItemRow).join('')}</tbody>
          </table>
        </div>
        <div class="row-actions" style="margin-top:12px;">
          <button type="button" class="btn btn-sm" id="btnAddEtkRow">+ Tambah Obat</button>
          <button type="button" class="btn btn-primary" id="btnSavePrintEtk">Simpan &amp; Cetak Etiket 60×40mm</button>
        </div>
      </div>

      <div class="panel">
        <h3 style="margin:0 0 10px; font-size:1rem;">Penyerahan Obat</h3>
        <div class="grid-3" style="align-items:end;">
          <div class="field" style="margin:0;"><label>Jenis Resep</label>
            <select id="handoffJenis">
              <option value="NON_RACIKAN" ${sel.jenisResep !== 'RACIKAN' ? 'selected' : ''}>Non-Racikan</option>
              <option value="RACIKAN" ${sel.jenisResep === 'RACIKAN' ? 'selected' : ''}>Racikan</option>
            </select>
          </div>
          <div class="field" style="margin:0;">
            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
              <input type="checkbox" id="handoffPsiko" style="width:auto;" ${sel.isPsikoOot ? 'checked' : ''}>
              <span>Masuk kategori Resep Psikotropika / OOT</span>
            </label>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-primary" id="btnSelesai">Selesai &amp; Panggil</button>
            <button type="button" class="btn" id="btnRevisi">Tandai Revisi</button>
          </div>
        </div>
      </div>

      ${hist.history.length ? `<div class="panel">
        <h3 style="margin:0 0 8px; font-size:0.95rem;">Riwayat Pengentrian Etiket</h3>
        <div class="small muted">${hist.history.map(h => `Rev ${h.revNo} (${fmtDateTime(h.waktuSimpan)}): <strong>${esc(h.namaObat)}</strong> ${esc(h.jumlah)} — ${esc(h.aturanMinum)}`).join('<br>')}</div>
      </div>` : ''}`;

    const bindRowEvents = (tr) => {
      tr.querySelector('.e-del').onclick = () => tr.remove();
      const inpNama = tr.querySelector('.e-nama');
      inpNama.onchange = () => {
        const found = antState.masterObat.find(o => o.nama.toLowerCase() === inpNama.value.trim().toLowerCase());
        if (found) {
          tr.querySelector('.e-minum').value = found.aturanMinum || tr.querySelector('.e-minum').value;
          tr.querySelector('.e-pakai').value = found.aturanPakai || tr.querySelector('.e-pakai').value;
          tr.querySelector('.e-ket').value = found.keterangan || tr.querySelector('.e-ket').value;
          tr.querySelector('.e-ed').value = String(found.tglEdDefault || '').slice(0, 10) || tr.querySelector('.e-ed').value;
        }
      };
    };

    body.querySelectorAll('#etkRowsBody tr').forEach(bindRowEvents);
    document.getElementById('switchPatientSel').onchange = (e) => {
      antState.selected = antState.rows.find(x => x.id === e.target.value);
      renderAntEtiketTab(body);
    };
    document.getElementById('btnAddEtkRow').onclick = () => {
      const tb = document.getElementById('etkRowsBody');
      tb.insertAdjacentHTML('beforeend', buildItemRow({}, tb.children.length));
      bindRowEvents(tb.lastElementChild);
    };

    document.getElementById('btnSavePrintEtk').onclick = () =>
      PantasUI.withLoader(document.getElementById('btnSavePrintEtk'), 'Menyimpan...', async () => {
        const items = Array.from(body.querySelectorAll('#etkRowsBody tr')).map(tr => ({
          namaObat: tr.querySelector('.e-nama').value.trim(),
          jumlah: tr.querySelector('.e-jml').value.trim(),
          aturanMinum: tr.querySelector('.e-minum').value.trim(),
          aturanPakai: tr.querySelector('.e-pakai').value.trim(),
          keterangan: tr.querySelector('.e-ket').value.trim(),
          tglEd: tr.querySelector('.e-ed').value
        })).filter(x => x.namaObat);

        if (!items.length) throw new Error('Isi minimal 1 nama obat.');
        await PantasAPI.enqueueWrite('etiket.save', {
          antrianId: sel.id,
          tanggal: sel.tanggal,
          items: items,
          statusAfter: 'MENUNGGU_PANGGILAN'
        });
        sel.status = 'MENUNGGU_PANGGILAN';
        PantasUI.toast('Etiket disimpan & siap dicetak (60×40mm landscape).', 'ok');

        const kop = await ensureKopCached();
        const wa = (kop && kop.waInfoObat) || '089525652646';
        const pages = items.map(it => `
          <div class="etiket-page">
            <div class="etiket-kop">
              <strong>PUSKESMAS SANDEN</strong>
              <span>WA Informasi Obat: ${esc(wa)}</span>
            </div>
            <div class="etiket-meta">
              <span><strong>${esc(sel.namaPasien)}</strong></span>
              <span>${esc(sel.tanggal)}</span>
            </div>
            <div class="etiket-obat">
              <span>${esc(it.namaObat)}</span>
              <span>Jml: ${esc(it.jumlah || '-')}</span>
            </div>
            <div class="etiket-aturan">${esc(it.aturanMinum || '-')}</div>
            <div class="etiket-foot">
              <div>${esc(it.aturanPakai || '')} ${it.keterangan ? '· ' + esc(it.keterangan) : ''}</div>
              <div>ED: ${esc(it.tglEd || '-')}</div>
            </div>
          </div>`).join('');
        printHtml(pages, '60mm 40mm');
      });

    document.getElementById('btnSelesai').onclick = () =>
      PantasUI.withLoader(document.getElementById('btnSelesai'), 'Memproses...', async () => {
        const res = await PantasAPI.enqueueWrite('antrian.updateStatus', {
          id: sel.id,
          tanggal: sel.tanggal,
          status: 'SELESAI',
          jenisResep: document.getElementById('handoffJenis').value,
          isPsikoOot: document.getElementById('handoffPsiko').checked
        });
        const idx = antState.rows.findIndex(x => x.id === sel.id);
        if (idx !== -1) antState.rows[idx] = res.data;
        antState.selected = res.data;
        PantasUI.toast(`Pasien ${sel.namaPasien} selesai & hilang dari TV Apotek Induk.`, 'ok');
        renderAntEtiketTab(body);
      });

    document.getElementById('btnRevisi').onclick = () =>
      PantasUI.withLoader(document.getElementById('btnRevisi'), 'Mengubah...', async () => {
        const res = await PantasAPI.enqueueWrite('antrian.updateStatus', {
          id: sel.id, tanggal: sel.tanggal, status: 'PENYIAPAN_OBAT'
        });
        const idx = antState.rows.findIndex(x => x.id === sel.id);
        if (idx !== -1) antState.rows[idx] = res.data;
        antState.selected = res.data;
        PantasUI.toast('Status kembali ke Penyiapan Obat untuk revisi etiket.', 'warn');
        renderAntEtiketTab(body);
      });
  }

  async function renderAntObatTab(body) {
    body.innerHTML = `
      <div class="panel">
        <h3 style="margin:0 0 10px; font-size:1rem;">Tambah / Perbarui Master Obat Global</h3>
        <form id="obatForm">
          <div class="grid-3">
            <div class="field"><label>Nama Obat</label><input id="obNama" required></div>
            <div class="field"><label>Aturan Minum Default</label><input id="obMinum" placeholder="3 x 1 Tablet"></div>
            <div class="field"><label>Aturan Pakai Default</label><input id="obPakai" placeholder="Sesudah makan"></div>
            <div class="field"><label>Keterangan Default</label><input id="obKet" placeholder="Habiskan / Bila perlu"></div>
            <div class="field"><label>Tgl ED Default</label><input type="date" id="obEd"></div>
            <div class="field"><label>Golongan</label>
              <select id="obGol"><option value="REGULER">Reguler</option><option value="PSIKO_OOT">Psikotropika / OOT</option><option value="HIGH_ALERT">High Alert</option></select>
            </div>
          </div>
          <button type="submit" class="btn btn-primary" id="btnSaveObat">Simpan Master Obat</button>
        </form>
      </div>
      <div class="panel table-wrap">
        <table>
          <thead><tr><th>Nama Obat</th><th>Aturan Minum</th><th>Aturan Pakai</th><th>Golongan</th><th>ED Default</th></tr></thead>
          <tbody>
            ${antState.masterObat.length ? antState.masterObat.map(o => `
              <tr><td><strong>${esc(o.nama)}</strong></td><td>${esc(o.aturanMinum || '-')}</td><td>${esc(o.aturanPakai || '-')}</td><td>${esc(o.golongan)}</td><td>${esc(String(o.tglEdDefault || '').slice(0, 10) || '-')}</td></tr>`).join('')
              : `<tr><td colspan="5" class="muted">Master obat masih kosong. Tambahkan obat di atas untuk auto-fill etiket.</td></tr>`}
          </tbody>
        </table>
      </div>`;

    document.getElementById('obatForm').onsubmit = (e) => {
      e.preventDefault();
      PantasUI.withLoader(document.getElementById('btnSaveObat'), 'Menyimpan...', async () => {
        await PantasAPI.enqueueWrite('obat.upsert', {
          nama: document.getElementById('obNama').value.trim(),
          aturanMinum: document.getElementById('obMinum').value.trim(),
          aturanPakai: document.getElementById('obPakai').value.trim(),
          keterangan: document.getElementById('obKet').value.trim(),
          tglEdDefault: document.getElementById('obEd').value,
          golongan: document.getElementById('obGol').value
        });
        const oRes = await PantasAPI.request('obat.list', {});
        antState.masterObat = oRes.data || [];
        PantasUI.toast('Master obat berhasil disimpan.', 'ok');
        renderAntObatTab(body);
      });
    };
  }

  async function renderAntKlinisTab(body) {
    try {
      const kRes = await PantasAPI.request('klinis.list', { bulan: antState.bulan });
      antState.klinis = kRes.data || [];
    } catch (_) {}

    body.innerHTML = `
      <div class="panel">
        <h3 style="margin:0 0 10px; font-size:1rem;">Catat Aksi Farmasi Klinis / Resep Luar</h3>
        <form id="klinisForm">
          <div class="grid-3">
            <div class="field"><label>Jenis Layanan</label>
              <select id="klJenis">
                <option value="PIO">PIO</option>
                <option value="KONSELING">Konseling Pasien</option>
                <option value="KONSUL_RESEP">Konsul Resep</option>
                <option value="RESEP_LUAR">Resep Luar (+ Foto)</option>
                <option value="KNC">Kasus KNC</option>
                <option value="KPC">Kasus KPC</option>
                <option value="KTC">Kasus KTC</option>
                <option value="KTD">Kasus KTD</option>
              </select>
            </div>
            <div class="field"><label>Nama Pasien</label><input id="klNama" required></div>
            <div class="field"><label>Lokasi</label>
              <select id="klLok"><option value="APOTEK_INDUK">Apotek Induk</option><option value="APOTEK_INFEKSIUS">Apotek Poli Infeksius</option></select>
            </div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Alamat</label><input id="klAlamat"></div>
            <div class="field"><label>Foto Resep Luar (opsional)</label><input type="file" id="klFoto" accept="image/*"></div>
          </div>
          <div class="field"><label>Uraian / Tindak Lanjut</label><textarea id="klUraian" rows="2" placeholder="Catatan klinis / pertanyaan pasien / solusi..."></textarea></div>
          <button type="submit" class="btn btn-primary" id="btnSaveKlinis">Simpan Catatan Klinis</button>
        </form>
      </div>
      <div class="panel table-wrap">
        <table>
          <thead><tr><th>Tanggal</th><th>Jenis</th><th>Pasien</th><th>Uraian</th><th>Foto</th></tr></thead>
          <tbody>
            ${antState.klinis.length ? antState.klinis.map(k => `
              <tr><td>${esc(k.tanggal)}</td><td><span class="chip chip-info">${esc(k.jenisLayanan)}</span></td><td>${esc(k.namaPasien)}</td><td>${esc((k.detail && k.detail.uraian) || '-')}</td><td>${k.fotoUrl ? `<a href="${esc(k.fotoUrl)}" target="_blank" rel="noopener">Lihat</a>` : '-'}</td></tr>`).join('')
              : `<tr><td colspan="5" class="muted">Belum ada catatan klinis bulan ${esc(antState.bulan)}.</td></tr>`}
          </tbody>
        </table>
      </div>`;

    let pendingFoto = '';
    document.getElementById('klFoto').onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try { pendingFoto = await compressPhoto(f); PantasUI.toast('Foto resep siap diunggah ke Google Drive.', 'ok'); }
      catch (err) { PantasUI.toast(err.message, 'err'); }
    };

    document.getElementById('klinisForm').onsubmit = (e) => {
      e.preventDefault();
      PantasUI.withLoader(document.getElementById('btnSaveKlinis'), 'Menyimpan...', async () => {
        await PantasAPI.enqueueWrite('klinis.save', {
          jenisLayanan: document.getElementById('klJenis').value,
          namaPasien: document.getElementById('klNama').value.trim(),
          alamat: document.getElementById('klAlamat').value.trim(),
          lokasiApotek: document.getElementById('klLok').value,
          detail: { uraian: document.getElementById('klUraian').value.trim() },
          fotoDataUrl: pendingFoto
        });
        PantasUI.toast('Catatan farmasi klinis berhasil disimpan.', 'ok');
        renderAntKlinisTab(body);
      });
    };
  }

  async function renderAntLaporanTab(body) {
    body.innerHTML = `
      <div class="panel">
        <div class="grid-3" style="align-items:end;">
          <div class="field" style="margin:0;"><label>Bulan Laporan</label><input type="month" id="lapBulan" value="${esc(antState.bulan)}"></div>
          <div class="field" style="margin:0;"><label>Jenis Laporan</label>
            <select id="lapJenis">
              <option value="BULANAN">Laporan Bulanan Farmasi</option>
              <option value="WAKTU_TUNGGU">Laporan Waktu Tunggu</option>
              <option value="PSIKO">Laporan Resep Psikotropika/OOT</option>
              <option value="KASUS">Kasus KNC/KPC/KTC/KTD</option>
              <option value="PIO">Laporan PIO</option>
              <option value="KONSELING">Konseling Pasien</option>
              <option value="KONSUL_RESEP">Konsul Resep</option>
              <option value="RESEP_LUAR">Rekap Resep Luar</option>
            </select>
          </div>
          <div class="row-actions">
            <button type="button" class="btn btn-primary" id="btnLoadLap">Tampilkan</button>
            <button type="button" class="btn" id="btnPrintLap">Cetak F4 Portrait</button>
          </div>
        </div>
      </div>
      <div id="lapResult" class="panel muted">Klik <strong>Tampilkan</strong> untuk memuat rekap bulanan.</div>`;

    const loadLap = () => PantasUI.withLoader(document.getElementById('btnLoadLap'), 'Memuat...', async () => {
      antState.bulan = document.getElementById('lapBulan').value || thisMonth();
      const res = await PantasAPI.request('antrian.laporan', { bulan: antState.bulan });
      antState.laporan = res.data;
      const s = res.data.stats;
      document.getElementById('lapResult').innerHTML = `
        <div class="kpi-grid" style="margin-bottom:10px;">
          <div class="kpi-card"><div class="kpi-label">Total Resep</div><div class="kpi-value">${s.totalResep}</div></div>
          <div class="kpi-card"><div class="kpi-label">Reguler</div><div class="kpi-value">${s.reguler}</div></div>
          <div class="kpi-card"><div class="kpi-label">Racikan</div><div class="kpi-value">${s.racikan}</div></div>
          <div class="kpi-card"><div class="kpi-label">PRB</div><div class="kpi-value">${s.prb}</div></div>
          <div class="kpi-card warn"><div class="kpi-label">Psiko/OOT</div><div class="kpi-value">${s.psikoOot}</div></div>
          <div class="kpi-card ok"><div class="kpi-label">Rata Waktu</div><div class="kpi-value">${s.avgWaktuTungguMenit}m</div></div>
        </div>
        <div class="small muted">Klinis bulan ini — Kasus: ${s.kasusCount} · PIO: ${s.pioCount} · Konseling: ${s.konselingCount} · Konsul: ${s.konsulCount} · Resep Luar: ${s.resepLuarCount}</div>`;
    });

    document.getElementById('btnLoadLap').onclick = loadLap;
    document.getElementById('btnPrintLap').onclick = () => PantasUI.withLoader(document.getElementById('btnPrintLap'), 'Menyiapkan...', async () => {
      if (!antState.laporan) await loadLap();
      const kop = await ensureKopCached();
      const jenis = document.getElementById('lapJenis').value;
      const d = antState.laporan;
      const apt = (kop.officials && kop.officials.APOTEKER) || { nama: 'apt. Putri Nurul Hidayah, S.Farm', nip: '199210252022032012' };
      let tableHtml = '';
      if (jenis === 'BULANAN' || jenis === 'WAKTU_TUNGGU' || jenis === 'PSIKO') {
        const list = jenis === 'PSIKO' ? d.psikoList : d.antrian;
        tableHtml = `<table><thead><tr><th>No</th><th>Tanggal</th><th>Pasien</th><th>Lokasi</th><th>Kategori</th><th>Jenis</th><th>Tunggu (mnt)</th></tr></thead>
          <tbody>${list.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.tanggal)}</td><td>${esc(r.namaPasien)}</td><td>${esc(r.lokasiApotek)}</td><td>${esc(r.kategori)}</td><td>${esc(r.jenisResep)}</td><td>${esc(r.waktuTungguMenit)}</td></tr>`).join('') || '<tr><td colspan="7">Tidak ada data</td></tr>'}</tbody></table>`;
      } else {
        const filterSet = jenis === 'KASUS' ? ['KNC', 'KPC', 'KTC', 'KTD'] : [jenis];
        const list = d.klinis.filter(k => filterSet.indexOf(k.jenisLayanan) !== -1);
        tableHtml = `<table><thead><tr><th>No</th><th>Tanggal</th><th>Jenis</th><th>Pasien</th><th>Uraian</th><th>Petugas</th></tr></thead>
          <tbody>${list.map((k, i) => `<tr><td>${i + 1}</td><td>${esc(k.tanggal)}</td><td>${esc(k.jenisLayanan)}</td><td>${esc(k.namaPasien)}</td><td>${esc((k.detail && k.detail.uraian) || '-')}</td><td>${esc(k.petugas)}</td></tr>`).join('') || '<tr><td colspan="6">Tidak ada data</td></tr>'}</tbody></table>`;
      }
      printHtml(`<div class="f4-doc" style="padding:12mm;">
        ${buildKopHeaderHtml(kop)}
        <div class="f4-title">LAPORAN ${esc(jenis.replace('_', ' '))} — PERIODE ${esc(d.bulan)}</div>
        ${tableHtml}
        <div class="f4-sign"><div>Sanden, ${esc(todayStr())}<br>Apoteker Penanggung Jawab,<br><br><br><strong>${esc(apt.nama)}</strong><br>NIP. ${esc(apt.nip)}</div></div>
      </div>`, '210mm 330mm');
    });
  }

  /* ===================== 3. MODUL H: PSYCHOKEY ===================== */
  async function renderPsychokey(container) {
    container.innerHTML = `
      <div class="section-head">
        <h2>H. PsychoKey — Kendali Kunci Psikotropika/Narkotika</h2>
        <button type="button" class="btn btn-sm" id="btnBackPsi">← Kembali</button>
      </div>
      <div id="psiBody"><div class="panel muted">Memuat status kunci lemari...</div></div>`;
    document.getElementById('btnBackPsi').onclick = () => { location.hash = '#dashboard'; };

    const load = async () => {
      const res = await PantasAPI.request('psiko.list', {});
      const d = res.data;
      const body = document.getElementById('psiBody');
      if (d.alertOverdue1400 && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Pengingat PsychoKey 14.00', { body: `Kunci lemari masih dipegang oleh ${d.activeLoan.namaPetugas}.` });
      }
      body.innerHTML = `
        ${d.activeLoan ? `<div class="alert-banner ${d.alertOverdue1400 ? 'danger' : 'warn'}">
          <span>${d.alertOverdue1400 ? 'LEWAT PUKUL 14.00! ' : ''}Kunci sedang dipakai oleh <strong>${esc(d.activeLoan.namaPetugas)}</strong> (${esc(d.activeLoan.keperluan)}) sejak ${esc(fmtDateTime(d.activeLoan.waktuAmbil))}.</span>
          <button type="button" class="btn btn-primary btn-sm" id="btnPsiReturn">Kembalikan Kunci ke Apoteker</button>
        </div>` : `<div class="alert-banner ok"><span>Kunci lemari psikotropika/narkotika berada di Apoteker (AMAN).</span></div>`}

        <div class="panel">
          <h3 style="margin:0 0 10px; font-size:1rem;">Transaksi Ambil Kunci Lemari</h3>
          <form id="psiTakeForm">
            <div class="grid-3">
              <div class="field"><label>Nama Petugas</label>
                <select id="psiPetugas">
                  <option value="apt. Putri Nurul Hidayah, S.Farm">apt. Putri Nurul Hidayah, S.Farm</option>
                  <option value="Annisa Fauzia, A.Md.Farm">Annisa Fauzia, A.Md.Farm</option>
                </select>
              </div>
              <div class="field"><label>Keperluan</label>
                <select id="psiPerlu">
                  <option value="Pelayanan Resep">Pelayanan Resep</option>
                  <option value="Stock Opname / Pengecekan">Stock Opname / Pengecekan</option>
                  <option value="Penerimaan Barang Baru">Penerimaan Barang Baru</option>
                </select>
              </div>
              <div class="field"><label>Catatan</label><input id="psiCatatan" placeholder="Opsional"></div>
            </div>
            <div class="row-actions">
              <button type="submit" class="btn btn-primary" id="btnPsiTake" ${d.activeLoan ? 'disabled' : ''}>Catat Ambil Kunci</button>
              <button type="button" class="btn btn-sm" id="btnPsiNotif">Aktifkan Notif Browser</button>
            </div>
          </form>
        </div>
        <div class="panel table-wrap">
          <table>
            <thead><tr><th>Waktu Ambil</th><th>Petugas</th><th>Keperluan</th><th>Waktu Kembali</th><th>Status</th></tr></thead>
            <tbody>
              ${d.items.length ? d.items.map(it => `
                <tr><td>${esc(fmtDateTime(it.waktuAmbil))}</td><td>${esc(it.namaPetugas)}</td><td>${esc(it.keperluan)}</td><td>${esc(it.waktuKembali ? fmtDateTime(it.waktuKembali) : '-')}</td><td><span class="chip ${it.status === 'DIKEMBALIKAN' ? 'chip-ok' : 'chip-warn'}">${esc(it.status)}</span></td></tr>`).join('')
                : `<tr><td colspan="5" class="muted">Belum ada riwayat transaksi kunci.</td></tr>`}
            </tbody>
          </table>
        </div>`;

      const retBtn = document.getElementById('btnPsiReturn');
      if (retBtn) {
        retBtn.onclick = () => PantasUI.withLoader(retBtn, 'Mengembalikan...', async () => {
          await PantasAPI.enqueueWrite('psiko.return', { id: d.activeLoan.id });
          PantasUI.toast('Kunci berhasil dicatat telah dikembalikan ke Apoteker.', 'ok');
          load();
        });
      }
      document.getElementById('btnPsiNotif').onclick = () => {
        if ('Notification' in window) {
          Notification.requestPermission().then(p => PantasUI.toast(p === 'granted' ? 'Notifikasi browser aktif.' : 'Izin notifikasi ditolak.', p === 'granted' ? 'ok' : 'warn'));
        }
      };
      document.getElementById('psiTakeForm').onsubmit = (e) => {
        e.preventDefault();
        PantasUI.withLoader(document.getElementById('btnPsiTake'), 'Menyimpan...', async () => {
          await PantasAPI.enqueueWrite('psiko.take', {
            namaPetugas: document.getElementById('psiPetugas').value,
            keperluan: document.getElementById('psiPerlu').value,
            catatan: document.getElementById('psiCatatan').value.trim()
          });
          PantasUI.toast('Transaksi ambil kunci tercatat.', 'ok');
          load();
        });
      };
    };

    try { await load(); } catch (err) { document.getElementById('psiBody').innerHTML = `<div class="panel muted">${esc(err.message)}</div>`; }
  }

  /* ===================== 4. MODUL I: MONITORING SUHU (11 RUANGAN) ===================== */
  function buildSuhuSvgChart(logs) {
    if (!logs.length) return `<div class="muted small" style="padding:16px;">Belum ada data titik suhu untuk ditampilkan di grafik.</div>`;
    const w = 680, h = 230, pad = 34;
    const pts = logs.slice(-60);
    const allY = [];
    pts.forEach(p => {
      if (p.suhuRuang !== null) allY.push(p.suhuRuang);
      if (p.suhuKulkas !== null) allY.push(p.suhuKulkas);
    });
    const minY = Math.min(0, Math.floor(Math.min(...allY) - 2));
    const maxY = Math.max(32, Math.ceil(Math.max(...allY) + 2));
    const xOf = (i) => pad + (pts.length === 1 ? (w - 2 * pad) / 2 : (i / (pts.length - 1)) * (w - 2 * pad));
    const yOf = (v) => (h - pad) - ((v - minY) / (maxY - minY || 1)) * (h - 2 * pad);

    const makeLine = (field, color) => {
      const valid = pts.map((p, i) => (p[field] !== null ? { x: xOf(i), y: yOf(p[field]), v: p[field], lbl: `${p.tanggal.slice(5)} ${p.sesi}` } : null)).filter(Boolean);
      if (!valid.length) return '';
      const d = valid.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const dots = valid.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.6" fill="${color}"><title>${esc(p.lbl)}: ${p.v}°C</title></circle>`).join('');
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2"/>${dots}`;
    };

    const yGrid = [0, 8, 18, 30].map(v => {
      const y = yOf(v);
      return `<line x1="${pad}" y1="${y}" x2="${w - pad}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3"/>
              <text x="6" y="${y + 4}" font-size="10" fill="#64748b">${v}°</text>`;
    }).join('');

    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Grafik Monitoring Suhu">
      ${yGrid}
      ${makeLine('suhuRuang', '#0f766e')}
      ${makeLine('suhuKulkas', '#0284c7')}
      <text x="${pad}" y="${h - 8}" font-size="10" fill="#0f766e">● Suhu Ruang (18–30°C)</text>
      <text x="${pad + 150}" y="${h - 8}" font-size="10" fill="#0284c7">● Kulkas Cold Chain (2–8°C)</text>
    </svg>`;
  }

  async function renderSuhu(container) {
    container.innerHTML = `
      <div class="section-head">
        <h2>I. Monitoring Suhu &amp; Cold Chain (11 Ruangan)</h2>
        <button type="button" class="btn btn-sm" id="btnBackSuhu">← Kembali</button>
      </div>
      <div id="suhuBody"><div class="panel muted">Memuat data ruangan...</div></div>`;
    document.getElementById('btnBackSuhu').onclick = () => { location.hash = '#dashboard'; };

    const loadAll = async () => {
      if (!suhuState.ruang.length) {
        const rRes = await PantasAPI.request('suhu.ruangan', {});
        suhuState.ruang = rRes.data || [];
      }
      const lRes = await PantasAPI.request('suhu.list', { bulan: suhuState.bulan, ruangId: suhuState.ruangId });
      suhuState.logs = lRes.data || [];
      draw();
    };

    const draw = () => {
      const body = document.getElementById('suhuBody');
      const alertCount = suhuState.logs.filter(x => x.statusAlert === 'ALERT').length;
      body.innerHTML = `
        ${alertCount ? `<div class="alert-banner danger"><span>Ditemukan ${alertCount} catatan suhu/kelembaban di luar batas aman bulan ${esc(suhuState.bulan)}. Segera catat tindak lanjut perbaikan!</span></div>` : ''}
        <div class="panel">
          <h3 style="margin:0 0 10px; font-size:1rem;">Input Pengukuran Suhu</h3>
          <form id="suhuForm">
            <div class="grid-3">
              <div class="field"><label>Ruangan</label>
                <select id="shRuang">${suhuState.ruang.map(r => `<option value="${esc(r.id)}">${esc(r.nama)}${r.tipe === 'RUANG_KULKAS' ? ' (+ Kulkas)' : ''}</option>`).join('')}</select>
              </div>
              <div class="field"><label>Tanggal</label><input type="date" id="shTgl" value="${esc(todayStr())}"></div>
              <div class="field"><label>Sesi</label><select id="shSesi"><option value="PAGI">Pagi</option><option value="SIANG">Siang</option></select></div>
              <div class="field"><label>Suhu Ruang (°C)</label><input type="number" step="0.1" id="shR" required placeholder="18–30"></div>
              <div class="field"><label>Suhu Kulkas (°C) bila ada</label><input type="number" step="0.1" id="shK" placeholder="2–8"></div>
              <div class="field"><label>Kelembaban (%)</label><input type="number" step="1" id="shL" placeholder="40–80"></div>
            </div>
            <div class="field"><label>Tindak Lanjut (wajib bila di luar batas)</label><input id="shTl" placeholder="Mis. cek AC/kulkas, pindahkan vaksin ke coolbox"></div>
            <button type="submit" class="btn btn-primary" id="btnSaveSuhu">Simpan Catatan Suhu</button>
          </form>
        </div>

        <div class="panel">
          <div style="display:flex; justify-content:space-between; align-items:end; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
            <div class="row-actions">
              <div><label>Filter Bulan</label><input type="month" id="shFltBulan" value="${esc(suhuState.bulan)}"></div>
              <div><label>Filter Ruangan</label><select id="shFltRuang"><option value="">Semua 11 Ruangan</option>${suhuState.ruang.map(r => `<option value="${esc(r.id)}" ${suhuState.ruangId === r.id ? 'selected' : ''}>${esc(r.nama)}</option>`).join('')}</select></div>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-sm" id="btnFltSuhu">Terapkan</button>
              <button type="button" class="btn btn-primary btn-sm" id="btnPrintSuhu">Cetak Arsip F4</button>
            </div>
          </div>
          <div class="chart-box">${buildSuhuSvgChart(suhuState.logs)}</div>
        </div>

        <div class="panel table-wrap">
          <table>
            <thead><tr><th>Tanggal/Sesi</th><th>Ruangan</th><th>Ruang °C</th><th>Kulkas °C</th><th>RH %</th><th>Status</th><th>Tindak Lanjut</th></tr></thead>
            <tbody>
              ${suhuState.logs.length ? suhuState.logs.map(l => `
                <tr><td>${esc(l.tanggal)} ${esc(l.sesi)}</td><td>${esc(l.namaRuangan)}</td><td>${esc(l.suhuRuang)}</td><td>${l.suhuKulkas !== null ? esc(l.suhuKulkas) : '-'}</td><td>${l.kelembaban !== null ? esc(l.kelembaban) : '-'}</td><td><span class="chip ${l.statusAlert === 'ALERT' ? 'chip-danger' : 'chip-ok'}">${esc(l.statusAlert)}</span></td><td>${esc(l.tindakLanjut || l.alertDetail || '-')}</td></tr>`).join('')
                : `<tr><td colspan="7" class="muted">Belum ada catatan suhu bulan ini.</td></tr>`}
            </tbody>
          </table>
        </div>`;

      document.getElementById('suhuForm').onsubmit = (e) => {
        e.preventDefault();
        PantasUI.withLoader(document.getElementById('btnSaveSuhu'), 'Menyimpan...', async () => {
          const res = await PantasAPI.enqueueWrite('suhu.save', {
            ruangId: document.getElementById('shRuang').value,
            tanggal: document.getElementById('shTgl').value,
            sesi: document.getElementById('shSesi').value,
            suhuRuang: document.getElementById('shR').value,
            suhuKulkas: document.getElementById('shK').value,
            kelembaban: document.getElementById('shL').value,
            tindakLanjut: document.getElementById('shTl').value.trim()
          });
          if (res.data.STATUS_ALERT === 'ALERT') {
            PantasUI.toast('PERINGATAN: Angka di luar batas aman! ' + res.data.ALERT_DETAIL, 'err');
          } else {
            PantasUI.toast('Catatan suhu aman berhasil disimpan.', 'ok');
          }
          await loadAll();
        });
      };
      document.getElementById('btnFltSuhu').onclick = () => PantasUI.withLoader(document.getElementById('btnFltSuhu'), 'Memuat...', async () => {
        suhuState.bulan = document.getElementById('shFltBulan').value || thisMonth();
        suhuState.ruangId = document.getElementById('shFltRuang').value;
        await loadAll();
      });
      document.getElementById('btnPrintSuhu').onclick = () => PantasUI.withLoader(document.getElementById('btnPrintSuhu'), 'Menyiapkan...', async () => {
        const kop = await ensureKopCached();
        const apt = (kop.officials && kop.officials.APOTEKER) || { nama: 'apt. Putri Nurul Hidayah, S.Farm', nip: '199210252022032012' };
        printHtml(`<div class="f4-doc" style="padding:12mm;">
          ${buildKopHeaderHtml(kop)}
          <div class="f4-title">LAPORAN MONITORING SUHU &amp; COLD CHAIN — ${esc(suhuState.bulan)}</div>
          <div style="margin-bottom:10px;">${buildSuhuSvgChart(suhuState.logs)}</div>
          <table><thead><tr><th>Tanggal</th><th>Sesi</th><th>Ruangan</th><th>Ruang °C</th><th>Kulkas °C</th><th>RH %</th><th>Status</th><th>Tindak Lanjut</th></tr></thead>
          <tbody>${suhuState.logs.map(l => `<tr><td>${esc(l.tanggal)}</td><td>${esc(l.sesi)}</td><td>${esc(l.namaRuangan)}</td><td>${esc(l.suhuRuang)}</td><td>${l.suhuKulkas !== null ? esc(l.suhuKulkas) : '-'}</td><td>${l.kelembaban !== null ? esc(l.kelembaban) : '-'}</td><td>${esc(l.statusAlert)}</td><td>${esc(l.tindakLanjut || l.alertDetail || '-')}</td></tr>`).join('') || '<tr><td colspan="8">Tidak ada data</td></tr>'}</tbody></table>
          <div class="f4-sign"><div>Sanden, ${esc(todayStr())}<br>Penanggung Jawab Farmasi,<br><br><br><strong>${esc(apt.nama)}</strong><br>NIP. ${esc(apt.nip)}</div></div>
        </div>`, '210mm 330mm');
      });
    };

    try { await loadAll(); } catch (err) { document.getElementById('suhuBody').innerHTML = `<div class="panel muted">${esc(err.message)}</div>`; }
  }

  return { stopPublicTimers, renderPublicCek, renderAntrian, renderPsychokey, renderSuhu };
})();
