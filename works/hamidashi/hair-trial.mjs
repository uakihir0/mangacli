import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),regions=JSON.parse(readFileSync(join(root,'art/finish-regions-open-bottom.json')));
doc.pages=doc.pages.filter(p=>['p3','p10','p17'].includes(p.id));
for(const [id,a] of Object.entries(doc.assets)){a.src=resolve(root,a.src);if(a.finish)a.finish.keepBeta=regions[id]??[];}
writeFileSync(join(root,'out/final-tone/hair-trial.yaml'),YAML.stringify(doc,{lineWidth:0}));
