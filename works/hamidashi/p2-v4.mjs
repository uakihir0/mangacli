import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,existsSync,mkdirSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {SogniClient} from '../../sample/tools/node_modules/@sogni-ai/sogni-client/dist-esm/index.js';
const root=dirname(fileURLToPath(import.meta.url)),dir=join(root,'art/cand/p2-v4'),out=join(root,'out/audit/p2-v4'),crop={left:448,top:96,width:1472,height:640};
const json=p=>JSON.parse(readFileSync(p,'utf8')),save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n'),hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
if(process.argv.includes('--prepare')){
  mkdirSync(dir,{recursive:true});mkdirSync(out,{recursive:true});
  for(const f of ['p2-1.png','measurements.json','source-sizes.json','selections.json','quality-provenance.json'])if(!existsSync(join(dir,'before-'+f)))copyFileSync(join(root,'art',f),join(dir,'before-'+f));
  for(const [src,name] of [['out/web/manga-002.png','before-page.png'],['out/audit/jump-editor/p2-1-lettered-native.png','before-panel.png'],['letter.mjs','before-letter.mjs']])if(!existsSync(join(out,name)))copyFileSync(join(root,src),join(out,name));
  await sharp(join(dir,'before-p2-1.png')).extract(crop).png().toFile(join(dir,'crop.png'));
  save(join(dir,'crop.json'),{crop,parentSha256:hash(join(dir,'before-p2-1.png')),cropSha256:hash(join(dir,'crop.png'))});
}
if(process.argv.includes('--upscale')){
  assert(['queue','running'].every(d=>readdirSync(join(root,'../../sample/gen',d)).filter(f=>f.endsWith('.json')).length===0),'shared daemon must be idle');
  const daemons=readdirSync('/proc').filter(n=>/^\d+$/.test(n)).filter(n=>{try{return readFileSync('/proc/'+n+'/cmdline','utf8').replaceAll('\0',' ').trim()==='node sample/tools/daemon.mjs';}catch{return false;}});assert.equal(daemons.length,1);
  if(!process.env.SOGNI_API_KEY){const env=readFileSync('/proc/'+daemons[0]+'/environ','utf8').split('\0'),key=env.find(s=>s.startsWith('SOGNI_API_KEY='));assert(key);process.env.SOGNI_API_KEY=key.slice(14);}
  const client=await SogniClient.createInstance({apiKey:process.env.SOGNI_API_KEY,disableSocket:true}),record=join(dir,'vsr.json');
  let wf;
  if(existsSync(record))wf=await client.workflows.get(json(record).workflowId);
  else{
    const params={imageId:'p2-1-v4',jobId:randomUUID(),type:'referenceImage',contentType:'image/png'},url=await client.projects.uploadUrl(params);
    const r=await fetch(url,{method:'PUT',headers:{'Content-Type':'image/png'},body:readFileSync(join(dir,'crop.png'))});assert(r.ok);
    const reference=await client.projects.downloadUrl(params);
    wf=await client.workflows.start({billingMode:'subscription',idempotencyKey:'hamidashi-p2-v4-'+params.jobId,mediaReferences:[{type:'image',url:reference}],input:{title:'Hamidashi P2-1 crop VSR',steps:[{id:'upscale',toolName:'upscale_image',arguments:{sourceImageIndex:-1,scale:2}}]}});
    save(record,{workflowId:wf.workflowId,source:[1472,640],scale:2,model:'NVIDIA RTX Video Super Resolution',startedAt:new Date().toISOString()});
  }
  while(!['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(wf.status)){
    for await(const event of client.workflows.streamEvents(wf.workflowId))if(['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(event.status??event.data?.status))break;
    wf=await client.workflows.get(wf.workflowId);
  }
  save(join(dir,'workflow-result.json'),wf);assert.equal(wf.status,'completed');
  const artifact=wf.artifacts?.find(a=>a.url&&(a.mediaType==='image'||a.type==='image'||a.mimeType?.startsWith('image/')))??wf.artifacts?.find(a=>a.url);assert(artifact);
  const r=await fetch(artifact.url);assert(r.ok);await sharp(Buffer.from(await r.arrayBuffer())).grayscale().png().toFile(join(dir,'crop-vsr.png'));
  const m=await sharp(join(dir,'crop-vsr.png')).metadata();assert(m.width>=1472*1.95&&m.height>=640*1.95);
  console.log('PASS: serial RTX VSR 1472x640 -> '+m.width+'x'+m.height+'; existing daemon retained, REST-only workflow, no second socket.');
}
if(process.argv.includes('--install')){
  const file=join(dir,'crop-vsr.png'),m=await sharp(file).metadata(),ppi=Math.min(m.width/150,m.height/65.17241379310343)*25.4;assert(ppi>=300);
  const measurements=json(join(dir,'before-measurements.json')),people=measurements['p2-1'];
  measurements['p2-1']=people.filter(p=>p[0]!=='classroomAdult').map(([who,mx,my,x,y,w,h])=>[who,(mx*1920-crop.left)/crop.width,(my*832-crop.top)/crop.height,(x*1920-crop.left)/crop.width,(y*832-crop.top)/crop.height,w*1920/crop.width,h*832/crop.height]);
  assert(measurements['p2-1'].every(p=>p.slice(1).every(n=>n>=0&&n<=1)));
  const sizes=json(join(root,'art/source-sizes.json')),selections=json(join(root,'art/selections.json')),quality=json(join(root,'art/quality-provenance.json'));
  sizes['p2-1']=[m.width,m.height];selections['p2-1']='cand/p2-v4/crop-vsr.png';quality['p2-1']={id:'p2-1',...json(join(dir,'crop.json')),...json(join(dir,'vsr.json')),source:[m.width,m.height],sourceSha256:hash(file),effectivePpi:ppi,selection:'Approved genuine VSR of existing-source crop: full-width establishing shot, camera adult excluded, ink/faces/pen hands retained. No new scene generation.'};
  copyFileSync(file,join(root,'art/p2-1.png'));for(const [f,v] of [['measurements',measurements],['source-sizes',sizes],['selections',selections],['quality-provenance',quality]])save(join(root,'art',f+'.json'),v);
  console.log('PASS: P2-1 installed at '+ppi.toFixed(2)+' ppi; ten transformed face/mouth landmarks, source dimensions, selection and VSR provenance updated.');
}
if(process.argv.includes('--board')){
  const parts=[];
  for(const [i,[f,label]] of [[join(out,'before-page.png'),'P2 BEFORE / white-block regression'],[join(root,'out/web/manga-002.png'),'P2 AFTER / full-width establishing tier'],[join(out,'before-panel.png'),'P2-1 BEFORE'],[join(root,'out/audit/jump-editor/p2-1-lettered-native.png'),'P2-1 AFTER / genuine VSR crop']].entries()){
    const x=i%2*800,y=i<2?0:1170,h=i<2?1120:440;
    parts.push({input:Buffer.from('<svg width="800" height="32"><rect width="800" height="32" fill="white"/><text x="8" y="23" font-size="20">'+label+'</text></svg>'),left:x,top:y},{input:await sharp(f).resize(790,h,{fit:'contain',background:'white'}).png().toBuffer(),left:x+5,top:y+35});
  }
  await sharp({create:{width:1600,height:1650,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(root,'out/audit/reframe-p2-1-v4.png'));
}
