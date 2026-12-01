import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit');
const names=['baseline','inkTone','lifted75','threshold'],labels=['CONTROL: no filters','A: levels / posterize / AM60','B: lift black to 75% / AM60','C: threshold / kind: lineart'];
const label=(w,s)=>Buffer.from('<svg width="'+w+'" height="34"><rect width="100%" height="100%" fill="white"/><text x="8" y="24" font-family="sans-serif" font-size="16">'+s+'</text></svg>');
for(const [page,panel] of [['p2','p2-2'],['p6','p6-1'],['p10','p10-3']]){
  const reading=[],native=[];
  for(const [i,name] of names.entries()){
    const dir=join(root,'out/author-pm-filter-'+name),layout=JSON.parse(readFileSync(join(dir,'author-pm-filter-'+name+'.layout.json'),'utf8')),p=layout.find(p=>p.geom.id===page),file=readdirSync(dir).find(f=>f.endsWith('-'+String(p.geom.physical[0]).padStart(3,'0')+'.png'));
    const input=join(dir,file),m=await sharp(input).metadata(),s=m.width/p.geom.trimW,b=p.panels.find(k=>k.id===panel).box;
    reading.push({input:label(400,labels[i]),left:400*i,top:0},{input:await sharp(input).resize(390,554,{fit:'contain',background:'white'}).png().toBuffer(),left:400*i+5,top:34});
    const w=Math.min(420,Math.floor(b.w*s)-4),h=Math.min(420,Math.floor(b.h*s)-4),left=Math.min(m.width-w,Math.floor((b.x+b.w*.4)*s-w/2)),top=Math.max(0,Math.min(m.height-h,Math.floor((b.y+b.h*.4)*s-h/2)));
    const crop=await sharp(input).extract({left,top,width:w,height:h}).png().toBuffer();
    await sharp(crop).toFile(join(audit,'author-pm-filter-'+page+'-'+name+'-native.png'));
    native.push({input:label(440,labels[i]),left:440*i,top:0},{input:crop,left:440*i+10,top:34});
  }
  await sharp({create:{width:1600,height:594,channels:3,background:'#ddd'}}).composite(reading).png().toFile(join(audit,'author-pm-filter-'+page+'-reading.png'));
  await sharp({create:{width:1760,height:464,channels:3,background:'#ddd'}}).composite(native).png().toFile(join(audit,'author-pm-filter-'+page+'-native-board.png'));
}
const blur=[];
for(const [i,name] of ['before','requested','solid'].entries()){
  const dir=join(root,'out/author-pm-blur-'+name),layout=JSON.parse(readFileSync(join(dir,'author-pm-blur-'+name+'.layout.json'),'utf8')),p=layout[0],b=p.panels.find(k=>k.id==='p11-2').box,input=join(dir,readdirSync(dir).find(f=>f.endsWith('.png'))),m=await sharp(input).metadata(),s=m.width/p.geom.trimW;
  const crop=await sharp(input).extract({left:Math.ceil(b.x*s),top:Math.ceil(b.y*s),width:Math.floor(b.w*s),height:Math.floor(b.h*s)}).png().toBuffer();
  await sharp(crop).toFile(join(audit,'author-pm-blur-'+name+'-p11-2.png'));blur.push({input:label(600,name),left:600*i,top:0},{input:await sharp(crop).resize(580,520,{fit:'contain',background:'white'}).png().toBuffer(),left:600*i+10,top:34});
}
await sharp({create:{width:1800,height:564,channels:3,background:'#ddd'}}).composite(blur).png().toFile(join(audit,'author-pm-blur-p11-2-comparison.png'));
const buffers=await Promise.all(['before','requested','solid'].map(async n=>sharp(join(audit,'author-pm-blur-'+n+'-p11-2.png')).raw().toBuffer()));
const equal=buffers[0].equals(buffers[1])&&buffers[1].equals(buffers[2]);
console.log('P11-2 requested blur / solid / no stroke: decoded pixels '+(equal?'IDENTICAL (backing not rendered)':'differ'));
writeFileSync(join(audit,'author-pm-blur-result.txt'),'P11-2 requested blur / solid / no stroke: decoded pixels '+(equal?'IDENTICAL (backing not rendered)':'differ')+'\n');
