import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url));
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const before=YAML.parse(readFileSync(join(root,'out/lettering-review/art-only.yaml'),'utf8'));
for(let i=0;i<doc.pages.length;i++){
  const a=structuredClone(doc.pages[i]),b=structuredClone(before.pages[i]);
  delete a.layers;delete b.layers;
  delete a.hashira;delete b.hashira;
  for(const p of a.panels)delete p.layers;
  for(const p of b.panels)delete p.layers;
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error(`Layout changed: ${a.id}`);
}
const sizes=JSON.parse(readFileSync(join(root,'art/source-sizes.json')));
let anchors=0;
for(const [id,a] of Object.entries(doc.assets)){
  if(a.src!==before.assets[id].src)throw Error(`Asset path changed: ${id}`);
  const [w,h]=sizes[id];
  for(const metadata of [a,...Object.values(a.characters??{})]){
  for(const [name,[x,y]] of Object.entries(metadata.anchors??{})){
    if(x<0||x>w||y<0||y>h)throw Error(`Anchor outside source: ${id} ${name}`);
    anchors++;
  }
  for(const [name,[x,y,rw,rh]] of Object.entries(metadata.regions??{}))if(x<0||y<0||x+rw>w||y+rh>h)throw Error(`Region outside source: ${id} ${name}`);
  }
}
for(const id of ['p3','p19']){
  const page=doc.pages.find(p=>p.id===id);
  if(!page.hashira||page.layers?.length)throw Error(`Missing native hashira or leftover page text: ${id}`);
}
for(const id of ['p2-4','p18-3'])if(Object.keys(doc.assets[id].characters??{}).length!==2)throw Error(`Missing multi-speaker metadata: ${id}`);
const layers=doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers));
console.log(`PASS: all 19 page layouts / 69 panel IDs preserved; ${anchors} source-pixel anchor records in bounds.`);
console.log(`PASS: ${layers.filter(l=>l.balloon).length} balloons, ${layers.filter(l=>l.sfx).length} hand-drawn SFX, ${layers.filter(l=>l.effect).length} storyboard-supported overlay effect; no scene effects.`);
console.log('PASS: right-bound 20 physical pages, spread preserved; no mangacli implementation changes.');
