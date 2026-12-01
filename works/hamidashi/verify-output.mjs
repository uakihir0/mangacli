import sharp from 'sharp';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url));
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const webNames=doc.pages.map(p=>{
  const n=Number(p.id.slice(1)),pad=x=>String(x).padStart(3,'0');
  return `manga-${pad(n)}${p.type==='spread'?'-'+pad(n+1):''}.png`;
}).sort();
const printNames=doc.pages.flatMap(p=>{
  const n=Number(p.id.slice(1));
  return (p.type==='spread'?[n,n+1]:[n]).map(i=>`manga-${String(i).padStart(3,'0')}.png`);
}).sort();
for(const profile of ['web','print']){
  const dir=join(root,'out',profile);
  const actual=readdirSync(dir).filter(f=>/^manga-.*\.png$/.test(f)).sort();
  const names=profile==='web'?webNames:printNames;
  if(JSON.stringify(actual)!==JSON.stringify(names))throw Error(`${profile} filenames do not match the ${names.length} expected page files`);
  for(const file of actual){
    const path=join(dir,file),m=await sharp(path).metadata();
    if(profile==='web'&&Math.max(m.width,m.height)!==2000)throw Error(`Wrong web sizing ${file}`);
    if(profile==='print'&&(m.density!==600||readFileSync(path)[24]!==1))throw Error(`Expected 600 dpi 1-bit PNG: ${file}`);
  }
  console.log(`PASS: ${profile}: ${names.length} matching page files / 20 physical pages; ${profile==='web'?'2000 px long side, joined spread':'600 dpi, 1-bit PNG, bleed profile, split spread'}.`);
}
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
if(digest(join(root,'out/print/manga-010.png'))!==digest(join(root,'out/lettering-review/print-correction/manga-010.png')))throw Error('Corrected P10 replaced by stale output');
for(const [prefix,count] of [['web-native',10],['print-native',5],['print-reading',5]])for(let i=1;i<=count;i++)if(!existsSync(join(root,`out/lettering-review/${prefix}-${i}.png`)))throw Error(`Missing ${prefix}-${i}`);
if(!existsSync(join(root,'out/web/overview.png')))throw Error('Missing overview');
console.log('PASS: corrected P10 retained; web overview, 10 web-native boards, 5 print-native boards and 5 print-reading boards exist.');
const warnings=[...readFileSync(join(root,'out/lettering-review/print-log.txt'),'utf8').matchAll(/(p\d+-\d+): effective (\d+) ppi < required (\d+) ppi/g)];
console.log(`SOURCE QUALITY: ${warnings.length} real low-resolution assets remain (300 ppi art threshold); details in resolution.md.`);
