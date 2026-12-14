import {expect,it} from 'vitest';
import {escapeRadius,experiments,fibre,layers,power,slab,waveAt} from '../../src/physics/investigations';
import {cos} from '../../src/physics/optics';

it('accounts for both transmissions without counting the same energy twice',()=>{
  expect(power(100,10)).toEqual({through:90,reflected:10,twice:81});
  expect(power(50,100).twice).toBe(0);
  expect(power(50,0).twice).toBe(50);
});

it('preserves phase at the boundary and temporal period on both sides',()=>{
  expect(waveAt(0,0.25,1.5)).toBeCloseTo(-1);
  for(const x of [-0.25,0,1/6]){
    expect(waveAt(x,1.25,1.5)).toBeCloseTo(waveAt(x,.25,1.5));
  }
  expect(waveAt(1/6,0,1.5)).toBeCloseTo(waveAt(1/4,0,1));
});

it('distinguishes the surface gap from the perpendicular offset',()=>{
  expect(slab(0,1.5,6).shift).toBe(0);
  expect(slab(45,1,6).shift).toBeCloseTo(0);
  expect(slab(45,1.5,6).gap).toBeCloseTo(2.79);
  expect(slab(45,1.5,6).shift).toBeCloseTo(1.97);
});

it('adds near-normal apparent depths and scales the exit disk',()=>{
  expect(layers(20,12)).toEqual({total:32,image:23});
  expect(layers(0,12).image).toBe(8);
  expect(escapeRadius(24,1.25)).toBeCloseTo(32);
  expect(escapeRadius(36,1.25)).toBeCloseTo(48);
});

it('traces guided and escaping rays, including an axial ray',()=>{
  expect(fibre(0,1.47).points).toEqual([[0,0],[440,0]]);
  expect(fibre(14,1.47).out).not.toBeNull();
  expect(fibre(14,1.4).out).toBeNull();
  const {points}=fibre(8,1.47);
  expect(points.at(-1)![0]).toBe(440);
  const path=points.slice(1).reduce((sum,[x,y],j)=>sum+Math.hypot(x-points[j][0],y-points[j][1]),0);
  expect(path).toBeCloseTo(440/cos(8));
});

it('uses the six example slopes in the measurement tables',()=>{
  experiments.forEach(({read,min,max},j)=>{
    expect((read(max)-read(min))/(max-min)).toBeCloseTo([.96,20,2/3,.75,.625,1.25][j]);
  });
});