import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const raw=readFileSync(join(root,'out/audit-layout.json'),'utf8'),inspection=JSON.parse(raw.slice(raw.indexOf('{')));
const text=new Map(inspection.text.flatMap(p=>p.elements).map(e=>[e.id,e]));
const rows=doc.pages.flatMap(p=>p.panels.flatMap(panel=>panel.layers.filter(l=>l.balloon).map(l=>{
  const t=text.get(l.id);assert(t,'Missing effective text metrics: '+l.id);
  return {id:l.id,as:l.as??'say',mm:t.fontSize,Q:Number((t.fontSize*4).toFixed(2)),lines:t.lines,fonts:t.fonts,authoredFontSize:l.fontSize??null};
})));
const ordinary=rows.filter(r=>r.as==='say');
assert(ordinary.length>0);
for(const r of ordinary){assert.equal(r.mm,4.5,r.id+' does not retain 18Q');assert.equal(r.authoredFontSize,null,r.id+' overrides the inherited dialogue size');}
writeFileSync(join(root,'out/audit/editor-effective-sizes.json'),JSON.stringify(rows,null,2)+'\n');
writeFileSync(join(root,'out/audit/editor-effective-sizes.md'),'# Effective balloon text sizes after PR #99\n\nMeasured with inspect --text; mm rounded by the CLI. Q = mm × 4. Composite kana optical scale (1.04) is additional to this nominal em.\n\n| ID | Role | mm | Q | Explicit size |\n|---|---|---:|---:|---|\n'+rows.map(r=>`| ${r.id} | ${r.as} | ${r.mm} | ${r.Q} | ${r.authoredFontSize??'inherited'} |`).join('\n')+'\n');
console.log(`PASS: all ${ordinary.length} ordinary say balloons retain inherited 18Q (4.50mm); no per-balloon font-size overrides or size outliers.`);
for(const role of [...new Set(rows.map(r=>r.as))].filter(r=>r!=='say'))console.log(role+': '+[...new Set(rows.filter(r=>r.as===role).map(r=>r.Q+'Q / '+r.mm+'mm'))].join(', '));
console.log('Non-default-role size outliers: '+rows.filter(r=>r.mm!==4.5).map(r=>r.id+' '+r.Q+'Q ('+r.as+')').join('; '));
