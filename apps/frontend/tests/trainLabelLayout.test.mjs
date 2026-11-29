import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getTrainLabelLayout, TRAIN_LABEL_HEIGHT } from '../src/pages/live-map/model/trainLabelLayout.ts';

const point = (id, x = 100, y = 100, radius = 12) => ({ id, x, y, radius });

test('stacks overlapping labels to the right in stable numeric order without moving markers', () => {
  const points = [point('100'), point('9'), point('20')];
  const original = structuredClone(points);
  const layout = getTrainLabelLayout(points);
  assert.deepEqual(layout.get('9'), { offset: [16, -26], stacked: true });
  assert.deepEqual(layout.get('20'), { offset: [16, 0], stacked: true });
  assert.deepEqual(layout.get('100'), { offset: [16, 26], stacked: true });
  assert.deepEqual(points, original);
  assert.deepEqual(getTrainLabelLayout([...points].reverse()), layout);
});

test('aligns a touching group in one column with a gap between every badge', () => {
  const points = [point('1', 0, 0), point('2', 20, 8), point('3', 40, 16)];
  const layout = getTrainLabelLayout(points);
  const positions = points.map(p => {
    const { offset } = layout.get(p.id);
    return { x: p.x + offset[0], y: p.y + offset[1] };
  });
  assert.deepEqual(positions.map(p => p.x), [56, 56, 56]);
  assert.ok(positions[1].y - positions[0].y > TRAIN_LABEL_HEIGHT);
  assert.ok(positions[2].y - positions[1].y > TRAIN_LABEL_HEIGHT);
});

test('keeps separate groups independent and restores single labels after removal or zoom separation', () => {
  assert.equal(getTrainLabelLayout([point('1'), point('2', 124)]).get('1').stacked, true);
  const separated = getTrainLabelLayout([point('1'), point('2', 125), point('3', 300), point('4', 300)]);
  assert.deepEqual(separated.get('1'), { offset: [14, 0], stacked: false });
  assert.deepEqual(separated.get('2'), { offset: [14, 0], stacked: false });
  assert.equal(separated.get('3').stacked, true);
  assert.deepEqual(getTrainLabelLayout([point('1')]).get('1'), { offset: [14, 0], stacked: false });
  assert.equal(getTrainLabelLayout([]).size, 0);
});
