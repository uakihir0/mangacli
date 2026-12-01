import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/finish-authoring'),candidate=process.argv.includes('--candidate'),dir=join(out,candidate?'region-tone-candidate':'regional-sky-print'),base=candidate?'region-tone-candidate-002':'manga-006';
const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]],point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const find=(n,m=[1,0,0,1,0,0])=>{if(n.kind==='group'&&n.transform)m=mul(m,n.transform);if(n.kind==='image'&&n.assetKey==='p6-1')return {n,m:mul(m,n.transform??[1,0,0,1,0,0])};for(const c of n.children??[]){const r=find(c,m);if(r)return r;}};
const ir=JSON.parse(readFileSync(join(dir,base+'.ir.json'))),old=JSON.parse(readFileSync(join(out,'web-pre-crown-cleanup/manga-006.ir.json'))),a=find(ir.root),b=find(old.root);
for(const k of ['sourceRect','dest','transform'])assert.deepEqual(a.n[k],b.n[k]);assert.deepEqual(a.m,b.m);
const png=join(dir,base+'.png'),meta=await sharp(png).metadata();assert.equal(meta.density,600);assert.equal(readFileSync(png)[24],1);
for(const [name,box] of [['sky-edge',[500,700,600,1500]],['crown-edge',[900,100,1500,700]]]){
 const [x,y,w,h]=box,s=a.n.sourceRect,d=a.n.dest,corners=[[x,y],[x+w,y+h]].map(([u,v])=>point(a.m,d.x+(u-s.x)/s.w*d.w,d.y+(v-s.y)/s.h*d.h)),sx=meta.width/ir.size.width,sy=meta.height/ir.size.height;
 const crop={left:Math.floor(corners[0][0]*sx),top:Math.floor(corners[0][1]*sy),width:Math.floor((corners[1][0]-corners[0][0])*sx),height:Math.floor((corners[1][1]-corners[0][1])*sy)},parts=[];
 for(const [i,file] of [join(root,'out/print/manga-006.png'),png].entries()){
  const image=await sharp(file).extract(crop).withMetadata({density:600}).png().toBuffer();writeFileSync(join(out,'p6-1-'+name+'-'+(i?'region127':'before')+'-600dpi.png'),image);
  parts.push({input:Buffer.from('<svg width="800" height="30"><rect width="800" height="30" fill="white"/><text x="6" y="22" font-size="18">'+(i?'c972d97 regional sky':'9865843 keepBeta fallback')+'</text></svg>'),left:i*800,top:0},{input:await sharp(image).resize(790,1100,{fit:'contain',background:'white'}).png().toBuffer(),left:i*800+5,top:35});
 }
 await sharp({create:{width:1600,height:1140,channels:3,background:'#ddd'}}).composite(parts).png().toFile(join(out,'p6-1-'+name+'-comparison.png'));
}
console.log('PASS: P6-1 region-tone proof is native 600 dpi / 1-bit; sourceRect, dest and composed transforms match the prior keepBeta print. Unresized sky/crown edge crops saved.');
