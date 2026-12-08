import { CardDto } from './models';
import type { Bank } from '../../../shared/bank-catalog';

export const BANKS: Bank[] = [
  { code: 'VCB', bin: '970436', shortName: 'Vietcombank', name: 'Ngân hàng TMCP Ngoại Thương Việt Nam', logoPath: '/bank-logos/vcb.png', active: true },
  { code: 'TCB', bin: '970407', shortName: 'Techcombank', name: 'Ngân hàng TMCP Kỹ thương Việt Nam', logoPath: null, active: true },
  { code: 'BAOKIM', bin: '971022', shortName: 'BaoKim', name: 'Bảo Kim', logoPath: null, active: true },
  { code: 'VICASSO', bin: '971022', shortName: 'ViCasso', name: 'Ví Casso', logoPath: null, active: true },
];

export const FIXTURE: CardDto[] = [
  {
    bankCode: null, cardName: null,
    id: 1, bank: 'Vietcombank', last4: '0123', statementDay: 20, dueDay: 5,
    current: { cycleMonth: '2026-11', statementDate: '2026-11-20', dueDate: '2026-12-05', state: 'OVERDUE', daysLeft: -3 },
    overdue: [], nextStatementDate: '2026-12-20',
  },
  {
    bankCode: null, cardName: null,
    id: 2, bank: 'Techcombank', last4: '5678', statementDay: 5, dueDay: 25,
    current: { cycleMonth: '2026-12', statementDate: '2026-12-05', dueDate: '2026-12-25', state: 'WAITING', daysLeft: 17 },
    overdue: [], nextStatementDate: '2027-01-05',
  },
  {
    bankCode: null, cardName: null,
    id: 3, bank: 'ACB', last4: '9012', statementDay: 5, dueDay: 25,
    current: { cycleMonth: '2026-12', statementDate: '2026-12-05', dueDate: '2026-12-25', state: 'PAID', daysLeft: 17 },
    overdue: [], nextStatementDate: '2027-01-05',
  },
];
