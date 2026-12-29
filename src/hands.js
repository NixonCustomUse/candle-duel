/* 酒保的白手套。手從左邊伸進來，手腕在 x=60，指尖大約 x=200；另一隻手轉 180 度就是。 */
const Hands=(()=>{
const L='#0c0709',SH='#8f86a3',HI='#f6f1ea';
const n1=v=>Math.round(v*10)/10;
// 一根手指：p 是根、關節、指尖，w0→w1 由粗變細。外框在根部不封口，才會跟手掌連在一起
function fin(p,w0=15,w1=7.500,lit=.12){w0*=1.18;w1*=1.42;
  const N=16,c=[],a=[],b=[],m=[];
  for(let i=0;i<=N;i++){const t=i/N,u=1-t,x=u*u*p[0][0]+2*u*t*p[1][0]+t*t*p[2][0],y=u*u*p[0][1]+2*u*t*p[1][1]+t*t*p[2][1],dx=2*u*(p[1][0]-p[0][0])+2*t*(p[2][0]-p[1][0]),dy=2*u*(p[1][1]-p[0][1])+2*t*(p[2][1]-p[1][1]),q=Math.hypot(dx,dy)||1,nx=-dy/q,ny=dx/q;
    const w=(w0+(w1-w0)*t)/2*(1+.09*Math.exp(-(((t-.46)/.1)**2))-(t>.92?(t-.92)*3:0));c.push([x,y]);a.push([x-nx*w,y-ny*w]);b.push([x+nx*w,y+ny*w]);m.push([x+nx*w*lit,y+ny*w*lit])}
  const f=q=>q.map(v=>v.map(n1).join(' ')).join('L'),e=c[N],d=[e[0]-c[N-1][0],e[1]-c[N-1][1]],k=Math.hypot(...d)||1,tip=[e[0]+d[0]/k*w1*.55,e[1]+d[1]/k*w1*.55].map(n1).join(' ');
  const down=[m,b];
  return `<path d="M${f(a)}Q${tip} ${f([b[N]])}L${f([...b].reverse())}Z" fill="${HI}"/><path d="M${f(down[0])}Q${tip} ${f([b[N]])}L${f([...down[1]].reverse())}Z" fill="${SH}"/><path d="M${f(a)}Q${tip} ${f([b[N]])}L${f([...b].reverse())}" fill="none" stroke="${L}" stroke-width="2.400" stroke-linejoin="round" stroke-linecap="round"/>`}
const sleeve=`<path d="M-420 40Q-100 34 30 45L36 101Q-100 112-420 108Z" fill="#150e13" stroke="${L}" stroke-width="2.500"/><path d="M-420 40Q-100 34 30 45L31 54Q-100 45-420 52Z" fill="#40303f"/><path d="M-60 104Q-30 80-34 52" stroke="#2b1f2a" stroke-width="3" fill="none"/><path d="M24 44L33 45 39 101 30 102Z" fill="#b8934a" stroke="${L}" stroke-width="1.800"/><circle cx="10" cy="88" r="3.600" fill="#e3bf74" stroke="${L}" stroke-width="1.500"/><circle cx="-4" cy="89" r="3.600" fill="#b8934a" stroke="${L}" stroke-width="1.500"/><circle cx="-18" cy="90" r="3.600" fill="#7d5f28" stroke="${L}" stroke-width="1.500"/>`;
// 手掌＋手套口。先畫滿外框，再用無框的填色蓋掉手指根部的線
const PALM='M36 52Q52 50 64 53Q90 40 112 46Q126 52 124 72Q122 90 106 97Q84 99 66 92Q52 97 40 97Q42 74 36 52Z';
const palm=`<path d="${PALM}" fill="${HI}" stroke="${L}" stroke-width="2.600" stroke-linejoin="round"/>`;
const over=`<path d="M40 55Q52 53 65 56Q90 44 110 49Q121 55 120 72Q118 86 104 93Q84 95 66 89Q53 93 43 93Q45 74 40 55Z" fill="${HI}"/><path d="M42 80Q64 78 84 84Q104 84 119 70Q118 86 104 93Q84 95 66 89Q53 93 43 93Z" fill="${SH}"/><path d="M64 54Q68 72 65 91" stroke="${SH}" stroke-width="1.800" fill="none"/><circle cx="54" cy="86" r="2.600" fill="#fff" stroke="${L}" stroke-width="1.200"/><g stroke="#8f86a3" stroke-width="1.700" stroke-linecap="round"><path d="M84 60L104 56M83 67L107 65M84 74L106 74"/></g>`;
const P={
 open:x=>palm+fin([[102,88],[138,98],[164,114]],13,6.500)+fin([[108,78],[152,86],[190,100]],14,7)+fin([[110,66],[160,66],[206,76]],15,7.500)+fin([[106,55],[152,46],[198,50]],15,7.500)+over+fin([[76,54],[96,26],[134,14]],15,7.500)+x,
 point:x=>palm+fin([[100,88],[122,96],[136,98]],14,11)+fin([[106,79],[132,86],[146,87]],15,11.500)+fin([[108,68],[136,73],[150,74]],16,12)+fin([[106,55],[154,49],[202,58]],15,7.500)+over+x+fin([[76,56],[100,36],[132,44]],16,8.500),
 grip:x=>fin([[78,56],[116,30],[158,42]],16,9)+palm+over+x+fin([[98,91],[134,100],[158,97]],14,11)+fin([[104,81],[142,89],[166,85]],15,11.500)+fin([[106,69],[146,76],[170,71]],16,12)+fin([[102,56],[142,61],[166,55]],16,12),
 pinch:x=>palm+fin([[90,54],[116,22],[150,2]],13,6.500)+fin([[98,52],[134,20],[174,8]],14,7)+fin([[104,54],[148,26],[190,26]],15,7.500)+x+fin([[108,62],[164,44],[190,74]],15,7.500)+over+fin([[80,86],[136,112],[188,84]],16,7.500),
 sweep:x=>x+palm+fin([[102,90],[142,102],[180,108]],13,6.500)+fin([[108,80],[156,90],[204,96]],14,7)+fin([[110,69],[162,74],[214,82]],15,7.500)+fin([[106,56],[158,54],[208,66]],15,7.500)+over+fin([[76,56],[108,36],[146,44]],15,7.500)};
return {pose:(n,x='')=>sleeve+P[n](x)};
})();
