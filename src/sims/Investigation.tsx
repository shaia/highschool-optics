import {useEffect,useState} from 'preact/hooks';
import {subscribeSteps} from '~/ui/steps';
import {critical,tan} from '~/physics/optics';
import {experiments,escapeRadius,fibre,layers,power,slab,waveAt} from '~/physics/investigations';
import './lab.css';
import './investigation.css';

type Props={mode:number;id:string};
type Control=[string,number,number,number,number];
const knobs: [Control,Control][]=[
  [['הספק נכנס (mW)',0,120,5,100],['אחוז החזרה',0,100,1,10]],
  [['מקדם שבירה',1,2,0.05,1.5],['זמן במחזורים',0,2,0.01,0]],
  [['זווית פגיעה',0,60,1,45],['עובי בס״מ',1,10,1,6]],
  [['עובי מים בס״מ',0,40,1,20],['עובי שמן בס״מ',0,30,1,12]],
  [['עומק בס״מ',5,45,1,30],['מקדם הנוזל',1.2,1.8,0.01,1.5]],
  [['זווית לציר',0,40,1,8],['מקדם המעטפת',1,1.49,0.01,1.47]]
];
const fmt=(v:number)=>+v.toFixed(3);
const ink='#25364e', blue='#175eac', rust='#b63a20', green='#16705a';
const line=(x:number,y:number,x2:number,y2:number,color=ink,dash=false)=>
  <line x1={x} y1={y} x2={x2} y2={y2} stroke={color} stroke-width={dash?1.6:2.6} stroke-dasharray={dash?'6 5':undefined}/>;

