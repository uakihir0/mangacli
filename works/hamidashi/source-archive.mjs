import {readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync,cpSync,existsSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,process.argv[2]??'out/final-129'),stage=join(out,'source-archive/hamidashi'),cache=join(homedir(),'.cache/mangacli/fonts');
const engine=execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8'}).trim();
mkdirSync(stage,{recursive:true});
const copy=(src,name)=>{const dest=join(stage,name);mkdirSync(dirname(dest),{recursive:true});copyFileSync(src,dest);};
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),originalHash=createHash('sha256').update(readFileSync(join(root,'manga.yaml'))).digest('hex');
for(const a of Object.values(doc.assets)){assert(!a.src.startsWith('/')&&!a.src.includes('..'));copy(resolve(root,a.src),a.src);}
for(const f of readdirSync(join(root,'art')).filter(f=>f.endsWith('.json')))copy(join(root,'art',f),'art/'+f);
for(const f of ['letter.mjs','lettering.json','AUDIT.md','storyboard.md','build-prompts.mjs','finish-regions.py','finish-authoring.py','finish-proof.mjs','monster-edge-proof.ts','FINISH-REGION-TONE-SPEC.md','FINISH-REGION-TONE-RESIDUAL.md','final-tone.mjs','render-print.mjs','make-print-pdf.py','make-pdf.py','overview.mjs'])copy(join(root,f),f);
copy(join(root,'out/lettering-review/art-only.yaml'),'out/lettering-review/art-only.yaml');
for(const f of ['FINAL-TAIL-RESIDUAL.md','final-editor-review.py','final-gutter-review.py','source-archive.mjs'])copy(join(root,f),f);
cpSync(join(root,'chars'),join(stage,'chars'),{recursive:true});cpSync(join(root,'fonts'),join(stage,'fonts'),{recursive:true});
mkdirSync(join(stage,'fonts/catalog'),{recursive:true});for(const f of readdirSync(cache).filter(f=>/\.(ttf|otf|txt)$/.test(f)))copy(join(cache,f),'fonts/catalog/'+f);
const mapping={};
const catalog=JSON.parse(readFileSync(join(root,'../../catalog/fonts.json')));
for(const v of Object.values(doc.fonts))if(typeof v==='string'&&v.startsWith('catalog:')){
  const [id,weight='400']=v.slice(8).split('@'),f=readdirSync(cache).find(f=>f.startsWith(id+'-'+weight+'-')&&f.endsWith('.ttf')),entry=catalog.fonts.find(f=>f.id===id&&f.weight===Number(weight));assert(f,v);assert(entry,v);mapping[v]={src:'./fonts/catalog/'+f,...(entry.variations?{variations:entry.variations}:{})};
}
const sfx=readdirSync(cache).find(f=>f.startsWith('yuji-syuku-400-')&&f.endsWith('.ttf'));assert(sfx);
for(const [name,v] of Object.entries(doc.fonts))if(mapping[v])doc.fonts[name]=mapping[v];
doc.fonts.sfx='./fonts/catalog/'+sfx;
const yaml=new YAML.Document(doc);
YAML.visit(yaml,{Seq(_,node){if(node.items.every(YAML.isScalar))node.flow=true;}});
writeFileSync(join(stage,'manga.yaml'),yaml.toString({lineWidth:0}));
let letter=readFileSync(join(stage,'letter.mjs'),'utf8');for(const [from,to] of Object.entries(mapping))letter=letter.replaceAll("'"+from+"'",JSON.stringify(to));
letter=letter.replace('Object.assign(doc.characters',"doc.fonts.sfx='./fonts/catalog/"+sfx+"';\nObject.assign(doc.characters");writeFileSync(join(stage,'letter.mjs'),letter);
writeFileSync(join(stage,'ARCHIVE.md'),'# Hamidashi source archive\n\nEngine main '+engine+' required. All book-referenced art, art JSON metadata/prompts, lettering/generator, native finish regions, character sheets, font files/licenses and audit included. Catalog references are rewritten to identical bundled font files; default Yuji Syuku SFX explicitly binds to its identical bundled file. No typeface substitution. Historical candidate paths inside provenance are documentary, not rendering dependencies.\n\nCanonical book SHA256 before portable font-path rewrite: '+originalHash+'\n\nFrom the mangacli repository: `npm run dev -- validate /path/to/hamidashi/manga.yaml -p web --strict` (and print-mono). `letter.mjs` regenerates from included base YAML and art JSON. Native finish masks are authoring-region data, not modified artwork.\n');
const files=[];const walk=d=>{for(const e of readdirSync(d,{withFileTypes:true})){const p=join(d,e.name);if(e.isDirectory())walk(p);else if(e.name!=='MANIFEST.json')files.push({path:p.slice(stage.length+1),sha256:createHash('sha256').update(readFileSync(p)).digest('hex')});}};walk(stage);
writeFileSync(join(stage,'MANIFEST.json'),JSON.stringify({engine,canonicalBookSha256:originalHash,files},null,2)+'\n');
const zip=join(root,'out/hamidashi-source-final.zip'),extract=join(out,'archive-check');assert(!existsSync(extract),'use fresh extraction directory');
execFileSync('python3',['-c',`import zipfile,pathlib,sys,json,hashlib
stage,archive,dest=map(pathlib.Path,sys.argv[1:])
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for p in sorted(stage.rglob('*')):
  if p.is_file(): z.write(p,'hamidashi/'+str(p.relative_to(stage)))
with zipfile.ZipFile(archive) as z:
 assert z.testzip() is None
 z.extractall(dest)
r=dest/'hamidashi'; m=json.loads((r/'MANIFEST.json').read_text())
for e in m['files']: assert hashlib.sha256((r/e['path']).read_bytes()).hexdigest()==e['sha256'], e['path']
print('PASS: fresh source ZIP CRC and '+str(len(m['files']))+' extracted-file SHA256 identities; all referenced art, metadata, prompts, fonts, lettering and AUDIT included.')
print('Archive: '+str(archive)+' ('+str(archive.stat().st_size)+' bytes)')
print('Extracted: '+str(r))`,stage,zip,extract],{stdio:'inherit'});
