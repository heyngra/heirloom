import type { Account } from './session.ts';

const TRUSTED_FOR_MS = 12 * 60 * 60 * 1000;

export const createVerifiedLogins = () => {
  const logins = new Map<string, { account: Account; expiresAt: number }>();

  const removeExpired = () => {
    for (const [key, { expiresAt }] of logins) {
      if (expiresAt > Date.now()) return;
      logins.delete(key);
    }
  };

  return {
    find: (ip: string, name: string) => {
      removeExpired();
      return logins.get(`${ip} ${name}`)?.account;
    },
    remember: (ip: string, account: Account) => {
      const key = `${ip} ${account.name}`;
      logins.delete(key);
      logins.set(key, { account, expiresAt: Date.now() + TRUSTED_FOR_MS });
    },
  };
};
