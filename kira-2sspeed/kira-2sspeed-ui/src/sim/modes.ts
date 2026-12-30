export type Mode = 'race' | 'knock' | 'drift' | 'stroll' | 'items';

export interface ModeDef {
  id: Mode;
  name: string;
  note: string;
  /** Against computer drivers; otherwise the player is on their own. */
  rivals: boolean;
  /** Friends in a room can play it together. */
  room: boolean;
  /** Whether it can rain. */
  rain: boolean;
}

/** They are sent and saved by their id; the order is that of the picker. */
export const MODES: readonly ModeDef[] = [
  { id: 'race', name: 'Đua thường', note: 'Ai về đích trước thì thắng. Có kỷ lục, huy chương và bảng tuần.', rivals: true, room: true, rain: true },
  { id: 'knock', name: 'Loại trực tiếp', note: 'Qua mỗi mốc, xe cuối bị loại. Hai xe cuối cùng đua về đích.', rivals: true, room: true, rain: true },
  { id: 'items', name: 'Đạo cụ', note: 'Chạy qua hộp quà để lấy đồ, bấm Ctrl để xài: dép lào, vỏ chuối, nón lá... Về sau thì dễ bốc món mạnh.', rivals: true, room: true, rain: true },
  { id: 'drift', name: 'Điểm drift', note: 'Chạy một mình, trượt càng dài càng nhiều điểm. Đụng tường là mất chuỗi. Có bảng tuần riêng.', rivals: false, room: false, rain: false },
  { id: 'stroll', name: 'Dạo phố', note: 'Chạy một mình, không tính giờ, không có đích. Ngắm phố và chụp ảnh.', rivals: false, room: false, rain: true },
];

export const modeOf = (id: unknown): ModeDef => MODES.find((m) => m.id === id) ?? MODES[0];

/** Whether a time says something about the driver that can be compared with others. */
export const counts = (mode: Mode): boolean => mode === 'race';
