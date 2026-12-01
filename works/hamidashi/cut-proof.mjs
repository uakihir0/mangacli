import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
import {pointInPolygon} from '../../src/geom/path.ts';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),snapshot=join(audit,'cut-before'),ids=['p2-2','p7-1','p12-1','p16-1'];
const json=p=>JSON.parse(readFileSync(p,'utf8')),save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n');
const label=(w,t)=>Buffer.from('<svg width="'+w+'" height="30"><rect width="100%" height="100%" fill="white"/><text x="7" y="22" font-family="sans-serif" font-size="16">'+t+'</text></svg>');
if(process.argv.includes('--reading')){
  const parts=[];for(const [i,p] of ['007','012','016'].entries())parts.push({input:label(600,'P'+Number(p)+' / right-to-left, then downward'),left:i*600,top:0},{input:await sharp(join(root,'out/web/manga-'+p+'.png')).resize(590,850,{fit:'contain',background:'white'}).png().toBuffer(),left:i*600+5,top:30});
  await sharp({create:{width:1800,height:880,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(audit,'cut-reading-order.png'));
}
if(process.argv.includes('--trial')){
  const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));doc.pages=doc.pages.filter(p=>['p2','p7','p12','p16'].includes(p.id));
  for(const p of doc.pages)for(const k of p.panels)if(ids.includes(k.id)&&k.id!=='p2-2'){
    const b=k.layers.find(b=>b.balloon);delete b.at;
    b.cut=k.id==='p16-1'?{sides:['top','right','bottom'],depth:{right:0.4}}:k.id==='p7-1'?['top','left']:['top','right'];
  }
  const file=join(root,'cut-trial.yaml');writeFileSync(file,YAML.stringify(doc,{lineWidth:0}));
  const out=join(root,'out/cut-trial'),r=await render(file,{profile:'web',outDir:out,emit:['ir','layout'],throwOnError:false});
  save(join(audit,'cut-trial-diagnostics.json'),r.diagnostics);
  console.log('Cut trial: '+r.files.length+' rendered pages; '+r.failures.length+' failures.');console.log(JSON.stringify(r.diagnostics.map(d=>({code:d.code,id:d.elementId,message:d.message})),null,2));
  const layouts={before:json(join(root,'out/web/manga.layout.json')),trial:r.layout};
  for(const id of ids){const pieces=[];
    for(const [i,phase] of ['before','trial'].entries()){
      const p=layouts[phase].find(p=>p.panels.some(k=>k.id===id)),b=p.panels.find(k=>k.id===id).box,png=join(phase==='before'?join(root,'out/web'):out,(phase==='before'?'manga':'cut-trial')+'-'+String(p.geom.physical[0]).padStart(3,'0')+'.png'),m=await sharp(png).metadata(),s=m.width/p.geom.trimW;
      const left=Math.max(0,Math.floor(b.x*s)),top=Math.max(0,Math.floor(b.y*s)),width=Math.min(m.width-left,Math.ceil(b.w*s)),height=Math.min(m.height-top,Math.ceil(b.h*s));
      const crop=await sharp(png).extract({left,top,width,height}).png().toBuffer();
      pieces.push({input:label(650,phase),left:650*i,top:0},{input:await sharp(crop).resize(640,710,{fit:'contain',background:'white'}).png().toBuffer(),left:650*i+5,top:30});
    }
    await sharp({create:{width:1300,height:740,channels:3,background:'#ddd'}}).composite(pieces).png().toFile(join(audit,'cut-'+id+'-trial.png'));
  }
}
if(process.argv.includes('--snapshot')){
  mkdirSync(snapshot,{recursive:true});
  for(const f of ['manga.yaml','letter.mjs','lettering.json'])copyFileSync(join(root,f),join(snapshot,f));
  for(const f of ['manga.layout.json',...['002','007','012','016'].map(n=>'manga-'+n+'.png')])copyFileSync(join(root,'out/web',f),join(snapshot,f));
  console.log('PASS: post-art, pre-cut manuscript and four canonical web pages preserved.');
}
if(process.argv.includes('--boards')){
  const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),cut=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.cut).map(b=>({panel:k.id,id:b.id,cut:b.cut,at:b.at}))));
  assert(cut.length>=3);assert(cut.some(b=>(Array.isArray(b.cut)?b.cut:b.cut.sides).length===2));assert(cut.some(b=>JSON.stringify(Array.isArray(b.cut)?b.cut:b.cut.sides)===JSON.stringify(['top','right','bottom'])));assert(cut.every(b=>b.at===undefined));
  const layouts={before:json(join(snapshot,'manga.layout.json')),after:json(join(root,'out/web/manga.layout.json'))};
  for(const b of cut){const pieces=[];
    for(const [i,phase] of ['before','after'].entries()){
      const p=layouts[phase].find(p=>p.panels.some(k=>k.id===b.panel)),box=p.panels.find(k=>k.id===b.panel).box,png=join(phase==='before'?snapshot:join(root,'out/web'),'manga-'+String(p.geom.physical[0]).padStart(3,'0')+'.png'),m=await sharp(png).metadata(),s=m.width/p.geom.trimW;
      const left=Math.max(0,Math.floor(box.x*s)),top=Math.max(0,Math.floor(box.y*s)),width=Math.min(m.width-left,Math.ceil(box.w*s)),height=Math.min(m.height-top,Math.ceil(box.h*s));
      const crop=await sharp(png).extract({left,top,width,height}).png().toBuffer();await sharp(crop).toFile(join(audit,'cut-'+b.panel+'-'+phase+'-native.png'));
      pieces.push({input:label(700,phase+' / '+b.panel),left:700*i,top:0},{input:await sharp(crop).resize(690,750,{fit:'contain',background:'white'}).png().toBuffer(),left:700*i+5,top:30});
    }
    await sharp({create:{width:1400,height:780,channels:3,background:'#ddd'}}).composite(pieces).png().toFile(join(audit,'cut-'+b.panel+'.png'));
  }
  const geometry=json(join(audit,'author-pm-geometry-after.json'));
  const glyphs=cut.map(b=>{const g=geometry.find(g=>g.id===b.id);assert(g&&g.text.length>0,b.id+' has actual glyph paths');const outside=g.text.filter(p=>!pointInPolygon(p,g.panelPolygon));assert.equal(outside.length,0,b.id+' glyph points outside actual panel');return {id:b.id,glyphPoints:g.text.length,outside:outside.length};});
  save(join(audit,'cut-adoption.json'),{cut,glyphs});console.log('PASS: '+cut.length+' explicit cut balloons, including two sides and top+right+bottom; no retained at hacks; all actual glyph path points inside panel polygons; before/after crops saved.');
}
