import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit');
const raw=readFileSync(join(root,'out/audit-layout.json'),'utf8'),layout=JSON.parse(raw.slice(raw.indexOf('{'))).layout;
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const index=JSON.parse(readFileSync(join(out,'editor-proof.json'),'utf8'));
const board=async(files,file,label)=>{
  const m=await Promise.all(files.map(f=>sharp(f).metadata()));
  const width=m.reduce((w,v)=>w+v.width,0),height=Math.max(...m.map(v=>v.height))+30;
  let left=0;const layers=[{input:Buffer.from(`<svg width="${width}" height="30"><text x="8" y="22" font-size="18">${label}</text></svg>`),left:0,top:0}];
  for(let i=0;i<files.length;i++){layers.push({input:files[i],left,top:30});left+=m[i].width;}
  await sharp({create:{width,height,channels:3,background:'white'}}).composite(layers).png().toFile(join(out,file));
};
for(const id of ['p10-4','p13-3','p11-2']){
  const after=join(out,`aspect-${id}-after.png`);copyFileSync(join(out,'native',id+'-after.png'),after);
  await board([join(out,`aspect-${id}-before.png`),after],`aspect-${id}-before-after.png`,id+' BEFORE / AFTER; native unresized pixels');
}
for(const n of ['010','011'])copyFileSync(join(root,'out/web',`manga-${n}.png`),join(out,`pr105-p${Number(n)}-web.png`));
const crop=async(page,bbox,name)=>{
  const n=page.id==='p14'?'014-015':page.id.slice(1).padStart(3,'0'),file=join(root,'out/web',`manga-${n}.png`),m=await sharp(file).metadata(),sx=m.width/page.trim[0],sy=m.height/page.trim[1];
  const left=Math.max(0,Math.floor((bbox.x-2)*sx)),top=Math.max(0,Math.floor((bbox.y-2)*sy)),width=Math.min(m.width-left,Math.ceil((bbox.w+4)*sx)),height=Math.min(m.height-top,Math.ceil((bbox.h+4)*sy));
  await sharp(file).extract({left,top,width,height}).png().toFile(join(out,name));
};
const kana=[],outlines=[];
for(const page of layout){
  const manuscript=doc.pages.find(p=>p.id===page.id),balloons=new Map(manuscript.panels.flatMap(p=>p.layers.filter(l=>l.balloon).map(l=>[l.id,l])));
  for(const e of page.elements){
    const b=balloons.get(e.id);
    if(b&&/[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]/.test(b.balloon)){
      const file=e.id+'-small-kana.png';await crop(page,e.bbox,file);kana.push({id:e.id,text:b.balloon,crop:file});
    }
    if(e.type==='text'||e.type==='hashira'||b?.textOutline){
      const file=e.id+'-outlined-text.png';await crop(page,e.bbox,file);outlines.push({id:e.id,type:e.type,crop:file});
    }
  }
}
for(const [items,prefix] of [[index.sfx,'editor-sfx-review'],[outlines,'editor-outline-review'],[kana,'editor-small-kana-review'],[index.captions.map(crop=>({id:crop,crop})),'editor-caption-review'],[index.reactions.map(crop=>({id:crop,crop})),'editor-reaction-review']]){
  for(let i=0;i<items.length;i+=3)await board(items.slice(i,i+3).map(e=>join(out,e.crop)),`${prefix}-${i/3+1}.png`,items.slice(i,i+3).map(e=>e.id).join(' / ')+'; native pixels');
}
const ratios=JSON.parse(readFileSync(join(out,'aspect-after.json'),'utf8'));
const ppi=Object.fromEntries(['p10-4','p13-3','p11-2'].map(id=>{const r=ratios.find(v=>v.id===id);return [id,Math.min(r.source[0]/r.frame[0],r.source[1]/r.frame[1])*25.4];}));
if(Object.values(ppi).some(p=>p<350))throw Error('Regenerated art below 350 effective ppi');
writeFileSync(join(out,'editor-final-evidence.json'),JSON.stringify({smallKana:kana,outlinedText:outlines,regeneratedEffectivePpi:ppi},null,2)+'\n');
console.log(`PASS: all three aspect-matched replacements exceed 350 effective ppi: ${Object.entries(ppi).map(([k,v])=>k+' '+v.toFixed(1)).join(', ')}.`);
console.log(`Saved native before/after art boards, P10/P11 margin proofs, ${kana.length} small-kana balloons and ${outlines.length} text/hashira/monologue crops, plus all 11 SFX in native review boards.`);
