/* ----------------------------------------------------------------
   auth.js  --  Token & session management helpers
   ---------------------------------------------------------------- */

const auth = {
  /* ---- token storage -------------------------------------------- */

  setSession(accessToken, refreshToken, user) {
    localStorage.setItem('access_token',  accessToken);
    localStorage.setItem('refresh_token', refreshToken);
    if (user) {
      const id = user.id ?? user.sub;
      if (id) localStorage.setItem('user_id', String(id));
      localStorage.setItem('user', JSON.stringify(user));
    }
  },

  clear() {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user_id');
    localStorage.removeItem('user');
  },

  /* ---- guards --------------------------------------------------- */

  isLoggedIn() {
    return !!localStorage.getItem('access_token');
  },

  requireAuth() {
    if (!this.isLoggedIn()) window.location.replace('/login.html');
  },

  requireGuest() {
    if (this.isLoggedIn()) window.location.replace('/dashboard.html');
  },

  /* ---- user cache ----------------------------------------------- */

  getUser() {
    const u = localStorage.getItem('user');
    return u ? JSON.parse(u) : null;
  },

  setUser(user) {
    localStorage.setItem('user', JSON.stringify(user));
    const id = user.id ?? user.sub;
    if (id) localStorage.setItem('user_id', String(id));
  },
};

/* ----------------------------------------------------------------
   ui helpers -- shared across pages
   ---------------------------------------------------------------- */

function showAlert(container, type, message) {
  container.innerHTML =
    '<div class="alert alert-' + type + '">' + escHtml(message) + '</div>';
}

function clearAlert(container) {
  container.innerHTML = '';
}

function escHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setLoading(btn, loading) {
  if (loading) {
    btn.dataset.originalText = btn.innerHTML;
    btn.innerHTML = '<span class="spinner"></span>';
    btn.disabled  = true;
  } else {
    btn.innerHTML = btn.dataset.originalText ?? btn.innerHTML;
    btn.disabled  = false;
  }
}

function formatDate(dateStr) {
  if (!dateStr) return '--';
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}
