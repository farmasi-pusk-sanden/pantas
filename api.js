/**
 * PANTAS v4.16.0 API Client
 * - Anti-CORS text/plain
 * - Serialized Write Queue
 * - In-Flight Request Deduplication (hemat kuota GAS)
 * - Persistent Stale-While-Revalidate Cache (requestCached)
 * - Tab Visibility Helper (pause polling saat layar mati / tab di belakang)
 */
window.PantasAPI = (() => {
  const TOKEN_KEY = 'pantas_sso_token';
  const USER_KEY = 'pantas_sso_user';
  const CACHE_PREFIX = 'pantas_cache_';

  let _seq = 0;
  let _writeQueue = Promise.resolve();
  const _inFlight = new Map();

  function getApiUrl() {
    return (window.PANTAS_CONFIG && window.PANTAS_CONFIG.GAS_API_URL) || '';
  }

  function isConfigured() {
    const url = getApiUrl();
    return Boolean(url && !url.includes('GANTI_DENGAN_DEPLOYMENT_ID'));
  }

  function isVisible() {
    return typeof document === 'undefined' || !document.hidden;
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
    } catch (_) {
      // Abaikan jika quota localStorage penuh
    }
  }

  function getLocalCacheEntry(key) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed.ts === 'number' ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function getLocalCache(key, maxAgeMs) {
    const entry = getLocalCacheEntry(key);
    if (!entry) return null;
    if (maxAgeMs && Date.now() - entry.ts > maxAgeMs) return null;
    return entry.data;
  }

  function invalidateCache(prefix) {
    try {
      const fullPrefix = CACHE_PREFIX + (prefix || '');
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(fullPrefix)) toRemove.push(k);
      }
      toRemove.forEach((k) => localStorage.removeItem(k));
    } catch (_) {}
  }

  function _cacheKey(action, payload) {
    return `${action}:${JSON.stringify(payload || {})}`;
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
   * Read dengan sequence guard + in-flight deduplication
   */
  function request(action, payload, opts) {
    const key = _cacheKey(action, payload);
    if (_inFlight.has(key)) return _inFlight.get(key);
    const mySeq = ++_seq;
    const p = _exec(action, payload, opts)
      .then((res) => {
        res._seq = mySeq;
        res._isLatest = mySeq === _seq;
        return res;
      })
      .finally(() => {
        _inFlight.delete(key);
      });
    _inFlight.set(key, p);
    return p;
  }

  /**
   * Cached read (hemat kuota GAS):
   * - Jika cache masih segar (< ttlMs) & !force -> return langsung (0 call ke GAS)
   * - Jika cache ada tapi kadaluarsa -> return cepat dari cache, lalu refresh di background
   */
  async function requestCached(action, payload, opts) {
    const options = opts || {};
    const ttlMs = options.ttlMs || 300000; // default 5 menit
    const key = options.key || _cacheKey(action, payload);
    const force = Boolean(options.force);
    const onUpdate = typeof options.onUpdate === 'function' ? options.onUpdate : null;

    if (!force) {
      const entry = getLocalCacheEntry(key);
      if (entry) {
        const age = Date.now() - entry.ts;
        if (age < ttlMs) {
          return { ok: true, data: entry.data, _fromCache: true, _fresh: true };
        }
        // Stale-while-revalidate: kembalikan data lama instan, update di background
        request(action, payload, options)
          .then((res) => {
            setLocalCache(key, res.data);
            if (onUpdate) onUpdate(res.data, res);
          })
          .catch(() => {});
        return { ok: true, data: entry.data, _fromCache: true, _fresh: false };
      }
    }

    const res = await request(action, payload, options);
    setLocalCache(key, res.data);
    return res;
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
    isVisible,
    getToken,
    setSession,
    clearSession,
    getCachedSession,
    setLocalCache,
    getLocalCache,
    invalidateCache,
    request,
    requestCached,
    enqueueWrite
  };
})();
