import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
doc.pages=doc.pages.filter(p=>p.id==='p17');
for(const page of doc.pages)page.finish='none';
for(const a of Object.values(doc.assets))a.finish='none';
writeFileSync(join(root,'finish-diagnostic.yaml'),YAML.stringify(doc,{lineWidth:0}));
