import {useState,useEffect} from 'preact/hooks';
import {apparent,critical,prism,refract,sin,tan} from '~/physics/optics';
import {subscribeSteps} from '~/ui/steps';
import './lab.css';

type State = { i:number; n1:number; n2:number; depth:number };
const spectrum = [
  ['#d04425',1.510], ['#d8860b',1.515], ['#188658',1.521], ['#1567d4',1.528], ['#763ac8',1.535]
] as const;
const fmt = (x:number) => +x.toFixed(2);
const segment=(x:number,y:number,u:number,v:number,color:string,dash?:string)=>
  <line x1={x} y1={y} x2={u} y2={v} stroke={color} stroke-width={dash?1.9:3.3} stroke-dasharray={dash} stroke-linecap="round"/>;
const warm='#bd482a',cool='#1563a9',ink='#273451';

function Prism({i}:{i:number}){
  const left=250-133*tan(25);
  return <>
    <path d="M130.16 269L250 12L369.84 269Z" fill="#cde7ee" stroke="#47859b" stroke-width="2"/>
    {segment(0,145-left*tan(25-i),left,145,ink)}
    {spectrum.map(([color,n])=>{
      const ray=prism(i,n)!;
      const dx=2*(250-left)/(1-tan(25)*tan(ray.inside));
      const x=left+dx,y=145+dx*tan(ray.inside);
      return <path key={color} d={`M${left} 145 L${x} ${y} L500 ${y+(500-x)*tan(ray.exit)}`} fill="none" stroke={color} stroke-width="1.9"/>;
    })}
    <text x="250" y="238" text-anchor="middle">50°</text>
  </>;
}

function Coin({i,n,depth}:{i:number;n:number;depth:number}){
  const h=depth*2, d=apparent(h,n,i)!,r=refract(i,n,1)!;
  return <>
    <rect y="94" width="500" height="196" fill="#cce7ed"/>
    {segment(0,94,500,94,ink)}
    {[-1,1].map(s=>{
      const x=250+s*h*tan(i);
      return <g key={s}>
        {segment(250,94+h,x,94,warm)}
        {segment(x,94,x+s*94*tan(r),0,cool)}
        {segment(x,94,250,94+d,cool,'5 5')}
      </g>
    })}
    <ellipse cx="250" cy={94+h} rx="15" ry="5" fill="#c68819" stroke={ink}/>
    <ellipse cx="250" cy={94+d} rx="15" ry="5" fill="none" stroke={cool} stroke-width="2" stroke-dasharray="4 3"/>
    <text x="280" y={99+h}>A</text><text x="213" y={99+d}>A′</text>
  </>;
}

