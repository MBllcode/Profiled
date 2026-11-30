import assert from 'node:assert/strict';
import test from 'node:test';
import { attachPreviewTile, matchPreviewTiles, previewMotionsOverlap, previewOverlapEnd } from '../src/features/dashboard/previewGeometry.ts';

const rect = (left: number, top = 0, width = 100, height = 100) => ({ left, top, width, height });

test('adjacent displays can move and resize together without overlapping', () => {
  const first = { from: rect(0), to: rect(40, 0, 80) };
  const second = { from: rect(100), to: rect(120, 0, 120) };
  assert.equal(previewMotionsOverlap(first, second), false);
});

test('swapping displays must not animate them through each other', () => {
  const first = { from: rect(0), to: rect(110) };
  const second = { from: rect(110), to: rect(0) };
  assert.equal(previewMotionsOverlap(first, second), true);
});

test('horizontal and vertical intersections must occur at the same time', () => {
  const moving = { from: rect(-160, 20, 40, 40), to: rect(0, 180, 40, 40) };
  const fixed = { from: rect(0), to: rect(0) };
  assert.equal(previewMotionsOverlap(moving, fixed), false);
});

test('an incoming tile must wait when a retained tile moves out of its space', () => {
  const moving = { from: rect(80), to: rect(0, 0, 80) };
  const incoming = { from: rect(80), to: rect(80) };
  assert.equal(previewMotionsOverlap(moving, incoming), true);
});

test('a primary tile continues into the new primary position when the physical displays differ', () => {
  const before = new Map([['tv', { rect: rect(25, 0, 120, 90), primary: true }]]);
  const after = new Map([
    ['secondary', { rect: rect(0, 15, 120, 70), primary: false }],
    ['ultrawide', { rect: rect(120, 0, 175, 90), primary: true }]
  ]);
  assert.deepEqual([...matchPreviewTiles(before, after)], [['ultrawide', 'tv']]);
  assert.deepEqual([...matchPreviewTiles(after, before)], [['tv', 'ultrawide']]);
});

test('same physical monitors keep their paths when primary status changes', () => {
  const before = new Map([['ultrawide', { rect: rect(60, 0, 150), primary: true }]]);
  const after = new Map([
    ['tv', { rect: rect(0, 0, 140), primary: true }],
    ['ultrawide', { rect: rect(140, 0, 150), primary: false }]
  ]);
  assert.deepEqual([...matchPreviewTiles(before, after)], [['ultrawide', 'ultrawide']]);
});

test('replacement tiles take the nearest positions without crossing retained paths', () => {
  const before = new Map([
    ['old-left', { rect: rect(0), primary: false }],
    ['old-middle', { rect: rect(110), primary: false }],
    ['shared', { rect: rect(220), primary: false }]
  ]);
  const after = new Map([
    ['new-middle', { rect: rect(115), primary: false }],
    ['new-left', { rect: rect(5), primary: false }],
    ['shared', { rect: rect(225), primary: false }]
  ]);
  assert.deepEqual([...matchPreviewTiles(before, after)], [['shared', 'shared'], ['new-left', 'old-left'], ['new-middle', 'old-middle']]);
});

test('existing tiles that exchange sides use non-crossing paths while a third display joins', () => {
  const djset = new Map([
    ['main', { rect: rect(192, 20, 344, 144), primary: true }],
    ['side', { rect: rect(0, 44, 192, 108), primary: false }]
  ]);
  const expanded = new Map([
    ['main', { rect: rect(0, 20, 202, 85), primary: true }],
    ['tv', { rect: rect(315, 12, 225, 127), primary: false }],
    ['side', { rect: rect(202, 28, 113, 64), primary: false }]
  ]);

  for (const [before, after] of [[djset, expanded], [expanded, djset]]) {
    const matches = matchPreviewTiles(before, after);
    assert.equal(matches.size, 2);
    assert.equal(matches.get('main'), 'side');
    assert.equal(matches.get('side'), 'main');
    assert.equal(previewMotionsOverlap(
      { from: before.get('side')!.rect, to: after.get('main')!.rect },
      { from: before.get('main')!.rect, to: after.get('side')!.rect }
    ), false);
  }
});

test('an incoming tile can start fading once the moving tile clears its position', () => {
  const moving = { from: rect(60), to: rect(160) };
  const incoming = { from: rect(0), to: rect(0) };
  assert.equal(previewOverlapEnd(incoming, moving), .395);
});

test('an incoming tile can move beside a resizing primary tile without intersecting it', () => {
  const primary = { from: rect(125, 5, 125, 95), to: rect(175, 0, 180, 100) };
  const secondary = rect(25, 10, 150, 80);
  const motion = attachPreviewTile(secondary, [primary], []);
  assert.deepEqual(motion, { from: rect(-25, 10, 150, 80), to: secondary });
  assert.equal(previewMotionsOverlap(motion!, primary), false);
  const blocked = { from: rect(-35, 5, 25, 20), to: rect(-35, 5, 25, 20) };
  assert.equal(attachPreviewTile(secondary, [primary], [blocked]), null);
});
