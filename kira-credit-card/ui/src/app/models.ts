// Mirrors kira-credit-card/docs/api.md (CardDto from worker/src/cards.ts).
export type CycleState = 'WAITING' | 'OVERDUE' | 'PAID';

export interface CycleView {
  cycleMonth: string; // YYYY-MM
  statementDate: string; // YYYY-MM-DD
  dueDate: string;
  state: CycleState;
  daysLeft: number; // negative = days overdue
}

export interface CardDto {
  id: number;
  bank: string;
  bankCode: string | null;
  cardName: string | null;
  last4: string;
  statementDay: number;
  dueDay: number;
  current: CycleView;
  overdue: CycleView[];
  nextStatementDate: string;
}

export interface CardInput {
  bank: string;
  bankCode?: string | null;
  cardName?: string | null;
  last4: string;
  statementDay: number;
  dueDay: number;
}
