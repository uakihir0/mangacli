import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {SogniClient} from '../../sample/tools/node_modules/@sogni-ai/sogni-client/dist-esm/index.js';
const root=dirname(fileURLToPath(import.meta.url));
const daemonEnv=Object.fromEntries(readFileSync(`/proc/${process.env.SOGNI_DAEMON_PID??10731}/environ`,'utf8').split('\0').filter(Boolean).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)];}));
const sogni=await SogniClient.createInstance({apiKey:process.env.SOGNI_API_KEY??daemonEnv.SOGNI_API_KEY,disableSocket:true});
const output=join(root,'art/super-resolved');mkdirSync(output,{recursive:true});
const rows=[...readFileSync(join(root,'out/lettering-review/resolution.md'),'utf8').matchAll(/^\| (p\d+-\d+) \| (\d+) \|/gm)];
const only=new Set(process.argv.slice(2));
for(const [,id,ppi] of rows){
  if(id==='p14-2'||(only.size&&!only.has(id)))continue;
  const dest=join(output,id+'.png'),record=join(output,id+'.json');
  if(existsSync(dest)){console.log(`${id}: retained completed super-resolution`);continue;}
  const source=join(root,'art',id+'.png'),m=await sharp(source).metadata();
  const scale=Math.max(2,Math.ceil(350/Number(ppi)));
  if(scale>4)throw Error(`${id}: required scale ${scale} exceeds RTX VSR maximum`);
  let workflow;
  if(existsSync(record))workflow=await sogni.workflows.get(JSON.parse(readFileSync(record)).workflowId);
  else{
    const params={imageId:id,jobId:randomUUID(),type:'referenceImage',contentType:'image/png'};
    const upload=await sogni.projects.uploadUrl(params);
    const response=await fetch(upload,{method:'PUT',headers:{'Content-Type':'image/png'},body:readFileSync(source)});
    if(!response.ok)throw Error(`Upload ${id}: HTTP ${response.status}`);
    const url=await sogni.projects.downloadUrl(params);
    workflow=await sogni.workflows.start({billingMode:'subscription',idempotencyKey:`hamidashi-vsr-${id}-${params.jobId}`,mediaReferences:[{type:'image',url}],input:{title:`Hamidashi print super-resolution ${id}`,steps:[{id:'upscale',toolName:'upscale_image',arguments:{sourceImageIndex:-1,scale}}]}});
    writeFileSync(record,JSON.stringify({workflowId:workflow.workflowId,id,model:'NVIDIA RTX Video Super Resolution',scale,source:[m.width,m.height]},null,2));
  }
  console.log(`${id}: workflow ${workflow.workflowId}, ${scale}x RTX VSR, ${workflow.status}`);
  while(!['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(workflow.status)){
    for await(const event of sogni.workflows.streamEvents(workflow.workflowId))if(['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(event.status??event.data?.status))break;
    workflow=await sogni.workflows.get(workflow.workflowId);
  }
  if(workflow.status!=='completed')throw Error(`${id}: workflow ${workflow.status}; ${JSON.stringify(workflow.error??workflow.waitingReason??'').replace(/https?:\/\/[^\s"]+/g,'[URL]')}`);
  const artifact=workflow.artifacts?.find(a=>a.url&&(a.mediaType==='image'||a.type==='image'||a.mimeType?.startsWith('image/')) )??workflow.artifacts?.find(a=>a.url);
  if(!artifact)throw Error(`${id}: completed workflow has no image artifact; top-level keys ${Object.keys(workflow)}`);
  const response=await fetch(artifact.url);if(!response.ok)throw Error(`Download ${id}: HTTP ${response.status}`);
  await sharp(Buffer.from(await response.arrayBuffer())).grayscale().png().toFile(dest);
  const after=await sharp(dest).metadata();
  if(after.width<m.width*scale*.95||after.height<m.height*scale*.95)throw Error(`${id}: unexpected super-resolution dimensions ${after.width}x${after.height}`);
  console.log(`PASS: ${id}: ${m.width}x${m.height} -> ${after.width}x${after.height}, RTX VSR ${scale}x`);
}
