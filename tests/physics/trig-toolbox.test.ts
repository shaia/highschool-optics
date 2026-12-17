import { describe, expect, it } from 'vitest';
import {
  acosDeg,
  angleFromLegs,
  arc,
  asinDeg,
  atanDeg,
  complement,
  cornerRay,
  cosDeg,
  elevationFromShadow,
  hypotenuse,
  legs,
  maxSmallAngle,
  offsetAfter,
  otherLeg,
  rayAcrossLayer,
  shadowLength,
  similarSide,
  sinDeg,
  sinInRadMode,
  smallAngle,
  smallAngleError,
  subtendedExact,
  subtendedSmall,
  supplement,
  tanDeg,
  thirdAngle,
  throughPointImage,
  toDeg,
  toRad,
} from '~/physics/trig-toolbox';

describe('angle bookkeeping', () => {
  it('complement and supplement', () => {
    expect(complement(25)).toBe(65);
    expect(supplement(25)).toBe(155);
    expect(complement(complement(37))).toBe(37);
  });
  it('triangle angle sum, and no triangle when the two angles leave nothing', () => {
    expect(thirdAngle(60, 70)).toBe(50);
    expect(thirdAngle(100, 80)).toBeNaN();
    expect(thirdAngle(120, 70)).toBeNaN();
  });
  it('a ray in a corner: β = 180° − φ − α, and the normal angles add up to φ', () => {
    for (const [phi, alpha] of [[90, 30], [60, 50], [120, 20], [45, 100]]) {
      const r = cornerRay(phi, alpha);
      expect(r.withSurface2).toBeCloseTo(180 - phi - alpha, 12);
      expect(complement(alpha) + r.withNormal2).toBeCloseTo(phi, 12);
    }
    // at 90° the ray leaves mirror 2 parallel to mirror 1: α + β = 90°
    expect(cornerRay(90, 35).withSurface2).toBe(55);
    expect(cornerRay(60, 130).withSurface2).toBeNaN();
  });
});

describe('right triangle', () => {
  it('legs, Pythagoras and the inverse functions agree', () => {
    const { opposite, adjacent } = legs(10, 30);
    expect(opposite).toBeCloseTo(5, 12);
    expect(adjacent).toBeCloseTo(8.660254, 6);
    expect(hypotenuse(opposite, adjacent)).toBeCloseTo(10, 12);
    expect(otherLeg(5, 3)).toBeCloseTo(4, 12);
    expect(otherLeg(3, 5)).toBeNaN();
    expect(angleFromLegs(1, 1)).toBeCloseTo(45, 12);
    expect(asinDeg(0.5)).toBeCloseTo(30, 12);
    expect(acosDeg(0.5)).toBeCloseTo(60, 12);
    expect(atanDeg(1)).toBeCloseTo(45, 12);
    expect(sinDeg(30) ** 2 + cosDeg(30) ** 2).toBeCloseTo(1, 12);
    expect(tanDeg(60)).toBeCloseTo(Math.sqrt(3), 12);
  });
  it('a ray across a layer: x = h tan θ, L = h / cos θ, x² + h² = L²', () => {
    const r = rayAcrossLayer(2, 40);
    expect(r.sideways).toBeCloseTo(1.678, 3);
    expect(r.path).toBeCloseTo(2.611, 3);
    expect(r.sideways ** 2 + 4).toBeCloseTo(r.path ** 2, 10);
    expect(rayAcrossLayer(1.5, 45).sideways).toBeCloseTo(1.5, 12);
  });
  it('shadows: h / tan α, and back', () => {
    expect(shadowLength(1.8, 30)).toBeCloseTo(3.118, 3);
    expect(shadowLength(1.8, 45)).toBeCloseTo(1.8, 12);
    expect(elevationFromShadow(1.8, shadowLength(1.8, 37))).toBeCloseTo(37, 10);
    // the elevation doubled from 30° to 60°: the shadow shrinks by 3, not by 2
    expect(shadowLength(3, 30) / shadowLength(3, 60)).toBeCloseTo(3, 12);
  });
  it('offset after a turn', () => {
    expect(offsetAfter(10, 30)).toBeCloseTo(5, 12);
  });
});

describe('similar triangles', () => {
  it('scales every side by one ratio', () => {
    expect(similarSide(2, 6, 5)).toBe(15);
    expect(throughPointImage(1.8, 3, 0.15)).toBeCloseTo(0.09, 12);
    expect(throughPointImage(10, 40, 20)).toBe(5);
  });
});

describe('radians and small angles', () => {
  it('a radian is the angle whose arc equals the radius', () => {
    expect(toDeg(1)).toBeCloseTo(57.2958, 4);
    expect(toRad(180)).toBeCloseTo(Math.PI, 12);
    expect(arc(2, 1)).toBe(2);
    expect(arc(1, toRad(360))).toBeCloseTo(2 * Math.PI, 12);
  });
  it('sin θ < θ < tan θ, and the errors grow like θ²', () => {
    for (const d of [1, 5, 10, 20, 40]) {
      const r = smallAngle(d);
      expect(r.sin).toBeLessThan(r.rad);
      expect(r.rad).toBeLessThan(r.tan);
      expect(r.errSin).toBeCloseTo(r.rad ** 2 / 6, d < 15 ? 3 : 1);
    }
    const e5 = smallAngle(5);
    const e10 = smallAngle(10);
    expect(e10.errTan / e5.errTan).toBeCloseTo(4, 1);
    expect(smallAngleError(10)).toBeCloseTo(smallAngle(10).errTan, 12);
  });
  it('the table values the lesson quotes', () => {
    expect(smallAngle(5).rad).toBeCloseTo(0.0873, 4);
    expect(smallAngle(5).sin).toBeCloseTo(0.0872, 4);
    expect(smallAngle(5).tan).toBeCloseTo(0.0875, 4);
    expect(smallAngle(10).errTan).toBeCloseTo(0.0102, 4);
    expect(smallAngle(30).errTan).toBeCloseTo(0.0931, 3);
  });
  it('the largest angle for a tolerance', () => {
    const a1 = maxSmallAngle(0.01);
    expect(smallAngleError(a1)).toBeCloseTo(0.01, 6);
    // the rule of thumb of the lesson: up to about 10°, better than 1%
    expect(a1).toBeGreaterThan(9.8);
    expect(a1).toBeLessThan(10);
    expect(maxSmallAngle(0.05)).toBeGreaterThan(a1);
  });
  it('subtended angles and the degrees slip', () => {
    expect(subtendedSmall(3.5e6, 3.84e8) / subtendedExact(3.5e6, 3.84e8)).toBeCloseTo(1, 4);
    expect(sinInRadMode(30)).toBeCloseTo(-0.988, 3);
  });
});
