/* ----------------------------------------------------------------
   api.js  --  Centralised API client
   Base URL: http://localhost:3000/api
   All responses follow: { success, message, data, errors? }
   ---------------------------------------------------------------- */

const API_BASE = 'http://localhost:3000/api';

const api = {
  /* ---- low-level request ---------------------------------------- */

  async request(method, path, body, requiresAuth) {
    const headers = { 'Content-Type': 'application/json' };

    if (requiresAuth) {
      const token = localStorage.getItem('access_token');
      if (token) headers['Authorization'] = 'Bearer ' + token;
    }

    const opts = { method, headers };
    if (body !== null && body !== undefined) {
      opts.body = JSON.stringify(body);
    }

    let response = await fetch(API_BASE + path, opts);

    // Auto-refresh on 401
    if (response.status === 401 && requiresAuth) {
      const ok = await api._tryRefresh();
      if (ok) {
        headers['Authorization'] = 'Bearer ' + localStorage.getItem('access_token');
        const retryOpts = { method, headers };
        if (body !== null && body !== undefined) retryOpts.body = JSON.stringify(body);
        response = await fetch(API_BASE + path, retryOpts);
      } else {
        auth.clear();
        window.location.replace('/login.html');
        return null;
      }
    }

    let data = null;
    const text = await response.text();
    if (text) {
      try { data = JSON.parse(text); } catch { data = { message: text }; }
    }

    return { ok: response.ok, status: response.status, data };
  },

  /* ---- token refresh -------------------------------------------- */

  async _tryRefresh() {
    const userId       = localStorage.getItem('user_id');
    const refreshToken = localStorage.getItem('refresh_token');
    if (!userId || !refreshToken) return false;

    try {
      const res = await fetch(API_BASE + '/auth/refresh', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ userId, refreshToken }),
      });
      if (!res.ok) return false;

      const json = await res.json();
      const d    = json.data ?? json;
      if (d && d.accessToken) {
        localStorage.setItem('access_token',  d.accessToken);
        localStorage.setItem('refresh_token', d.refreshToken);
        return true;
      }
    } catch { /* network error */ }
    return false;
  },

  /* ---- convenience methods -------------------------------------- */

  get(path, auth)       { return this.request('GET',    path, null, auth); },
  post(path, body, auth){ return this.request('POST',   path, body, auth); },
  put(path, body, auth) { return this.request('PUT',    path, body, auth); },
  del(path, auth)       { return this.request('DELETE', path, null, auth); },

  /* ---- auth shortcuts ------------------------------------------- */

  login(body)                 { return this.post('/auth/login',    body); },
  register(body)              { return this.post('/auth/register', body); },
  logout()                    { return this.post('/auth/logout',   null,  true); },
  forgotPassword(body)        { return this.post('/auth/forgot-password', body); },
  resetPassword(body)         { return this.post('/auth/reset-password',  body); },
  changePassword(body)        { return this.post('/change-password',      body, true); },
  me()                        { return this.get('/user',                        true); },
  resendVerification()        { return this.post('/resend-verification-email', null, true); },

  /* ---- users shortcuts ------------------------------------------ */

  getUsers(params) {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return this.get('/users' + qs, true);
  },
  getUser(id)                 { return this.get('/users/' + id,        true); },
  createUser(body)            { return this.post('/users',     body,   true); },
  updateUser(id, body)        { return this.put('/users/' + id, body,  true); },
  deleteUser(id)              { return this.del('/users/' + id,        true); },
  assignRoles(id, body)       { return this.post('/users/' + id + '/roles', body, true); },

  /* ---- roles shortcuts ------------------------------------------ */

  getRoles()                  { return this.get('/roles',      true); },
  createRole(body)            { return this.post('/roles', body, true); },

  /* ---- settings shortcuts --------------------------------------- */

  getSmtpSettings()           { return this.get('/settings/smtp',        true); },
  saveSmtpSettings(body)      { return this.put('/settings/smtp', body,  true); },
  testSmtp(body)              { return this.post('/settings/smtp/test', body, true); },
};
