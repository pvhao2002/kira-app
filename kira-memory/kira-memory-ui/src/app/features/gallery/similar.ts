import {Media} from '../../core/api';

/** Newest first, then the higher id: the order the server lists in. */
function newer(a: Media, b: Media) {
  const d = Date.parse(a.takenAt) - Date.parse(b.takenAt);
  return d > 0 || (d === 0 && a.id > b.id);
}

/** A fetched page added to the list; an item already shown (re-placed after a change) is not shown twice. */
export function appendPage(list: Media[], page: Media[]): Media[] {
  const shown = new Set(list.map(x => x.id));
  return [...list, ...page.filter(x => !shown.has(x.id))];
}

/**
 * Items put back where the server would list them. One older than everything loaded waits for a later page
 * (unless the list is complete), so the next page does not skip or repeat it.
 */
export function placeByDate(list: Media[], items: Media[], complete: boolean): Media[] {
  const out = [...list];
  for (const item of items) {
    if (out.some(x => x.id === item.id)) continue;
    const at = out.findIndex(x => newer(item, x));
    if (at >= 0) out.splice(at, 0, item);
    else if (complete) out.push(item);
  }
  return out;
}

/**
 * The list after a folded tile's group changed: the tile goes, its newest remaining member (and photos split off
 * with "Không giống") come back at their dates. The groups-only list keeps groups of two or more and no split-offs.
 */
export function refold(list: Media[], tileId: number, members: Media[], splitOff: Media[], onlyGroups: boolean,
                       complete: boolean): Media[] {
  const back = onlyGroups ? (members.length >= 2 ? [members[0]] : []) : [...members.slice(0, 1), ...splitOff];
  return placeByDate(list.filter(x => x.id !== tileId), back, complete);
}

/** Selecting a folded tile selects its whole group: all on when any is off, otherwise all off. */
export function toggleIds(selected: Set<number>, ids: number[]): Set<number> {
  const next = new Set(selected);
  const allOn = ids.every(id => next.has(id));
  for (const id of ids) allOn ? next.delete(id) : next.add(id);
  return next;
}
