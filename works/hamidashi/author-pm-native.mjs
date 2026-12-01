import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
import {render} from '../../src/api.ts';
import {AssetRegistry} from '../../src/render/assets.ts';
import {DiagnosticBag} from '../../src/core/diagnostics.ts';
import {RasterBackend} from '../../src/render/raster.ts';
import {encodeGrayPng} from '../../src/output/encode.ts';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const targets=[];
const web=JSON.parse(readFileSync(join(root,'out/web/manga.layout.json'),'utf8')),old=JSON.parse(readFileSync(join(audit,'author-pm-before/manga.layout.json'),'utf8'));
for(const p of doc.pages)for(const k of p.panels)for(const b of k.layers)if(b.backdrop){
  const id=b.id??web.find(l=>l.geom.id===p.id).transcript.find(t=>t.panel===k.id&&t.raw===b.text)?.id;
  assert(id);targets.push({page:p.id,panel:k.id,id,kind:'backdrop',text:b.text});
}
assert.equal(targets.length,9);
for(const panel of ['p2-2','p7-1','p12-1','p16-3']){
  const p=doc.pages.find(p=>p.panels.some(k=>k.id===panel)),b=p.panels.find(k=>k.id===panel).layers.find(b=>['shout','scream'].includes(b.as));
  targets.push({page:p.id,panel,id:b.id,kind:'spike',text:b.balloon});
}
const pageArgument=process.argv.indexOf('--page'),selected=pageArgument<0?targets:targets.filter(t=>t.page===process.argv[pageArgument+1]);
assert(selected.length>0);
const pages=[...new Set(selected.map(t=>t.page))],r=await render(join(root,'manga.yaml'),{profile:'print-mono',pages,layoutOnly:true,keepLists:true,throwOnError:false});
assert(!r.diagnostics.some(d=>d.severity==='error'||d.severity==='warning'),JSON.stringify(r.diagnostics));
const defs=Object.fromEntries(Object.entries(doc.assets).map(([k,a])=>[k,{...a,src:resolve(root,a.src)}])),bag=new DiagnosticBag(),assets=new AssetRegistry(defs,{},bag,300,'error',{root});
const used=new Set(),images=n=>{if(n.kind==='image')used.add(n.assetKey);for(const c of n.children??[])images(c);};
for(const list of r.lists)images(list.root);
assert(used.size>0);await Promise.all([...used].map(key=>assets.info(key)));
assert(!bag.items.some(d=>d.severity==='error'||d.severity==='warning'),JSON.stringify(bag.items));
const dpi=600,s=dpi/25.4,backend=new RasterBackend({dpi,crop:'bleed',colorMode:'mono',toneRendering:'dots',monoLpi:60,toneCurve:'linear',monoImages:'screen',drawMarks:false,assets});
const label=(w,t)=>Buffer.from('<svg width="'+w+'" height="28"><rect width="100%" height="100%" fill="white"/><text x="8" y="20" font-family="sans-serif" font-size="15">'+t+'</text></svg>');
for(const t of selected){
  const index=r.layout.findIndex(p=>p.geom.id===t.page),p=r.layout[index],b=p.elements.find(e=>e.id===t.id).bbox,before=old.find(p=>p.geom.id===t.page).elements.find(e=>e.id===t.id).bbox;
  const pad=t.kind==='backdrop'?7:3,x0=Math.max(0,Math.min(b.x,before.x)-pad),y0=Math.max(0,Math.min(b.y,before.y)-pad),x1=Math.min(p.geom.trimW,Math.max(b.x+b.w,before.x+before.w)+pad),y1=Math.min(p.geom.trimH,Math.max(b.y+b.h,before.y+before.h)+pad);
  const bleed=Math.round(p.geom.bleed*s),sx=Math.round(p.geom.trimW*s)/p.geom.trimW,sy=Math.round(p.geom.trimH*s)/p.geom.trimH;
  const viewport={x:Math.floor(x0*sx)+bleed,y:Math.floor(y0*sy)+bleed,width:Math.ceil((x1-x0)*sx),height:Math.ceil((y1-y0)*sy)};
  const mono=await backend.renderMono(r.lists[index],viewport),png=encodeGrayPng(mono.data,mono.width,mono.height,'mono',dpi,false,{},6,mono.packed),stem='author-pm-'+t.kind+'-'+t.id;
  const afterPath=join(audit,stem+'-print-after-native.png');writeFileSync(afterPath,png);
  const m=await sharp(png).metadata();assert.equal(m.density,600);assert.equal(png[24],1);
  const printBefore=join(root,'out/print/manga-'+t.page.slice(1).padStart(3,'0')+'.png'),bp=await sharp(printBefore).extract({left:viewport.x,top:viewport.y,width:viewport.width,height:viewport.height}).png().toBuffer();
  await sharp(bp).toFile(join(audit,stem+'-print-before-native.png'));
  for(const [phase,layout,dir] of [['before',old,join(audit,'author-pm-before')],['after',web,join(root,'out/web')]]){
    const page=layout.find(p=>p.geom.id===t.page),input=join(dir,'manga-'+t.page.slice(1).padStart(3,'0')+'.png'),wm=await sharp(input).metadata(),wx=wm.width/page.geom.trimW,wy=wm.height/page.geom.trimH;
    await sharp(input).extract({left:Math.floor(x0*wx),top:Math.floor(y0*wy),width:Math.min(wm.width-Math.floor(x0*wx),Math.ceil((x1-x0)*wx)),height:Math.min(wm.height-Math.floor(y0*wy),Math.ceil((y1-y0)*wy))}).png().toFile(join(audit,stem+'-web-'+phase+'-native.png'));
  }
  console.log('PASS: '+t.id+' '+t.kind+': actual print-mono ROI '+m.width+'x'+m.height+', 600dpi, 1-bit; native web + historical aed859e print before/after crops saved.');
}
assert(!bag.items.some(d=>d.severity==='error'||d.severity==='warning'),JSON.stringify(bag.items));
writeFileSync(join(audit,'author-pm-native-targets.json'),JSON.stringify(targets,null,2)+'\n');
console.log('PASS: '+selected.filter(t=>t.kind==='backdrop').length+' text backdrops + '+selected.filter(t=>t.kind==='spike').length+' spike samples; no full print pages rendered.');
