import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { createPinia, setActivePinia } from 'pinia';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const baseDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(baseDir, specifier);
      if (fs.existsSync(`${candidate}.js`)) {
        return { url: pathToFileURL(`${candidate}.js`).href, shortCircuit: true };
      }
      if (fs.existsSync(path.join(candidate, 'index.js'))) {
        return { url: pathToFileURL(path.join(candidate, 'index.js')).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  }
});

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

globalThis.localStorage = createMemoryStorage();
globalThis.sessionStorage = createMemoryStorage();
globalThis.window = {
  location: { hash: '', origin: 'http://localhost:5173', pathname: '/login', search: '' },
  dispatchEvent: () => true
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
};

const { shouldAllowAuthenticatedLoginRoute } = await import('../src/router/loginGuard.js');
const { useAuthStore } = await import('../src/stores/auth.js');

const ISMAIL = {
  id: 'user-ismail',
  email: 'ismail@example.com',
  name: 'İsmail Şamil',
  role: 'candidate',
  isAcademic: false,
  emailVerified: true
};

const AHMET = {
  id: 'user-ahmet',
  email: 'ahmet@example.com',
  name: 'Ahmet Yıldırım',
  role: 'candidate',
  isAcademic: true,
  emailVerified: true
};

const EMPLOYER = {
  id: 'user-employer',
  email: 'ik@acme.com',
  name: 'Acme İK',
  role: 'employer',
  isAcademic: false,
  emailVerified: true
};

const TOKEN_USERS = {
  'token-ismail': ISMAIL,
  'token-ahmet': AHMET,
  'token-employer': EMPLOYER
};

