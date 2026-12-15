import { describe, expect, it } from 'vitest';
import {
  EYE, SURFACES, between, bouncesUntil, cellArea, cellPower, clarity, energy, fuelEnergy, inView, layers, leftAfterBounces,
  lightPower, lingerTime, missingFraction, retinaImageSize, sightOf, sightOfLamp, smallParticleScatterRatio, split,
  throughLayers, type Material, type RoomItem,
} from '../../src/physics/seeing';

describe('what a surface does to light', () => {
  it('every surface shares the light out: R + A + T = 1', () => {
    for (const m of Object.keys(SURFACES) as Material[]) {
      const s = SURFACES[m];
      expect(s.reflect + s.absorb + s.transmit).toBeCloseTo(1, 12);
    }
  });
  it('sorts materials into transparent, translucent and opaque', () => {
    expect(clarity(SURFACES.glass)).toBe('transparent');
    expect(clarity(SURFACES.frosted)).toBe('translucent');
    expect(clarity(SURFACES.mirror)).toBe('opaque');
    expect(clarity(SURFACES.white)).toBe('opaque');
  });
  it('splits a power and finds the missing fraction', () => {
    const p = split(200, SURFACES.glass);
    expect(p.reflected).toBeCloseTo(16, 9);
    expect(p.absorbed).toBeCloseTo(4, 9);
    expect(p.transmitted).toBeCloseTo(180, 9);
    expect(missingFraction(0.3, 0.6)).toBeCloseTo(0.1, 12);
  });
  it('layers: T = tⁿ, and the three still add up to 1', () => {
    const two = layers(SURFACES.glass, 2);
    expect(two.transmit).toBeCloseTo(0.81, 12);
    expect(two.reflect).toBeCloseTo(0.08 + 0.08 * 0.81, 12);
    expect(two.reflect + two.absorb + two.transmit).toBeCloseTo(1, 12);
    expect(layers(SURFACES.glass, 1)).toEqual({ reflect: 0.08, absorb: expect.closeTo(0.02, 12), transmit: 0.9 });
    expect(throughLayers(100, 0.9, 3)).toBeCloseTo(72.9, 9);
  });
});

describe('light is energy', () => {
  it('power on an area, energy in a time, a solar cell', () => {
    expect(lightPower(1000, 1.5)).toBe(1500);
    expect(energy(60, 120)).toBe(7200);
    expect(cellPower(1000, 2, 0.2)).toBe(400);
  });
  it('IJSO 2008 II-6: a solar cell that matches one litre of petrol in an hour needs about 43 m²', () => {
    const E = fuelEnergy(1, 0.7, 44e6);
    expect(E).toBeCloseTo(3.08e7, 0);
    expect(cellArea(E, 3600, 1000, 0.2)).toBeCloseTo(42.78, 2);
  });
  it('small particles scatter violet 400 nm about 7 times more strongly than red 650 nm', () => {
    expect(smallParticleScatterRatio(400, 650)).toBeCloseTo(6.97, 2);
  });
});

describe('light does not stay in a room', () => {
  it('white walls keep 85 % per bounce: under 1 % after 29 bounces', () => {
    expect(leftAfterBounces(0.85, 10)).toBeCloseTo(0.1969, 4);
    expect(bouncesUntil(0.85, 0.01)).toBe(29);
    expect(leftAfterBounces(0.85, 29)).toBeLessThan(0.01);
    expect(leftAfterBounces(0.85, 28)).toBeGreaterThan(0.01);
  });
  it('29 crossings of a 4 m room take about 0.39 µs', () => {
    expect(lingerTime(4, 29)).toBeCloseTo(3.87e-7, 9);
  });
});

describe('the eye', () => {
  it('a 1.7 m person 5 m away makes an image about 5.8 mm tall on the retina', () => {
    expect(retinaImageSize(1.7, 5)).toBeCloseTo(0.00578, 5);
    expect(EYE.corneaToNodal + EYE.nodalToRetina).toBeCloseTo(EYE.length, 12);
  });
});

describe('the dark room', () => {
  // a white board on the right wall facing left, a mirror on the top wall facing down, an opaque screen
  const white: RoomItem = { id: 'white', material: 'white', a: [2, -0.5], b: [2, 0.5] };
  const mirror: RoomItem = { id: 'mirror', material: 'mirror', a: [1, 1.5], b: [-1, 1.5] };
  const frosted: RoomItem = { id: 'frosted', material: 'frosted', a: [0, -1], b: [0, -0.2] };
  const items = [white, mirror, frosted];
  const lamp: [number, number] = [-1, 0];

  it('with the lamp off nothing is seen', () => {
    expect(sightOf(white, items, lamp, false, [0, 0.5], 0).reason).toBe('dark');
    expect(sightOfLamp(items, lamp, false, [0, 0.5], 180).reason).toBe('dark');
  });
  it('a lit white board is seen when the eye faces it, not when it turns away', () => {
    expect(sightOf(white, items, lamp, true, [0, 0.5], 0).reason).toBe('seen');
    expect(sightOf(white, items, lamp, true, [0, 0.5], 180).reason).toBe('away');
  });
  it('the back of an opaque board is never lit by a lamp in front of it', () => {
    expect(sightOf(white, items, [3, 0], true, [0, 0], 0).reason).toBe('unlit');
  });
  it('a mirror shows the lamp only to an eye on the reflected ray', () => {
    // lamp (−1, 0), mirror y = 1.5: the image of the lamp is (−1, 3); an eye at (1, 0) sees it at (0, 1.5)
    const s = sightOf(mirror, items, lamp, true, [1, 0], 135);
    expect(s.reason).toBe('glint');
    expect(s.at![0]).toBeCloseTo(0, 9);
    expect(s.at![1]).toBeCloseTo(1.5, 9);
    // an eye beyond the mirror's reach gets none of its light
    expect(sightOf(mirror, items, lamp, true, [6, 0], 135).reason).toBe('elsewhere');
  });
  it('a frosted pane passes light but blurs what is behind it', () => {
    expect(between([-1, -0.6], [1, -0.6], items)).toBe('blur');
    expect(between([-1, 0.8], [1, 0.8], items)).toBe('clear');
    expect(between([1.5, 0], [3, 0], items)).toBe('blocked');
    const s = sightOfLamp(items, lamp, true, [1, -1.2], 160);
    expect(s.reason).toBe('seen');
    expect(s.blurred).toBe(true);
  });
  it('inView: within 55° of the gaze', () => {
    expect(inView([0, 0], 0, [1, 1])).toBe(true);
    expect(inView([0, 0], 0, [-1, 0.1])).toBe(false);
  });
});

describe('the sketch eye', () => {
  it('the image lies on the retina, inverted, 17 mm × α from the axis', async () => {
    const { retinaPoint, eyeRay, EYE_SKETCH } = await import('../../src/physics/seeing');
    const p = retinaPoint(0.2);
    expect(p[1]).toBeCloseTo(-3.4, 9);
    expect(Math.hypot(p[0] - EYE_SKETCH.centre, p[1])).toBeCloseTo(EYE_SKETCH.retinaR, 9);
    // with the lens every entry height reaches the same point; without it they spread out
    for (const y of [-1.6, 0, 1.6]) expect(eyeRay(0.2, y, true)[2]).toEqual(p);
    const ends = [-1.6, 1.6].map((y) => eyeRay(0.2, y, false)[2][1]);
    expect(Math.abs(ends[0] - ends[1])).toBeGreaterThan(0.5);
  });
});
