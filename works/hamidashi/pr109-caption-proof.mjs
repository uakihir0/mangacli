import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit'),web=join(root,'out/web');
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const captions=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.as==='narration').map(b=>({id:b.id,page:p.id,panel:k.id,text:b.balloon,attach:b.attach}))));
assert.equal(captions.length,7);
const spaced=captions.filter(b=>b.text.includes('\u3000'));
assert.equal(spaced.length,3);
const before=process.argv.includes('--before');
const layout=JSON.parse(readFileSync(join(web,'manga.layout.json'),'utf8'));
for(const b of spaced){
  const p=layout.find(p=>p.geom.id===b.page),box=p.panels.find(p=>p.id===b.panel).box;
  const input=join(web,'manga-'+b.page.slice(1).padStart(3,'0')+'.png'),m=await sharp(input).metadata(),sx=m.width/p.geom.trimW,sy=m.height/p.geom.trimH;
  const left=Math.max(0,Math.floor((box.x-1)*sx)),top=Math.max(0,Math.floor((box.y-1)*sy));
  const path=join(out,'pr109-'+b.panel+(before?'-before.png':'-native.png'));
  await sharp(input).extract({left,top,width:Math.min(m.width-left,Math.ceil((box.w+2)*sx)),height:Math.min(m.height-top,Math.ceil((box.h+2)*sy))}).png().toFile(path);
  if(!before){
    const resize=async file=>{const meta=await sharp(file).metadata();return sharp(file).resize(Math.round(meta.width*700/m.width)).png().toBuffer();};
    const a=await resize(join(out,'pr109-'+b.panel+'-before.png')),z=await resize(path),ma=await sharp(a).metadata(),mz=await sharp(z).metadata();
    const label=s=>Buffer.from('<svg width="700" height="30"><text x="8" y="22" font-size="18">'+b.panel+' '+s+'</text></svg>');
    await sharp({create:{width:1416,height:30+Math.max(ma.height,mz.height),channels:3,background:'white'}}).composite([
      {input:label('BEFORE'),left:0,top:0},{input:label('AFTER #109'),left:716,top:0},
      {input:a,left:0,top:30},{input:z,left:716,top:30}
    ]).png().toFile(join(out,'pr109-'+b.panel+'-reading.png'));
  }
}
writeFileSync(join(out,before?'pr109-captions-before.json':'pr109-captions.json'),JSON.stringify(captions,null,2)+'\n');
console.log(before?'Saved three pre-#109 caption crops.':'PASS: seven captions inventoried; all three full-width spaces retained as intentional column breaks; three native crops and reading comparisons saved.');
