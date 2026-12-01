import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
import polygonClipping from 'polygon-clipping';
import {distance} from './author-pm-clearance.mjs';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),before=join(audit,'author-pm-before'),web=join(root,'out/web');
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const square=[[{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}]];
assert.equal(distance(square,{x:15,y:2,w:2,h:2}),5);
assert.equal(distance(square,{x:2,y:2,w:2,h:2}),0);
assert.equal(distance(square,{x:-2,y:4,w:14,h:2}),0);
assert.equal(distance([],{x:15,y:2,w:2,h:2}),Infinity);
assert.throws(()=>distance(square,{x:NaN,y:0,w:1,h:1}),RangeError);
assert.throws(()=>distance(square,{x:0,y:0,w:-1,h:1}),RangeError);
console.log('PASS: contour-distance checks: separated, enclosed, intersecting, empty and invalid rectangles.');
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),balloons=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.balloon)));
assert(balloons.every(b=>!b.connect||[].concat(b.connect).every(c=>c.style!=='line'&&c.style!=='neck')));
const thoughts=balloons.filter(b=>b.as==='think');assert.equal(thoughts.length,2);assert(thoughts.every(b=>b.tail===undefined&&b.tails===undefined));
const sfx=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.sfx).map(b=>({...b,page:p.id,panel:k.id}))));
assert.equal(sfx.length,11);assert(sfx.every(b=>!b.perChar&&!b.chars&&!b.font&&!b.outline));
console.log('PASS: 2 native think tails; 11 whole-word default-font SFX; no manual thought-tail/per-character SFX overrides or line/neck connections.');
const old=json(join(audit,'author-pm-clearance-before.json')),now=json(join(audit,'author-pm-clearance-after.json')),geo=json(join(audit,'author-pm-geometry-after.json'));
assert.equal(now.length,58);assert.equal(now.filter(b=>b.offenders.length).length,0);
const bad=old.filter(b=>b.offenders.length),table=['|Balloon / face|Before mm|After mm|Required mm|','|---|---:|---:|---:|'];
for(const b of bad)for(const c of b.offenders){const a=now.find(a=>a.id===b.id).checks.find(a=>a.face===c.face);table.push('|'+[b.id+' / '+c.face,c.distance.toFixed(2),a.distance.toFixed(2),a.required.toFixed(2)].join('|')+'|');}
writeFileSync(join(audit,'author-pm-clearance-before-after.md'),table.join('\n')+'\n');
console.log('PASS: face-clearance offenders '+bad.length+' / '+old.length+' before -> 0 / '+now.length+' after (0.4mm conservative guard).');
const ringArea=p=>Math.abs(p.reduce((a,v,i)=>{const w=p[(i+1)%p.length];return a+v[0]*w[1]-w[0]*v[1];},0)/2);
const area=ps=>ps.reduce((a,p)=>a+ringArea(p[0])-p.slice(1).reduce((s,r)=>s+ringArea(r),0),0);
const union=g=>polygonClipping.union(...g.polys.map(p=>[p.map(q=>[q.x,q.y])]));
const overlaps=[];
for(const panel of ['p3-2','p6-3','p9-4']){
  const [a,b]=[1,2].map(i=>union(geo.find(b=>b.id===panel+'-dialogue-'+i))),overlap=100*area(polygonClipping.intersection(a,b))/Math.min(area(a),area(b));
  assert(overlap>=15&&overlap<=25,panel+' overlap '+overlap);overlaps.push({panel,percent:overlap});
}
assert(doc.pages.flatMap(p=>p.panels).find(k=>k.id==='p9-2').layers.filter(b=>b.balloon).every(b=>b.connect===undefined));
writeFileSync(join(audit,'author-pm-overlap.json'),JSON.stringify(overlaps,null,2)+'\n');
console.log('PASS: true merged-body overlap: '+overlaps.map(o=>o.panel+' '+o.percent.toFixed(2)+'%').join('; ')+'; P9-2 independent.');
const layouts={before:json(join(before,'manga.layout.json')),after:json(join(web,'manga.layout.json'))};
for(const p of layouts.after){
  const stem='manga-'+String(p.geom.physical[0]).padStart(3,'0')+(p.geom.id==='p14'?'-015':'')+'.ir.json';
  const traced=json(join(root,'out/author-pm-body-after',stem.replace('manga-','author-pm-body-measure-'))).root;
  const rounded=JSON.parse(JSON.stringify(traced,(_,v)=>typeof v==='number'?Math.round(v*1000)/1000:v));
  assert.deepEqual(rounded,json(join(web,stem)).root,p.geom.id+' live plan trace matches canonical web IR');
}
console.log('PASS: all 19 canonical web IR roots match the read-only live-plan trace at the CLI serialization precision (0.001mm).');
const input=(phase,p)=>join(phase==='before'?before:web,'manga-'+p.geom.id.slice(1).padStart(3,'0')+(p.geom.id==='p14'?'-015':'')+'.png');
const shouts=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>['shout','scream'].includes(b.as)).map(b=>k.id)));
const panels=[...new Set([...bad.map(b=>b.panel),'p3-2','p6-3','p9-2','p9-4',...sfx.map(b=>b.panel),...shouts])];
const title=(w,t)=>Buffer.from('<svg width="'+w+'" height="28"><rect width="100%" height="100%" fill="white"/><text x="7" y="20" font-family="sans-serif" font-size="15">'+t+'</text></svg>');
for(const panel of panels)for(const phase of ['before','after']){
  const p=layouts[phase].find(p=>p.panels.some(k=>k.id===panel)),b=p.panels.find(k=>k.id===panel).box,f=input(phase,p),m=await sharp(f).metadata(),s=m.width/p.geom.trimW;
  const left=Math.max(0,Math.floor((b.x-1)*s)),top=Math.max(0,Math.floor((b.y-1)*s));
  await sharp(f).extract({left,top,width:Math.min(m.width-left,Math.ceil((b.w+2)*s)),height:Math.min(m.height-top,Math.ceil((b.h+2)*s))}).png().toFile(join(audit,'author-pm-'+phase+'-'+panel+'.png'));
}
for(const [i,b] of sfx.entries()){
  const crops=[],reading=[];
  for(const [j,phase] of ['before','after'].entries()){
    const p=layouts[phase].find(p=>p.geom.id===b.page),box=p.elements.find(e=>e.id===b.id).bbox,f=input(phase,p),m=await sharp(f).metadata(),s=m.width/p.geom.trimW;
    const left=Math.max(0,Math.floor((box.x-3)*s)),top=Math.max(0,Math.floor((box.y-3)*s)),w=Math.min(m.width-left,Math.ceil((box.w+6)*s)),h=Math.min(m.height-top,Math.ceil((box.h+6)*s));
    const crop=await sharp(f).extract({left,top,width:w,height:h}).png().toBuffer();crops.push({crop,w,h});
    await sharp(crop).toFile(join(audit,'author-pm-sfx-'+b.panel+'-'+phase+'-native.png'));
    const native=join(audit,'author-pm-'+phase+'-'+b.panel+'.png'),pm=await sharp(native).metadata(),scale=500/p.geom.trimW/s;
    reading.push({input:await sharp(native).resize(Math.round(pm.width*scale)).png().toBuffer(),left:j*500,top:28});
  }
  const w=Math.max(240,...crops.map(c=>c.w)),h=Math.max(...crops.map(c=>c.h));
  await sharp({create:{width:w*2,height:h+28,channels:3,background:'#eee'}}).composite(crops.flatMap((c,j)=>[{input:title(w,j?'after #118':'before aed859e'),left:j*w,top:0},{input:c.crop,left:j*w,top:28}])).png().toFile(join(audit,'author-pm-sfx-'+b.panel+'-native-comparison.png'));
  const heights=await Promise.all(reading.map(async r=>(await sharp(r.input).metadata()).height)),rh=Math.max(...heights);
  await sharp({create:{width:1000,height:rh+28,channels:3,background:'#eee'}}).composite([{input:title(500,b.panel+' before'),left:0,top:0},{input:title(500,b.panel+' after #118'),left:500,top:0},...reading]).png().toFile(join(audit,'author-pm-sfx-'+b.panel+'-reading-comparison.png'));
}
console.log('PASS: '+panels.length+' before/after native panel crops and 11 native/reading SFX comparisons saved.');