function installMockFetch(customHandler = null) {
  globalThis.fetch = async (url, init = {}) => {
    const authHeader = init.headers?.Authorization || init.headers?.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (customHandler) {
      const handled = await customHandler(url, token, init);
      if (handled) return handled;
    }
    if (String(url).endsWith('/auth/me')) {
      const user = TOKEN_USERS[token];
      if (!user) {
        return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Oturum geçersiz' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ data: user }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
}

function resetEnv() {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  globalThis.window.location.hash = '';
  setActivePinia(createPinia());
  installMockFetch();
}

test('shouldAllowAuthenticatedLoginRoute allows mode=add, OAuth #google_token return, and google_error', () => {
  assert.equal(shouldAllowAuthenticatedLoginRoute({ name: 'login', query: {}, hash: '' }), false);
  assert.equal(shouldAllowAuthenticatedLoginRoute({ name: 'candidate-home', query: { mode: 'add' }, hash: '' }), false);
  assert.equal(shouldAllowAuthenticatedLoginRoute({ name: 'login', query: { mode: 'add' }, hash: '' }), true);
  assert.equal(
    shouldAllowAuthenticatedLoginRoute({
      name: 'login',
      query: {},
      hash: '#google_token=token-ahmet&google_hint=%7B%7D'
    }),
    true
  );
  assert.equal(
    shouldAllowAuthenticatedLoginRoute(
      { name: 'login', query: {}, hash: '' },
      '#google_token=token-ahmet'
    ),
    true
  );
  assert.equal(
    shouldAllowAuthenticatedLoginRoute({
      name: 'login',
      query: { google_error: 'Hesap kapalı' },
      hash: ''
    }),
    true
  );
});

test('adding a second Google account via OAuth callback preserves both accounts and allows switching back and forth', async () => {
  resetEnv();
  const auth = useAuthStore();

  // 1. Initial session: İsmail
  auth.setSession({ token: 'token-ismail', user: ISMAIL });
  auth.setCurrentAccountPhoto('/uploads/profile/ismail.jpg');
  assert.equal(auth.user.id, ISMAIL.id);
  assert.equal(auth.savedAccounts.length, 1);
  assert.equal(auth.savedAccounts[0].photoUrl, '/uploads/profile/ismail.jpg');

  // 2. OAuth callback returns Ahmet Yıldırım's token while İsmail is still authenticated
  await auth.completeExternalLogin('token-ahmet', {
    email: AHMET.email,
    name: AHMET.name,
    picture: 'https://lh3.googleusercontent.com/ahmet=s256-c'
  });
  assert.equal(auth.token, 'token-ahmet');
  assert.equal(auth.user.id, AHMET.id);
  assert.equal(auth.user.email, AHMET.email);
  assert.equal(auth.savedAccounts.length, 2);
  assert.deepEqual(
    auth.savedAccounts.map((a) => a.email),
    [AHMET.email, ISMAIL.email]
  );
  assert.equal(auth.savedAccounts[0].photoUrl, 'https://lh3.googleusercontent.com/ahmet=s256-c');
  assert.equal(auth.savedAccounts[1].photoUrl, '/uploads/profile/ismail.jpg');

  // 3. Switch from Ahmet -> İsmail
  const toIsmail = await auth.switchAccount(ISMAIL.id);
  assert.equal(toIsmail.ok, true);
  assert.equal(auth.token, 'token-ismail');
  assert.equal(auth.user.id, ISMAIL.id);
  assert.equal(auth.savedAccounts.length, 2);

  // 4. Switch back from İsmail -> Ahmet
  const toAhmet = await auth.switchAccount(AHMET.id);
  assert.equal(toAhmet.ok, true);
  assert.equal(auth.token, 'token-ahmet');
  assert.equal(auth.user.id, AHMET.id);
  assert.equal(auth.savedAccounts.length, 2);
});

test('stale refreshMe from previous account does not overwrite newly added OAuth account', async () => {
  resetEnv();
  let releaseStaleMe;
  const staleMeGate = new Promise((resolve) => {
    releaseStaleMe = resolve;
  });

  installMockFetch(async (url, token) => {
    if (String(url).endsWith('/auth/me') && token === 'token-ismail') {
      await staleMeGate;
      return new Response(JSON.stringify({ data: ISMAIL }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return null;
  });

  const auth = useAuthStore();
  auth.setSession({ token: 'token-ismail', user: ISMAIL });

  // Simulate App.vue verifySession() in flight with İsmail's token
  const inFlightIsmailRefresh = auth.refreshMe();

  // Meanwhile LoginView completes Google OAuth for Ahmet
  await auth.completeExternalLogin('token-ahmet');
  assert.equal(auth.user.id, AHMET.id);

  // Now the older İsmail /auth/me resolves
  releaseStaleMe();
  await inFlightIsmailRefresh;

  // Active user must still be Ahmet, and both accounts remain saved
  assert.equal(auth.user.id, AHMET.id);
  assert.equal(auth.token, 'token-ahmet');
  assert.equal(auth.savedAccounts.length, 2);
});

test('failed OAuth callback restores previous active account without losing saved accounts', async () => {
  resetEnv();
  const auth = useAuthStore();
  auth.setSession({ token: 'token-ismail', user: ISMAIL });

  await assert.rejects(() => auth.completeExternalLogin('bad-token'));

  assert.equal(auth.token, 'token-ismail');
  assert.equal(auth.user.id, ISMAIL.id);
  assert.equal(auth.savedAccounts.length, 1);
  assert.equal(auth.savedAccounts[0].email, ISMAIL.email);
});

test('adding a second account via email/password preserves the first account and switches cleanly', async () => {
  resetEnv();
  const auth = useAuthStore();
  auth.setSession({ token: 'token-ismail', user: ISMAIL });
  auth.setSession({ token: 'token-employer', user: EMPLOYER });

  assert.equal(auth.user.id, EMPLOYER.id);
  assert.equal(auth.savedAccounts.length, 2);

  const switched = await auth.switchAccount(ISMAIL.id);
  assert.equal(switched.ok, true);
  assert.equal(auth.user.id, ISMAIL.id);
  assert.equal(auth.savedAccounts.length, 2);
});
