import { describe, expect, it } from "vitest";
import {
  C,
  DIST,
  LIGHT_YEAR,
  fizeauFrequency,
  fizeauSpeed,
  lightTime,
} from "../../src/physics/light-basics";
import {
  REACTION_TIME,
  SPEED,
  TRIP,
  bestUnit,
  chord,
  orbitalSpeed,
  fizeauBrightness,
  fizeauDarkFrequency,
  fizeauShift,
  galileoRatio,
  minutesSeconds,
  roemerDelay,
  roemerSpeed,
  sciParts,
  signalRoundTrip,
  timeIn,
  timesSlower,
  tripTime,
} from "../../src/physics/light-speed";

describe("everyday speeds", () => {
  it("converts km/h and ranks car < plane < sound < bullet < station < light", () => {
    expect(SPEED.car).toBeCloseTo(27.78, 2);
    expect(SPEED.plane).toBe(250);
    const order = [
      SPEED.walk,
      SPEED.car,
      SPEED.plane,
      SPEED.sound,
      SPEED.bullet,
      SPEED.station,
      SPEED.light,
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it("light is about a million times faster than sound and 1.2 million times faster than a plane", () => {
    expect(timesSlower(SPEED.sound)).toBeCloseTo(882_353, 0);
    expect(timesSlower(SPEED.plane)).toBe(1.2e6);
  });
  it("a plane would take about 18 days to the Moon", () => {
    expect(timeIn(tripTime(DIST.moon, SPEED.plane), "day")).toBeCloseTo(
      17.78,
      2,
    );
  });
});

describe("times in human units", () => {
  it("500 s is 8 min 20 s", () => {
    expect(minutesSeconds(lightTime(DIST.sun))).toEqual({ min: 8, s: 20 });
  });
  it("picks the largest unit of at least 1", () => {
    expect(bestUnit(1.28)).toBe("s");
    expect(bestUnit(500)).toBe("min");
    expect(bestUnit(1.536e6)).toBe("day");
    expect(bestUnit(lightTime(DIST.proximaCentauri))).toBe("year");
  });
  it("Proxima Centauri: 4.2 years of light travel", () => {
    expect(timeIn(lightTime(DIST.proximaCentauri), "year")).toBeCloseTo(
      4.23,
      2,
    );
    expect(DIST.proximaCentauri / LIGHT_YEAR).toBeCloseTo(4.23, 2);
  });
});

describe("scientific notation", () => {
  it("splits into mantissa and exponent", () => {
    expect(sciParts(1.5e11)).toEqual({ mantissa: 1.5, exponent: 11 });
    expect(sciParts(3e8 * 500)).toEqual({ mantissa: 1.5, exponent: 11 });
    expect(sciParts(0.00042)).toEqual({ mantissa: 4.2, exponent: -4 });
    expect(sciParts(9.996e5)).toEqual({ mantissa: 1, exponent: 6 });
  });
});

describe("signals and history", () => {
  it("a geostationary satellite: 0.12 s up, 0.24 s up and back", () => {
    expect(lightTime(DIST.geoSatellite)).toBeCloseTo(0.12, 12);
    expect(signalRoundTrip(DIST.geoSatellite)).toBeCloseTo(0.24, 12);
  });
  it("Mars: 4.3 min at closest, 22 min at farthest", () => {
    expect(timeIn(lightTime(DIST.mars), "min")).toBeCloseTo(4.33, 2);
    expect(timeIn(lightTime(TRIP.marsFar), "min")).toBeCloseTo(22.2, 1);
  });
  it("Galileo: lanterns 1.5 km apart, reaction time 20 000 times the light round trip", () => {
    expect(galileoRatio(1500, REACTION_TIME)).toBeCloseTo(20_000, 6);
  });
  it("Rømer: 2 AU in 1000 s, and back to c", () => {
    expect(roemerDelay()).toBeCloseTo(1000, 9);
    expect(roemerSpeed(TRIP.earthOrbit, 1000)).toBeCloseTo(C, 3);
    // Rømer's own 22 minutes gives a speed too small by about a quarter
    expect(roemerSpeed(TRIP.earthOrbit, 22 * 60)).toBeCloseTo(2.27e8, -6);
  });
});

describe("Fizeau wheel", () => {
  const d = 8633;
  const N = 720;
  it("first darkening at half a spacing, light again at a whole one", () => {
    const f1 = fizeauDarkFrequency(d, N);
    expect(f1).toBeCloseTo(fizeauFrequency(d, N), 12);
    expect(fizeauShift(d, N, f1)).toBeCloseTo(0.5, 12);
    expect(fizeauBrightness(d, N, f1)).toBeCloseTo(0, 12);
    expect(fizeauBrightness(d, N, 2 * f1)).toBeCloseTo(1, 12);
    expect(fizeauBrightness(d, N, 0)).toBe(1);
    expect(fizeauDarkFrequency(d, N, 2)).toBeCloseTo(3 * f1, 12);
    expect(fizeauSpeed(d, N, f1)).toBeCloseTo(C, 3);
  });
  it("brightness falls linearly to the first darkening", () => {
    const f1 = fizeauDarkFrequency(d, N);
    expect(fizeauBrightness(d, N, f1 / 2)).toBeCloseTo(0.5, 12);
  });
});

describe("circular orbits", () => {
  it("points 120° apart are √3·R apart, and 60° apart R apart", () => {
    expect(chord(1, 120)).toBeCloseTo(Math.sqrt(3), 12);
    expect(chord(5, 60)).toBeCloseTo(5, 12);
  });
  it("one circumference per period", () => {
    expect(orbitalSpeed(1, 2 * Math.PI)).toBeCloseTo(1, 12);
  });
});
