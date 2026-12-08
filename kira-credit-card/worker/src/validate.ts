export interface CardInput {
  bank: string;
  bankCode?: string | null;
  cardName?: string | null;
  last4: string;
  statementDay: number;
  dueDay: number;
}

export class BadRequest extends Error {}

function day(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 31) {
    throw new BadRequest(`${label} phải là số từ 1 đến 31`);
  }
  return value;
}

/** Validates a card body; unknown fields are ignored, wrong types are rejected. */
export function parseCardInput(body: unknown): CardInput {
  if (typeof body !== 'object' || body === null) throw new BadRequest('Dữ liệu không hợp lệ');
  const b = body as Record<string, unknown>;
  const bank = typeof b.bank === 'string' ? b.bank.trim() : '';
  const bankCode = b.bankCode;
  if (bankCode !== undefined && bankCode !== null && (typeof bankCode !== 'string' || !bankCode)) {
    throw new BadRequest('Mã ngân hàng không hợp lệ');
  }
  if (bankCode == null && (bank.length < 1 || bank.length > 60)) {
    throw new BadRequest('Tên ngân hàng cần từ 1 đến 60 ký tự');
  }
  let cardName: CardInput['cardName'];
  if (b.cardName !== undefined) {
    if (b.cardName !== null && typeof b.cardName !== 'string') throw new BadRequest('Tên thẻ không hợp lệ');
    cardName = b.cardName?.trim() || null;
    if (cardName && [...cardName].length > 80) throw new BadRequest('Tên thẻ tối đa 80 ký tự');
  }
  if (typeof b.last4 !== 'string' || !/^\d{4}$/.test(b.last4)) throw new BadRequest('Cần đúng 4 số cuối của thẻ');
  return {
    bank,
    bankCode,
    cardName,
    last4: b.last4,
    statementDay: day(b.statementDay, 'Ngày sao kê'),
    dueDay: day(b.dueDay, 'Ngày thanh toán'),
  };
}

export function isCycleMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
