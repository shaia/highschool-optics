import { describe, expect, it } from 'vitest';
import { pulse, shape, trapezoid, triangle } from '~/physics/pulse';
import {
  coilPosition, densityRegions, energyBetween, energyPieces, energyRegions, fractionPast, netDisplacement,
  particlePhases, pathLength, pulseEnergy, rangeSoFar, spacingRatio,
} from '~/physics/pulse-energy';

// the pulse of fig. 6.1a: back side 4 cm long, steep front 2 cm, 2 cm high, moving right at 2 cm/s from [0, 6]
const ramp = pulse(shape([[0, 0], [4, 2], [6, 0]]), 0, 2, 1);

describe('one particle', () => {
  it('rests, rises on the front, falls on the back, rests again', () => {
    const ph = particlePhases(ramp, 12, 0, 10);
    expect(ph.map((q) => q.motion)).toEqual(['rest', 'up', 'down', 'rest']);
    expect(ph[1].from).toBeCloseTo(3);
    expect(ph[1].to).toBeCloseTo(4);
    expect(ph[1].vy).toBeCloseTo(2); // the front: 2 cm in 1 s
    expect(ph[2].to).toBeCloseTo(6);
    expect(ph[2].vy).toBeCloseTo(-1); // the back: 2 cm in 2 s
  });
  it('is held at rest on a flat top', () => {
    const tz = pulse(trapezoid(2, 2, 2), 0, 2, 1);
    expect(particlePhases(tz, 10, 0, 20).map((q) => q.motion)).toEqual(['rest', 'up', 'held', 'down', 'rest']);
  });
  it('travels 2A and ends where it started', () => {
    expect(pathLength(ramp, 12)).toBeCloseTo(4);
    expect(netDisplacement(ramp, 12)).toBeCloseTo(0);
    expect(rangeSoFar(ramp, 12, 3.5)).toEqual([0, 1]);
    expect(rangeSoFar(ramp, 12, 8)[1]).toBeCloseTo(2);
  });
});

describe('energy', () => {
  it('kinetic equals elastic on every piece, and only the slopes hold energy', () => {
    const tz = pulse(trapezoid(2, 2, 2), 0, 2, 1);
    for (const e of energyPieces(tz, 1.5, 0, 20)) expect(e.kinetic).toBeCloseTo(e.elastic);
    expect(energyRegions(tz, 0, 0, 20)).toEqual([[0, 2], [4, 6]]);
    expect(energyBetween(tz, 0, 2, 4).total).toBeCloseTo(0); // the flat top
  });
  it('the total is the same at every moment and equals μv²Σ(Δy)²/Δu', () => {
    const E = pulseEnergy(ramp);
    expect(E).toBeCloseTo(4 * (4 / 4 + 4 / 2)); // v² = 4
    for (const t of [0, 1.3, 2.5, 4]) expect(energyBetween(ramp, t, -50, 50).total).toBeCloseTo(E);
  });
  it('moves past a particle while the particle returns home', () => {
    expect(fractionPast(ramp, 12, 2)).toBeCloseTo(0);
    expect(fractionPast(ramp, 12, 4)).toBeCloseTo(2 / 3); // the steep front holds 2/3 of the energy
    expect(fractionPast(ramp, 12, 7)).toBeCloseTo(1);
    const tri = pulse(triangle(2, 2), 0, 2, -1);
    expect(fractionPast(tri, -2, 0)).toBeCloseTo(0);
    expect(fractionPast(tri, -2, 10)).toBeCloseTo(1);
  });
});

describe('a longitudinal pulse', () => {
  // coils displaced up to 1 cm forward; moving right; occupies [0, 4] at t = 0
  const lon = pulse(triangle(1, 2), 0, 2, 1);
  it('compression in front, rarefaction behind', () => {
    expect(densityRegions(lon, 0, -5, 20)).toEqual([
      { kind: 'rarefaction', x1: 0, x2: 2 },
      { kind: 'compression', x1: 2, x2: 4 },
    ]);
    expect(spacingRatio(lon, 3, 0)).toBeCloseTo(0.5);
    expect(spacingRatio(lon, 1, 0)).toBeCloseTo(1.5);
    expect(coilPosition(lon, 2, 0)).toBeCloseTo(3);
  });
});
