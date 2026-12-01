import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit'),current=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),baseline=YAML.parse(readFileSync(join(out,'author-pm-before/manga.yaml'),'utf8')),fontCache=new Map();
const results=[];
for(const [name,doc] of [['baseline',baseline],['current',current]]){
  const r=await render({yaml:YAML.stringify(doc),filename:join(root,'manga.yaml')},{profile:'web',layoutOnly:true,throwOnError:false,fontCache});
  const warnings=r.diagnostics.filter(d=>d.code==='BALLOON_NEAR_FACE'),item={name,warnings:warnings.map(d=>({code:d.code,message:d.message,path:d.path})),allDiagnostics:r.diagnostics};
  results.push(item);console.log(JSON.stringify({name,warnings:item.warnings}));
}
const ids=new Set(results[0].warnings.map(d=>d.message.match(/balloon (\S+)/)[1])),auto=structuredClone(current);
for(const p of auto.pages)for(const k of p.panels)for(const b of k.layers)if(ids.has(b.id)&&b.balloon)delete b.at;
const r=await render({yaml:YAML.stringify(auto),filename:join(root,'manga.yaml')},{profile:'web',layoutOnly:true,keepLists:true,throwOnError:false,fontCache});
writeFileSync(join(root,'author-pm-auto-trial.yaml'),YAML.stringify(auto,{lineWidth:0}));
writeFileSync(join(out,'author-pm-auto-trial-layout.json'),JSON.stringify(r.layout,null,2)+'\n');
const autoResult={name:'auto-baseline-offenders',removedAt:[...ids],diagnostics:r.diagnostics};results.push(autoResult);console.log(JSON.stringify(autoResult));
writeFileSync(join(out,'author-pm119-trials.json'),JSON.stringify(results,null,2)+'\n');
