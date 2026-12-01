import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url));
const review=join(root,'out/lettering-review');
const layouts=JSON.parse(readFileSync(join(root,'out/web/manga.layout.json'),'utf8'));
const original=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
if(process.argv.includes('--prepare-tone')){
  const doc=structuredClone(original),page=doc.pages.find(p=>p.id==='p10');
  const panel=page.panels.find(p=>p.id==='p10-2');
  const box=layouts.find(p=>p.geom.id==='p10').panels.find(p=>p.id===panel.id).box;
  delete page.layout;
  page.panels=[{...panel,coords:'page',box:[box.x,box.y,box.w,box.h].map(n=>`${n}mm`)}];
  doc.pages=[page];doc.book.firstPageSide='right';delete doc.book.pageNumbers;
  writeFileSync(join(root,'step5-p10-panel.yaml'),YAML.stringify(doc,{lineWidth:0}));
  console.log('Prepared isolated P10-2 proof: same B5 page, exact physical panel box, original font/balloon/art properties; no DPI or memory override.');
}
if(process.argv.includes('--crop-tone')){
  const proof=JSON.parse(readFileSync(join(root,'out/step5-tone-panel/step5-p10-panel.layout.json'),'utf8'))[0];
  const reference=layouts.find(p=>p.geom.id==='p10');
  for(const el of proof.elements){
    const expected=reference.elements.find(e=>e.id===el.id);
    if(!expected||Object.keys(el.bbox).some(k=>Math.abs(el.bbox[k]-expected.bbox[k])>1e-7))throw Error(`Panel proof geometry changed: ${el.id}`);
  }
  const boxes=[proof.panels[0].box,...proof.elements.map(e=>e.bbox)],s=600/25.4;
  const x=Math.min(...boxes.map(b=>b.x))-2,y=Math.min(...boxes.map(b=>b.y))-2;
  const b={x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x+2,h:Math.max(...boxes.map(b=>b.y+b.h))-y+2};
  const crop={left:Math.round((b.x+3)*s),top:Math.round((b.y+3)*s),width:Math.round(b.w*s),height:Math.round(b.h*s)};
  for(const [name,file] of [['tone','out/step5-tone-panel/step5-p10-panel-001.png'],['white-before','out/step5-before/print-010.png']]){
    const src=join(root,file),meta=await sharp(src).metadata();
    if(meta.density!==600||readFileSync(src)[24]!==1)throw Error('Expected a native 600-dpi 1-bit print proof');
    await sharp(src).extract(crop).withMetadata({density:600}).png().toFile(join(review,`step5-p10-2-${name}-600dpi.png`));
  }
  console.log(`PASS: isolated P10-2 art and balloon geometry exactly match final page; extracted ${crop.width}x${crop.height} native 600-dpi tone/white comparison crops (not resized).`);
}
if(process.argv.includes('--web-targets')){
  for(const [pid,panelId] of [['p2','p2-2'],['p2','p2-4'],['p9','p9-4'],['p13','p13-3'],['p18','p18-3']]){
    const layout=layouts.find(p=>p.geom.id===pid),box=layout.panels.find(p=>p.id===panelId).box;
    const file=join(root,`out/web/manga-${pid.slice(1).padStart(3,'0')}.png`),m=await sharp(file).metadata();
    const sx=m.width/(layout.geom.trimW+6),sy=m.height/(layout.geom.trimH+6);
    await sharp(file).extract({left:Math.round((box.x+3)*sx),top:Math.round((box.y+3)*sy),width:Math.round(box.w*sx),height:Math.round(box.h*sy)}).png().toFile(join(review,`step5-${panelId}-native.png`));
  }
  for(const pid of ['p3','p19']){
    const file=join(root,`out/web/manga-${pid.slice(1).padStart(3,'0')}.png`),m=await sharp(file).metadata();
    await sharp(file).extract({left:0,top:0,width:Math.round(m.width*0.105),height:m.height}).png().toFile(join(review,`step5-${pid}-hashira-native.png`));
  }
  console.log('PASS: generated native unscaled changed-panel, tail and hashira web crops.');
}