function scene(mode:number,a:number,b:number) {
  if(mode===1){
    const {through,reflected,twice}=power(a,b);
    const rows:[string,number,string][]=[['P',a,ink],['R',reflected,rust],['T₁',through,blue],['T₂',twice,green]];
    return {picture:rows.map(([t,v,c],j)=><g key={t} transform={`translate(0 ${32+56*j})`}>
      <text x="18" y="7">{t}</text><rect x="57" y="-14" width="324" height="28" rx="4" fill="#e6e4d9"/>
      <rect x="57" y="-14" width={v*2.7} height="28" rx="4" fill={c}/><text x="390" y="7">{fmt(v)}</text>
    </g>),text:`מוחזרים ${fmt(reflected)} מיליוואט. אחרי פאה אחת עוברים ${fmt(through)} ואחרי שתיים ${fmt(twice)}.`};
  }
  if(mode===2) return {picture:<>
    <rect x="240" width="240" height="240" fill="#cce7ed"/>
    {line(0,120,480,120,ink,true)}{line(240,0,240,240)}
    <text x="35" y="30">n = 1</text><text x="340" y="30">n = {a}</text>
    <polyline points={Array.from({length:481},(_,x)=>x+','+(120-60*waveAt((x-240)/120,b,a))).join(' ')} fill="none" stroke={blue} stroke-width="3"/>
    <circle cx="240" cy={120-60*waveAt(0,b,a)} r="6" fill={rust}/>
    <path d={`M240 197v10h${120/a}v-10`} stroke={green} fill="none" stroke-width="2"/>
    <text x={240+60/a} y="229" text-anchor="middle">λ</text>
  </>,text:`עבור 600 ננומטר בריק אורך הגל בחומר הוא ${fmt(600/a)} ננומטר. התדירות היא 500 טרה־הרץ.`};
  if(mode===3){
    const {x,shift,gap}=slab(a,1.5,b);
    const y=55+11*b,exit=150+11*x,straight=150+11*b*tan(a);
    return {picture:<>
      <rect y="55" width="480" height={11*b} fill="#cce7ed"/>
      {line(0,55,480,55)}{line(0,y,480,y)}
      {line(150,5,150,220,ink,true)}{line(exit,40,exit,230,ink,true)}
      {line(150,55,150+185*tan(a),240,rust,true)}
      {line(150-55*tan(a),0,150,55,rust)}{line(150,55,exit,y,blue)}
      {line(exit,y,exit+(240-y)*tan(a),240,blue)}
      {line(exit,y,straight,y,green)}
      <text x="12" y="42">n = 1</text><text x="12" y="76">n = 1.5</text>
      <text x="12" y="212">n = 1</text>
      <circle cx={exit} cy={y} r="5" fill={blue}/><circle cx={straight} cy={y} r="4" fill={rust}/>
    </>,text:`הפרש לאורך הפאה ${fmt(gap)} ס״מ. מרחק ניצב בין הקרניים ${fmt(shift)} ס״מ.`};
  }
  if(mode===4){
    const {total,image}=layers(a,b);
    return {picture:<>
      <rect x="100" width="280" y="22" height={b*2.7} fill="#f1d492"/>
      <rect x="100" width="280" y={22+b*2.7} height={a*2.7} fill="#b7dfea"/>
      <path d="M100 6V220H380V6" fill="none" stroke={ink} stroke-width="2"/>
      {line(80,22,400,22)}{line(80,22+2.7*total,400,22+2.7*total)}
      {line(100,22+2.7*image,380,22+2.7*image,blue,true)}
      <ellipse cx="240" cy={22+2.7*total} rx="20" ry="6" fill="#bc822a"/>
      <text x="54" y={28+2.7*total}>A</text><text x="413" y={28+2.7*image}>A′</text>
    </>,text:`עומק אמיתי ${total} ס״מ. עומק מדומה ${fmt(image)} ס״מ. ההפרש ${fmt(total-image)} ס״מ.`};
  }
  if(mode===5){
    const radius=escapeRadius(a,b),u=radius*3.3,h=a*3.3;
    return {picture:<>
      <rect y="58" width="480" height="182" fill="#cce7ed"/>
      <path d={`M240 ${58+h}L${240-u} 58H${240+u}Z`} fill="#f6dda4"/>
      {line(0,58,480,58)}{line(240,58,240,58+h,ink,true)}
      {[-1,1].map(sign=><g key={sign}>
        {line(240,58+h,240+sign*u,58,rust)}
        {line(240+sign*u,58,240+sign*(u+12),58,rust)}
      </g>)}
      <circle cx="240" cy={58+h} r="7" fill={rust}/>
      <text x="240" y="41" text-anchor="middle">2R = {fmt(2*radius)} cm</text>
    </>,text:`זווית גבול ${fmt(critical(b,1)!)}°. רדיוס ${fmt(radius)} ס״מ. שטח ${fmt(Math.PI*radius**2)} סמ״ר.`};
  }
  const {points,incidence,out}=fibre(a,b);
  return {picture:<>
    <rect x="20" y="9" width="440" height="222" fill="#e4ebec"/>
    <rect x="20" y="94" width="440" height="52" fill="#acdae6"/>
    {line(20,94,460,94)}{line(20,146,460,146)}
    {line(20,120,460,120,ink,true)}
    <polyline points={points.map(([x,y])=>(20+x)+','+(120-y)).join(' ')} fill="none" stroke={rust} stroke-width="3"/>
    <text x="30" y="38">n₂ = {b}</text><text x="30" y="216">n₁ = 1.5</text>
  </>,text:`זווית גבול ${fmt(critical(1.5,b)!)}°. `+(a===0?'קרן צירית אינה פוגעת בדופן.':`פגיעה ב־${incidence}°. `+(out===null?'החזרה פנימית מלאה.':out===90?'קרן גבולית.':'חלק מהאור עובר למעטפת.'))};
}

export function Bench({id,mode}:Props) {
  const controls=knobs[mode-1];
  const initial={a:controls[0][4],b:controls[1][4]};
  const [state,set]=useState(initial);
  useEffect(()=>subscribeSteps(id,s=>set(old=>({...old,...s}))),[id]);
  const {picture,text}=scene(mode,state.a,state.b);
  return <section class="bench" aria-label="ניסוי המשך">
    <svg viewBox="0 0 480 240" role="img" aria-label={text}>{picture}</svg>
    <output aria-live="polite">{text}</output>
    {controls.map(([name,min,max,step],j)=>{
      const key=j?'b':'a';
      return <label key={key}><span>{name}</span><input dir="ltr" type="range" min={min} max={max} step={step} value={state[key]}
        onInput={e=>set({...state,[key]:e.currentTarget.valueAsNumber})}/><bdi>{state[key]}</bdi></label>;
    })}
    <button class="btn" onClick={()=>set(initial)}>איפוס הניסוי</button>
  </section>;
}

