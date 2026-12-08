import { CardDto } from './models';

export const FIXTURE: CardDto[] = [
  {
    id: 1, bank: 'Vietcombank', last4: '0123', statementDay: 20, dueDay: 5,
    current: { cycleMonth: '2026-11', statementDate: '2026-11-20', dueDate: '2026-12-05', state: 'OVERDUE', daysLeft: -3 },
    overdue: [], nextStatementDate: '2026-12-20',
  },
  {
    id: 2, bank: 'Techcombank', last4: '5678', statementDay: 5, dueDay: 25,
    current: { cycleMonth: '2026-12', statementDate: '2026-12-05', dueDate: '2026-12-25', state: 'WAITING', daysLeft: 17 },
    overdue: [], nextStatementDate: '2027-01-05',
  },
  {
    id: 3, bank: 'ACB', last4: '9012', statementDay: 5, dueDay: 25,
    current: { cycleMonth: '2026-12', statementDate: '2026-12-05', dueDate: '2026-12-25', state: 'PAID', daysLeft: 17 },
    overdue: [], nextStatementDate: '2027-01-05',
  },
];
