import {readFileSync,statSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/final-tone'),measured=JSON.parse(readFileSync(join(root,'art/measurements.json'))),geometry=JSON.parse(readFileSync(join(root,'out/audit/author-pm-geometry-after.json'))),started=Date.parse(JSON.parse(readFileSync(join(root,'out/lettering-review/step5-print-status.json'))).startedAt),tiles=[];
const targets=[['p5-3','souma'],['p10-2','gensai'],['p17-2','souma'],['p17-2','hiyori']];
for(const [i,[id,who]] of targets.entries()){
  const m=measured[id].find(v=>v[0]===who);assert(m,id+'/'+who);
  const source=join(root,'art',id+'.png'),s=await sharp(source).metadata(),before=await sharp(source).extract({left:Math.floor(m[3]*s.width),top:Math.floor(m[4]*s.height),width:Math.floor(m[5]*s.width),height:Math.floor(m[6]*s.height)}).resize(480,380,{fit:'contain',background:'white'}).png().toBuffer();
  const b=geometry.find(k=>k.panel===id).faces.find(f=>f.who===who).box,page=Number(id.match(/^p(\d+)/)[1]),file=join(root,'out/print/manga-'+String(page).padStart(3,'0')+'.png');assert(statSync(file).mtimeMs>=started,'Stale '+file);const p=await sharp(file).metadata(),sx=p.width/188,sy=p.height/263;
  const after=await sharp(file).extract({left:Math.floor(b.x*sx),top:Math.floor(b.y*sy),width:Math.floor(b.w*sx),height:Math.floor(b.h*sy)}).resize(480,380,{fit:'contain',background:'white'}).png().toBuffer();
  tiles.push({input:Buffer.from('<svg width="1000" height="30"><rect width="1000" height="30" fill="white"/><text x="8" y="22" font-size="19">'+id+' / '+who+' — SOURCE FACE | FRESH 600 DPI PRINT</text></svg>'),left:0,top:i*420},{input:before,left:5,top:i*420+35},{input:after,left:505,top:i*420+35});
}
await sharp({create:{width:1000,height:targets.length*420,channels:3,background:'#ddd'}}).composite(tiles).png().toFile(join(out,'face-detail.png'));
const beforeIR=JSON.parse(readFileSync(join(out,'no-finish/finish-diagnostic-001.ir.json'))),afterIR=JSON.parse(readFileSync(join(root,'out/web/manga-017.ir.json')));
const images=n=>[...(n.kind==='image'?[n]:[]),...(n.children??[]).flatMap(images)],a=images(beforeIR.root).find(n=>n.assetKey==='p17-2'),b=images(afterIR.root).find(n=>n.assetKey==='p17-2');
for(const field of ['sourceRect','dest','transform'])assert.deepEqual(a[field],b[field]);
for(const field of ['sourceRect','dest','transform'])assert.deepEqual(images(beforeIR.root).find(n=>n.assetKey==='p17-1')[field],images(afterIR.root).find(n=>n.assetKey==='p17-1')[field]);
assert.equal(a.filters.length,0);assert.equal(b.filters.filter(f=>f.name==='manga').length,1);
const compare=[];
for(const [i,who] of ['souma','hiyori'].entries()){
  const box=geometry.find(k=>k.panel==='p17-2').faces.find(f=>f.who===who).box;
  for(const [j,file] of [join(out,'no-finish/finish-diagnostic-001.png'),join(root,'out/print/manga-017.png')].entries()){
    const m=await sharp(file).metadata(),sx=m.width/188,sy=m.height/263;
    compare.push({input:Buffer.from('<svg width="500" height="30"><rect width="500" height="30" fill="white"/><text x="8" y="22" font-size="18">'+who+' / '+(j?'native manga finish':'no-finish print control')+'</text></svg>'),left:j*500,top:i*420},{input:await sharp(file).extract({left:Math.floor(box.x*sx),top:Math.floor(box.y*sy),width:Math.floor(box.w*sx),height:Math.floor(box.h*sy)}).resize(480,380,{fit:'contain',background:'white'}).png().toBuffer(),left:j*500+5,top:i*420+35});
  }
}
await sharp({create:{width:1000,height:840,channels:3,background:'#ddd'}}).composite(compare).png().toFile(join(out,'p17-face-control.png'));
const panel=join(out,'panels/p17-1.png'),m=await sharp(panel).metadata();
await sharp(panel).extract({left:Math.floor(m.width*.27),top:0,width:Math.floor(m.width*.42),height:Math.floor(m.height*.4)}).png().toFile(join(out,'p17-wires-lamp.png'));
const scene=images(afterIR.root).find(n=>n.assetKey==='p17-1'),s=scene.sourceRect,layout=JSON.parse(readFileSync(join(root,'out/web/manga.layout.json'))),pb=layout.find(p=>p.geom.id==='p17').panels.find(p=>p.id==='p17-1').box,control=join(out,'no-finish/finish-diagnostic-001.png'),cm=await sharp(control).metadata(),sx=cm.width/188,sy=cm.height/263;
const snippets=[await sharp(join(root,'art/p17-1.png')).extract({left:Math.floor(s.x+s.w*.27),top:Math.floor(s.y),width:Math.floor(s.w*.42),height:Math.floor(s.h*.4)}).png().toBuffer(),await sharp(control).extract({left:Math.floor((pb.x+3)*sx)+Math.floor(m.width*.27),top:Math.floor((pb.y+3)*sy),width:Math.floor(m.width*.42),height:Math.floor(m.height*.4)}).png().toBuffer(),readFileSync(join(out,'p17-wires-lamp.png'))],detail=[];
for(const [i,input] of snippets.entries())detail.push({input:Buffer.from('<svg width="750" height="30"><rect width="750" height="30" fill="white"/><text x="8" y="22" font-size="18">'+['Original source','No-finish 600 dpi control','Native finish 600 dpi'][i]+'</text></svg>'),left:i*750,top:0},{input:await sharp(input).resize(740,470,{fit:'contain',background:'white'}).png().toBuffer(),left:i*750+5,top:35});
await sharp({create:{width:2250,height:510,channels:3,background:'#ddd'}}).composite(detail).png().toFile(join(out,'p17-light-control.png'));
console.log('PASS: P17-2 600 dpi no-finish control uses identical sourceRect, dest and transform; only native manga filter differs. Face and P17 wire/lamp detail boards saved.');
