import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/finish-authoring/pe-both');
mkdirSync(out,{recursive:true});
if(process.argv.includes('--prepare')){
  const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
  doc.pages=doc.pages.filter(p=>p.id==='p17');
  doc.assets=Object.fromEntries(Object.entries(doc.assets).filter(([id])=>id.startsWith('p17-')));
  writeFileSync(join(root,'pe-iris-proof.yaml'),YAML.stringify(doc,{lineWidth:0}));
}
if(process.argv.includes('--boards')){
  const ir=JSON.parse(readFileSync(join(out,'pe-iris-proof-001.ir.json'))),controlIR=JSON.parse(readFileSync(join(root,'out/final-tone/no-finish/finish-diagnostic-001.ir.json'))),images=n=>[...(n.kind==='image'?[n]:[]),...(n.children??[]).flatMap(images)];
  for(const id of ['p17-1','p17-2'])for(const field of ['sourceRect','dest','transform'])assert.deepEqual(images(ir.root).find(n=>n.assetKey===id)[field],images(controlIR.root).find(n=>n.assetKey===id)[field]);
  const geo=JSON.parse(readFileSync(join(root,'out/audit/author-pm-geometry-after.json'))).find(k=>k.panel==='p17-2'),parts=[];
  for(const [i,who] of ['souma','hiyori'].entries()){
    const b=geo.faces.find(f=>f.who===who).box;
    for(const [j,file] of [join(root,'out/final-tone/no-finish/finish-diagnostic-001.png'),join(out,'pe-iris-proof-001.png')].entries()){
      const m=await sharp(file).metadata(),sx=m.width/188,sy=m.height/263,crop=await sharp(file).extract({left:Math.floor(b.x*sx),top:Math.floor(b.y*sy),width:Math.floor(b.w*sx),height:Math.floor(b.h*sy)}).withMetadata({density:600}).png().toBuffer();
      writeFileSync(join(out,who+'-'+(j?'native-9865843':'no-finish')+'-600dpi.png'),crop);
      parts.push({input:Buffer.from('<svg width="500" height="30"><rect width="500" height="30" fill="white"/><text x="8" y="22" font-size="17">'+who+' / '+(j?'9865843 native manga + face paper':'matched no-finish control')+'</text></svg>'),left:j*500,top:i*450},{input:await sharp(crop).resize(480,405,{fit:'contain',background:'white'}).png().toBuffer(),left:j*500+5,top:i*450+35});
    }
  }
  await sharp({create:{width:1000,height:900,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,'iris-control.png'));
  const scene=images(ir.root).find(n=>n.assetKey==='p17-1'),s=scene.sourceRect,layout=JSON.parse(readFileSync(join(root,'out/web/manga.layout.json'))),b=layout.find(p=>p.geom.id==='p17').panels.find(p=>p.id==='p17-1').box,lamp=[];
  const source=await sharp(join(root,'art/p17-1.png')).extract({left:Math.floor(s.x+s.w*.27),top:Math.floor(s.y),width:Math.floor(s.w*.42),height:Math.floor(s.h*.4)}).png().toBuffer(),crops=[source];
  for(const file of [join(root,'out/final-tone/no-finish/finish-diagnostic-001.png'),join(out,'pe-iris-proof-001.png')]){
    const m=await sharp(file).metadata(),sx=m.width/188,sy=m.height/263;
    crops.push(await sharp(file).extract({left:Math.floor((b.x+3)*sx)+Math.floor(b.w*sx*.27),top:Math.floor((b.y+3)*sy),width:Math.floor(b.w*sx*.42),height:Math.floor(b.h*sy*.4)}).withMetadata({density:600}).png().toBuffer());
  }
  writeFileSync(join(out,'lamp-native-9865843-600dpi.png'),crops[2]);
  for(const [i,input] of crops.entries())lamp.push({input:Buffer.from('<svg width="750" height="30"><rect width="750" height="30" fill="white"/><text x="8" y="22" font-size="18">'+['Source','No-finish 600 dpi control','9865843 native 600 dpi'][i]+'</text></svg>'),left:i*750,top:0},{input:await sharp(input).resize(740,470,{fit:'contain',background:'white'}).png().toBuffer(),left:i*750+5,top:35});
  await sharp({create:{width:2250,height:510,channels:3,background:'#ddd'}}).composite(lamp).png().toFile(join(out,'lamp-control.png'));
  console.log('PASS: 9865843 P17 native 600 dpi proof has identical sourceRect, dest and transform to the no-finish control; native iris and lamp crops saved.');
}
