import {cos, critical, refract, tan} from './optics';

export function power(input:number, reflectedPercent:number) {
  const reflected = input * reflectedPercent / 100;
  const through = input - reflected;
  return { reflected, through, twice: through * (1 - reflectedPercent/100) };
}

export function slab(i:number, n:number, thickness:number) {
  const r = refract(i,1,n)!;
  const x = thickness * tan(r);
  const gap = thickness * tan(i) - x;
  return {r, x, gap, shift:gap*cos(i)};
}

export function layers(water:number, oil:number) {
  return { total: water+oil, image: water*0.75 + oil/1.5 };
}

export function escapeRadius(depth:number, n:number) {
  return depth * tan(critical(n,1)!);
}

// A meridional ray in a straight fibre. Track intersections with both walls.
// Coordinates are measured from the left end, with the axis at y = 0.
export function fibre(alpha:number, cladding:number, length=440, halfWidth=26) {
  const core=1.5;
  const incidence=90-alpha;
  const out=refract(incidence,core,cladding);
  const points=[[0,0]];
  let x=0, y=0, side=1;
  const slope=tan(alpha);
  while (alpha>0) {
    const next=x+Math.abs(side*halfWidth-y)/slope;
    if(next>=length) break;
    x=next;
    y=side*halfWidth;
    points.push([x,y]);
    if(out!==null) {
      const dx=Math.min(length-x,85*tan(out));
      points.push([x+dx,y+side*dx*tan(90-out)]);
      return {points, incidence, out};
    }
    side=-side;
  }
  points.push([length,y+side*(length-x)*slope]);
  return {points, incidence, out};
}

export const experiments=[
  {x:'P (mW)', y:'Pₜ (mW)', label:'הספק פוגע במיליוואט', min:0,max:100,step:5, ymax:100, read:(x:number)=>power(x,4).through},
  {x:'t (ns)', y:'d (cm)', label:'זמן בננו־שניות', min:0,max:6,step:0.25, ymax:120, read:(x:number)=>30*x/1.5},
  {x:'sin i', y:'sin r', label:'סינוס הפגיעה', min:0,max:1,step:0.05,ymax:0.8, read:(x:number)=>x/1.5},
  {x:'h (cm)', y:'h′ (cm)', label:'עומק אמיתי בס״מ', min:0,max:80,step:2, ymax:60, read:(x:number)=>layers(x,0).image},
  {x:'n₂', y:'sin i꜀', label:'מקדם חיצוני', min:1,max:1.6,step:0.02, ymax:1, read:(x:number)=>x/1.6},
  {x:'L (m)', y:'s (m)', label:'אורך הסיב במטרים', min:0,max:80,step:2,ymax:100, read:(x:number)=>x/0.8},
];

export function waveAt(x:number, cycles:number, n:number) {
  // x is measured in vacuum wavelengths. The interface is at zero.
  return Math.sin(2*Math.PI*((x<0?x:x*n)-cycles));
}
