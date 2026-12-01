import {spawn} from 'node:child_process';
import {openSync,closeSync,readFileSync,writeFileSync,readdirSync,statSync,appendFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),repo=join(root,'../..');
const review=join(root,'out/lettering-review');
const args=['run','dev','--','render','works/hamidashi/manga.yaml','-p','print-mono','-o','works/hamidashi/out/print'];
const started=Date.now(),status={status:'running',startedAt:new Date(started).toISOString(),wrapperPid:process.pid,command:['npm',...args].join(' ')};
const save=()=>writeFileSync(join(review,'step5-print-status.json'),JSON.stringify(status,null,2)+'\n');
const log=openSync(join(review,'step5-print-log.txt'),'w');
const child=spawn('npm',args,{cwd:repo,stdio:['ignore',log,log]});
status.pid=child.pid;save();
child.on('error',error=>{Object.assign(status,{status:'failed',error:error.message});save();process.exitCode=1;});
child.on('exit',async code=>{
  closeSync(log);
  const output=readFileSync(join(review,'step5-print-log.txt'),'utf8');
  const warnings=(output.match(/ASSET_LOW_RESOLUTION/g)??[]).length;
  Object.assign(status,{status:'failed',exitCode:code,resolutionWarnings:warnings,finishedAt:new Date().toISOString(),elapsedSeconds:Math.round((Date.now()-started)/100)/10});
  let result;
  try{
    if(code!==0||warnings||!output.includes('wrote 20 file(s)')||/\d+ warning\(s\)/.test(output))throw Error('Print command failed, warned, or did not export all 20 physical pages; inspect step5-print-log.txt.');
    const files=readdirSync(join(root,'out/print')).filter(f=>/^manga-\d{3}\.png$/.test(f)).sort();
    if(files.length!==20)throw Error(`Expected 20 physical page files, found ${files.length}`);
    for(let i=0;i<20;i++){
      if(files[i]!==`manga-${String(i+1).padStart(3,'0')}.png`)throw Error('Incorrect print page order');
      const p=join(root,'out/print',files[i]),m=await sharp(p).metadata();
      if(statSync(p).mtimeMs<started||m.density!==600||readFileSync(p)[24]!==1)throw Error(`Stale or incorrect print file ${files[i]}`);
    }
    status.status='completed';
    result=`PASS: default-budget print-mono: 20 fresh physical pages, 600 dpi, 1-bit PNG, split spread; 0 warnings, 0 ASSET_LOW_RESOLUTION warnings; ${status.elapsedSeconds}s elapsed.`;
  }catch(error){status.error=error.message;result=`FAIL: ${error.message}`;process.exitCode=1;}
  save();writeFileSync(join(review,'step5-print-result.txt'),result+'\n');
  appendFileSync(join(root,'STEP5.md'),`\n## Automatic final print result (${status.finishedAt})\n\n${result}\n`);
  console.log(result);
});
console.log(`Started default-budget print-mono: wrapper ${process.pid}, npm ${child.pid}; persistent log/status in out/lettering-review/step5-print-*.`);
