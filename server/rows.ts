export const ROWS = [0, 1, 2, 3, 4] as const;
export const CHOICE_ROWS = [1, 2, 3, 4] as const;

export type RowIndex = (typeof ROWS)[number];
export type ChoiceRow = (typeof CHOICE_ROWS)[number];

export const SUBDOMAINS = ['story', 'a', 'b', 'c', 'd'] as const;

export const localAddress = (row: RowIndex) => `127.0.0.${row + 1}`;

const HOSTS = new Map<string, RowIndex>(ROWS.flatMap((row) => [[SUBDOMAINS[row], row] as const, [localAddress(row), row] as const]));

export const rowPorts = (port: number, portPerRow: boolean) => (portPerRow ? ROWS.map((row) => port + row) : [port]);

export const rowFromHost = (host: string) => {
  const address = host.split('\0', 1)[0]!.toLowerCase();
  return HOSTS.get(address) ?? HOSTS.get(address.split('.', 1)[0]!) ?? 0;
};
