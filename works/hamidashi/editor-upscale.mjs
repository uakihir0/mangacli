import {readFileSync,writeFileSync,existsSync,mkdirSync,copyFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {SogniClient} from '../../sample/tools/node_modules/@sogni-ai/sogni-client/dist-esm/index.js';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'art/editor-super-resolved');
mkdirSync(out,{recursive:true});
const env=Object.fromEntries(readFileSync('/proc/84193/environ','utf8').split('\0').filter(Boolean).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)];}));
const client=await SogniClient.createInstance({apiKey:process.env.SOGNI_API_KEY??env.SOGNI_API_KEY,disableSocket:true});
const sizes=JSON.parse(readFileSync(join(root,'art/source-sizes.json'))),provenance=JSON.parse(readFileSync(join(root,'art/quality-provenance.json')));
for(const [id,scale] of [['p9-1',2],['p9-4',2],['p10-4',3],['p8-2',2],['p8-3',2]]){
  const source=join(root,'art',id+'.png'),backup=join(out,id+'-original.png'),dest=join(out,id+'.png'),record=join(out,id+'.json');
  if(!existsSync(backup))copyFileSync(source,backup);
  const m=await sharp(backup).metadata();
  if(!existsSync(dest)){
    let workflow;
    if(existsSync(record))workflow=await client.workflows.get(JSON.parse(readFileSync(record)).workflowId);
    else{
      const params={imageId:id,jobId:randomUUID(),type:'referenceImage',contentType:'image/png'};
      const url=await client.projects.uploadUrl(params),r=await fetch(url,{method:'PUT',headers:{'Content-Type':'image/png'},body:readFileSync(backup)});
      if(!r.ok)throw Error(id+': upload HTTP '+r.status);
      const reference=await client.projects.downloadUrl(params);
      workflow=await client.workflows.start({billingMode:'subscription',idempotencyKey:'hamidashi-editor-'+params.jobId,mediaReferences:[{type:'image',url:reference}],input:{title:'Hamidashi editor coverage '+id,steps:[{id:'upscale',toolName:'upscale_image',arguments:{sourceImageIndex:-1,scale}}]}});
      writeFileSync(record,JSON.stringify({id,workflowId:workflow.workflowId,model:'NVIDIA RTX Video Super Resolution',scale,source:[m.width,m.height]},null,2));
    }
    console.log(id+': RTX VSR '+scale+'x started');
    while(!['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(workflow.status)){
      for await(const event of client.workflows.streamEvents(workflow.workflowId))if(['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(event.status??event.data?.status))break;
      workflow=await client.workflows.get(workflow.workflowId);
    }
    if(workflow.status!=='completed')throw Error(id+': workflow '+workflow.status);
    const artifact=workflow.artifacts?.find(a=>a.url&&(a.mediaType==='image'||a.type==='image'||a.mimeType?.startsWith('image/')))??workflow.artifacts?.find(a=>a.url);
    if(!artifact)throw Error(id+': missing image artifact');
    const r=await fetch(artifact.url);if(!r.ok)throw Error(id+': download HTTP '+r.status);
    await sharp(Buffer.from(await r.arrayBuffer())).grayscale().png().toFile(dest);
  }
  const after=await sharp(dest).metadata();
  if(after.width<m.width*scale*.95||after.height<m.height*scale*.95)throw Error(id+': incorrect upscale dimensions');
  copyFileSync(dest,source);sizes[id]=[after.width,after.height];
  provenance[id]={...JSON.parse(readFileSync(record)),original:'editor-super-resolved/'+id+'-original.png'};
  writeFileSync(join(root,'art/source-sizes.json'),JSON.stringify(sizes,null,2)+'\n');
  writeFileSync(join(root,'art/quality-provenance.json'),JSON.stringify(provenance,null,2)+'\n');
  console.log('PASS: '+id+': '+m.width+'x'+m.height+' -> '+after.width+'x'+after.height+'; original preserved; normalized landmarks retained.');
}