export default function Lab({id,mode}:{id:string;mode:number}){
  const start:State={i:mode===4?15:mode===6?48:40,n1:mode===5?1.5:1,n2:mode===5?1:mode===3?1.5:1.33,depth:60};
  const [s,set]=useState(start);
  useEffect(()=>subscribeSteps(id,state=>set(prev=>({...prev,...state}))),[id]);
  const {i,n1,n2,depth}=s;
  const r=refract(i,n1,n2), limit=critical(n1,n2);
  const field=(label:string,key:keyof State,min:number,max:number,step:number,unit='')=>
    <label><span>{label}</span><input type="range" dir="ltr" min={min} max={max} step={step} value={s[key]}
      onInput={e=>set({...s,[key]:e.currentTarget.valueAsNumber})}/><bdi dir="ltr">{fmt(s[key])}{unit}</bdi></label>;
  const drag=(e:PointerEvent)=>{
    const svg=e.currentTarget as SVGSVGElement;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const angle=Math.atan2(250-p.x,145-p.y)*180/Math.PI;
    set({...s,i:Math.max(0,Math.min(89,Math.round(angle)))});
  };
  const rays=mode!==4&&mode!==6;
  const status=mode===4 ? 'עומק מדומה '+fmt(apparent(depth,n2,i)!)+' ס״מ · בקירוב לזווית קטנה '+fmt(depth/n2)+' ס״מ'
    : mode===6 ? 'סטייה באדום '+fmt(prism(i,1.51)!.deviation)+'° · בסגול '+fmt(prism(i,1.535)!.deviation)+'°'
    : n1===n2?'אותו מקדם · אין סטייה או החזרה':r===null?'החזרה פנימית מלאה':r===90&&limit!==null?'בזווית הגבול · שבירה ב־90°':'זווית שבירה '+fmt(r)+'°';
  return <section class="optical-lab" aria-label="מעבדת שבירה">
    <svg viewBox="0 0 500 290" role="img" aria-label={status} class={rays?'draggable':''}
      onPointerDown={e=>{if(rays){e.currentTarget.setPointerCapture(e.pointerId);drag(e)}}}
      onPointerMove={e=>{if(rays&&e.currentTarget.hasPointerCapture(e.pointerId))drag(e)}}>
      {mode===6?<Prism i={i}/>:mode===4?<Coin i={i} n={n2} depth={depth}/>:<>
        <rect width="500" height="145" fill="#92cfe6" opacity={(n1-1)*0.75}/>
        <rect y="145" width="500" height="145" fill="#92cfe6" opacity={(n2-1)*0.75}/>
        {segment(0,145,500,145,ink)}
        {segment(250,3,250,287,ink,'5 6')}
        <g transform="translate(250 145)">
          {Array.from({length:36},(_,j)=><path key={j} transform={`rotate(${j*10})`} d={j%3?'M0 -100v5':'M0 -100v11'} stroke="#7d8c9e" stroke-width="1.5"/>)}
          <g transform={`rotate(${-i})`}>{segment(0,-129,0,0,warm)}<circle cy="-129" r="8" fill={warm}/><path d="M-7 -75H7L0 -60Z" fill={warm}/></g>
          {n1!==n2&&<g transform={`rotate(${i})`}>{segment(0,0,0,-129,ink,r===null?undefined:'7 4')}<path d="M-6 -62H6L0 -76Z" fill={ink}/></g>}
          {r!==null&&<g transform={`rotate(${-r})`}>{segment(0,0,0,132,cool)}<path d="M-7 60H7L0 75Z" fill={cool}/></g>}
        </g>
        <text x="12" y="26">n₁ = {n1}</text><text x="12" y="276">n₂ = {n2}</text>
        <text x="486" y="26" text-anchor="end">i = {fmt(i)}°</text>
        <text x="486" y="276" text-anchor="end">{r===null?'TIR':'r = '+fmt(r)+'°'}</text>
      </>}
    </svg>
    <output aria-live="polite">{status}</output>
    {mode===2&&<p>מהירות בתווך השני <bdi dir="ltr">{fmt(300/n2)} m/μs</bdi></p>}
    {mode===3&&<p dir="ltr">n₁ sin i = {fmt(n1*sin(i))} {r!==null?' = n₂ sin r':''}</p>}
    {field(mode===4?'זווית במים':'זווית פגיעה','i',mode===6?42:mode===4?1:0,mode===6?60:mode===4?32:89,1,'°')}
    {rays&&field('תווך ראשון','n1',1,1.8,0.01)}
    {mode!==6&&field(mode===4?'מקדם הנוזל':'תווך שני','n2',mode===4?1.2:1,mode===4?1.6:1.8,0.01)}
    {mode===4&&field('עומק בס״מ','depth',25,85,1)}
    <div class="lab-tools">
      <button class="btn" onClick={()=>set(start)}>איפוס</button>
      {rays&&<button class="btn" onClick={()=>set({...s,n1:n2,n2:n1})}>החלפת תווכים</button>}
      {rays&&limit!==null&&<button class="btn" onClick={()=>set({...s,i:limit})}>זווית גבול {fmt(limit)}°</button>}
    </div>
  </section>
}
