import sharp from 'sharp';
import {readFileSync,writeFileSync,readdirSync,copyFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit');
const before=join(out,'before');
const snapshot=!process.argv.includes('--after');
if(process.argv.includes('--thoughts')){
  for(const [p,b] of [['008',[.65,.08,.3,.27]],['019',[.64,.28,.3,.27]]]){
    const f=join(root,'out/web',`manga-${p}.png`),m=await sharp(f).metadata();
    await sharp(f).extract({left:Math.floor(b[0]*m.width),top:Math.floor(b[1]*m.height),width:Math.floor(b[2]*m.width),height:Math.floor(b[3]*m.height)}).png().toFile(join(out,`pr88-${p}-native.png`));
  }
  console.log('Saved native PR88 thought-cloud proofs for P8-1 and P19-3. P3-4 is a monologue, not a cloud.');
  process.exit(0);
}
if(process.argv.includes('--evidence')){
  const compare=async(files,target,label)=>{
    const metas=await Promise.all(files.map(f=>sharp(f).metadata()));
    let x=0;const inputs=[];
    for(let i=0;i<files.length;i++){inputs.push({input:files[i],left:x,top:30});x+=metas[i].width;}
    inputs.unshift({input:Buffer.from(`<svg width="${x}" height="30"><text x="8" y="22" font-size="17">${label}</text></svg>`),left:0,top:0});
    await sharp({create:{width:x,height:Math.max(...metas.map(m=>m.height))+30,channels:3,background:'white'}}).composite(inputs).png().toFile(join(out,target));
  };
  await compare([join(out,'bold-014-015.png'),join(out,'native/p14-1-after.png')],'gap-01.png','G1 history: pre-fix trial / final with upstream #103 and intended rim; native pixels');
  await compare(['p3-2.png','p3-2-after.png'].map(f=>join(out,'native',f)),'gap-02.png','M1 fixed: independent balloons / connected speech, P3-2, native pixels');
  await compare(['monologue-before.png','monologue-after.png'].map(f=>join(out,f)),'gap-03.png','M2 fixed: heavy halo / restrained keyline, P11-2, native pixels');
  await compare(['shout-before.png','shout-after.png'].map(f=>join(out,f)),'gap-04.png','M3 fixed: suppressed hierarchy / stronger type, P12-1, native pixels');
  await compare(['p2-2-after.png','p16-3-after.png'].map(f=>join(out,'native',f)),'gap-05.png','SPEC-3: deliberate frame cuts, intact lettering; TEXT_CLIPPED tests body bbox, not glyphs, native pixels');
  for(let n=0;n<19;n+=4){
    const files=readdirSync(join(root,'out/web')).filter(f=>/^manga-.*\.png$/.test(f)).sort().slice(n,n+4),inputs=[];
    for(const [i,f] of files.entries()){
      inputs.push({input:await sharp(join(root,'out/web',f)).resize(700,1000,{fit:'contain',background:'white'}).png().toBuffer(),left:(i%2)*712,top:Math.floor(i/2)*1040+30});
      inputs.push({input:Buffer.from(`<svg width="700" height="30"><text x="8" y="22" font-size="20">${f}</text></svg>`),left:(i%2)*712,top:Math.floor(i/2)*1040});
    }
    await sharp({create:{width:1412,height:2070,channels:3,background:'white'}}).composite(inputs).png().toFile(join(out,`reading-${n/4+1}.png`));
  }
  console.log('Saved gap-01..05.png (native evidence) and five reading boards covering every page.');
  process.exit(0);
}
if(process.argv.includes('--failed-bold')){
  for(const [p,b] of [['001',[.36,.07,.57,.16]],['014-015',[.55,.04,.4,.48]]]){
    const f=join(root,'out/web',`manga-${p}.png`),m=await sharp(f).metadata();
    const area={left:Math.floor(b[0]*m.width),top:Math.floor(b[1]*m.height),width:Math.floor(b[2]*m.width),height:Math.floor(b[3]*m.height)};
    const crops=await Promise.all([join(before,`manga-${p}.png`),f].map(file=>sharp(file).extract(area).png().toBuffer()));
    await sharp({create:{width:area.width*2,height:area.height+28,channels:3,background:'white'}}).composite([{input:Buffer.from(`<svg width="${area.width*2}" height="28"><text x="8" y="20" font-size="18">plain (left) / bold markup (right), native pixels</text></svg>`),top:0,left:0},...crops.map((input,i)=>({input,top:28,left:i*area.width}))]).png().toFile(join(out,`bold-${p}.png`));
  }
  console.log('Saved native plain/bold comparisons before restoring plain lettering.');
  process.exit(0);
}
if(snapshot){
  for(const f of readdirSync(join(root,'out/web')).filter(f=>/^manga-.*\.(png|json)$/.test(f)))if(!existsSync(join(before,f)))copyFileSync(join(root,'out/web',f),join(before,f));
  for(const f of ['manga.yaml','letter.mjs','lettering.json'])if(!existsSync(join(before,f)))copyFileSync(join(root,f),join(before,f));
}
const layoutText=readFileSync(join(root,'out/audit-layout.json'),'utf8');
const layout=JSON.parse(layoutText.slice(layoutText.indexOf('{'))).layout;
const index=[];
for(const page of layout){
  const name=page.id==='p14'?'014-015':page.id.slice(1).padStart(3,'0');
  const file=join(snapshot?before:join(root,'out/web'),`manga-${name}.png`),m=await sharp(file).metadata();
  for(const panel of page.panels){
    const b=panel.box,sx=m.width/page.trim[0],sy=m.height/page.trim[1];
    const left=Math.max(0,Math.floor(b.x*sx)),top=Math.max(0,Math.floor(b.y*sy));
    const width=Math.min(m.width-left,Math.ceil(b.w*sx)),height=Math.min(m.height-top,Math.ceil(b.h*sy));
    await sharp(file).extract({left,top,width,height}).png().toFile(join(out,'native',`${panel.id}${snapshot?'':'-after'}.png`));
    index.push({panel:panel.id,page:name,left,top,width,height});
  }
}
writeFileSync(join(out,`panel-crops${snapshot?'':'-after'}.json`),JSON.stringify(index,null,2)+'\n');
const crops=[
  ['title','001',[.36,.07,.57,.16]],
  ['monologue','011',[.52,.42,.24,.18]],
  ['shout','012',[.62,.11,.25,.21]],
  ['connection','003',[.30,.06,.20,.30]],
  ['hiyori','009',[.51,.73,.38,.18]],
  ['flashback','010',[.06,.06,.44,.30]],
  ['spelling','003',[.30,.54,.19,.08]],
];
for(const [id,p,b] of crops){
  const file=join(snapshot?before:join(root,'out/web'),`manga-${p}.png`),m=await sharp(file).metadata();
  await sharp(file).extract({left:Math.floor(b[0]*m.width),top:Math.floor(b[1]*m.height),width:Math.floor(b[2]*m.width),height:Math.floor(b[3]*m.height)}).png().toFile(join(out,`${id}${snapshot?'-before':'-after'}.png`));
}
console.log(`Saved ${index.length} native, unresized panel crops and seven targeted details (${snapshot?'before':'after'}).`);
