import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
const root=dirname(fileURLToPath(import.meta.url)),source=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
for(const x of [92,93,94]){
  const doc=structuredClone(source);doc.pages=doc.pages.filter(p=>p.id==='p20');
  const b=doc.pages[0].panels.find(k=>k.id==='p20-2').layers.find(b=>b.balloon);b.balloon='——ソウマ';b.maxChars=5;b.at=[x+'%','45%'];
  const r=await render({yaml:YAML.stringify(doc),filename:join(root,'manga.yaml')},{profile:'web',layoutOnly:true,keepLists:true,throwOnError:false});
  writeFileSync(join(root,'out/audit/jump-editor/p20-reflow-'+x+'.json'),JSON.stringify(r.diagnostics,null,2)+'\n');
  console.log(x,JSON.stringify(r.diagnostics.map(d=>({code:d.code,message:d.message}))));
}
