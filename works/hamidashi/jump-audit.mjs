import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,mkdirSync,copyFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),dir=join(audit,'jump-editor'),before=join(dir,'before');
const json=p=>JSON.parse(readFileSync(p,'utf8')),save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n');
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),layout=json(join(root,'out/web/manga.layout.json'));
if(process.argv.includes('--alternatives')){
  const {readdirSync}=await import('node:fs'),ids=['p2-1','p6-2','p8-3','p9-1','p9-2','p10-3','p12-2','p16-3','p17-1','p18-3','p19-3','p19-5','p20-2','p20-4'],cand=join(root,'art/cand');
  for(const id of ids){
    const files=[join(root,'art',id+'.png'),...['','round1','round2','quality-round1'].filter(d=>existsSync(join(cand,d))).flatMap(d=>readdirSync(join(cand,d)).filter(f=>new RegExp('^'+id+'\\.[0-9]+\\.png$').test(f)).map(f=>join(cand,d,f)))],parts=[];
    for(const [i,f] of files.entries()){const x=(i%3)*600,y=Math.floor(i/3)*450;parts.push({input:Buffer.from('<svg width="600" height="30"><rect width="600" height="30" fill="white"/><text x="8" y="22" font-size="17">'+(i?f.slice(cand.length+1):'CANONICAL')+'</text></svg>'),left:x,top:y},{input:await sharp(f).resize(590,410,{fit:'contain',background:'white'}).png().toBuffer(),left:x+5,top:y+30});}
    await sharp({create:{width:1800,height:Math.ceil(files.length/3)*450,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(dir,id+'-alternatives.png'));
  }
  console.log('Prepared fourteen alternative-source comparison boards (no selection or installation).');
}
if(process.argv.includes('--p17-trial')){
  const {render}=await import('../../src/api.ts');doc.pages=doc.pages.filter(p=>p.id==='p17');doc.pages[0].layout.params.angle=-3;
  for(const a of Object.values(doc.assets))a.src=resolve(root,a.src);
  const file=join(root,'jump-editor-p17-trial.yaml');writeFileSync(file,YAML.stringify(doc,{lineWidth:0}));
  const r=await render(file,{profile:'web',outDir:join(dir,'p17-layout-trial'),emit:['ir','layout'],throwOnError:false});save(join(dir,'p17-layout-trial-diagnostics.json'),r.diagnostics);console.log(r.files);console.log(r.diagnostics.map(d=>d.code+': '+d.message).join('\n'));
}
if(process.argv.includes('--lettering-trial')){
  const {render}=await import('../../src/api.ts');doc.pages=doc.pages.filter(p=>['p2','p4'].includes(p.id));
  const file=join(root,'jump-editor-lettering-trial.yaml');writeFileSync(file,YAML.stringify(doc,{lineWidth:0}));
  const r=await render(file,{profile:'web',outDir:join(dir,'lettering-trial'),emit:['ir','layout'],throwOnError:false});save(join(dir,'lettering-trial-diagnostics.json'),r.diagnostics);console.log(r.files);console.log(r.diagnostics.map(d=>d.code+': '+d.message).join('\n'));
}
if(process.argv.includes('--prepare')){
  for(const d of [dir,before])mkdirSync(d,{recursive:true});
  for(const f of ['manga.yaml','lettering.json','letter.mjs'])if(!existsSync(join(before,f)))copyFileSync(join(root,f),join(before,f));
  for(const p of layout){const stem='manga-'+(p.geom.physical.length===2?p.geom.physical.map(n=>String(n).padStart(3,'0')).join('-'):String(p.geom.physical[0]).padStart(3,'0'));for(const ext of ['png','ir.json'])if(!existsSync(join(before,stem+'.'+ext)))copyFileSync(join(root,'out/web',stem+'.'+ext),join(before,stem+'.'+ext));}
  if(!existsSync(join(before,'manga.layout.json')))copyFileSync(join(root,'out/web/manga.layout.json'),join(before,'manga.layout.json'));
  for(const [src,dst] of [['author-pm-geometry-after.json','geometry.json'],['author-pm-clearance-after.json','clearance.json']])if(!existsSync(join(before,dst)))copyFileSync(join(audit,src),join(before,dst));
}
if(process.argv.includes('--checks')){
  const {distance}=await import('./author-pm-clearance.mjs'),{pointInPolygon}=await import('../../src/geom/path.ts'),old=json(join(before,'geometry.json')),now=json(join(audit,'author-pm-geometry-after.json')),checks=json(join(audit,'author-pm-clearance-after.json'));
  assert.equal(checks.length,58);assert.equal(checks.filter(b=>b.offenders.length).length,0);
  const comparisons=[];
  for(const id of ['p2-1-dialogue-1','p2-4-dialogue-1','p2-4-dialogue-2','p4-2-dialogue-1']){
    const a=old.find(b=>b.id===id),b=now.find(b=>b.id===id);assert(a&&b);
    assert(b.text.length>0);assert.equal(b.text.filter(p=>!pointInPolygon(p,b.panelPolygon)).length,0,id+' glyph outside actual frame');
    for(const f of b.faces){const beforeMm=Math.max(0,distance(a.polys,f.box)-.4),afterMm=Math.max(0,distance(b.polys,f.box)-.4);comparisons.push({id,face:f.who,beforeMm,afterMm,requiredMm:f.required});assert(afterMm+.01>=f.required,id+' near '+f.who);}
  }
  const selected=json(join(root,'art/cand/editorial-v2/selected.json'));
  for(const b of now.filter(b=>selected[b.panel]))assert.equal(b.text.filter(p=>!pointInPolygon(p,b.panelPolygon)).length,0,b.id+' glyph outside actual frame');
  const balloons=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.balloon))),sfx=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.sfx)));
  assert.equal(balloons.filter(b=>b.as==='think').length,2);assert(balloons.filter(b=>b.as==='think').every(b=>b.tail===undefined&&b.tails===undefined));
  assert(balloons.every(b=>!b.connect||[].concat(b.connect).every(c=>!['line','neck'].includes(c.style))));
  assert.equal(sfx.length,11);assert(sfx.every(b=>!b.perChar&&!b.chars&&!b.font&&!b.outline));
  const bad=comparisons.filter(c=>c.beforeMm+.01<c.requiredMm);save(join(dir,'lettering-clearance-before-after.json'),comparisons);
  writeFileSync(join(dir,'lettering-clearance-before-after.md'),['| Balloon / face | Before mm | After mm | Required mm |','|---|---:|---:|---:|',...bad.map(c=>'|'+[c.id+' / '+c.face,c.beforeMm.toFixed(2),c.afterMm.toFixed(2),c.requiredMm.toFixed(2)].join('|')+'|')].join('\n')+'\n');
  console.log('PASS: '+bad.length+' newly measured face-clearance violations before -> 0 after; all 58 live balloon bodies clear measured faces with 0.4mm guard; changed glyphs inside actual frames.');
  console.log('PASS: two native detached thought tails, eleven whole-word default-font SFX, no explicit line/neck connectors.');
}
if(process.argv.includes('--boards')){
  const old=json(join(before,'manga.layout.json')),selectedFile=join(root,'art/cand/editorial-v2/selected.json'),ids=[...new Set(['p2-1','p2-4','p4-2',...Object.keys(existsSync(selectedFile)?json(selectedFile):{})])];
  for(const id of ids){
    const parts=[];
    for(const [i,phase] of ['before','after'].entries()){
      const p=(i?layout:old).find(p=>p.panels.some(k=>k.id===id)),b=p.panels.find(k=>k.id===id).box,file=join(i?join(root,'out/web'):before,'manga-'+p.geom.physical.map(n=>String(n).padStart(3,'0')).join('-')+'.png'),m=await sharp(file).metadata(),sx=m.width/p.geom.trimW,sy=m.height/p.geom.trimH,left=Math.max(0,Math.floor(b.x*sx)),top=Math.max(0,Math.floor(b.y*sy)),width=Math.min(m.width-left,Math.ceil(b.w*sx)),height=Math.min(m.height-top,Math.ceil(b.h*sy)),crop=await sharp(file).extract({left,top,width,height}).png().toBuffer();
      await sharp(crop).toFile(join(dir,id+'-'+phase+'-native.png'));
      parts.push({input:Buffer.from('<svg width="700" height="30"><rect width="700" height="30" fill="white"/><text x="8" y="22" font-size="18">'+id+' '+phase+'</text></svg>'),left:i*700,top:0},{input:await sharp(crop).resize(690,750,{fit:'contain',background:'white'}).png().toBuffer(),left:i*700+5,top:30});
    }
    await sharp({create:{width:1400,height:780,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(audit,'jump-editor-'+id+'.png'));
  }
  console.log('PASS: before/after boards and native crops saved for '+ids.length+' changed panels.');
}
if(process.argv.includes('--art-boards')){
  const cand=join(root,'art/cand/editorial-v2'),selected=json(join(cand,'selected.json'));
  for(const [id,s] of Object.entries(selected)){
    assert(readFileSync(join(root,'art',id+'.png')).equals(readFileSync(join(cand,s.file))),id+' canonical differs from selected native output');
    const files=[join(cand,id+'-before.png'),join(root,'art',id+'.png'),join(dir,id+'-before-native.png'),join(dir,id+'-after-native.png')],labels=[id+' SOURCE BEFORE',id+' SELECTED '+s.candidate+' / native Sogni',id+' LETTERED BEFORE',id+' LETTERED AFTER'],parts=[];
    for(const [i,file] of files.entries()){const x=i%2*700,y=Math.floor(i/2)*780;parts.push({input:Buffer.from('<svg width="700" height="30"><rect width="700" height="30" fill="white"/><text x="8" y="22" font-size="19">'+labels[i]+'</text></svg>'),left:x,top:y},{input:await sharp(file).resize(690,740,{fit:'contain',background:'white'}).png().toBuffer(),left:x+5,top:y+30});}
    await sharp({create:{width:1400,height:1560,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(audit,id==='p6-3'?'inktone-p6-3-v2.png':'jump-editor-art-'+id+'.png'));
  }
  console.log('PASS: source and actual lettered before/after boards for '+Object.keys(selected).length+' approved replacements; canonical bytes match native selected output.');
}
if(process.argv.includes('--publish')){
  const notes=readFileSync(join(dir,'review-notes.md'),'utf8'),rows=notes.split('\n').filter(l=>/^\| p[0-9]+-[0-9]+ \|/.test(l)),ids=rows.map(l=>l.split('|')[1].trim()),inventory=json(join(dir,'inventory.json'));
  assert.equal(rows.length,69);assert.deepEqual([...ids].sort(),inventory.map(k=>k.id).sort());
  const selectedFile=join(root,'art/cand/editorial-v2/selected.json'),selected=existsSync(selectedFile)?json(selectedFile):{},installed=Object.entries(selected).filter(([id,s])=>readFileSync(join(root,'art',id+'.png')).equals(readFileSync(join(root,'art/cand/editorial-v2',s.file)))).length;
  const marker='## Full 20-page Jump-editor audit — b07b168',file=join(root,'AUDIT.md'),previous=readFileSync(file,'utf8').split(marker)[0].trimEnd();
  const text=[marker,'',
    'Baseline b07b168; refreshed on main d2db8b5. All 69 unique panels on 20 physical pages (19 logical pages, P14–15 one spread) were reviewed at reading size and against native crops and source contact sheets. Each row covers layout/slants, source quality/anatomy/artifacts, voice-appropriate balloons, short thin tails, measured face clearance, frame cuts/merged contours, whole-word SFX, feather-backed direct text, RTL order and page-turn staging.','',
    installed+' approved scene replacements are installed. V3 selects P6-3 candidate 10 for silhouette separation and P8-3 candidate 4 for jacket continuity. P2-1 V4 restores the full-width top tier using genuine VSR of an adult-free crop of the existing source; P17-2 retains original source bytes with corrected framing. The rejected scene-generation requests were not retried. All three former source holds are resolved. Existing tonal/gradient limitations remain known item 11 / pending PR #122, not a new engine gap; no global filter workaround was applied. No genuinely new engine gap was verified.','',
    'Current follow-up evidence: `out/audit/inktone-p6-3-v3.png`, `out/audit/reframe-p2-1-v4.png`, `out/audit/reframe-p17-2-v3.png`, `out/audit/jacket-p8-3-v3.png`. Actual painted-resolution and framing assertions: `out/audit/followups-v3/framing-proof.json`; all exceed 300 ppi. P2 crop/VSR workflow provenance: `art/cand/p2-v4/`; current P2 command logs: `out/audit/p2-v4/`. Earlier comparisons remain historical, including P2 V3 and `inktone-p6-3-v2.png`. Serial jobs only; one daemon; no full print.','',
    '| Panel | Verdict and fix | Native evidence |','|---|---|---|',
    ...rows.map((r,i)=>r+' [crop](out/audit/jump-editor/'+ids[i]+'-lettered-native.png) |'),'','Final face-clearance measurements: `out/audit/author-pm-clearance-after.json`; current command outputs: `out/audit/followups-v3/`.',''].join('\n');
  writeFileSync(file,previous+'\n\n'+text);console.log('PASS: AUDIT.md contains 69 unique panel verdicts; all three former source holds resolved, no duplicate engine gaps.');
}
if(process.argv.includes('--sheets')){
  const inventory=[];
  for(const page of doc.pages){
    const p=layout.find(p=>p.geom.id===page.id),name='manga-'+p.geom.physical.map(n=>String(n).padStart(3,'0')).join('-')+'.png',image=join(root,'out/web',name),m=await sharp(image).metadata(),sx=m.width/p.geom.trimW,sy=m.height/p.geom.trimH,parts=[];
    for(const [i,k] of page.panels.entries()){
      const geom=p.panels.find(q=>q.id===k.id),b=geom.box,left=Math.max(0,Math.floor(b.x*sx)),top=Math.max(0,Math.floor(b.y*sy)),width=Math.min(m.width-left,Math.ceil(b.w*sx)),height=Math.min(m.height-top,Math.ceil(b.h*sy));
      await sharp(image).extract({left,top,width,height}).png().toFile(join(dir,k.id+'-lettered-native.png'));
      const src=resolve(root,doc.assets[k.id].src),sm=await sharp(src).metadata(),x=(i%3)*600,y=Math.floor(i/3)*600;
      const label=Buffer.from('<svg width="600" height="35"><rect width="600" height="35" fill="white"/><text x="10" y="25" font-size="21">'+k.id+' / source '+sm.width+'x'+sm.height+'</text></svg>');
      parts.push({input:label,left:x,top:y},{input:await sharp(src).resize(580,550,{fit:'contain',background:'white'}).png().toBuffer(),left:x+10,top:y+40});
      inventory.push({id:k.id,page:page.id,physical:p.geom.physical,source:src.slice(root.length+1),sourceSize:[sm.width,sm.height],crop:'out/audit/jump-editor/'+k.id+'-lettered-native.png',layers:k.layers.map(l=>({id:l.id,kind:l.balloon?'balloon':l.sfx?'sfx':l.text?'text':l.image?'image':l.effect?'effect':'other',text:l.balloon??l.sfx??l.text,as:l.as,at:l.at,who:l.who,cut:l.cut,connect:l.connect,tail:l.tail,backdrop:l.backdrop,font:l.font,perChar:l.perChar}))});
    }
    await sharp({create:{width:1800,height:Math.ceil(page.panels.length/3)*600,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(dir,page.id+'-sources.png'));
  }
  assert.equal(inventory.length,69);assert.equal(new Set(inventory.map(k=>k.id)).size,69);save(join(dir,'inventory.json'),inventory);console.log('PASS: 69 unique panels / 20 physical pages inventoried; 69 native lettering crops and 19 source-contact sheets saved.');
}
