import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const round=+process.argv[2];
if(![1,2].includes(round))throw Error('Specify extra round 1 or 2');
const ids=process.argv.slice(3);
const spec=JSON.parse(readFileSync(join(root,'art/prompts.json')));
const rework=JSON.parse(readFileSync(join(root,'art/rework.json')));
mkdirSync(join(root,`art/cand/round${round}`),{recursive:true});
const previousPath=join(root,`art/cand/round${round}/previous.json`);
if(!existsSync(previousPath))writeFileSync(previousPath,JSON.stringify(spec,null,2));
const updated=[];
for(const p of spec.panels.filter(p=>ids.includes(p.id))){
  if(!rework[p.id])throw Error(`Missing rework ${p.id}`);
  const main=p.chars?.find(c=>c!=='childSouma');
  const objectOnly=['p3-5','p13-2','p14-2','p17-4','p19-4'].includes(p.id);
  const location=objectOnly||round===2?'':p.prompt.match(/^(?:The same|Rooftop).*?\. /)?.[0]??'';
  const flashback=p.prompt.includes('nostalgic')?' soft nostalgic flashback mood, lighter screentone.':'';
  p.prompt=rework[p.id]+' '+location+flashback+' Leave some uncluttered natural background at upper right for lettering. The specified expression and active pose override the character sheet pose. Single seamless illustration, edge-to-edge background, no image borders, no words, no balloons.';
  if(['p2-1','p3-5','p13-2','p14-2','p17-4','p19-4'].includes(p.id)||main==='nagui'){
    p.context=[];p.model='qwen_image_2512_lightning';
    if(objectOnly||p.id==='p2-1')p.chars=[];
  }else if(main&&main!=='nagui')p.context=[`../chars/${main}-face.png`];
  if(round===2){
    p.chars=[];
    if(['p10-1','p10-2','p10-3','p10-4','p11-2','p12-2','p13-3','p14-2'].includes(p.id)){
      p.context=[];p.model='qwen_image_2512_lightning';
    }
    if(['p6-1','p6-3'].includes(p.id)){
      p.context=['../chars/nagui-face.png'];
      delete p.model;
    }
  }
  updated.push(p);
}
writeFileSync(join(root,'art/prompts.json'),JSON.stringify(spec,null,2)+'\n');
const retry=structuredClone(spec);retry.panels=structuredClone(updated);
const retryPath=join(root,`art/cand/round${round}/prompts.json`);
const earlier=existsSync(retryPath)?JSON.parse(readFileSync(retryPath)).panels:[];
retry.panels.unshift(...earlier.filter(p=>!ids.includes(p.id)).map(p=>({...p,context:p.context?.map(v=>v.replace('../../../chars/','../chars/'))})));
retry.refs=Object.fromEntries(Object.entries(retry.refs).map(([k,v])=>[k,v.replace('../chars/','../../../chars/')]));
retry.panels.forEach(p=>{if(p.context)p.context=p.context.map(v=>v.replace('../chars/','../../../chars/'));});
writeFileSync(retryPath,JSON.stringify(retry,null,2)+'\n');
console.log(`Prepared extra round ${round}: ${updated.map(p=>p.id).join(', ')}`);
