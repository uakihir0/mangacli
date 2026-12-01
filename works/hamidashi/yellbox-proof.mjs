import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';
import assert from 'node:assert/strict';
import {pointInPolygon} from '../../src/geom/path.ts';
import {render} from '../../src/api.ts';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),ids=['p7-1','p7-3','p12-1','p16-3'];
const json=p=>JSON.parse(readFileSync(p,'utf8')),label=(w,t)=>Buffer.from('<svg width="'+w+'" height="30"><rect width="100%" height="100%" fill="white"/><text x="7" y="22" font-family="sans-serif" font-size="16">'+t+'</text></svg>');
if(process.argv.includes('--boards')){
  const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),geo=json(join(audit,'author-pm-geometry-after.json'));
  for(const id of ids){
    const balloon=doc.pages.flatMap(p=>p.panels).find(k=>k.id===id).layers.find(b=>b.balloon),g=geo.find(g=>g.id===balloon.id);
    assert.equal(balloon.as,id==='p16-3'?'shout':'yell-box');assert(g.text.length&&g.text.every(p=>pointInPolygon(p,g.panelPolygon)),id+' glyph containment');
    const pieces=[];
    for(const [i,phase] of ['before','after'].entries()){
      const dir=phase==='before'?join(audit,'cut-before'):join(root,'out/web'),layout=json(join(dir,'manga.layout.json')),p=layout.find(p=>p.panels.some(k=>k.id===id)),b=p.panels.find(k=>k.id===id).box,png=join(dir,'manga-'+String(p.geom.physical[0]).padStart(3,'0')+'.png'),m=await sharp(png).metadata(),s=m.width/p.geom.trimW;
      const left=Math.max(0,Math.floor(b.x*s)),top=Math.max(0,Math.floor(b.y*s)),width=Math.min(m.width-left,Math.ceil(b.w*s)),height=Math.min(m.height-top,Math.ceil(b.h*s));
      const crop=await sharp(png).extract({left,top,width,height}).png().toBuffer();await sharp(crop).toFile(join(audit,'yellbox-'+id+'-'+phase+'-native.png'));
      pieces.push({input:label(700,phase+' / '+id+(id==='p16-3'?' / retained shout':'')),left:i*700,top:0},{input:await sharp(crop).resize(690,740,{fit:'contain',background:'white'}).png().toBuffer(),left:i*700+5,top:30});
    }
    await sharp({create:{width:1400,height:770,channels:3,background:'#ddd'}}).composite(pieces).png().toFile(join(audit,'yellbox-'+id+'.png'));
  }
  console.log('PASS: canonical yell-box P7-1/P7-3/P12-1, retained shout P16-3; all four actual glyph paths contained; final before/after crops saved.');
}
if(process.argv.includes('--trial')){
  for(const phase of process.argv.includes('--after-only')?['after']:['before','after']){
    const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));doc.pages=doc.pages.filter(p=>['p7','p12','p16'].includes(p.id));
    for(const p of doc.pages)for(const k of p.panels){
      const b=k.layers.find(b=>b.balloon);
      if(['p7-1','p12-1','p16-1'].includes(k.id)){delete b.at;b.cut=k.id==='p7-1'?['top','left']:k.id==='p12-1'?['top','right']:{sides:['top','right','bottom'],depth:{right:0.4}};}
      if(phase==='after'&&ids.includes(k.id)){b.as='yell-box';if(k.id!=='p16-3'){delete b.fontSize;delete b.fontScale;}delete b.stroke;}
    }
    const stem='yellbox-'+phase,file=join(root,stem+'.yaml');writeFileSync(file,YAML.stringify(doc,{lineWidth:0}));
    const r=await render(file,{profile:'web',outDir:join(root,'out',stem),emit:['ir','layout'],throwOnError:false});
    writeFileSync(join(audit,stem+'-diagnostics.json'),JSON.stringify(r.diagnostics,null,2)+'\n');
    console.log(stem+': '+r.files.length+' rendered pages; '+r.failures.length+' failures.');console.log(JSON.stringify(r.diagnostics.map(d=>({code:d.code,id:d.elementId,message:d.message})),null,2));
  }
  for(const id of ids){const pieces=[];
    for(const [i,phase] of ['before','after'].entries()){
      const stem='yellbox-'+phase,dir=join(root,'out',stem),layout=json(join(dir,stem+'.layout.json')),p=layout.find(p=>p.panels.some(k=>k.id===id)),b=p.panels.find(k=>k.id===id).box,png=join(dir,stem+'-'+String(p.geom.physical[0]).padStart(3,'0')+'.png'),m=await sharp(png).metadata(),s=m.width/p.geom.trimW;
      const left=Math.max(0,Math.floor(b.x*s)),top=Math.max(0,Math.floor(b.y*s)),width=Math.min(m.width-left,Math.ceil(b.w*s)),height=Math.min(m.height-top,Math.ceil(b.h*s));
      const crop=await sharp(png).extract({left,top,width,height}).png().toBuffer();await sharp(crop).toFile(join(audit,'yellbox-'+id+'-'+phase+'-native.png'));
      pieces.push({input:label(700,phase+' / '+id),left:i*700,top:0},{input:await sharp(crop).resize(690,740,{fit:'contain',background:'white'}).png().toBuffer(),left:i*700+5,top:30});
    }
    await sharp({create:{width:1400,height:770,channels:3,background:'#ddd'}}).composite(pieces).png().toFile(join(audit,'yellbox-'+id+'-trial.png'));
  }
}
