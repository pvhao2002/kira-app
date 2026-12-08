import type { Bank } from '../../shared/bank-catalog';

export async function listBanks(db: D1Database): Promise<Bank[]> {
  const { results } = await db.prepare(
    'SELECT code, bin, short_name AS shortName, name, logo_path AS logoPath, active FROM banks ORDER BY code',
  ).all<Omit<Bank, 'active'> & { active: number }>();
  return results.map((bank) => ({ ...bank, active: bank.active === 1 }));
}
