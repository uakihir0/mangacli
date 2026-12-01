import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {applyMat,matMul} from '../../src/geom/vec.ts';
import {pointInPolygon} from '../../src/geom/path.ts';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit/followups-v3'),json=p=>JSON.parse(readFileSync(p,'utf8'));
const layout=json(join(root,'out/web/manga.layout.json')),images=new Map(),panels=new Map();
for(const p of layout){
  for(const k of p.panels)panels.set(k.id,k);
  const ir=json(join(root,'out/web','manga-'+p.geom.physical.map(n=>String(n).padStart(3,'0')).join('-')+'.ir.json'));
  const walk=(n,m=[1,0,0,1,0,0])=>{
    if(n.kind==='group'&&n.transform)m=matMul(m,n.transform);
    if(n.kind==='image')images.set(n.assetKey,{...n,m:matMul(m,n.transform??[1,0,0,1,0,0])});
    for(const c of n.children??[])walk(c,m);
  };walk(ir.root,[1,0,0,1,ir.boxes.bleed.x,ir.boxes.bleed.y]);
}
const map=(id,x,y)=>{const n=images.get(id),d=n.dest,s=n.sourceRect;return applyMat(n.m,{x:d.x+(x-s.x)*d.w/s.w,y:d.y+(y-s.y)*d.h/s.h});};
const rect=(id,[x,y,w,h])=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>map(id,a,b));
const records={};
for(const id of ['p2-1','p6-3','p8-3','p17-1','p17-2']){
  const n=images.get(id),sx=Math.hypot(n.m[0],n.m[1]),sy=Math.hypot(n.m[2],n.m[3]);
  const ppi=Math.min(n.sourceRect.w/(n.dest.w*sx),n.sourceRect.h/(n.dest.h*sy))*25.4;
  assert(ppi>=300,id+' actual painted ppi');records[id]={effectivePpi:ppi};
}
assert(readFileSync(join(root,'art/p17-2.png')).equals(readFileSync(join(out,'p17-2-before.png'))),'P17-2 retains original bytes');
assert(readFileSync(join(root,'art/p2-1.png')).equals(readFileSync(join(root,'art/cand/p2-v4/crop-vsr.png'))),'P2-1 uses genuine VSR output');
assert(json(join(root,'art/cand/p2-v4/crop.json')).crop.left>430,'adult/camera excluded from VSR input');
assert.equal(panels.get('p2-1').box.x,16);assert.equal(panels.get('p2-1').box.w,150,'full-width P2 top tier');
assert(rect('p17-2',[930,30,250,240]).every(p=>pointInPolygon(p,panels.get('p17-2').polygon)),'hair/headband envelope inside frame');
assert(rect('p8-3',[1770,1220,180,220]).every(p=>!pointInPolygon(p,panels.get('p8-3').polygon)),'far bare foot outside frame');
assert(rect('p8-3',[1490,1560,220,230]).every(p=>!pointInPolygon(p,panels.get('p8-3').polygon)),'near bare foot outside frame');
const quality=json(join(root,'art/quality-provenance.json'));
for(const [id,r] of Object.entries(records)){
  quality[id]={...quality[id],id,effectivePpi:r.effectivePpi,paintedPpiProof:'out/audit/followups-v3/framing-proof.json',sourceSha256:createHash('sha256').update(readFileSync(join(root,'art',id+'.png'))).digest('hex')};
  if(id==='p17-2')quality[id].manuscriptFix='Original source bytes; framing/focus only. No new generation.';
}
writeFileSync(join(root,'art/quality-provenance.json'),JSON.stringify(quality,null,2)+'\n');
writeFileSync(join(out,'framing-proof.json'),JSON.stringify(records,null,2)+'\n');
console.log('PASS: P2-1 full-width tier uses genuine VSR of adult-free crop; unchanged P17-2 source with complete hair/headband envelope inside frame; both P8-3 bare feet outside triangle.');
for(const [id,r] of Object.entries(records))console.log('PASS: '+id+' actual painted resolution '+r.effectivePpi.toFixed(2)+' ppi.');
