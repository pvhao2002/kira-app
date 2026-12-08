export interface Bank {
  code: string;
  bin: string;
  shortName: string;
  name: string;
  logoPath: string | null;
  active: boolean;
}

export function normalizeBank(value: string): string {
  return value.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').trim().replace(/\s+/g, ' ');
}

export function exactBank(banks: Bank[], value: string): Bank | undefined {
  const key = normalizeBank(value);
  const matches = banks.filter((bank) =>
    [bank.code, bank.shortName, bank.name].some((alias) => normalizeBank(alias) === key),
  );
  return matches.length === 1 ? matches[0] : undefined;
}
