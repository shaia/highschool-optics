import { describe, expect, it } from 'vitest';
import { displacement, historyAt, passesPoint, pulse, snapshot } from '~/physics/pulse';
import { edgesAt, passDuration, pulseFromHistory, SHAPES, snapshotFromHistory, vertexTimes } from '~/physics/pulse-graphs';

describe('the displacement–time graph of a point', () => {
  // the lesson's main pulse: 3 cm high, gentle side on the left, steep side in front, 2 cm/s to the right
  const p = pulse(SHAPES.tri, 2, 2, 1);
  it('the front vertex reaches P first; the graph is the shape mirrored, ℓ/v long', () => {
    expect(vertexTimes(p, 12)).toEqual([5, 3.5, 3]);
    expect(historyAt(p, 12)).toEqual([
      [3, 0],
      [3.5, 3],
      [5, 0],
    ]);
    expect(passDuration(p)).toBe(2);
    expect(passesPoint(p, 12)).toEqual({ arrives: 3, leaves: 5 });
    for (const t of [3.5, 4, 4.5]) expect(displacement(p, 12, t)).toBeCloseTo([3, 2, 1][[3.5, 4, 4.5].indexOf(t)]);
  });
  it('moving left, the same shape gives the opposite time graph', () => {
    const q = pulse(SHAPES.tri, 18, 2, -1);
    expect(historyAt(q, 12)).toEqual([
      [3, 0],
      [4.5, 3],
      [5, 0],
    ]);
  });
  it('the edges move on straight lines (the x–t graph of 2.2)', () => {
    expect(edgesAt(p, 0)).toEqual({ front: 6, back: 2 });
    expect(edgesAt(p, 3)).toEqual({ front: 12, back: 8 });
    expect(edgesAt(pulse(SHAPES.tri, 18, 2, -1), 1)).toEqual({ front: 16, back: 20 });
  });
});

describe('back from the time graph to the rope', () => {
  const p = pulse(SHAPES.step, 1, 2, 1);
  const h = historyAt(p, 14);
  it('rebuilds the snapshot at any time', () => {
    for (const t of [3, 5, 6.5]) {
      const rebuilt = snapshotFromHistory(h, 14, 2, 1, t);
      const exact = snapshot([p], t, -50, 50).filter(([x]) => x > -50 && x < 50);
      expect(rebuilt.map(([x]) => x)).toEqual(exact.map(([x]) => x));
      rebuilt.forEach(([x, y]) => expect(displacement(p, x, t)).toBeCloseTo(y));
    }
  });
  it('rebuilds the pulse itself, in either direction', () => {
    for (const dir of [1, -1] as const) {
      const q = pulse(SHAPES.trap, dir === 1 ? 0 : 20, 1.5, dir);
      const r = pulseFromHistory(historyAt(q, 9), 9, 1.5, dir);
      for (const t of [2, 4, 6]) for (const x of [5, 7, 9, 11, 13, 15]) expect(displacement(r, x, t)).toBeCloseTo(displacement(q, x, t));
    }
  });
});
