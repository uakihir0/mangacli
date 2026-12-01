import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),dir=join(root,'art/cand/inktone-round1');
export function finishPixels(gray,w,h,heads,period){
  assert(Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&gray.length===w*h,'valid gray image dimensions');assert(period>0&&Number.isFinite(period));
  const n=w*h,seen=new Uint8Array(n),large=new Uint8Array(n),queue=new Int32Array(n),out=new Uint8Array(n);let components=0;
  for(let i=0;i<n;i++)if(!seen[i]&&gray[i]<100){
    let lo=0,hi=1;queue[0]=i;seen[i]=1;
    while(lo<hi){const p=queue[lo++],x=p%w;for(const k of [x>0?p-1:-1,x<w-1?p+1:-1,p>=w?p-w:-1,p<n-w?p+w:-1])if(k>=0&&!seen[k]&&gray[k]<100){seen[k]=1;queue[hi++]=k;}}
    if(hi>Math.max(48,n*.015)){components++;for(let j=0;j<hi;j++)large[queue[j]]=1;}
  }
  let core=large;
  for(let pass=0;pass<2;pass++){const eroded=new Uint8Array(n);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(core[i]&&core[i-1]&&core[i+1]&&core[i-w]&&core[i+w])eroded[i]=1;}core=eroded;}
  const protectedMask=new Uint8Array(n);
  for(const [x,y,fw,fh] of heads)for(let yy=Math.max(0,Math.floor(y-.8*fh));yy<Math.min(h,Math.ceil(y+1.15*fh));yy++)for(let xx=Math.max(0,Math.floor(x-.4*fw));xx<Math.min(w,Math.ceil(x+1.4*fw));xx++)protectedMask[yy*w+xx]=1;
  let toned=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,v=gray[i],screen=core[i]&&!protectedMask[i];
    if(v<100&&!screen){out[i]=0;continue;}if(v>242){out[i]=255;continue;}
    const density=screen?.75:[.2,.4,.6,.75].reduce((a,b)=>Math.abs(b-(1-v/255))<Math.abs(a-(1-v/255))?b:a);
    const u=((x+y)/Math.SQRT2/period)%1-.5,z=((y-x)/Math.SQRT2/period)%1;
    const vv=((z+1)%1)-.5,r2=u*u+vv*vv;
    const black=density<=.5?r2<density/Math.PI:r2>(1-density)/Math.PI;
    out[i]=black?0:255;if(screen)toned++;
  }
  return {data:out,components,toned};
}
if(process.argv.includes('--test')){
  const w=64,h=64,white=new Uint8Array(w*h).fill(255),empty=finishPixels(white,w,h,[],8);assert.deepEqual(empty.data,white);assert.equal(empty.components,0);
  const small=white.slice();small[32*w+32]=0;assert.equal(finishPixels(small,w,h,[],8).data[32*w+32],0);
  const black=new Uint8Array(w*h),tone=finishPixels(black,w,h,[],8),fraction=tone.data.slice(4*w,60*w).filter(x=>x===0).length/(56*w);assert(tone.toned>3000&&fraction>.7&&fraction<.85);
  const protectedImage=finishPixels(black,w,h,[[0,0,w,h]],8);assert(protectedImage.data.every(v=>v===0));
  assert.throws(()=>finishPixels(new Uint8Array(),w,h,[],8));assert.throws(()=>finishPixels(white,w,h,[],0));
  console.log('PASS: screentone finishing: white/empty-tonal image unchanged, small black retained, broad mass screened at 75%, human head blacks protected, invalid dimensions/period rejected.');
}
if(process.argv.includes('--trial')){
  const {render}=await import('../../src/api.ts'),{default:YAML}=await import('yaml'),base=JSON.parse(readFileSync(join(dir,'measurements-base-px.json'))),selections=JSON.parse(readFileSync(join(dir,'selections.json')));
  for(const p of selections){
    const {data,info}=await sharp(join(dir,p.prepared)).grayscale().raw().toBuffer({resolveWithObject:true}),ppi=Math.min(info.width/p.frameMm.w,info.height/p.frameMm.h)*25.4,r=finishPixels(data,info.width,info.height,base[p.id].people.filter(q=>q.who!=='nagui').map(q=>q.face),ppi/60);
    await sharp(r.data,{raw:{width:info.width,height:info.height,channels:1}}).png({palette:true,colours:2,dither:0}).toFile(join(dir,p.id+'-screen-trial.png'));
  }
  for(const phase of ['before','after']){
    const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));doc.pages=doc.pages.filter(p=>['p2','p6','p10'].includes(p.id));
    for(const p of selections){const a=doc.assets[p.id],people=base[p.id].people;a.src='./art/cand/inktone-round1/'+(phase==='before'?p.prepared:p.id+'-screen-trial.png');a.anchors={};a.regions={};delete a.character;a.characters=Object.fromEntries(people.map(q=>[q.who,{anchors:{mouth:q.mouth},regions:{face:q.face}}]));}
    const file=join(root,'inktone-finish-'+phase+'.yaml');writeFileSync(file,YAML.stringify(doc,{lineWidth:0}));
    const r=await render(file,{profile:'web',outDir:join(root,'out/inktone-finish-'+phase),throwOnError:false});assert.equal(r.failures.length,0);console.log('Finishing '+phase+': '+r.files.length+' pages, '+r.failures.length+' failures.');
  }
}
if(process.argv.includes('--trial')||process.argv.includes('--trial-boards')){
  for(const [index,page] of ['2','6','10'].entries()){
    const parts=[];for(const [i,phase] of ['before','after'].entries())parts.push({input:await sharp(join(root,'out/inktone-finish-'+phase,'inktone-finish-'+phase+'-'+String(index+1).padStart(3,'0')+'.png')).resize(800,1160,{fit:'contain',background:'white'}).png().toBuffer(),left:i*800,top:30});
    const title=Buffer.from('<svg width="1600" height="30"><rect width="1600" height="30" fill="white"/><text x="8" y="22" font-size="18">Generated source / before finishing</text><text x="808" y="22" font-size="18">60 lpi component-aware finishing</text></svg>');
    await sharp({create:{width:1600,height:1190,channels:3,background:'white'}}).composite([{input:title,left:0,top:0},...parts]).png().toFile(join(root,'out/audit/inktone-finish-p'+Number(page)+'.png'));
  }
  console.log('PASS: day P2, night P6 and flashback P10 before/after finishing boards saved (trial assets only; canonical source files untouched).');
}
if(process.argv.includes('--finish')||process.argv.includes('--finish-ready')){
  const selections=JSON.parse(readFileSync(join(dir,'selections.json'))),faces=JSON.parse(readFileSync(join(dir,'measurements-source-px.json'))),records=[];
  for(const p of selections){
    const file=p.superResolve?p.id+'-selected-vsr.png':p.prepared,input=join(dir,file),backup=join(dir,p.id+'-before-screen.png');
    if(process.argv.includes('--finish-ready')&&!existsSync(input))continue;
    if(!existsSync(backup))copyFileSync(input,backup);
    const {data,info}=await sharp(backup).grayscale().raw().toBuffer({resolveWithObject:true}),f=faces[p.id];assert.deepEqual(f.size,[info.width,info.height]);
    const ppi=Math.min(info.width/p.frameMm.w,info.height/p.frameMm.h)*25.4,period=ppi/60,heads=f.people.filter(p=>p.who!=='nagui').map(p=>p.face),r=finishPixels(data,info.width,info.height,heads,period);
    await sharp(r.data,{raw:{width:info.width,height:info.height,channels:1}}).png({palette:true,colours:2,dither:0}).toFile(input);
    records.push({id:p.id,source:backup,sourceSha256:createHash('sha256').update(readFileSync(backup)).digest('hex'),lpi:60,angle:45,density:.75,componentAreaFraction:.015,inkContourGuardPx:2,headProtection:'human face rect expanded 40% sideways, 80% above, 15% below',largeComponents:r.components,screenedPixels:r.toned,method:'deterministic source-asset prepress AFTER Sogni and actual VSR; no scene geometry redrawn'});
  }
  writeFileSync(join(dir,'screen-finishing.json'),JSON.stringify(records,null,2)+'\n');console.log('PASS: selected Sogni assets finished with 60lpi AM screens; raw generations and pre-screen VSR assets preserved; all scene geometry unchanged.');
}
