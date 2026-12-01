import {readFileSync,writeFileSync,copyFileSync,existsSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/final-tone');
if(process.argv.includes('--prepare')){
  mkdirSync(out,{recursive:true});mkdirSync(join(out,'before'),{recursive:true});
  for(const f of readdirSync(join(root,'out/web')).filter(f=>f.endsWith('.png')||f.endsWith('.json')))if(!existsSync(join(out,'before',f)))copyFileSync(join(root,'out/web',f),join(out,'before',f));
  for(const f of ['manga.yaml','letter.mjs','AUDIT.md'])if(!existsSync(join(out,'before',f)))copyFileSync(join(root,f),join(out,'before',f));
}
if(process.argv.includes('--boards')){
  for(const n of [6,10,17]){
    const name='manga-'+String(n).padStart(3,'0')+'.png',parts=[];
    for(const [i,[file,label]] of [[join(out,'before',name),'BEFORE / no native finish'],[join(root,'out/web',name),'AFTER / native manga finish']].entries())parts.push({input:Buffer.from('<svg width="850" height="35"><rect width="850" height="35" fill="white"/><text x="8" y="25" font-size="21">P'+n+' '+label+'</text></svg>'),left:i*850,top:0},{input:await sharp(file).resize(840,1190,{fit:'contain',background:'white'}).png().toBuffer(),left:i*850+5,top:35});
    await sharp({create:{width:1700,height:1230,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,'tone-p'+n+'.png'));
  }
}
if(process.argv.includes('--print-crops')){
  const only=process.argv.find(v=>v.startsWith('--page='))?.slice(7);
  const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),layout=JSON.parse(readFileSync(join(root,'out/web/manga.layout.json'),'utf8')),inventory=[];
  mkdirSync(join(out,'panels'),{recursive:true});
  for(const page of layout){
    if(only&&page.geom.id!==only)continue;
    const logical=page.geom.physical[0],files=page.geom.physical.map(n=>join(root,'out/print/manga-'+String(n).padStart(3,'0')+'.png'));
    const started=Date.parse(JSON.parse(readFileSync(join(root,'out/lettering-review/step5-print-status.json'))).startedAt);
    for(const f of files)assert(statSync(f).mtimeMs>=started,'Stale print input: '+f);
    let full;
    if(files.length===1)full=await sharp(files[0]).png().toBuffer();
    else{const ms=await Promise.all(files.map(f=>sharp(f).metadata())),bleed=Math.round(3*600/25.4),left=await sharp(files[1]).extract({left:0,top:0,width:ms[1].width-bleed,height:ms[1].height}).png().toBuffer(),right=await sharp(files[0]).extract({left:bleed,top:0,width:ms[0].width-bleed,height:ms[0].height}).png().toBuffer();full=await sharp({create:{width:ms[0].width+ms[1].width-2*bleed,height:ms[0].height,channels:3,background:'white'}}).composite([{input:left,left:0,top:0},{input:right,left:ms[1].width-bleed,top:0}]).png().toBuffer();}
    const m=await sharp(full).metadata(),sx=m.width/(page.geom.trimW+6),sy=m.height/(page.geom.trimH+6),tiles=[];
    for(const [i,k] of page.panels.entries()){
      const b=k.box,left=Math.max(0,Math.floor((b.x+3)*sx)),top=Math.max(0,Math.floor((b.y+3)*sy)),width=Math.min(m.width-left,Math.floor(b.w*sx)),height=Math.min(m.height-top,Math.floor(b.h*sy)),file=join(out,'panels',k.id+'.png');
      await sharp(full).extract({left,top,width,height}).withMetadata({density:600}).png().toFile(file);
      const label=Buffer.from('<svg width="700" height="28"><rect width="700" height="28" fill="white"/><text x="8" y="21" font-size="18">'+k.id+' / 600 dpi source crop</text></svg>');
      tiles.push({input:label,left:i%3*700,top:Math.floor(i/3)*730},{input:await sharp(file).resize(690,690,{fit:'contain',background:'white'}).png().toBuffer(),left:i%3*700+5,top:Math.floor(i/3)*730+30});
      inventory.push({id:k.id,page:page.geom.id,physical:page.geom.physical,crop:'out/final-tone/panels/'+k.id+'.png'});
    }
    await sharp({create:{width:2100,height:Math.ceil(page.panels.length/3)*730,channels:3,background:'#ddd'}}).composite(tiles).png().toFile(join(out,page.geom.id+'-print-review.png'));
  }
  if(!only){assert.equal(inventory.length,69);writeFileSync(join(out,'inventory.json'),JSON.stringify(inventory,null,2)+'\n');console.log('PASS: 69 native panel crops extracted from fresh 600 dpi print; 19 review sheets saved.');}
}
if(process.argv.includes('--sky-crop')){
  const file=join(out,'panels/p14-1.png'),status=JSON.parse(readFileSync(join(root,'out/lettering-review/step5-print-status.json')));
  assert.equal(status.status,'completed');
  assert(statSync(file).mtimeMs>=Date.parse(status.startedAt),'Stale P14-15 panel crop');
  await sharp(file).extract({left:1200,top:0,width:2640,height:1920}).withMetadata({density:600}).png({colours:2}).toFile(join(out,'p14-15-sky-600dpi.png'));
  console.log('PASS: fresh P14-15 sky/Moon/silhouette crop saved at unresized native 600 dpi.');
}
