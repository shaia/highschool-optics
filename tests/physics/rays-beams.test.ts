import { describe, expect, it } from 'vitest';
import {
  beamKind, canSee, collinear, convergingLights, convergingPatch, distanceForFraction, firstBlocking, lightPerArea,
  lineYAt, litPatch, parallelLights, parallelPatch, patchArea, pointLights, reachesEye, segmentsCross,
  slopesThroughHoles, squaresCovered, distanceFromCover, sizeFromCover, circumferenceFromArc, type Gap,
} from '../../src/physics/rays-beams';

const gap: Gap = { x: 0, lo: -10, hi: 10 };

describe('straight lines', () => {
  it('lineYAt and collinear', () => {
    expect(lineYAt([0, 0], [10, 5], 20)).toBe(10);
    expect(collinear([0, 0], [10, 5], [20, 10])).toBe(true);
    expect(collinear([0, 0], [10, 6], [20, 10], 0.5)).toBe(false);
  });
});

describe('a point source behind an opening', () => {
  it('lights a patch that grows with the distance (similar triangles)', () => {
    // source 20 cm before a 20 cm opening, wall 60 cm behind it: the patch is 20·80/20 = 80 cm wide
    const [a, b] = litPatch([-20, 0], gap, 60);
    expect(a).toBeCloseTo(-40, 9);
    expect(b).toBeCloseTo(40, 9);
  });
  it('a source moved up sends the patch down', () => {
    const [a, b] = litPatch([-20, 5], gap, 60);
    expect(a).toBeCloseTo(-55, 9);
    expect(b).toBeCloseTo(25, 9);
  });
  it('lights a point only if the line to it passes the opening', () => {
    expect(pointLights([-20, 0], gap, [60, 30])).toBe(true);
    expect(pointLights([-20, 0], gap, [60, 45])).toBe(false);
    expect(pointLights([-20, 0], gap, [-5, 100])).toBe(true); // same side of the wall
  });
  it('a window example: lamp 1.0 m before a 0.40 m window, wall 3.0 m behind it: 1.6 m patch', () => {
    const [a, b] = litPatch([-1, 0.2], { x: 0, lo: 0, hi: 0.4 }, 3);
    expect(b - a).toBeCloseTo(1.6, 9);
  });
});

describe('parallel and converging beams', () => {
  it('a parallel beam lights a patch as wide as the opening, shifted by its slope', () => {
    expect(parallelPatch(0, gap, 60)).toEqual([-10, 10]);
    expect(parallelPatch(-0.5, gap, 60)).toEqual([-40, -20]);
    expect(parallelLights(-0.5, gap, [60, -30])).toBe(true);
    expect(parallelLights(-0.5, gap, [60, 0])).toBe(false);
  });
  it('a converging beam shrinks to a point at F and spreads again after it', () => {
    const F: [number, number] = [30, 0];
    const half = convergingPatch(F, gap, 15);
    expect(half[1] - half[0]).toBeCloseTo(10, 9);
    const at = convergingPatch(F, gap, 30);
    expect(at[1] - at[0]).toBeCloseTo(0, 9);
    const beyond = convergingPatch(F, gap, 60);
    expect(beyond[1] - beyond[0]).toBeCloseTo(20, 9);
    expect(convergingLights(F, gap, [60, 9])).toBe(true);
    expect(convergingLights(F, gap, [60, 12])).toBe(false);
  });
  it('names a beam by how its width changes', () => {
    expect(beamKind(10, 10)).toBe('parallel');
    expect(beamKind(10, 30)).toBe('diverging');
    expect(beamKind(10, 3)).toBe('converging');
  });
});

describe('cards with holes', () => {
  const holes = [
    { x: 20, y: 0, r: 0.5 },
    { x: 40, y: 0, r: 0.5 },
    { x: 60, y: 0, r: 0.5 },
  ];
  it('holes in a row let a thin beam through to the eye', () => {
    expect(slopesThroughHoles([0, 0], holes)).not.toBeNull();
    expect(reachesEye([0, 0], holes, [80, 0], 0.3)).toBe(true);
    expect(firstBlocking([0, 0], [80, 0], holes)).toBe(-1);
  });
  it('one card moved by more than the hole size blocks it', () => {
    const moved = holes.map((h, i) => (i === 1 ? { ...h, y: 2 } : h));
    expect(slopesThroughHoles([0, 0], moved)).toBeNull();
    expect(reachesEye([0, 0], moved, [80, 0], 0.3)).toBe(false);
    expect(firstBlocking([0, 0], [80, 0], moved)).toBe(1);
  });
  it('holes on a slanted straight line through the lamp work as well as level ones', () => {
    const slant = holes.map((h) => ({ ...h, y: h.x * 0.1 }));
    expect(reachesEye([0, 0], slant, [80, 8], 0.3)).toBe(true);
    expect(reachesEye([0, 0], slant, [80, 0], 0.3)).toBe(false);
  });
});

describe('lines of sight', () => {
  it('a wall between two people hides them from each other, both ways', () => {
    const wall: [[number, number], [number, number]] = [[0, -1], [0, 1]];
    expect(segmentsCross([-1, 0], [1, 0], wall[0], wall[1])).toBe(true);
    expect(canSee([-1, 0], [1, 0], [wall])).toBe(false);
    expect(canSee([1, 0], [-1, 0], [wall])).toBe(false);
    expect(canSee([-1, 2], [1, 2], [wall])).toBe(true);
  });
});

describe('brightness and distance', () => {
  it('twice as far: the same light on four times the area', () => {
    expect(squaresCovered(2, 1)).toBe(4);
    expect(lightPerArea(2, 1)).toBe(0.25);
    expect(lightPerArea(3, 1)).toBeCloseTo(1 / 9, 12);
    expect(patchArea(0.3, 1, 2)).toBeCloseTo(0.36, 12);
  });
  it('a quarter of the light per area is twice as far', () => {
    expect(distanceForFraction(3, 0.25)).toBeCloseTo(6, 12);
  });
});

describe('measuring with straight lines', () => {
  it('a coin that just covers the Moon gives its distance', () => {
    expect(distanceFromCover(3.47e6, 0.008, 0.88) / 1e8).toBeCloseTo(3.817, 3);
    expect(sizeFromCover(3.84e8, 0.008, 0.88) / 1e6).toBeCloseTo(3.491, 3);
  });
  it('Eratosthenes: 800 km for 7.0° gives about 4.1·10^4 km', () => {
    expect(circumferenceFromArc(800, 7) / 1e4).toBeCloseTo(4.114, 3);
  });
});
