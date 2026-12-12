// Audits the user-facing compositor output, not WebGL buffers (which may
// legally be discarded between frames). The caller samples only points where
// the map canvas, not a marker or panel, is the element under the cursor.
export function mapPaintEvidence({width, height, data}, points) {
  const bins = new Map();
  let sampled = 0;
  for (const {x, y} of points) {
    const col = Math.floor(x), row = Math.floor(y);
    if (col < 0 || row < 0 || col >= width || row >= height) continue;
    const i = 4 * (row * width + col);
    const bin = `${data[i] >> 4}:${data[i + 1] >> 4}:${data[i + 2] >> 4}`;
    bins.set(bin, (bins.get(bin) ?? 0) + 1);
    sampled++;
  }
  const dominantShare = sampled ? Math.max(...bins.values()) / sampled : 1;
  return { sampled, colours: bins.size, dominantShare,
    painted: sampled >= 16 && bins.size >= 4 && dominantShare <= 0.90 };
}

export function landmarkMatches(heading, record, expected) {
  return heading?.trim() === expected.name && record?.trim().split(/\s+/).at(-1) === expected.id;
}

export function auditBlocked(routes) {
  return !routes.length || routes.some(({viewports}) =>
    !Object.keys(viewports).length || Object.values(viewports).some((entry) =>
      entry.verdict === 'UNVERIFIED' || entry.verdict === 'FAIL' ||
      (entry.map && (!entry.map.painted || !entry.map.selected || !entry.capture?.ok))));
}
