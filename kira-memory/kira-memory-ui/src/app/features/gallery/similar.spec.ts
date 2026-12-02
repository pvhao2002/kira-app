import {Media} from '../../core/api';
import {appendPage, placeByDate, refold, toggleIds} from './similar';

function m(id: number, takenAt: string, similarCount = 1): Media {
  return {
    id, kind: 'IMAGE', contentType: 'image/jpeg', width: 4, height: 3, caption: null, groupId: null, takenAt,
    createdAt: takenAt, provider: 'HUGGING_FACE', url: `/m/${id}/o.jpg`, thumbUrl: `/m/${id}/t.jpg`,
    similarGroup: similarCount > 1 ? 99 : null, similarCount
  };
}
const ids = (list: Media[]) => list.map(x => x.id);

describe('appendPage', () => {
  it('drops ids already listed', () => {
    expect(ids(appendPage([m(1, '2025-01-03T00:00:00Z'), m(2, '2025-01-02T00:00:00Z')],
      [m(2, '2025-01-02T00:00:00Z'), m(3, '2025-01-01T00:00:00Z')]))).toEqual([1, 2, 3]);
  });
});

describe('placeByDate', () => {
  const list = [m(5, '2025-01-05T00:00:00Z'), m(3, '2025-01-03T00:00:00Z'), m(1, '2025-01-01T00:00:00Z')];

  it('inserts newest first, by id when the times are equal', () => {
    expect(ids(placeByDate(list, [m(4, '2025-01-04T00:00:00Z')], false))).toEqual([5, 4, 3, 1]);
    expect(ids(placeByDate(list, [m(2, '2025-01-03T00:00:00.000Z')], false))).toEqual([5, 3, 2, 1]);
  });

  it('leaves an item older than everything loaded to a later page, unless the list is complete', () => {
    expect(ids(placeByDate(list, [m(0, '2024-12-31T00:00:00Z')], false))).toEqual([5, 3, 1]);
    expect(ids(placeByDate(list, [m(0, '2024-12-31T00:00:00Z')], true))).toEqual([5, 3, 1, 0]);
  });

  it('skips ids already present', () => {
    expect(ids(placeByDate(list, [m(3, '2025-01-03T00:00:00Z')], true))).toEqual([5, 3, 1]);
  });
});

describe('refold', () => {
  const list = [m(9, '2025-01-09T00:00:00Z'), m(7, '2025-01-07T00:00:00Z', 3), m(2, '2025-01-02T00:00:00Z')];

  it('replaces the tile with the newest remaining member at its date', () => {
    expect(ids(refold(list, 7, [m(4, '2025-01-04T00:00:00Z', 2), m(3, '2025-01-03T00:00:00Z', 2)], [], false, false)))
      .toEqual([9, 4, 2]);
  });

  it('puts a split-off photo back at its own date', () => {
    expect(ids(refold(list, 7, [m(4, '2025-01-04T00:00:00Z', 2)], [m(7, '2025-01-07T00:00:00Z')], false, false)))
      .toEqual([9, 7, 4, 2]);
  });

  it('just removes the tile when no member is left', () => {
    expect(ids(refold(list, 7, [], [], false, false))).toEqual([9, 2]);
  });

  it('in the groups-only list keeps groups of two or more and never the split-off photo', () => {
    expect(ids(refold(list, 7, [m(4, '2025-01-04T00:00:00Z')], [m(7, '2025-01-07T00:00:00Z')], true, false)))
      .toEqual([9, 2]);
    expect(ids(refold(list, 7, [m(4, '2025-01-04T00:00:00Z', 2), m(3, '2025-01-03T00:00:00Z', 2)], [], true, false)))
      .toEqual([9, 4, 2]);
  });
});

describe('toggleIds', () => {
  it('adds all when any is missing and removes all when all are there', () => {
    expect([...toggleIds(new Set([1]), [1, 2])].sort()).toEqual([1, 2]);
    expect([...toggleIds(new Set([1, 2, 5]), [1, 2])]).toEqual([5]);
  });
});
