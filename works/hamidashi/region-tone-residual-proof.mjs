import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/finish-authoring');
if(process.argv.includes('--prepare')){
 const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
 doc.pages=doc.pages.filter(p=>['p1','p6'].includes(p.id));doc.assets=Object.fromEntries(Object.entries(doc.assets).filter(([id])=>/^p(?:1|6)-/.test(id)));
 writeFileSync(join(root,'region-tone-candidate.yaml'),YAML.stringify(doc,{lineWidth:0}));
 doc.pages=doc.pages.filter(p=>p.id==='p1');delete doc.assets['p1-1'].finish.regionTones;
 writeFileSync(join(root,'region-tone-control.yaml'),YAML.stringify(doc,{lineWidth:0}));
}
if(process.argv.includes('--boards')){
 const dirs=['region-tone-control','region-tone-candidate'],records=[],parts=[],mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]],point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
 const find=(n,m=[1,0,0,1,0,0])=>{if(n.kind==='group'&&n.transform)m=mul(m,n.transform);if(n.kind==='image'&&n.assetKey==='p1-1')return {n,m:mul(m,n.transform??[1,0,0,1,0,0])};for(const c of n.children??[]){const r=find(c,m);if(r)return r;}};
 for(const [j,dir] of dirs.entries()){
  const ir=JSON.parse(readFileSync(join(out,dir,dir+'-001.ir.json'))),image=find(ir.root),file=join(out,dir,dir+'-001.png'),meta=await sharp(file).metadata(),s=image.n.sourceRect,d=image.n.dest;
  assert.equal(meta.density,600);assert.equal(readFileSync(file)[24],1);
  const crop=([x,y,w,h])=>{const a=point(image.m,d.x+(x-s.x)/s.w*d.w,d.y+(y-s.y)/s.h*d.h),b=point(image.m,d.x+(x+w-s.x)/s.w*d.w,d.y+(y+h-s.y)/s.h*d.h);return {left:Math.floor(a[0]*meta.width/ir.size.width),top:Math.floor(a[1]*meta.height/ir.size.height),width:Math.floor((b[0]-a[0])*meta.width/ir.size.width),height:Math.floor((b[1]-a[1])*meta.height/ir.size.height)};};
  const bands=[];
  for(const [label,box] of [['upper',[1850,265,270,130]],['lower',[2050,1100,270,130]]]){
   const c=await sharp(file).extract(crop(box)).removeAlpha().greyscale().raw().toBuffer(),source=await sharp(join(root,'art/p1-1.png')).extract({left:box[0],top:box[1],width:box[2],height:box[3]}).removeAlpha().greyscale().raw().toBuffer();
   bands.push({label,sourceBox:box,sourceMeanLuminance:[...source].reduce((a,b)=>a+b,0)/source.length,printedBlackFraction:[...c].filter(v=>v===0).length/c.length});
  }
  const detail=await sharp(file).extract(crop([1950,700,650,750])).withMetadata({density:600}).png().toBuffer();writeFileSync(join(out,'p1-region-tone-'+(j?'candidate':'control')+'-600dpi.png'),detail);
  parts.push({input:Buffer.from('<svg width="1000" height="30"><rect width="1000" height="30" fill="white"/><text x="8" y="22" font-size="18">'+(j?'c972d97 regional sky 45% to 25%':'c972d97 no regionTones control')+'</text></svg>'),left:j*1000,top:0},{input:await sharp(detail).resize(990,1400,{fit:'contain',background:'white'}).png().toBuffer(),left:j*1000+5,top:35});
  records.push({dir,image,bands});
 }
 for(const k of ['sourceRect','dest','transform'])assert.deepEqual(records[0].image.n[k],records[1].image.n[k]);assert.deepEqual(records[0].image.m,records[1].image.m);
 const af=structuredClone(records[0].image.n.filters),bf=structuredClone(records[1].image.n.filters);for(const f of bf)if(f.name==='manga')delete f.opts.regionTones;assert.deepEqual(af,bf);
 await sharp({create:{width:2000,height:1440,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,'p1-region-tone-residual-comparison.png'));
 writeFileSync(join(out,'p1-region-tone-residual-measurements.json'),JSON.stringify(records.map(({dir,bands})=>({dir,bands})),null,2)+'\n');
 console.log('PASS: same-engine P1 control/candidate native 600 dpi / 1-bit; identical sourceRect, dest, composed transforms and filter options except regionTones.');console.log(JSON.stringify(records.map(({dir,bands})=>({dir,bands})),null,2));
}
