/**
 * PANTAS API Client — Anti-CORS, Serialized Write Queue, Sequence Guard & Cache Fallback
 */
window.PantasAPI = (() => {
  const TOKEN_KEY = 'pantas_sso_token';
  const USER_KEY = 'pantas_sso_user';
  const CACHE_PREFIX = 'pantas_cache_';

  let _seq = 0;
  let _writeQueue = Promise.resolve();

  function getApiUrl() {
    return (window.PANTAS_CONFIG && window.PANTAS_CONFIG.GAS_API_URL) || '';
  }

  function isConfigured() {
    const url = getApiUrl();
    return Boolean(url && !url.includes('GANTI_DENGAN_DEPLOYMENT_ID'));
  }

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; }
  }

  function setSession(token, user, modules) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      if (user) localStorage.setItem(USER_KEY, JSON.stringify({ user, modules }));
    } catch (_) {}
  }

  function clearSession() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch (_) {}
  }

  function getCachedSession() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setLocalCache(key, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
    } catch (_) {}
  }

  function getLocalCache(key, maxAgeMs) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (maxAgeMs && Date.now() - parsed.ts > maxAgeMs) return null;
      return parsed.data;
    } catch (_) {
      return null;
    }
  }

  async function _exec(action, payload, opts) {
    const options = opts || {};
    const url = getApiUrl();
    if (!isConfigured()) {
      throw new Error('URL Web App GAS belum diisi di config.js.');
    }

    const body = JSON.stringify({
      action: action,
      token: options.token !== undefined ? options.token : getToken(),
      payload: payload || {}
    });

    const controller = new AbortController();
    const timeoutMs = (window.PANTAS_CONFIG && window.PANTAS_CONFIG.REQUEST_TIMEOUT_MS) || 20000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // Gunakan Content-Type text/plain agar bebas preflight CORS pada GAS Web App
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: body,
        redirect: 'follow',
        signal: controller.signal
      });
      clearTimeout(timer);
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch (_) {
        throw new Error('Respons server bukan JSON. Pastikan deployment GAS berakses "Anyone".');
      }
      if (!json.ok) {
        if (json.code === 'UNAUTHORIZED' && !options.skipAuthEvent) {
          window.dispatchEvent(new CustomEvent('pantas:unauthorized', { detail: json.error }));
        }
        const err = new Error(json.error || 'Terjadi kesalahan pada server.');
        err.code = json.code || 'SERVER_ERROR';
        throw err;
      }
      return json;
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        throw new Error('Koneksi ke server GAS terlalu lama (timeout).');
      }
      throw err;
    }
  }

  /**
   * Read dengan sequence guard (mencegah respons lama menimpa UI baru)
   */
  function request(action, payload, opts) {
    const mySeq = ++_seq;
    return _exec(action, payload, opts).then((res) => {
      res._seq = mySeq;
      res._isLatest = mySeq === _seq;
      return res;
    });
  }

  /**
   * Serialized write queue: operasi tulis dijalankan berurutan agar bebas tabrakan
   */
  function enqueueWrite(action, payload, opts) {
    const run = _writeQueue.then(() => _exec(action, payload, opts));
    _writeQueue = run.catch(() => {});
    return run;
  }

  return {
    isConfigured,
    getToken,
    setSession,
    clearSession,
    getCachedSession,
    setLocalCache,
    getLocalCache,
    request,
    enqueueWrite
  };
})();
