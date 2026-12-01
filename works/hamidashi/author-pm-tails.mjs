import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit'),web=join(root,'out/web');
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),layout=JSON.parse(readFileSync(join(web,'manga.layout.json'),'utf8'));
const label=(w,text)=>Buffer.from('<svg width="'+w+'" height="28"><rect width="100%" height="100%" fill="white"/><text x="6" y="20" font-size="15" font-family="sans-serif">'+text+'</text></svg>');
const input=p=>join(web,'manga-'+p.geom.id.slice(1).padStart(3,'0')+(p.geom.id==='p14'?'-015':'')+'.png'),items=[],offscreen=[],seen=new Set();
for(const p of doc.pages)for(const k of p.panels)for(const b of k.layers){
  if(!b.balloon||!b.who||['think','reaction','shock'].includes(b.as)||b.tail==='none')continue;
  assert(!b.tails&&(!b.tail||(!b.tail.length&&!b.tail.curl)),b.id+' manual tail override');
  const page=layout.find(l=>l.geom.id===p.id),frame=page.panels.find(l=>l.id===k.id).box,element=page.elements.find(e=>e.id===b.id)??page.elements.find(e=>e.id===b.connect?.to);
  assert(element,b.id+' layout element');
  if(seen.has(element.id))continue;seen.add(element.id);
  const box=b.tail?.offscreen?frame:element.bbox;
  const f=input(page),m=await sharp(f).metadata(),s=m.width/page.geom.trimW,pad=6,left=Math.max(0,Math.floor((box.x-pad)*s)),top=Math.max(0,Math.floor((box.y-pad)*s));
  const width=Math.min(m.width-left,Math.ceil((box.w+2*pad)*s)),height=Math.min(m.height-top,Math.ceil((box.h+2*pad)*s)),png=await sharp(f).extract({left,top,width,height}).png().toBuffer();
  const file='author-pm-tail-'+b.id+'-native.png';writeFileSync(join(out,file),png);
  const item={id:b.id,who:b.who,as:b.as??'say',offscreen:b.tail?.offscreen??null,file,width,height,png};
  (item.offscreen?offscreen:items).push(item);
}
for(let i=0;i<items.length;i+=6){
  const batch=items.slice(i,i+6),cw=Math.max(...batch.map(b=>b.width)),rows=Array.from({length:Math.ceil(batch.length/2)},(_,r)=>Math.max(...batch.slice(r*2,r*2+2).map(b=>b.height))+28),height=rows.reduce((a,b)=>a+b,0),parts=[];
  batch.forEach((b,j)=>{const left=j%2*cw,top=rows.slice(0,Math.floor(j/2)).reduce((a,b)=>a+b,0);parts.push({input:label(cw,b.id+' / '+b.who),left,top},{input:b.png,left,top:top+28});});
  await sharp({create:{width:cw*2,height,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,'author-pm-tails-'+(i/6+1)+'-native-board.png'));
}
const manifest=[...items,...offscreen].map(({png,...b})=>b);writeFileSync(join(out,'author-pm-tails.json'),JSON.stringify(manifest,null,2)+'\n');
for(let start=0;start<layout.length;start+=6){
  const batch=layout.slice(start,start+6),parts=[],cw=500,rh=740;
  for(const [i,p] of batch.entries()){
    const png=await sharp(input(p)).resize({width:cw,height:rh-28,fit:'inside'}).png().toBuffer(),left=i%3*cw,top=Math.floor(i/3)*rh;
    parts.push({input:label(cw,p.geom.id+' / current main'),left,top},{input:png,left,top:top+28});
  }
  await sharp({create:{width:cw*3,height:rh*Math.ceil(batch.length/3),channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,'author-pm-reading-'+(start/6+1)+'.png'));
}
console.log('PASS: '+items.length+' automatic speaker-tail crops + '+offscreen.length+' full-panel offscreen-tail crops; no explicit length/curl overrides. '+Math.ceil(items.length/6)+' native contact boards saved.');
