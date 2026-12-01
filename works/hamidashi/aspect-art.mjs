import {readFileSync,writeFileSync,copyFileSync,existsSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url));
const load=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const save=(p,v)=>writeFileSync(join(root,p),JSON.stringify(v,null,2)+'\n');
const raw=readFileSync(join(root,'out/audit-layout.json'),'utf8'),layout=JSON.parse(raw.slice(raw.indexOf('{'))).layout;
const candidates=join(root,'art/cand/aspect-round1'),backup=join(root,'art/aspect-before');
if(process.argv.includes('--replay-void')){
  const before=YAML.parse(readFileSync(join(root,'out/audit/before/manga.yaml'),'utf8'));
  const oldLayer=before.pages.flatMap(p=>p.panels).find(p=>p.id==='p10-4').layers[0];
  const replay={mangacli:1,page:before.page,assets:{'p10-4':{src:'art/aspect-before/p10-4.png'}},pages:[{id:'p10',number:false,panels:[{id:'p10-4',box:['16mm','175.5mm','150mm','63mm'],layers:[oldLayer]}]}]};
  writeFileSync(join(root,'pr102-p10-before-replay.yaml'),YAML.stringify(replay,{lineWidth:0}));
  console.log('Saved controlled historical P10-4 image-placement replay: original 62% x 94% contain tile, original aspect art; no dialogue or diagnostic suppressions.');
}
if(process.argv.includes('--prepare')){
  mkdirSync(candidates,{recursive:true});mkdirSync(backup,{recursive:true});
  for(const file of ['measurements.json','source-sizes.json','selections.json','prompts.json','quality-provenance.json','p10-4.png','p13-3.png','p11-2.png'])if(!existsSync(join(backup,file)))copyFileSync(join(root,'art',file),join(backup,file));
  for(const id of ['p10-4','p13-3','p11-2'])if(!existsSync(join(root,'out/audit',`aspect-${id}-before.png`)))copyFileSync(join(root,'out/audit/native',id+'-after.png'),join(root,'out/audit',`aspect-${id}-before.png`));
  const all=load('art/prompts.json');
  const panels=[
    {id:'p10-4',w:2016,h:832,context:['../../../chars/gensai-face.png'],prompt:'One wide cinematic 2.4:1 flashback panel inside an old Japanese calligraphy workshop. The SAME kind elderly Gensai from the tight reference: bald crown, wispy white side hair, round black-rim glasses, bushy white eyebrows, broad white moustache and pointed white beard, black kimono collar. Head and upper shoulders at the LEFT THIRD, facing slightly toward the viewer and right, eyes gently smiling behind the round glasses and a clear warm open smile. Preserve the entire head, both spectacles, smiling mouth and beard tip, all well inside the image. The portrait takes only the left 48 percent of this very wide composition. On the RIGHT, continue the real workshop scenery edge to edge: softly drawn wooden shoji lattice, a paper-scroll shelf and a lightly toned plaster wall. Keep the lower-detail wall and shelves in the right third behind later lettering, not a blank white rectangle. Quiet affectionate memory, monochrome ink and restrained gray screentone, no sepia. Change the camera from the reference crop into this WIDE scene, never repeat a character sheet. No extra people. One full-frame scene, no text, no speech bubbles, no sound effects, no borders, no frames.'},
    {id:'p13-3',w:1536,h:1216,context:['../../../chars/souma-face.png'],prompt:'One 1.26:1 head-and-shoulders action close-up of the SAME teenage Souma from the reference: spiky black hair, long-tailed WHITE headband, black ink smudge on his cheek, open BLACK gakuran jacket over white T-shirt. He is shouting his fierce determined declaration with both eyes wide and his mouth fully open, teeth visible. Complete expressive face on the LEFT THIRD, both eyes, mouth, jaw, cheek smudge and headband fully visible. His hair begins below the top quarter, face and shoulders stay in the left half, never cut through an eye or mouth at any edge. Right half continues the actual moonlit Japanese residential street: dark open night sky, low tiled roof and fine overhead wires. Keep those right-side roof and sky details quieter for later lettering. No hands in this head-and-shoulders close-up, no brush across his face. Strong shonen G-pen linework, monochrome black fills and gray screentone, match the character reference identity but change smiling expression to a fierce open-mouth shout. One full-frame scene, no words, no lettering, no balloons, no frames, no character sheet.'}
  ];
  panels.push({id:'p11-2',w:1248,h:1312,context:['../../../chars/souma-face.png'],prompt:'One near-square portrait manga panel on the moonlit Japanese residential street. The SAME Souma as the reference: spiky black hair, long-tailed WHITE headband, ink smudge on cheek, open BLACK gakuran and white T-shirt. Worried shocked face in the upper RIGHT, looking down. EXACTLY TWO anatomically connected arms and TWO complete hands entirely inside the central 80 percent, with generous clearance from all four image edges. His LEFT hand opens palm upward at lower center-left, five complete fingers and every fingertip visible. His RIGHT hand grips ONE wooden calligraphy brush shaft at lower center-right. Tiny black ink beads leave his open palm and stream toward the shaft. Keep both hands and forearms away from the edges, do NOT crop fingers or wrists. Upper LEFT quarter continues low tiled roof, wires and dark night sky for later monologue lettering. No brush behind his back, no extra hands, no extra people. One full-frame scene, crisp black ink and gray screentone. No words, no balloons, no frames, no character sheet.'});
  save('art/cand/aspect-round1/prompts.json',{style:all.style,model:all.model,editModel:'qwen_image_edit_2511_lightning_8bit',steps:4,guidance:1,panels});
  console.log('Prepared two aspect-matched context edits; current art, metadata and native before crops preserved.');
}
if(process.argv.includes('--audit')){
  const rows=[];
  for(const page of layout)for(const panel of page.panels){
    const m=await sharp(join(root,'art',panel.id+'.png')).metadata(),b=panel.box;
    const art=m.width/m.height,frame=b.w/b.h,ratio=Math.max(art/frame,frame/art);
    rows.push({id:panel.id,source:[m.width,m.height],frame:[b.w,b.h],artAspect:art,frameAspect:frame,mismatch:ratio,over25Percent:ratio>1.25});
  }
  const phase=process.argv.includes('--after')?'after':'before';
  save(`out/audit/aspect-${phase}.json`,rows);
  writeFileSync(join(root,`out/audit/aspect-${phase}.md`),'| Panel | Source px | Art aspect | Frame bbox mm | Frame aspect | Ratio mismatch |\n|---|---:|---:|---:|---:|---:|\n'+rows.map(r=>`| ${r.id} | ${r.source.join('×')} | ${r.artAspect.toFixed(3)} | ${r.frame.map(n=>n.toFixed(2)).join('×')} | ${r.frameAspect.toFixed(3)} | ${r.mismatch.toFixed(3)}×${r.over25Percent?' **>25%**':''} |`).join('\n')+'\n');
  for(const r of rows.filter(r=>r.over25Percent)){
    const source=await sharp(join(root,'art',r.id+'.png')).resize({width:500,height:400,fit:'inside'}).toBuffer();
    const panel=await sharp(join(root,'out/audit/native',r.id+'-after.png')).resize({width:500,height:400,fit:'inside'}).toBuffer();
    const label=Buffer.from(`<svg width="1000" height="32"><text x="10" y="23" font-size="18">${r.id} SOURCE ${r.source.join('x')} / FRAME ${r.frameAspect.toFixed(2)} / mismatch ${r.mismatch.toFixed(2)}x</text></svg>`);
    await sharp({create:{width:1000,height:432,channels:3,background:'white'}}).composite([{input:label,left:0,top:0},{input:source,left:0,top:32},{input:panel,left:500,top:32}]).png().toFile(join(root,'out/audit',`aspect-${r.id}-${phase}-comparison.png`));
  }
  console.log(`Aspect audit: ${rows.length} panels; ${rows.filter(r=>r.over25Percent).length} over 25%; full table and source/frame comparison boards saved (${phase}).`);
}
