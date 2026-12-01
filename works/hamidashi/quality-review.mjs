import sharp from 'sharp';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const dir=join(root,'out/lettering-review');
const files=readdirSync(join(root,'out/web')).filter(f=>/^manga-.*\.png$/.test(f)).sort();
for(let start=0;start<files.length;start+=4){
  const inputs=[];
  for(let j=start;j<Math.min(start+4,files.length);j++){
    const file=files[j],left=((j-start)%2)*710,top=Math.floor((j-start)/2)*1030;
    inputs.push({input:Buffer.from(`<svg width="710" height="30"><text x="8" y="22" font-size="20">final catalog / AI-quality ${file}</text></svg>`),left,top});
    inputs.push({input:await sharp(join(root,'out/web',file)).resize(700,990,{fit:'contain',background:'white'}).png().toBuffer(),left:left+5,top:top+30});
  }
  await sharp({create:{width:1420,height:2060,channels:3,background:'white'}}).composite(inputs).png().toFile(join(dir,`quality-reading-${1+start/4}.png`));
}
console.log(`Reading boards: ${Math.ceil(files.length/4)} (${files.length} final web entries).`);
if(process.argv.includes('--reading-only'))process.exit(0);
const before=[...readFileSync(join(dir,'resolution.md'),'utf8').matchAll(/^\| (p\d+-\d+) \| (\d+) \|/gm)];
const after={};
function walk(n){
  if(!n||typeof n!=='object')return;
  if(n.kind==='image'&&n.sourceRect&&n.dest){
    const key=(n.tag?.elementId??n.tag?.id??'').replace(/^art-/,'');
    after[key]=Math.min(n.sourceRect.w/n.dest.w,n.sourceRect.h/n.dest.h)*25.4;
  }
  for(const v of Object.values(n))if(typeof v==='object')Array.isArray(v)?v.forEach(walk):walk(v);
}
for(const f of readdirSync(join(root,'out/web')).filter(f=>f.endsWith('.ir.json')))walk(JSON.parse(readFileSync(join(root,'out/web',f),'utf8')));
const sizes=JSON.parse(readFileSync(join(root,'art/source-sizes.json')));
const rows=before.map(([,id,ppi])=>{
  if(!(after[id]>=350))throw Error(`${id}: effective ${after[id]} ppi, below 350 target`);
  return `| ${id} | ${ppi} | ${Math.floor(after[id])} | ${sizes[id].join('×')} | ${id==='p14-2'?'Full-size context regeneration':`RTX VSR${['p11-2','p12-2','p16-1'].includes(id)?' after context regeneration':''}`} |`;
});
writeFileSync(join(dir,'quality-resolution.md'),['# Effective source resolution after AI quality pass','','Effective ppi computed from renderer image IR sourceRect/dest (25.4 mm/in), including actual framing, not PNG DPI metadata. General screened-art threshold at print-mono 600 dpi is 300 ppi; target 350 ppi. Before column preserves the previous print diagnostics.','','| Asset | Before ppi | After ppi (floor) | Source pixels | Method |','|---|---:|---:|---|---|',...rows,''].join('\n'));
console.log(`PASS: all ${rows.length} previously low-resolution assets now exceed 350 effective ppi; print-mono general-art threshold is 300 ppi.`);
console.log(rows.join('\n'));
