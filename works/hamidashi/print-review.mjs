import sharp from 'sharp';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const dir=join(root,'out/lettering-review');
const files=readdirSync(join(root,'out/print')).filter(f=>/^manga-.*\.png$/.test(f)).filter(f=>!process.argv.includes('--first-twelve')||parseInt(f.replace('manga-',''))<=12).sort();
for(let start=0;start<files.length;start+=4){
  const inputs=[];
  for(let j=start;j<Math.min(start+4,files.length);j++){
    const file=files[j],left=((j-start)%2)*710,top=Math.floor((j-start)/2)*1030;
    const label=Buffer.from(`<svg width="710" height="30"><text x="8" y="22" font-size="20">print-mono ${file}</text></svg>`);
    inputs.push({input:label,left,top},{input:await sharp(join(root,'out/print',file)).resize(700,990,{fit:'contain',background:'white'}).png().toBuffer(),left:left+5,top:top+30});
  }
  await sharp({create:{width:1420,height:2060,channels:3,background:'white'}}).composite(inputs).png().toFile(join(dir,`print-reading-${1+start/4}.png`));
}
if(process.argv.includes('--reading-only')){console.log(`Print reading boards: ${Math.ceil(files.length/4)} (${files.length} completed entries).`);process.exit(0);}
const log=readFileSync(join(dir,'print-log.txt'),'utf8');
const rows=[...log.matchAll(/(p\d+-\d+): effective (\d+) ppi < required (\d+) ppi[^\n]*asset ([\d×]+) px; use at least ([\d×]+) px/g)].sort((a,b)=>a[1].localeCompare(b[1],undefined,{numeric:true}));
const table=['# Print source resolution','', 'Actual renderer diagnostics; not suppressed and not "fixed" by interpolating source images.','', '| Asset | Effective ppi | Source pixels | Needed at 300 ppi |','|---|---:|---|---|',...rows.map(m=>`| ${m[1]} | ${m[2]} | ${m[4]} | ${m[5]} |`),''];
writeFileSync(join(dir,'resolution.md'),table.join('\n'));
console.log(`Print reading boards: ${Math.ceil(files.length/4)}; resolution diagnostics: ${rows.length} assets.`);
