import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit'),doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),before=JSON.parse(readFileSync(join(out,'author-pm119-trials.json'),'utf8'))[0];
const ids=new Set(before.warnings.map(d=>d.message.match(/balloon (\S+)/)[1]));ids.add('p16-2-dialogue-1');
for(const p of doc.pages)for(const k of p.panels)for(const b of k.layers)if(ids.has(b.id)&&b.balloon){delete b.at;b.autoPlace={weights:{figure:0}};}
const r=await render({yaml:YAML.stringify(doc),filename:join(root,'manga.yaml')},{profile:'web',layoutOnly:true,keepLists:true,throwOnError:false});
writeFileSync(join(root,'author-pm-auto-figure-trial.yaml'),YAML.stringify(doc,{lineWidth:0}));
writeFileSync(join(out,'author-pm-auto-figure-trial-layout.json'),JSON.stringify(r.layout,null,2)+'\n');
writeFileSync(join(out,'author-pm-auto-figure-trial-diagnostics.json'),JSON.stringify(r.diagnostics,null,2)+'\n');
console.log(JSON.stringify(r.diagnostics.map(d=>({code:d.code,id:d.elementId,message:d.message})),null,2));
for(const id of ['p19-1','p3-2','p16-2']){
  const k=doc.pages.flatMap(p=>p.panels).find(k=>k.id===id),asset=doc.assets[k.layers.find(l=>l.image).image];console.log(JSON.stringify({panel:id,asset}));
}
