export type Limits = { total: number; perIp: number; newPerIp: number };

export const LIMITS: Limits = { total: 2000, perIp: 40, newPerIp: 150 };

const WINDOW_MS = 10_000;

const isLocal = (ip: string) => ip.startsWith('127.');

export const createLimits = ({ total, perIp, newPerIp }: Limits) => {
  const open = new Map<string, number>();
  const recent = new Map<string, number>();
  let count = 0;
  let windowEnd = 0;

  return {
    enter: (ip: string) => {
      const now = Date.now();
      if (now >= windowEnd) {
        recent.clear();
        windowEnd = now + WINDOW_MS;
      }
      const opened = open.get(ip) ?? 0;
      const started = (recent.get(ip) ?? 0) + 1;
      recent.set(ip, started);
      if (count >= total || (!isLocal(ip) && (opened >= perIp || started > newPerIp))) return false;
      open.set(ip, opened + 1);
      count++;
      return true;
    },
    leave: (ip: string) => {
      const opened = open.get(ip);
      if (!opened) return;
      count--;
      if (opened === 1) open.delete(ip);
      else open.set(ip, opened - 1);
    },
  };
};
