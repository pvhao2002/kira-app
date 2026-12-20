import {rightsWarning} from './media.page';

describe('rightsWarning', () => {
  const now = new Date('2026-12-19T05:00:00Z');
  const asset = (rightsExpireAt: string | null, status = 'READY', rights: string | null = 'Ảnh tự chụp') =>
    ({rights, rightsExpireAt, status}) as Parameters<typeof rightsWarning>[0];

  it('warnsOnExpiredSoonAndMissingRightsOnly', () => {
    expect(rightsWarning(asset(null), now)).toBe('');
    expect(rightsWarning(asset('2027-03-01T00:00:00Z'), now)).toBe('');
    expect(rightsWarning(asset('2026-12-29T05:00:00Z'), now)).toBe('Quyền sử dụng hết hạn sau 10 ngày');
    expect(rightsWarning(asset('2026-12-19T04:59:59Z'), now)).toBe('Quyền sử dụng đã hết hạn: thay hoặc thu hồi ảnh');
    expect(rightsWarning(asset(null, 'READY', '  '), now)).toBe('Chưa ghi nguồn và quyền sử dụng');
    expect(rightsWarning(asset('2020-01-01T00:00:00Z', 'REVOKED'), now)).toBe('');
  });
});