export function Measurements({id,mode}:Props){
  const {x,y,min,max,step,ymax,read,label}=experiments[mode-1];
  const [input,setInput]=useState(min);
  const [samples,save]=useState<number[]>([]);
  const [swap,flip]=useState(false);
  useEffect(()=>subscribeSteps(id,s=>{if(typeof s.input==='number')setInput(s.input)}),[id]);
  const xMax=swap?ymax:max,yMax=swap?max:ymax;
  const X=(t:number)=>58+386*(swap?read(t):t)/xMax;
  const Y=(t:number)=>248-202*(swap?t:read(t))/yMax;
  const lo=samples[0],hi=samples.at(-1)!;
  const slope=samples.length>1?(read(hi)-read(lo))/(hi-lo):null;
  return <section class="bench measurements" aria-label="בניית גרף">
    <svg viewBox="0 0 480 300" role="img" aria-label={`גרף ${swap?x:y} כתלות ב־${swap?y:x}`}>
      {[0,1,2,3,4].map(j=><g key={j}>
        {line(58+j*96.5,46,58+j*96.5,248,'#e2ddd0')}
        {line(58,248-j*50.5,444,248-j*50.5,'#e2ddd0')}
        <text x={58+j*96.5} y="270" text-anchor="middle">{fmt(j*xMax/4)}</text>
        <text x="50" y={254-j*50.5} text-anchor="end">{fmt(j*yMax/4)}</text>
      </g>)}
      {line(58,46,58,248)}{line(58,248,444,248)}
      <text x="58" y="27">{swap?x:y}</text><text x="250" y="294" text-anchor="middle">{swap?y:x}</text>
      {slope!==null&&<>
        {line(X(lo),Y(lo),X(hi),Y(lo),rust,true)}
        {line(X(hi),Y(lo),X(hi),Y(hi),rust,true)}
        {line(X(lo),Y(lo),X(hi),Y(hi),blue)}
      </>}
      {samples.map(t=><circle key={t} cx={X(t)} cy={Y(t)} r="5" fill={blue}/>)}
      <circle cx={X(input)} cy={Y(input)} r="8" fill="none" stroke={rust} stroke-width="3"/>
    </svg>
    <label><span>{label}</span><input dir="ltr" type="range" min={min} max={max} step={step} value={input} onInput={e=>setInput(e.currentTarget.valueAsNumber)}/><bdi>{input}</bdi></label>
    <output aria-live="polite"><bdi dir="ltr">{x} = {fmt(input)} · {y} = {fmt(read(input))}</bdi><br/>
      {slope===null?'שמרו שתי מדידות שונות כדי לחשב שיפוע':`שיפוע בין נקודות הקצה ${fmt(swap?1/slope:slope)}`}
    </output>
    {mode===5&&input===1.6&&<p>במקדמים שווים אין החזרה מלאה. הנקודה מציגה את גבול המודל בלבד.</p>}
    <div class="lab-tools">
      <button class="btn primary" disabled={samples.includes(input)} onClick={()=>save([...samples,input].sort((a,b)=>a-b))}>שמירת נקודה</button>
      <button class="btn" onClick={()=>flip(!swap)}>החלפת צירים</button>
      <button class="btn" onClick={()=>{save([]);flip(false);setInput(min)}}>ניקוי הגרף</button>
    </div>
    {samples.length>0&&<div class="readings"><table dir="ltr">
      <thead><tr><th>{swap?y:x}</th><th>{swap?x:y}</th></tr></thead>
      <tbody>{samples.map(t=><tr key={t}><td>{fmt(swap?read(t):t)}</td><td>{fmt(swap?t:read(t))}</td></tr>)}</tbody>
    </table></div>}
  </section>;
}
