import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
const root=dirname(fileURLToPath(import.meta.url)),doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),results=[];
const returning=process.argv.includes('--return');
for(const y of returning?[70,72,74]:[8,11,14,17])for(const x of returning?[78,80,82]:[22,24,26,28]){
  const trial=structuredClone(doc),b=trial.pages.find(p=>p.id==='p16').panels.find(p=>p.id===(returning?'p16-2':'p16-3')).layers.find(b=>b.balloon);
  b.at=[x+'%',y+'%'];
  const r=await render({yaml:YAML.stringify(trial),filename:join(root,'manga.yaml')},{profile:'web',pages:['p16'],layoutOnly:true,keepLists:true,throwOnError:false});
  const item={x,y,diagnostics:r.diagnostics.map(d=>({code:d.code,severity:d.severity,message:d.message}))};
  results.push(item);console.log(JSON.stringify(item));
}
writeFileSync(join(root,'out/audit/author-pm-spike'+(returning?'-return':'')+'-trials.json'),JSON.stringify(results,null,2)+'\n');
