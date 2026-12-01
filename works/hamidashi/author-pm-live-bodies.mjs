import assert from 'node:assert/strict';
import {Session} from 'node:inspector';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
import * as balloons from '../../src/elements/balloon.ts';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),dir=join(root,'out/author-pm-body-after'),source=readFileSync(join(root,'manga.yaml'),'utf8'),doc=YAML.parse(source);
const session=new Session();session.connect();
const post=(method,args={})=>new Promise((resolve,reject)=>session.post(method,args,(e,r)=>e?reject(e):resolve(r)));
const bodies=new Map(),errors=[];
globalThis.__hamidashiBalloonModule=balloons;
await post('Debugger.enable');
for(const name of ['renderBalloon','renderConnected']){
  const r=await post('Runtime.evaluate',{expression:'globalThis.__hamidashiBalloonModule.'+name});
  await post('Debugger.setBreakpointOnFunctionCall',{objectId:r.result.objectId});
}
session.on('Debugger.paused',({params})=>{
  const expression='JSON.stringify((typeof plan!=="undefined"?[plan]:[a,b]).map(p=>({id:p.el.id,points:buildBody(p,{...ctx,bag:new DiagnosticBag()},true).contour.pts})))';
  session.post('Debugger.evaluateOnCallFrame',{callFrameId:params.callFrames[0].callFrameId,expression,returnByValue:true},(e,r)=>{
    try{
      if(e)throw e;
      if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));
      for(const b of JSON.parse(r.result.value))bodies.set(b.id,b);
    }catch(e){errors.push(e.message);}
    session.post('Debugger.resume');
  });
});
let result;
try{result=await render({yaml:source,filename:join(root,'manga.yaml')},{profile:'web',layoutOnly:true,keepLists:true,throwOnError:false});}
finally{await post('Debugger.disable');session.disconnect();delete globalThis.__hamidashiBalloonModule;}
assert.deepEqual(errors,[]);
const expected=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.balloon&&b.as!=='monologue')));
assert.equal(expected.length,58);
for(const b of expected)assert(bodies.has(b.id)&&bodies.get(b.id).points.length>2,b.id+' live body');
writeFileSync(join(audit,'author-pm-live-bodies.json'),JSON.stringify([...bodies.values()])+'\n');
writeFileSync(join(audit,'author-pm-live-diagnostics.json'),JSON.stringify(result.diagnostics,null,2)+'\n');
writeFileSync(join(dir,'author-pm-body-measure.layout.json'),JSON.stringify(result.layout)+'\n');
for(let i=0;i<result.lists.length;i++){
  const page=result.layout[i].geom,name='author-pm-body-measure-'+String(page.physical[0]).padStart(3,'0')+(page.id==='p14'?'-015':'')+'.ir.json';
  writeFileSync(join(dir,name),JSON.stringify(result.lists[i])+'\n');
}
console.log('PASS: captured all 58 live body contours from unmodified renderBalloon/renderConnected plans; no replanning, tail removal, placement or font changes.');
console.log(JSON.stringify(result.diagnostics.map(d=>({code:d.code,id:d.elementId,message:d.message})),null,2));
