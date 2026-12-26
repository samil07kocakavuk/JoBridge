const store = new Map();

function toPublicUser(user) {
  const { passwordHash, ...publicUser } = user;
  return {
    ...publicUser,
    isActive: user.isActive !== false,
    isAcademic: Boolean(user.isAcademic),
    emailVerified: Boolean(user.emailVerified),
    legalAcceptedAt: user.legalAcceptedAt ?? null,
    marketingOptIn: Boolean(user.marketingOptIn),
    marketingOptInAt: user.marketingOptInAt ?? null,
    authProvider: user.authProvider || 'password',
    hasPassword: Boolean(passwordHash)
  };
}

async function findById(id) {
  const user = store.get(id);
  return user ? toPublicUser(user) : null;
}

function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

async function findByEmailWithPassword(email) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;
  for (const user of store.values()) {
    if (normalizeEmail(user.email) === normalizedEmail) {
      return {
        ...toPublicUser(user),
        passwordHash: user.passwordHash
      };
    }
  }
  return null;
}

async function createWithPassword({
  id,
  email,
  role,
  name,
  passwordHash,
  authProvider = 'password',
  legalAcceptedAt = null,
  marketingOptIn = false,
  marketingOptInAt = null
}) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    throw new Error('Email is required');
  }
  const existing = await findByEmailWithPassword(normalizedEmail);
  if (existing) {
    const dupError = new Error(`Duplicate entry '${normalizedEmail}' for key 'uq_users_email'`);
    dupError.code = 'ER_DUP_ENTRY';
    throw dupError;
  }

  const timestamp = new Date().toISOString();
  const user = {
    id,
    email: normalizedEmail,
    role,
    name,
    passwordHash,
    isActive: true,
    emailVerified: false,
    legalAcceptedAt,
    marketingOptIn: Boolean(marketingOptIn),
    marketingOptInAt: marketingOptIn ? marketingOptInAt : null,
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
  if (!user.passwordHash) {
    user.authProvider = 'google';
  }
  user.updatedAt = new Date().toISOString();
  return toPublicUser(user);
}

export const usersRepository = {
  async updateAcademicMode(id, isAcademic) {
    const user = store.get(id);
    if (!user) return null;
    user.isAcademic = Boolean(isAcademic);
    user.updatedAt = new Date().toISOString();
    return toPublicUser(user);
  },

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

  async updateName(id, name) {
    const user = store.get(id);
    if (!user) return null;
    user.name = name;
    user.updatedAt = new Date().toISOString();
    return toPublicUser(user);
  },

  createWithPassword,
  findById,
  findByEmailWithPassword,
  linkGoogleAccount
};
