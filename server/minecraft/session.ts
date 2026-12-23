import { Type as t } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

const Profile = t.Object({ id: t.String(), name: t.String() });
const TIMEOUT_MS = 8000;
const REFUSED = [204, 403];

export type Account = { uuid: string; name: string };

export const verifyAccount = async (sessionServer: string, name: string, hash: string): Promise<Account | null> => {
  const query = new URLSearchParams({ username: name, serverId: hash });
  const response = await fetch(`${sessionServer}/session/minecraft/hasJoined?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (REFUSED.includes(response.status)) return null;
  if (!response.ok) throw new Error(`Session server answered ${response.status}`);
  const profile = Value.Parse(Profile, await response.json());
  return { uuid: profile.id, name: profile.name };
};
