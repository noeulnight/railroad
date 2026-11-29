type TrainMarkerPoint = {
  id: string;
  x: number;
  y: number;
  radius: number;
};

type TrainLabelLayout = {
  offset: [number, number];
  stacked: boolean;
};

export const TRAIN_LABEL_HEIGHT = 22;
const LABEL_GAP = 4;

export function getTrainLabelLayout(points: readonly TrainMarkerPoint[]) {
  const parents = points.map((_, index) => index);
  const findRoot = (index: number): number => {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };

  // Keep the markers at their real positions; only their labels share a column.
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    for (let other = index + 1; other < points.length; other += 1) {
      const candidate = points[other];
      const radius = point.radius + candidate.radius;
      if ((point.x - candidate.x) ** 2 + (point.y - candidate.y) ** 2 <= radius ** 2) {
        parents[findRoot(other)] = findRoot(index);
      }
    }
  }

  const groups = new Map<number, TrainMarkerPoint[]>();
  points.forEach((point, index) => {
    const root = findRoot(index);
    const group = groups.get(root) ?? [];
    group.push(point);
    groups.set(root, group);
  });

  const layout = new Map<string, TrainLabelLayout>();
  for (const group of groups.values()) {
    if (group.length === 1) {
      layout.set(group[0].id, { offset: [14, 0], stacked: false });
      continue;
    }

    group.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    const left = Math.max(...group.map((point) => point.x + point.radius)) + 4;
    const centerY = group.reduce((sum, point) => sum + point.y, 0) / group.length;
    group.forEach((point, index) => {
      layout.set(point.id, {
        offset: [
          left - point.x,
          centerY + (index - (group.length - 1) / 2) * (TRAIN_LABEL_HEIGHT + LABEL_GAP) - point.y,
        ],
        stacked: true,
      });
    });
  }
  return layout;
}
