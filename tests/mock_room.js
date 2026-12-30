// 測試用的假 room：同一個瀏覽器的兩個分頁用 BroadcastChannel 互通
(()=>{const ch=new BroadcastChannel('room'),me=Math.random().toString(36).slice(2),P=new Map([[me,{}]]),L=[],C=[];let snap=[],q=0;window.__sent=[];
const peers=()=>snap;const rebuild=()=>{snap=[...P].map(([peer,presence])=>({peer,by:null,isMe:true,sameTab:peer===me,kind:'viewer',guest:false,presence,updatedAt:Date.now()}))};
const fire=()=>{if(q)return;q=1;requestAnimationFrame(()=>{q=0;rebuild();L.forEach(f=>f({peers:snap,joined:[],left:[],updated:[]}))})};
const send=()=>ch.postMessage({t:'p',peer:me,presence:P.get(me)});
ch.onmessage=({data:d})=>{if(d.t==='hi')send();else if(d.t==='p'){const n=!P.has(d.peer);P.set(d.peer,d.presence);if(n)send();fire()}else if(d.t==='bye'){P.delete(d.peer);fire()}};
ch.postMessage({t:'hi'});addEventListener('pagehide',()=>ch.postMessage({t:'bye',peer:me}));
const room={peers,connected:()=>true,onConnection:f=>{setTimeout(()=>f(true),50);return()=>{}},onPeers:f=>{L.push(f);fire();return()=>{}},emit:async()=>{},on:()=>()=>{},
 presence:async patch=>{const o={...P.get(me)};for(const k in patch)patch[k]===null?delete o[k]:o[k]=JSON.parse(JSON.stringify(patch[k]));const z=new TextEncoder().encode(JSON.stringify(o)).length;window.__max=Math.max(window.__max||0,z);if(z>4096)throw{code:'invalid_argument',message:'too big '+z};P.set(me,o);if(o.st)window.__sent.push(JSON.stringify({...o.st,ev:o.ev}));send();fire()}};
window.claude={use:async n=>n==='room'?room:null}})();
