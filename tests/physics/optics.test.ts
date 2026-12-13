import {describe,expect,it} from 'vitest';
import {apparent,critical,prism,refract,sin} from '../../src/physics/optics';

describe('Snell and ray tracing',()=>{
  it('keeps the normal straight and respects equal indices',()=>{
    expect(refract(0,1.5,1)).toBe(0);
    expect(refract(76,1.4,1.4)).toBeCloseTo(76,10);
    expect(refract(30,1,1.5)).toBeCloseTo(19.4712,4);
  });
  it('reverses transmitted rays',()=>{
    for(let i=0;i<90;i++) expect(refract(refract(i,1,1.5)!,1.5,1)).toBeCloseTo(i,8);
  });
  it('distinguishes grazing and total reflection',()=>{
    const c=critical(1.5,1)!;
    expect(c).toBeCloseTo(41.81);
    expect(refract(c,1.5,1)).toBe(90);
    expect(refract(c-0.01,1.5,1)).toBeLessThan(90);
    expect(refract(c+0.01,1.5,1)).toBeNull();
    expect(critical(1,1.5)).toBeNull();
    expect(critical(1,1)).toBeNull();
  });
  it('supports the paraxial limit and excludes non-emerging rays',()=>{
    expect(apparent(60,4/3,0)).toBe(45);
    expect(apparent(60,4/3,30)).toBeCloseTo(38.73);
    expect(apparent(60,1.5,60)).toBeNull();
  });
  it('refracts both faces of the prism for the full control range',()=>{
    for(let i=42;i<=60;i++){
      const red=prism(i,1.51)!;
      expect(sin(red.exit+25)).toBeCloseTo(1.51*sin(25+red.inside),10);
      expect(prism(i,1.535)!.deviation).toBeGreaterThan(red.deviation);
    }
  });
  it('rejects nonphysical inputs',()=>{
    expect(()=>refract(30,1,0)).toThrow();
    expect(()=>refract(-1,1,1)).toThrow();
  });
});
