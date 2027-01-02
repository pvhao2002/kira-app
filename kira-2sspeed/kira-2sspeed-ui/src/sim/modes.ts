/** 'trial' has a page of its own instead of a place in the picker. */
export type Mode = 'race' | 'knock' | 'drift' | 'stroll' | 'items' | 'rush' | 'team' | 'hunt' | 'trial';
/** The tables of the week: best times, most drift points, most points in the rush hour. */
export type Board = 'race' | 'drift' | 'rush';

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
  /** Its table of the week. */
  board?: Board;
  /** It counts wherever it ends. */
  early?: true;
}

/** They are sent and saved by their id; the order is that of the picker. */
export const MODES: readonly ModeDef[] = [
  { id: 'race', name: 'Đua thường', note: 'Ai về đích trước thì thắng. Có kỷ lục, huy chương và bảng tuần.', rivals: true, room: true, rain: true, board: 'race' },
  { id: 'knock', name: 'Loại trực tiếp', note: 'Qua mỗi mốc, xe cuối bị loại. Hai xe cuối cùng đua về đích.', rivals: true, room: true, rain: true },
  { id: 'items', name: 'Đạo cụ', note: 'Chạy qua hộp quà để lấy đồ, bấm Ctrl để xài: dép lào, vỏ chuối, nón lá... Về sau thì dễ bốc món mạnh.', rivals: true, room: true, rain: true },
  { id: 'team', name: 'Đua đội', note: 'Đội Đỏ gặp đội Xanh. Về hạng nào được điểm hạng đó, cộng lại đội nào nhiều hơn thì thắng.', rivals: true, room: true, rain: true },
  { id: 'hunt', name: 'Rượt bắt', note: 'Một người đi bắt cả đám. Ai bị chạm thì đi bắt cùng. Về tới đích là thoát.', rivals: true, room: true, rain: true },
  { id: 'drift', name: 'Điểm drift', note: 'Chạy một mình, trượt càng dài càng nhiều điểm. Đụng tường là mất chuỗi. Có bảng tuần riêng.', rivals: false, room: false, rain: false, board: 'drift' },
  { id: 'rush', name: 'Giờ tan tầm', note: 'Chạy một mình giữa đường đông: xe máy, xe buýt, ba gác... Lách sát thì có điểm, tông là hết lượt. Có bảng tuần riêng.', rivals: false, room: false, rain: false, board: 'rush', early: true },
  { id: 'stroll', name: 'Dạo phố', note: 'Chạy một mình, không tính giờ, không có đích. Ngắm phố và chụp ảnh.', rivals: false, room: false, rain: true },
];

export const modeOf = (id: unknown): ModeDef => MODES.find((m) => m.id === id) ?? MODES[0];

/** Whether a time says something about the driver that can be compared with others. */
export const counts = (mode: Mode): boolean => mode === 'race';
