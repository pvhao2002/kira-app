// Prints the road of every map as JSON for street.py: npx tsx art/tracks.ts > tracks.json
import { MAPS, trackOf } from '../kira-2sspeed-ui/src/sim/maps';
import { legsOf } from '../kira-2sspeed-ui/src/sim/track';
import { crossingsOf } from '../kira-2sspeed-ui/src/view/roadmarks';

console.log(JSON.stringify(MAPS.map((m, i) => {
  const t = trackOf(i);
  return {
    id: m.id, length: t.length, open: t.open, start: t.start, span: t.span, legs: legsOf(m), crossings: crossingsOf(t, m),
    x: [...t.x], y: [...t.y], z: [...t.z], hw: [...t.hw], k: [...t.k], pads: t.pads,
  };
})));
