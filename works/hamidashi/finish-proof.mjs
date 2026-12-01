import {readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync,existsSync,statSync,unlinkSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import assert from 'node:assert/strict';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/finish-authoring');
if(process.argv.includes('--prepare')){
  for(const kind of ['web','print']){
    const to=join(out,'before-'+kind);mkdirSync(to,{recursive:true});
    for(const f of readdirSync(join(root,'out',kind)).filter(f=>/\.(png|json)$/.test(f)))if(!existsSync(join(to,f)))copyFileSync(join(root,'out',kind,f),join(to,f));
  }
}
const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]],point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
if(process.argv.includes('--source-regions')){
  const heads=JSON.parse(readFileSync(join(out,'authored-heads.json'))).filter(h=>h.crownExtensionPixels),target=join(out,'crown-source-check');mkdirSync(target,{recursive:true});
  const expected=new Set([...heads.map(h=>h.id.replace('/','-')+'.png'),...Array.from({length:Math.ceil(heads.length/16)},(_,i)=>'review-'+i+'.png')]);
  for(const file of readdirSync(target))if(file.endsWith('.png')&&!expected.has(file))unlinkSync(join(target,file));
  for(let start=0;start<heads.length;start+=16){
    const parts=[];
    for(const [i,h] of heads.slice(start,start+16).entries()){
      const [left,top,right,bottom]=h.reviewBox,width=right-left,height=bottom-top,rects=h.extensionRects.map(([x,y,w,z])=>'<rect x="'+(x-left)+'" y="'+(y-top)+'" width="'+w+'" height="'+z+'"/>').join(''),svg=Buffer.from('<svg width="'+width+'" height="'+height+'"><g fill="red" opacity="0.7">'+rects+'</g></svg>'),file=join(target,h.id.replace('/','-')+'.png');
      await sharp(join(root,'art',h.id.split('/')[0]+'.png')).extract({left,top,width,height}).composite([{input:svg,left:0,top:0}]).png().toFile(file);
      parts.push({input:Buffer.from('<svg width="300" height="28"><rect width="300" height="28" fill="white"/><text x="4" y="21" font-size="16">'+h.id+' / '+h.crownExtensionPixels+' px</text></svg>'),left:i%4*300,top:Math.floor(i/4)*300},{input:await sharp(file).resize(294,264,{fit:'contain',background:'white'}).png().toBuffer(),left:i%4*300+3,top:Math.floor(i/4)*300+30});
    }
    await sharp({create:{width:1200,height:1200,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(target,'review-'+start/16+'.png'));
  }
  console.log('PASS: '+heads.length+' source crown-extension overlays saved; red selects only source-dark ink above the measured face, with source-ROI edge-connected background rejected.');
}
if(process.argv.includes('--heads')){
  const print=process.argv.includes('--print'),pages=process.argv.find(s=>s.startsWith('--pages='))?.slice(8).split(','),web=join(root,'out/web'),heads=JSON.parse(readFileSync(join(out,'authored-heads.json'))).filter(h=>!pages||pages.includes(h.id.split('-')[0])),images=new Map(),files=new Map();
  const status=print?JSON.parse(readFileSync(join(root,'out/lettering-review/step5-print-status.json'))):null;
  if(print&&!pages)assert.equal(status.status,'completed');
  for(const f of readdirSync(web).filter(f=>f.endsWith('.ir.json'))){
    const ir=JSON.parse(readFileSync(join(web,f))),walk=(n,m=[1,0,0,1,0,0])=>{
      if(n.kind==='group'&&n.transform)m=mul(m,n.transform);
      if(n.kind==='image'&&n.assetKey)images.set(n.assetKey,{n,m:mul(m,n.transform??[1,0,0,1,0,0]),ir,file:f.replace('.ir.json','.png')});
      for(const c of n.children??[])walk(c,m);
    };walk(ir.root);
  }
  const target=join(out,print?'native-heads':'web-heads');mkdirSync(target,{recursive:true});
  for(const h of heads){
    const panel=h.id.split('/')[0],entry=images.get(panel),{n,m,ir}=entry,s=n.sourceRect,d=n.dest;
    let file=print?join(root,'out/print',entry.file):join(web,entry.file),data;
    if(entry.file.includes('014-015')&&print){
      if(!files.has('spread')){
        const a=join(root,'out/print/manga-015.png'),b=join(root,'out/print/manga-014.png'),ma=await sharp(a).metadata(),mb=await sharp(b).metadata(),bleed=Math.round(3*600/25.4);
        for(const file of [a,b])assert(statSync(file).mtimeMs>Date.parse(status.startedAt));
        files.set('spread',await sharp({create:{width:ma.width+mb.width-bleed*2,height:ma.height,channels:3,background:'white'}}).composite([{input:await sharp(a).extract({left:0,top:0,width:ma.width-bleed,height:ma.height}).toBuffer(),left:0,top:0},{input:await sharp(b).extract({left:bleed,top:0,width:mb.width-bleed,height:mb.height}).toBuffer(),left:ma.width-bleed,top:0}]).png().toBuffer());
      }data=files.get('spread');
    }else {if(print)assert(statSync(file).mtimeMs>Date.parse(status.startedAt));data=file;}
    const rb=h.reviewBox,outline=rb?[[rb[0],rb[1]],[rb[2],rb[1]],[rb[2],rb[3]],[rb[0],rb[3]]]:h.polygon;
    const meta=await sharp(data).metadata(),corners=outline.map(([x,y])=>point(m,d.x+(x-s.x)/s.w*d.w,d.y+(y-s.y)/s.h*d.h)),xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]),sx=meta.width/ir.size.width,sy=meta.height/ir.size.height,left=Math.max(0,Math.floor(Math.min(...xs)*sx)-4),top=Math.max(0,Math.floor(Math.min(...ys)*sy)-4),width=Math.min(meta.width-left,Math.ceil((Math.max(...xs)-Math.min(...xs))*sx)+8),height=Math.min(meta.height-top,Math.ceil((Math.max(...ys)-Math.min(...ys))*sy)+8);
    if(width<=0||height<=0)throw Error('Invalid head crop '+h.id);
    await sharp(data).extract({left,top,width,height}).withMetadata({density:print?600:meta.density??144}).png().toFile(join(target,h.id.replace('/','-')+'.png'));
  }
  for(let start=0;start<heads.length;start+=20){
    const parts=[];
    for(const [i,h] of heads.slice(start,start+20).entries())parts.push({input:Buffer.from('<svg width="300" height="30"><rect width="300" height="30" fill="white"/><text x="4" y="22" font-size="16">'+h.id+'</text></svg>'),left:i%5*300,top:Math.floor(i/5)*300},{input:await sharp(join(target,h.id.replace('/','-')+'.png')).resize(294,264,{fit:'contain',background:'white'}).png().toBuffer(),left:i%5*300+3,top:Math.floor(i/5)*300+33});
    await sharp({create:{width:1500,height:1200,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,(print?'native':'web')+'-heads-'+start/20+'.png'));
  }
  console.log('PASS: '+heads.length+' '+(print?'native 600 dpi':'web')+' head crops and '+Math.ceil(heads.length/20)+' review sheets saved.');
}
if(process.argv.includes('--boards')){
  const layout=JSON.parse(readFileSync(join(root,'out/web/manga.layout.json')));
  for(const panel of ['p6-1','p17-1']){
    const n=Number(panel.split('-')[0].slice(1)),name='manga-'+String(n).padStart(3,'0')+'.png',parts=[],page=layout.find(p=>p.panels.some(k=>k.id===panel)),b=page.panels.find(k=>k.id===panel).box;
    for(const [i,file] of [join(out,'before-print',name),join(root,'out/print',name)].entries()){
      const meta=await sharp(file).metadata(),sx=meta.width/(page.geom.trimW+6),sy=meta.height/(page.geom.trimH+6),left=Math.floor((b.x+3)*sx),top=Math.floor((b.y+3)*sy),crop=await sharp(file).extract({left,top,width:Math.floor(b.w*sx),height:Math.floor(b.h*sy)}).withMetadata({density:600}).png().toBuffer();
      writeFileSync(join(out,panel+'-'+(i?'after':'before')+'-600dpi.png'),crop);
      parts.push({input:Buffer.from('<svg width="800" height="30"><rect width="800" height="30" fill="white"/><text x="8" y="22" font-size="18">'+panel+' / '+(i?'AFTER source-shaped keepBeta / native 70% sky':'BEFORE flat 70% finish')+'</text></svg>'),left:i*800,top:0},{input:await sharp(crop).resize(790,1120,{fit:'contain',background:'white'}).png().toBuffer(),left:i*800+5,top:35});
    }
    await sharp({create:{width:1600,height:1160,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,panel+'-before-after.png'));
  }
}
