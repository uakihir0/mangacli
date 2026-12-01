import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import YAML from 'yaml';
import sharp from 'sharp';
import {render} from '../../src/api.js';
import {AssetRegistry} from '../../src/render/assets.js';
import {DiagnosticBag} from '../../src/core/diagnostics.js';
import {RasterBackend} from '../../src/render/raster.js';
import {encodeGrayPng} from '../../src/output/encode.js';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/finish-authoring/monster-edges'),contours=JSON.parse(readFileSync(join(root,'art/finish-contours.json'),'utf8'));
mkdirSync(out,{recursive:true});
const circle=([cx,cy,r]:number[])=>Array.from({length:96},(_,i)=>[cx+r*Math.cos(i*Math.PI/48),cy+r*Math.sin(i*Math.PI/48)]);
if(process.argv.includes('--source'))for(const [id,c] of Object.entries(contours) as [string,any][]){
 const [w,h]=c.basis,paths=[...c.masses.map((p:any)=>[p,'red']),...Object.values(c.massHoles??{}).flat().map((p:any)=>[p,'orange']),[c.sky,'#00bfff'],...(c.exclude??[]).map((p:any)=>[p,'#00ff44']),...(c.moon?[[circle(c.moon),'#00ff44']]:[])];
 const svg='<svg width="'+w+'" height="'+h+'">'+paths.map(([p,color]:any)=>'<polygon points="'+p.map((v:any)=>v.join(',')).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="1.5"/>').join('')+'</svg>';
 await sharp(join(root,'art',id+'.png')).resize(w,h).composite([{input:Buffer.from(svg)}]).png().toFile(join(out,id+'-source-contours.png'));
}
if(process.argv.includes('--native')){
 const measureOnly=process.argv.includes('--measure-only'),whole=process.argv.includes('--whole'),controlArg=process.argv.find(v=>v.startsWith('--flat-control='))?.slice(15),control=controlArg===undefined?undefined:Number(controlArg),suffix=(whole?'-whole':'')+(control===undefined?'':'-flat-'+control);
 assert(control===undefined||(Number.isFinite(control)&&control>=0&&control<=1),'flat control must be a density from 0 to 1');
 const samples=JSON.parse(readFileSync(join(root,'art/finish-sky-samples.json'),'utf8')),only=process.argv.find(v=>v.startsWith('--only='))?.slice(7).split(','),ids=Object.keys(samples).filter(id=>!only||only.includes(id));
 const result=await render(join(root,'manga.yaml'),{profile:'print-mono',pages:[...new Set(ids.map(id=>id.split('-')[0]))],layoutOnly:true,keepLists:true,strict:true});
 assert(!result.diagnostics.some(d=>d.severity==='error'||d.severity==='warning'));
 const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8')),defs=Object.fromEntries(Object.entries(doc.assets).map(([k,v]:any)=>[k,{...v,src:resolve(root,v.src)}])),bag=new DiagnosticBag(),assets=new AssetRegistry(defs,{},bag,350,'error',{root}),backend=new RasterBackend({dpi:600,crop:'bleed',colorMode:'mono',toneRendering:'dots',monoLpi:60,toneCurve:'linear',assets});
 const mul=(a:number[],b:number[])=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]],point=(m:number[],x:number,y:number)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
 const find=(n:any,id:string,m=[1,0,0,1,0,0],clips:any[]=[]):any=>{if(n.kind==='group'&&n.transform)m=mul(m,n.transform);if(n.kind==='group'&&n.clip)clips=[...clips,{path:n.clip,m}];if(n.kind==='image'&&n.assetKey===id)return {n,m:mul(m,n.transform??[1,0,0,1,0,0]),clips};for(const c of n.children??[]){const r=find(c,id,m,clips);if(r)return r;}};
 const inside=(x:number,y:number,polygon:number[][])=>{let hit=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const [xi,yi]=polygon[i],[xj,yj]=polygon[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)hit=!hit;}return hit;};
 const plans:Record<string,number[][]>={
 'p1-1':[[530,0,140,200],[400,120,250,240],[230,10,150,500]],
 'p6-1':[[160,0,540,310],[100,20,130,160],[110,300,220,440],[710,200,230,590]],
 'p6-3':[[230,0,520,600],[250,500,500,420],[0,0,310,290]],
 'p8-2':[[250,110,400,370],[110,420,220,330],[630,340,200,440],[100,730,750,180]],
 'p9-3':[[330,0,220,450],[0,330,680,350],[330,180,260,440],[50,600,700,380]],
 'p12-2':[[280,30,300,430],[50,50,250,230],[500,50,350,290],[0,290,1000,340]],
 'p13-1':[[170,450,380,230],[130,620,230,300],[400,600,180,300],[50,825,560,125],[160,0,740,190],[210,150,110,330],[700,150,110,330],[330,460,360,110]],
 'p14-1':[[270,0,300,300],[270,270,170,330],[330,570,670,126],[500,200,350,420],[30,20,420,370],[420,140,470,420]],
 'p16-1':[[80,10,530,340],[125,280,350,250],[300,360,440,307],[480,0,520,350],[0,420,290,180],[700,380,300,220]],
 'p17-1':[[290,230,370,340],[520,100,170,240],[630,180,370,300],[0,360,380,180],[500,0,190,130],[0,0,320,340],[680,0,320,340]]};
 await Promise.all(Object.keys(defs).map(id=>assets.info(id)));
 const bookSha256=createHash('sha256').update(readFileSync(join(root,'manga.yaml'))).digest('hex'),engine=execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8'}).trim(),manifestFile=join(out,'manifest'+suffix+'.json'),previous=only&&existsSync(manifestFile)?JSON.parse(readFileSync(manifestFile,'utf8')):{};
 const manifest:any={dpi:600,mode:'native print-profile physical pages in memory, only edge crops saved; no full-book print',panels:previous.panels??{},measurements:previous.measurements??{}};
 for(const id of ids){
  const sample=samples[id],basis=contours[id].basis,boxes=[...(measureOnly?[]:whole?[[0,0,...basis]]:plans[id]??[]),...[sample.upper,sample.lower].map(([x,y,w,h]:number[])=>[x/sample.basis[0]*basis[0],y/sample.basis[1]*basis[1],w/sample.basis[0]*basis[0],h/sample.basis[1]*basis[1]])];
  const tiles:any[]=[],records:any[]=[],bands:any[]=[];let tile=0;
  for(const [side,list] of result.lists!.filter(l=>find(l.root,id)).entries()){
  assert(assets.get(id)?.data?.length);
  const image=find(list.root,id),meta=await sharp(join(root,'art',id+'.png')).metadata(),[bw,bh]=contours[id].basis,s=image.n.sourceRect,d=image.n.dest;
  const originalFilters=structuredClone(image.n.filters);
  if(control!==undefined)for(const f of image.n.filters)if(f.name==='manga')f.opts={...f.opts,regionTones:f.opts.regionTones.map((entry:any)=>({...entry,tone:control}))};
  const resolvedFinish=image.n.filters.find((f:any)=>f.name==='manga')?.opts;
  const matches=(region:any,px:number,py:number):boolean=>{const p=typeof region==='string'?doc.assets[id].regions?.[region]:region;if(!Array.isArray(p))return false;return Array.isArray(p[0])?inside(px,py,p):px>=p[0]&&py>=p[1]&&px<p[0]+p[2]&&py<p[1]+p[3];};
  const sx=Math.round(list.boxes.trim.w*600/25.4)/list.boxes.trim.w,sy=Math.round(list.boxes.trim.h*600/25.4)/list.boxes.trim.h,W=Math.round(list.boxes.trim.w*600/25.4)+142,H=Math.round(list.boxes.trim.h*600/25.4)+142;
  const toPage=(u:number,v:number)=>point(image.m,d.x+(u/bw*meta.width!-s.x)/s.w*d.w,d.y+(v/bh*meta.height!-s.y)/s.h*d.h);
  const toPixel=(u:number,v:number)=>{const [x,y]=toPage(u,v);return [(x+list.boxes.bleed.x)*sx+71,(y+list.boxes.bleed.y)*sy+71];};
  console.log('Rendering '+id+' physical part '+(side+1)+' in memory at 600 dpi');
  const native=await backend.renderMono(list,{x:0,y:0,width:W,height:H},100_000_000);
  assert(native.packed);const stride=Math.ceil(native.width/8);
  for(const [index,[x,y,w,h]] of boxes.entries()){
   const a=toPixel(x,y),b=toPixel(x+w,y+h),left=Math.max(0,Math.floor(a[0])),top=Math.max(0,Math.floor(a[1])),right=Math.min(W,Math.ceil(b[0])),bottom=Math.min(H,Math.ceil(b[1]));if(right<=left||bottom<=top)continue;
   const viewport={x:left,y:top,width:right-left,height:bottom-top},r={width:right-left,height:bottom-top},packed=new Uint8Array(Math.ceil(r.width/8)*r.height),row=Math.ceil(r.width/8);
   for(let yy=0;yy<r.height;yy++)for(let xx=0;xx<r.width;xx++)if(native.packed[(yy+top)*stride+((xx+left)>>3)]&(0x80>>((xx+left)&7)))packed[yy*row+(xx>>3)]|=0x80>>(xx&7);
   const png=encodeGrayPng(new Uint8ClampedArray(),r.width,r.height,'mono',600,false,{},6,packed),file=id+suffix+'-part-'+(side+1)+'-roi-'+String(index+1).padStart(2,'0')+'-600dpi.png';
   writeFileSync(join(out,file),png);assert.equal(png[24],1);assert.equal((await sharp(png).metadata()).density,600);
   records.push({file,sourceBasisBox:[x,y,w,h],viewport,sha256:createHash('sha256').update(png).digest('hex')});
   if(index>=boxes.length-2){
    assert(a[0]>=0&&a[1]>=0&&b[0]<=W&&b[1]<=H,id+': density probe crosses physical-page bounds');
    for(const clip of image.clips){
     assert(clip.path.every((command:any)=>['M','L','Z'].includes(command[0])),id+': density-probe clip verifier requires a polygon');
     const polygon=clip.path.filter((command:any)=>command[0]!=='Z').map((command:any)=>point(clip.m,command[1],command[2]));
     for(const [u,v] of [[x,y],[x+w,y],[x,y+h],[x+w,y+h]]){const [px,py]=toPage(u,v);assert(inside(px,py,polygon),id+': density probe crosses an image/panel clip');}
    }
    const label=index===boxes.length-2?'upper':'lower',raw=await sharp(png).removeAlpha().greyscale().raw().toBuffer(),black=raw.reduce((sum,v)=>sum+(v===0?1:0),0),sourceBox={left:Math.round(x/bw*meta.width!),top:Math.round(y/bh*meta.height!),width:Math.round(w/bw*meta.width!),height:Math.round(h/bh*meta.height!)},source=await sharp(join(root,'art',id+'.png')).extract(sourceBox).removeAlpha().greyscale().raw().toBuffer();
    const cx=sourceBox.left+sourceBox.width/2,cy=sourceBox.top+sourceBox.height/2;
    const fields=resolvedFinish.regionTones.map((entry:any)=>{const p=typeof entry.region==='string'?doc.assets[id].regions[entry.region]:entry.region,points=Array.isArray(p[0])?p:[[p[0],p[1]],[p[0]+p[2],p[1]+p[3]]],xs=points.map((p:any)=>p[0]),ys=points.map((p:any)=>p[1]);return {tone:entry.tone,bbox:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],centerInside:matches(entry.region,cx,cy),cornersInside:[[sourceBox.left,sourceBox.top],[sourceBox.left+sourceBox.width-1,sourceBox.top],[sourceBox.left,sourceBox.top+sourceBox.height-1],[sourceBox.left+sourceBox.width-1,sourceBox.top+sourceBox.height-1]].every(([u,v])=>matches(entry.region,u,v))};});
    bands.push({label,file,physicalPart:side+1,sourceBox,clipChecked:true,sourceRect:s,dest:d,composedTransform:image.m,originalFiltersSha256:createHash('sha256').update(JSON.stringify(originalFilters)).digest('hex'),renderedFiltersSha256:createHash('sha256').update(JSON.stringify(image.n.filters)).digest('hex'),controlDensity:control,fields,keepAtCenter:(resolvedFinish.keepBeta??[]).some((region:any)=>matches(region,cx,cy)),paperAtCenter:(resolvedFinish.paper??[]).some((region:any)=>matches(region,cx,cy)),sourceMeanLuminance:source.reduce((a,b)=>a+b,0)/source.length,printedBlackFraction:black/raw.length});
    console.log(id+' '+label+' black fraction '+(black/raw.length*100).toFixed(3)+'%');
   }
   if(!measureOnly)for(let yy=0;yy<r.height;yy+=960)for(let xx=0;xx<r.width;xx+=960){const width=Math.min(960,r.width-xx),height=Math.min(960,r.height-yy),i=tile++%4;
    tiles.push({input:Buffer.from('<svg width="970" height="30"><rect width="970" height="30" fill="white"/><text x="5" y="20" font-size="15">'+id+' ROI '+(index+1)+' / native600 offset '+xx+','+yy+'</text></svg>'),left:i%2*970,top:Math.floor(i/2)*1000},{input:await sharp(png).extract({left:xx,top:yy,width,height}).png().toBuffer(),left:i%2*970,top:Math.floor(i/2)*1000+30});
    if(i===3){await sharp({create:{width:1940,height:2000,channels:3,background:'#ddd'}}).composite(tiles.splice(0)).png().toFile(join(out,id+suffix+'-native-board-'+Math.ceil(tile/4)+'.png'));}
   }
   console.log(id+' native ROI '+(index+1)+' / '+boxes.length+' saved');
  }
  }
  if(tiles.length)await sharp({create:{width:1940,height:2000,channels:3,background:'#ddd'}}).composite(tiles).png().toFile(join(out,id+suffix+'-native-board-'+Math.ceil(tile/4)+'.png'));
  manifest.panels[id]={engine,bookSha256,assetFinishSha256:createHash('sha256').update(JSON.stringify(doc.assets[id].finish)).digest('hex'),records};manifest.measurements[id]={engine,bookSha256,tone:doc.assets[id].finish.regionTones.map((r:any)=>r.tone),bands};
  writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n');
 }
 assert(!bag.items.some(d=>d.severity==='error'||d.severity==='warning'));writeFileSync(join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log('PASS: '+ids.length+' assigned skies rendered from original print-profile pages in memory at native 600 dpi; only 1-bit / 600 dpi edge and density crops saved; 0 warnings; no full-book print.');
}
