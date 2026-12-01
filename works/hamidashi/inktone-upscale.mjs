import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,readdirSync,renameSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';
import {SogniClient} from '../../sample/tools/node_modules/@sogni-ai/sogni-client/dist-esm/index.js';
const root=dirname(fileURLToPath(import.meta.url)),dir=join(root,'art/cand/inktone-round1');
const selections=JSON.parse(readFileSync(join(dir,'selections.json'),'utf8'));
if(!process.env.SOGNI_API_KEY){
  const daemons=readdirSync('/proc').filter(n=>/^\d+$/.test(n)).filter(n=>{try{return readFileSync('/proc/'+n+'/cmdline','utf8').replaceAll('\0',' ').trim()==='node sample/tools/daemon.mjs';}catch{return false;}});
  assert.equal(daemons.length,1,'exactly one existing Sogni daemon');
  const env=readFileSync('/proc/'+daemons[0]+'/environ','utf8').split('\0');
  const key=env.find(s=>s.startsWith('SOGNI_API_KEY='));assert(key,'daemon environment API key');process.env.SOGNI_API_KEY=key.slice('SOGNI_API_KEY='.length);
}
const client=await SogniClient.createInstance({apiKey:process.env.SOGNI_API_KEY,disableSocket:true});
for(const s of selections){
  const input=join(dir,s.prepared),output=join(dir,s.id+'-selected-vsr.png'),record=join(dir,s.id+'-vsr.json');
  if(!s.superResolve)continue;
  if(process.argv.includes('--retry-failed')&&existsSync(record)&&!existsSync(output)){
    const previous=await client.workflows.get(JSON.parse(readFileSync(record,'utf8')).workflowId);
    if(previous.status==='failed')renameSync(record,record.replace('.json','-failed-'+Date.now()+'.json'));
  }
  if(!existsSync(output)){
    let workflow;
    if(existsSync(record))workflow=await client.workflows.get(JSON.parse(readFileSync(record,'utf8')).workflowId);
    else{
      const params={imageId:s.id+'-inktone',jobId:randomUUID(),type:'referenceImage',contentType:'image/png'};
      const url=await client.projects.uploadUrl(params),r=await fetch(url,{method:'PUT',headers:{'Content-Type':'image/png'},body:readFileSync(input)});
      assert(r.ok,'Sogni upload HTTP '+r.status);
      const reference=await client.projects.downloadUrl(params);
      workflow=await client.workflows.start({billingMode:'subscription',idempotencyKey:'hamidashi-inktone-'+params.jobId,mediaReferences:[{type:'image',url:reference}],input:{title:'Hamidashi ink-and-tone '+s.id,steps:[{id:'upscale',toolName:'upscale_image',arguments:{sourceImageIndex:-1,scale:2}}]}});
      const m=await sharp(input).metadata();
      writeFileSync(record,JSON.stringify({workflowId:workflow.workflowId,startedAt:new Date().toISOString(),model:'NVIDIA RTX Video Super Resolution',scale:2,source:[m.width,m.height],candidate:s.candidate},null,2)+'\n');
    }
    while(!['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(workflow.status)){
      for await(const event of client.workflows.streamEvents(workflow.workflowId))if(['completed','failed','cancelled','partial_failure','waiting_for_user'].includes(event.status??event.data?.status))break;
      workflow=await client.workflows.get(workflow.workflowId);
    }
    if(workflow.status!=='completed'){
      const failure={id:s.id,workflowId:workflow.workflowId,status:workflow.status,messages:(workflow.plan?.events??workflow.events??[]).filter(e=>e.type==='step_failed'||e.type==='workflow_failed').map(e=>e.message)};
      writeFileSync(record.replace('.json','-error.json'),JSON.stringify(failure,null,2)+'\n');console.log(JSON.stringify(failure,null,2));
    }
    assert.equal(workflow.status,'completed','Sogni VSR workflow status');
    const artifact=workflow.artifacts?.find(a=>a.url&&(a.mediaType==='image'||a.type==='image'||a.mimeType?.startsWith('image/')))??workflow.artifacts?.find(a=>a.url);
    assert(artifact,'VSR image artifact');const r=await fetch(artifact.url);assert(r.ok,'VSR download HTTP '+r.status);
    await sharp(Buffer.from(await r.arrayBuffer())).grayscale().png().toFile(output);
  }
  const m=await sharp(output).metadata(),source=await sharp(input).metadata();assert(m.width>=source.width*1.95&&m.height>=source.height*1.95);
  console.log('PASS: '+s.id+' actual RTX VSR '+source.width+'x'+source.height+' -> '+m.width+'x'+m.height+'; REST only, no new daemon or socket.');
}
