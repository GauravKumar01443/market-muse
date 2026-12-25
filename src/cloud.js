/* Accounts and saving. Without Netlify Identity the button stays hidden and data stays in the browser. */
import * as A from '@netlify/identity';
import { render, status as showStatus } from './app.js';
import { $ } from './dom.js';
import { ACCOUNTS } from './flags.js';
import { content, readAgency } from './model.js';
import { account, apply, clearAll, isOwn, snapshot, state, store } from './state.js';
let user = null;
let status = '';
let timer;
let busy = false;
let again = false;
let remote = null;
let settings = null;
let token = null;
let mode = 'signin';
const set = (t) => {
  status = t;
  showStatus();
};

async function api(method, body) {
  const r = await fetch('/api/workspace', {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Object.assign(new Error(j.error || 'Saved data is not available right now.'), {
      status: r.status,
    });
  return j;
}
const failed = (e) =>
  set(
    e.status === 401
      ? 'Not saved to your account: sign in again.'
      : 'Not saved to your account yet. The change is stored in this browser.',
  );

async function push() {
  if (!user || remote) return;
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  set('Saving…');
  try {
    state.sync.dirty = false;
    const r = await api('PUT', {
      data: snapshot(),
      etag: state.sync.etag,
      agency_id: state.sync.agency,
    });
    state.sync.etag = r.etag;
    state.sync.agency = r.agency_id ?? state.sync.agency;
    store();
    set('Showing your data, saved to your account.');
  } catch (e) {
    state.sync.dirty = true;
    store();
    if (e.status === 409) await pull();
    else failed(e);
  }
  busy = false;
  if (again) {
    again = false;
    push();
  }
}

/* Decide between this browser and the account without losing either. */
async function pull() {
  let r;
  try {
    r = await api('GET');
  } catch (e) {
    return failed(e);
  }
  const mine = state.sync.user === user.id;
  const unsaved = isOwn() && (state.sync.dirty || !mine);
  if (!r.data) {
    if (state.sync.user && !mine && isOwn())
      return ask(r, 'This browser holds records from another account, and yours is empty.');
    state.sync = Object.assign(state.sync, {
      user: user.id,
      etag: null,
      agency: r.agency_id ?? null,
    });
    store();
    return isOwn() ? push() : set('');
  }
  if (mine && state.sync.dirty && state.sync.etag === r.etag) return push();
  const theirs = readAgency(r.data).data;
  if (
    unsaved &&
    ['projects', 'campaigns'].some(
      (k) => JSON.stringify(content(k, state[k])) !== JSON.stringify(content(k, theirs[k])),
    )
  )
    return ask(
      r,
      `This device has ${state.projects.length} projects and ${state.campaigns.length} campaigns. Your account has ${r.data.projects.length} and ${r.data.campaigns.length}.`,
    );
  take(r);
}
function take(r) {
  apply(r.data);
  Object.assign(state.sync, {
    user: user.id,
    etag: r.etag,
    dirty: false,
    agency: r.agency_id ?? null,
  });
  store(true);
  set('Showing your data, saved to your account.');
  render();
}
function ask(r, text) {
  remote = r;
  $('#conText').textContent = text;
  set('Not saved: choose which version to keep.');
  if (!$('#conflict').open) $('#conflict').showModal();
}
$('#conCloud').onclick = () => {
  const r = remote;
  remote = null;
  $('#conflict').close();
  take(r);
};
$('#conHere').onclick = () => {
  const r = remote;
  remote = null;
  $('#conflict').close();
  Object.assign(state.sync, { user: user.id, etag: r.etag, agency: r.agency_id ?? null });
  push();
};
$('#conClose').onclick = () => $('#conflict').close();

async function signedIn(u) {
  user = u;
  $('#accBtn').textContent = 'Account';
  await pull();
}
function forget() {
  user = null;
  remote = null;
  clearTimeout(timer);
  clearAll();
  Object.assign(state.sync, { user: null, etag: null, dirty: false, agency: null });
  store(true);
  $('#accBtn').textContent = 'Sign in';
  set('');
  render();
}

/* ---------- Dialog ---------- */
const MODES = {
  signin: {
    title: 'Sign in',
    text: 'Open your saved data on any device.',
    go: 'Sign in',
    email: 1,
    pass: 'current-password',
  },
  signup: {
    title: 'Create an account',
    text: 'Saves your records so you can open them on any device.',
    go: 'Create account',
    email: 1,
    pass: 'new-password',
  },
  forgot: {
    title: 'Reset your password',
    text: 'We’ll email you a link to choose a new one.',
    go: 'Send link',
    email: 1,
  },
  newpass: { title: 'Choose a new password', text: '', go: 'Save password', pass: 'new-password' },
  invite: {
    title: 'Accept your invitation',
    text: 'Choose a password to finish setting up your account.',
    go: 'Create account',
    pass: 'new-password',
  },
  account: { title: 'Your account', text: '', go: 'Sign out' },
};
const msg = (t, err) => {
  $('#accMsg').textContent = t;
  $('#accMsg').className = err ? 'err' : '';
};
function open(m) {
  mode = m;
  const d = MODES[m];
  $('#accTitle').textContent = d.title;
  $('#accText').textContent = m === 'account' ? `Signed in as ${user.email}. ${status}` : d.text;
  $('#accGo').textContent = d.go;
  $('#accGo').disabled = false;
  $('#accClose').textContent = m === 'account' ? 'Close' : 'Cancel';
  $('#accEmailRow').hidden = !d.email;
  $('#accEmail').required = !!d.email;
  $('#accPassRow').hidden = !d.pass;
  $('#accPass').required = !!d.pass;
  $('#accPass').value = '';
  if (d.pass) $('#accPass').autocomplete = d.pass;
  msg('');
  const links = $('#accLinks');
  links.replaceChildren();
  const link = (t, f, cls = 'link') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = t;
    b.onclick = f;
    links.append(b);
  };
  if (m === 'signin') {
    if (!settings.disableSignup) link('Create an account', () => open('signup'));
    link('Forgot password?', () => open('forgot'));
  }
  if (m === 'signup' || m === 'forgot') link('I have an account', () => open('signin'));
  if ((m === 'signin' || m === 'signup') && settings.providers && settings.providers.google)
    link('Continue with Google', () => A.oauthLogin('google'));
  if (m === 'account') {
    if (remote)
      link('Choose which version to keep', () => {
        $('#account').close();
        $('#conflict').showModal();
      });
    link('Delete my saved data', erase);
  }
  links.hidden = !links.children.length;
  if (!$('#account').open) $('#account').showModal();
}
async function erase() {
  if (!confirm('Delete the data saved in your account and in this browser? This cannot be undone.'))
    return;
  try {
    await api('DELETE');
    clearAll();
    Object.assign(state.sync, { etag: null, dirty: false });
    remote = null;
    store(true);
    set('');
    render();
    msg('Your saved data was deleted. You can still sign in.');
  } catch (e) {
    msg(e.message, true);
  }
}
/* The library keeps the server's reply under cause, and sometimes leaves out the status. */
function explain(err) {
  const cause = err.cause || {};
  const text = `${err.message} ${cause.message || ''}`.toLowerCase();
  const e = {
    message: err.message,
    status:
      err.status ||
      cause.status ||
      (/invalid_grant|no user found|not confirmed|bad request/.test(text)
        ? 400
        : /rate limit/.test(text)
          ? 429
          : 0),
  };
  if (e.status === 429)
    return 'Too many tries. Wait 15 minutes, and check your inbox for an earlier email.';
  if (mode === 'signin' && (e.status === 400 || e.status === 401))
    return 'That email and password do not match, or the email is not confirmed yet.';
  return e.status ? e.message : 'The account service could not be reached. Try again.';
}
$('#accForm').onsubmit = async (ev) => {
  ev.preventDefault();
  const email = $('#accEmail').value.trim();
  const pass = $('#accPass').value;
  $('#accGo').disabled = true;
  msg('');
  try {
    if (mode === 'account') {
      if (
        (state.sync.dirty || remote) &&
        isOwn() &&
        !confirm('Some changes are not saved to your account and will be lost. Sign out anyway?')
      ) {
        $('#accGo').disabled = false;
        return;
      }
      await A.logout();
      forget();
      $('#account').close();
    } else if (mode === 'forgot') {
      await A.requestPasswordRecovery(email);
      msg('If that address has an account, a link is on its way.');
    } else if (mode === 'signup') {
      await A.signup(email, pass);
      const u = settings.autoconfirm ? await A.getUser() : null;
      if (u) {
        $('#account').close();
        await signedIn(u);
      } else msg('Check your inbox and open the link to confirm your email.');
    } else {
      const u =
        mode === 'signin'
          ? await A.login(email, pass)
          : mode === 'invite'
            ? await A.acceptInvite(token, pass)
            : await A.updateUser({ password: pass });
      $('#account').close();
      await signedIn(u);
    }
  } catch (e) {
    msg(explain(e), true);
    $('#accGo').disabled = false;
  }
};
$('#accClose').onclick = () => $('#account').close();
$('#accBtn').onclick = () => open(user ? 'account' : 'signin');

Object.assign(account, {
  text: () => status,
  changed() {
    if (!user) return;
    clearTimeout(timer);
    set('Saving…');
    timer = setTimeout(push, 800);
  },
});
addEventListener('beforeunload', (e) => {
  if (user && state.sync.dirty && isOwn()) e.preventDefault();
});

(async () => {
  if (!ACCOUNTS || !/^https?:$/.test(location.protocol)) return;
  try {
    settings = await A.getSettings();
  } catch {
    return;
  }
  $('#accBtn').hidden = false;
  try {
    const cb = await A.handleAuthCallback();
    if (cb && cb.type === 'invite') {
      token = cb.token;
      return open('invite');
    }
    if (cb && cb.type === 'recovery') {
      user = cb.user;
      return open('newpass');
    }
  } catch {
    open('signin');
    msg('That link has expired or was already used. Sign in, or ask for a new link.', true);
    return;
  }
  const u = await A.getUser().catch(() => null);
  if (u) await signedIn(u);
  else if (state.sync.user && isOwn())
    set('Showing your data from this browser. Sign in again to save changes.');
})();
