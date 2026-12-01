import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url));
const load=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const save=(p,v)=>writeFileSync(join(root,p),JSON.stringify(v,null,2)+'\n');
const picks={
  'p10-4':{who:'gensai',candidate:1,file:'p10-4-selected-vsr.png',mouth:[920,1020],face:[290,40,1370,1540],edgeCrop:[0,0,1920,832]},
  'p13-3':{who:'souma',candidate:2,file:'p13-3.2.png',mouth:[430,730],face:[50,250,720,680]},
  'p11-2':{who:'souma',candidate:2,file:'p11-2.2.png',mouth:[870,445],face:[650,230,500,340]}
};
const sizes=load('art/source-sizes.json'),measurements=load('art/measurements.json'),selections=load('art/selections.json'),prompts=load('art/prompts.json'),provenance=load('art/quality-provenance.json'),spec=load('art/cand/aspect-round1/prompts.json');
const published={};
for(const [id,p] of Object.entries(picks)){
  const selected='cand/aspect-round1/'+p.file,dest=join(root,'art',id+'.png');
  await sharp(join(root,'art',selected)).grayscale().png().toFile(dest);
  const m=await sharp(dest).metadata(),[x,y,w,h]=p.face;
  sizes[id]=[m.width,m.height];
  measurements[id]=[[p.who,p.mouth[0]/m.width,p.mouth[1]/m.height,x/m.width,y/m.height,w/m.width,h/m.height]];
  selections[id]=`cand/aspect-round1/${id}.${p.candidate}.png`;
  const sourceSpec=spec.panels.find(panel=>panel.id===id);
  Object.assign(prompts.panels.find(panel=>panel.id===id),sourceSpec,{model:spec.editModel,chars:[],context:[`../chars/${p.who}-face.png`]});
  const sha256=createHash('sha256').update(readFileSync(dest)).digest('hex');
  const record={method:'Aspect-matched Sogni context-edit regeneration',candidate:selections[id],selected,dimensions:sizes[id],mouth:p.mouth,face:p.face,sha256,...(p.edgeCrop?{edgeCrop:p.edgeCrop,superResolution:load('art/cand/aspect-round1/p10-4-vsr.json')}:{}),original:'aspect-before/'+id+'.png'};
  provenance[id]=record;published[id]=record;
  console.log(`Published ${id} candidate ${p.candidate}: ${m.width}x${m.height}; mouth/face remeasured in source pixels.`);
}
save('art/source-sizes.json',sizes);save('art/measurements.json',measurements);save('art/selections.json',selections);save('art/prompts.json',prompts);save('art/quality-provenance.json',provenance);save('art/cand/aspect-round1/published.json',published);
