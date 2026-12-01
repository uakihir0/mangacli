import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url));
const load=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const save=(p,d)=>writeFileSync(join(root,p),JSON.stringify(d,null,2)+'\n');
const picks={'p11-2':1,'p12-2':2,'p16-1':2,'p14-2':1};
if(process.argv.includes('--regenerated')){
  const selections=load('art/selections.json'),prompts=load('art/prompts.json');
  const quality=load('art/cand/quality-round1/prompts.json');
  const measurements=load('art/measurements.json');
  measurements['p11-2']=[['souma',735/1536,371/1024,630/1536,237/1024,244/1536,179/1024]];
  measurements['p16-1']=[['nagui',.445,.555,.14,.075,.48,.66]];
  for(const [id,n] of Object.entries(picks)){
    const candidate=`cand/quality-round1/${id}.${n}.png`;
    let image=sharp(join(root,'art',candidate));
    if(id==='p14-2')image=image.extract({left:36,top:36,width:1204,height:1204});
    await image.grayscale().png().toFile(join(root,'art',id+'.png'));
    selections[id]=candidate;
    const spec=quality.panels.find(p=>p.id===id);
    const p=prompts.panels.find(p=>p.id===id);
    Object.assign(p,spec,{model:quality.editModel,chars:[],context:[`../chars/${id==='p11-2'?'souma':'nagui'}.png`]});
    delete p.characters;
  }
  save('art/selections.json',selections);save('art/prompts.json',prompts);save('art/measurements.json',measurements);
  console.log('Published four character-context edits; remeasured Souma and Nagui mouth/face landmarks.');
}else{
  const ids=[...readFileSync(join(root,'out/lettering-review/resolution.md'),'utf8').matchAll(/^\| (p\d+-\d+) \|/gm)].map(m=>m[1]);
  const provenance={};
  for(const id of ids){
    if(id!=='p14-2'){
      copyFileSync(join(root,'art/super-resolved',id+'.png'),join(root,'art',id+'.png'));
      provenance[id]=load(`art/super-resolved/${id}.json`);
    }else provenance[id]={method:'Full-size context-edited regeneration, not crop enlargement',candidate:`cand/quality-round1/${id}.${picks[id]}.png`,edgeCrop:[36,36,1204,1204]};
  }
  save('art/quality-provenance.json',provenance);
  console.log(`Published ${ids.length-1} real RTX VSR assets and one full-size regenerated eye; canonical paths unchanged.`);
}
const sizes=load('art/source-sizes.json');
for(const id of Object.keys(sizes)){
  const m=await sharp(join(root,'art',id+'.png')).metadata();sizes[id]=[m.width,m.height];
}
save('art/source-sizes.json',sizes);
console.log('Updated source dimensions; normalized landmark fractions regenerate correctly scaled source-pixel anchors.');
