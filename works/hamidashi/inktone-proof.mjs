import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),dir=join(root,'art/cand/inktone-round1'),before=join(audit,'inktone-before');
const json=p=>JSON.parse(readFileSync(p,'utf8')),ids=json(join(dir,'prompts.json')).panels.map(p=>p.id);
const label=(w,t)=>Buffer.from('<svg width="'+w+'" height="32"><rect width="100%" height="100%" fill="white"/><text x="8" y="23" font-family="sans-serif" font-size="17">'+t+'</text></svg>');
if(process.argv.includes('--candidates'))for(const id of ids){
  const indices=[1,2,id==='p10-3'?4:3],inputs=[join(root,'art/inktone-before',id+'.png'),...indices.map(n=>join(dir,id+'.'+n+'.png'))],parts=[];
  for(const [i,input] of inputs.entries())parts.push({input:label(500,i?('candidate '+indices[i-1]):'before / approved composition'),left:i*500,top:0},{input:await sharp(input).resize(490,620,{fit:'contain',background:'white'}).png().toBuffer(),left:i*500+5,top:32});
  await sharp({create:{width:2000,height:652,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(audit,'inktone-'+id+'-candidates.png'));
}
if(process.argv.includes('--boards')||process.argv.includes('--ready-boards')){
  const layouts={before:json(join(before,'manga.layout.json')),after:json(join(root,'out/web/manga.layout.json'))},rows=[],selectedArt=json(join(dir,'selections.json'));
  const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
  const installedIds=ids.filter(id=>{const p=selectedArt.find(p=>p.id===id),src=join(dir,p.superResolve?id+'-selected-vsr.png':p.prepared),installed=existsSync(src)&&hash(src)===hash(join(root,'art',id+'.png'));if(!process.argv.includes('--ready-boards'))assert(installed,id+' selected art actually installed');return installed;});
  for(const id of installedIds){
    const parts=[],cw=700,rh=740;
    for(const [i,phase] of ['before','after'].entries()){
      const src=join(root,phase==='before'?'art/inktone-before':'art',id+'.png');
      parts.push({input:label(cw,phase+' / source art'),left:i*cw,top:0},{input:await sharp(src).resize(cw-12,rh-40,{fit:'contain',background:'white'}).png().toBuffer(),left:i*cw+6,top:32});
      const p=layouts[phase].find(p=>p.panels.some(k=>k.id===id)),k=p.panels.find(k=>k.id===id),b=k.box,png=join(phase==='before'?before:join(root,'out/web'),'manga-'+String(p.geom.physical[0]).padStart(3,'0')+'.png'),m=await sharp(png).metadata(),scale=m.width/p.geom.trimW;
      const left=Math.max(0,Math.floor(b.x*scale)),top=Math.max(0,Math.floor(b.y*scale)),width=Math.min(m.width-left,Math.ceil(b.w*scale)),height=Math.min(m.height-top,Math.ceil(b.h*scale));
      const crop=await sharp(png).extract({left,top,width,height}).png().toBuffer();
      await sharp(crop).toFile(join(audit,'inktone-'+id+'-'+phase+'-lettered-native.png'));
      parts.push({input:label(cw,phase+' / actual panel and lettering'),left:i*cw,top:rh},{input:await sharp(crop).resize(cw-12,rh-40,{fit:'contain',background:'white'}).png().toBuffer(),left:i*cw+6,top:rh+32});
      if(phase==='after'){
        const asset=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')).assets[id];
        const s=await sharp(src).metadata(),points=k.polygon,frame={w:Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),h:Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))};
        const ratio=(s.width/s.height)/(frame.w/frame.h),ppi=Math.min(s.width/frame.w,s.height/frame.h)*25.4;
        assert(Math.max(ratio,1/ratio)<1.04,id+' aspect');assert(ppi>=300,id+' effective print ppi '+ppi);
        rows.push({id,source:[s.width,s.height],frameMm:frame,aspectMismatch:Math.max(ratio,1/ratio),effectivePpi:ppi,anchors:asset.anchors,regions:asset.regions,characters:asset.characters});
      }
    }
    await sharp({create:{width:cw*2,height:rh*2,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(audit,'inktone-'+id+'.png'));
  }
  const bodies=json(join(audit,'author-pm-clearance-after.json')),selected=bodies.filter(b=>installedIds.includes(b.panel));
  assert(selected.every(b=>!b.offenders.length));assert(selected.length>0);
  writeFileSync(join(audit,'inktone-geometry.json'),JSON.stringify({panels:rows,balloons:selected},null,2)+'\n');
  console.log('PASS: '+installedIds.length+' installed-panel before/after source + actual-lettered-panel boards; aspects within 4%, >=300 effective ppi; '+selected.length+' affected balloon bodies clear every measured face (0.4mm conservative guard).');
}
