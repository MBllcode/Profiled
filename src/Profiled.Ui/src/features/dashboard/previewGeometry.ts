import { rectBottom, rectRight, type GeometryRect } from '../displays/geometry.ts';

export type PreviewMotion = { from: GeometryRect; to: GeometryRect };
type PreviewMatchTile = { rect: GeometryRect; primary: boolean };

export function matchPreviewTiles(before: ReadonlyMap<string, PreviewMatchTile>, after: ReadonlyMap<string, PreviewMatchTile>) {
  const matches = new Map<string, string>();
  const remaining = new Set(before.keys());
  const paths: PreviewMotion[] = [];
  const assign = (oldKey: string, newKey: string, path: PreviewMotion) => {
    matches.set(newKey, oldKey);
    remaining.delete(oldKey);
    paths.push(path);
  };

  const identityMatches = [...after].flatMap(([key, tile]) => {
    const old = before.get(key);
    return old && !key.startsWith('unidentified:') ? [{ key, path: { from: old.rect, to: tile.rect } }] : [];
  });
  const crossingMatches = identityMatches.filter(({ key, path }) =>
    identityMatches.some(other => other.key !== key && previewMotionsOverlap(path, other.path)));
  const crossing = new Set(crossingMatches.map(({ key }) => key));
  for (const { key, path } of identityMatches) {
    if (!crossing.has(key)) assign(key, key, path);
  }

  // Keep nearby shapes moving when following the same physical monitors would make them cross.
  const candidates = [...remaining].flatMap(oldKey => {
    const old = before.get(oldKey)!;
    return [...after].filter(([newKey]) => !matches.has(newKey)).map(([newKey, tile]) => {
      const path = { from: old.rect, to: tile.rect };
      const widthChange = tile.rect.width - old.rect.width;
      const heightChange = tile.rect.height - old.rect.height;
      const distance = Math.hypot(tile.rect.left - old.rect.left + widthChange / 2, tile.rect.top - old.rect.top + heightChange / 2)
        + Math.hypot(widthChange, heightChange) / 2;
      const crossingPair = crossing.has(oldKey) && crossing.has(newKey);
      const primaryPair = !crossingPair && old.primary && tile.primary;
      return { oldKey, newKey, path, crossingPair, primaryPair, distance };
    });
  });
  candidates.sort((a, b) => Number(b.crossingPair) - Number(a.crossingPair)
    || Number(b.primaryPair) - Number(a.primaryPair)
    || a.distance - b.distance);
  for (const { oldKey, newKey, path } of candidates) {
    if (!remaining.has(oldKey) || matches.has(newKey) || paths.some(other => previewMotionsOverlap(path, other))) continue;
    assign(oldKey, newKey, path);
  }
  return matches;
}

export function attachPreviewTile(rect: GeometryRect, paths: PreviewMotion[], blocked: PreviewMotion[]) {
  for (const { from, to } of paths) {
    const shareRow = Math.min(rectBottom(rect), rectBottom(to)) - Math.max(rect.top, to.top) > .5;
    const shareColumn = Math.min(rectRight(rect), rectRight(to)) - Math.max(rect.left, to.left) > .5;
    let dx = 0;
    let dy = 0;
    if (shareRow && Math.abs(rectRight(rect) - to.left) <= .5) dx = from.left - to.left;
    if (shareRow && Math.abs(rect.left - rectRight(to)) <= .5) dx = rectRight(from) - rectRight(to);
    if (shareColumn && Math.abs(rectBottom(rect) - to.top) <= .5) dy = from.top - to.top;
    if (shareColumn && Math.abs(rect.top - rectBottom(to)) <= .5) dy = rectBottom(from) - rectBottom(to);
    if (Math.abs(dx) <= .5 && Math.abs(dy) <= .5) continue;

    const candidate = { from: { ...rect, left: rect.left + dx, top: rect.top + dy }, to: rect };
    if (![...paths, ...blocked].some(other => previewMotionsOverlap(candidate, other))) return candidate;
  }
  return null;
}

export function previewMotionsOverlap(a: PreviewMotion, b: PreviewMotion) {
  return previewOverlapEnd(a, b) > 0;
}

export function previewOverlapEnd(a: PreviewMotion, b: PreviewMotion) {
  const edgeDistances = (left: GeometryRect, right: GeometryRect) => [
    rectRight(left) - right.left,
    rectRight(right) - left.left,
    rectBottom(left) - right.top,
    rectBottom(right) - left.top
  ];
  const start = edgeDistances(a.from, b.from);
  const end = edgeDistances(a.to, b.to);
  let firstOverlap = 0;
  let lastOverlap = 1;

  // All four edge distances must be positive at the same point on the path.
  // Ignore sub-pixel rounding where adjacent rectangles share an edge.
  for (let index = 0; index < start.length; index += 1) {
    const from = start[index] - 0.5;
    const to = end[index] - 0.5;
    if (from <= 0 && to <= 0) return 0;
    if (from <= 0) firstOverlap = Math.max(firstOverlap, -from / (to - from));
    if (to <= 0) lastOverlap = Math.min(lastOverlap, from / (from - to));
  }
  return firstOverlap < lastOverlap ? lastOverlap : 0;
}
