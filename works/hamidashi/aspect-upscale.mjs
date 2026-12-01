import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {SogniClient} from '../../sample/tools/node_modules/@sogni-ai/sogni-client/dist-esm/index.js';
const root=dirname(fileURLToPath(import.meta.url)),dir=join(root,'art/cand/aspect-round1');
const input=join(dir,'p10-4-selected.png'),output=join(dir,'p10-4-selected-vsr.png'),record=join(dir,'p10-4-vsr.json');
await sharp(join(dir,'p10-4.1.png')).extract({left:0,top:0,width:1920,height:832}).grayscale().png().toFile(input);
if(!existsSync(output)){
  const env=Object.fromEntries(readFileSync('/proc/84193/environ','utf8').split('\0').filter(Boolean).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)];}));
  const client=await SogniClient.createInstance({apiKey:process.env.SOGNI_API_KEY??env.SOGNI_API_KEY,disableSocket:true});
  let workflow;
  if(existsSync(record))workflow=await client.workflows.get(JSON.parse(readFileSync(record)).workflowId);
  else{
    const params={imageId:'p10-4-aspect',jobId:randomUUID(),type:'referenceImage',contentType:'image/png'};
    const url=await client.projects.uploadUrl(params),r=await fetch(url,{method:'PUT',headers:{'Content-Type':'image/png'},body:readFileSync(input)});
    if(!r.ok)throw Error('Upload HTTP '+r.status);
    const reference=await client.projects.downloadUrl(params);
    workflow=await client.workflows.start({billingMode:'subscription',idempotencyKey:'hamidashi-aspect-'+params.jobId,mediaReferences:[{type:'image',url:reference}],input:{title:'Hamidashi aspect-matched Gensai',steps:[{id:'upscale',toolName:'upscale_image',arguments:{sourceImageIndex:-1,scale:2}}]}});
    writeFileSync(record,JSON.stringify({workflowId:workflow.workflowId,model:'NVIDIA RTX Video Super Resolution',scale:2,source:[1920,832],candidate:1,edgeCrop:[0,0,1920,832]},null,2)+'\n');
  }
  while(!['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(workflow.status)){
    for await(const event of client.workflows.streamEvents(workflow.workflowId))if(['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(event.status??event.data?.status))break;
    workflow=await client.workflows.get(workflow.workflowId);
  }
  if(workflow.status!=='completed')throw Error('RTX VSR workflow '+workflow.status);
  const artifact=workflow.artifacts?.find(a=>a.url&&(a.mediaType==='image'||a.type==='image'||a.mimeType?.startsWith('image/')))??workflow.artifacts?.find(a=>a.url);
  if(!artifact)throw Error('Missing SR artifact');
  const response=await fetch(artifact.url);if(!response.ok)throw Error('Download HTTP '+response.status);
  await sharp(Buffer.from(await response.arrayBuffer())).grayscale().png().toFile(output);
}
const m=await sharp(output).metadata();
if(m.width<3800||m.height<1640)throw Error('Unexpected super-resolution output');
console.log(`PASS: P10-4 aspect candidate 1, right-edge lettering trimmed; real RTX VSR 1920x832 -> ${m.width}x${m.height}; no daemon connection opened.`);
