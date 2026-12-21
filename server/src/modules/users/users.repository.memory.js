const store = new Map();

function toPublicUser(user) {
  const { passwordHash, ...publicUser } = user;
  return { ...publicUser, hasPassword: Boolean(passwordHash) };
}

async function findById(id) {
  const user = store.get(id);
  return user ? toPublicUser(user) : null;
}

async function findByEmailWithPassword(email) {
  for (const user of store.values()) {
    if (user.email === email) return { ...user };
  }
  return null;
}

async function createWithPassword({ id, email, role, name, passwordHash, authProvider = 'password' }) {
  const timestamp = new Date().toISOString();
  const user = {
    id,
    email,
    role,
    name,
    passwordHash,
    authProvider,
    createdAt: timestamp,
    updatedAt: timestamp
  };
  store.set(id, user);
  return toPublicUser(user);
}

async function linkGoogleAccount(id) {
  const user = store.get(id);
  if (!user) return null;
  user.authProvider = 'google';
  user.updatedAt = new Date().toISOString();
  return toPublicUser(user);
}

export const usersRepository = {
  async deleteAccount(id) {
    store.delete(id);
  },

  async markEmailVerified(id) {
    const user = store.get(id);
    if (!user) return null;
    user.emailVerified = true;
    user.updatedAt = new Date().toISOString();
    return toPublicUser(user);
  },

  async updatePassword(id, passwordHash) {
    const user = store.get(id);
    if (!user) return null;
    user.passwordHash = passwordHash;
    user.updatedAt = new Date().toISOString();
    return toPublicUser(user);
  },

  createWithPassword,
  findById,
  findByEmailWithPassword,
  linkGoogleAccount
};
