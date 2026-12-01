import assert from 'node:assert/strict';
import {copyFileSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import YAML from 'yaml';
import sharp from 'sharp';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit');
const ids=['p6','p12','p13','p14','p16'];
const file=(prefix,id)=>prefix+'-'+id.slice(1).padStart(3,'0')+(id==='p14'?'-015':'')+'.png';
if(process.argv.includes('--prepare')){
  const baseline=join(audit,'dominant-baseline.yaml');
  const source=readFileSync(existsSync(baseline)?baseline:join(root,'manga.yaml'),'utf8'),doc=YAML.parse(source);
  if(!existsSync(baseline))writeFileSync(baseline,source);
  for(const id of ids){
    const page=doc.pages.find(p=>p.id===id);
    page.panels[0].dominant={overlap:'6mm'};
    delete page.panels[0].layers[0].size;
    assert.equal(page.panels.filter(p=>p.dominant).length,1);
    const before=join(audit,'dominant-'+id+'-before.png');
    if(!existsSync(before))copyFileSync(join(root,'out/web',file('manga',id)),before);
  }
  writeFileSync(join(root,'dominant-preview.yaml'),YAML.stringify(doc,{lineWidth:0}));
  console.log('Prepared five dominant 6mm trials against the same #111-engine baseline.');
}else{
  const layout=JSON.parse(readFileSync(join(root,'out/dominant-preview/dominant-preview.layout.json'),'utf8'));
  const facts=[];
  for(const id of ids){
    const final=process.argv.includes('--final')&&['p6','p12','p13'].includes(id);
    const before=join(audit,'dominant-'+id+'-before.png'),after=join(root,final?'out/web':'out/dominant-preview',file(final?'manga':'dominant-preview',id));
    const width=id==='p14'?1000:700,height=id==='p14'?706:990;
    const label=s=>Buffer.from('<svg width="'+width+'" height="30"><rect width="100%" height="100%" fill="white"/><text x="8" y="21" font-size="18">'+id+' '+s+'</text></svg>');
    await sharp({create:{width:width*2+16,height:height+30,channels:3,background:'white'}}).composite([
      {input:label('BEFORE'),left:0,top:0},{input:label('AFTER dominant 6mm'),left:width+16,top:0},
      {input:await sharp(before).resize(width,height,{fit:'contain',background:'white'}).png().toBuffer(),left:0,top:30},
      {input:await sharp(after).resize(width,height,{fit:'contain',background:'white'}).png().toBuffer(),left:width+16,top:30}
    ]).png().toFile(join(audit,'dominant-'+id+'-comparison.png'));
    const page=(final?JSON.parse(readFileSync(join(root,'out/web/manga.layout.json'),'utf8')):layout).find(p=>p.geom.id===id),m=await sharp(after).metadata(),sx=m.width/page.geom.trimW,sy=m.height/page.geom.trimH;
    const pieces=[];
    for(const panel of page.panels.slice(1)){
      const b=panel.box,left=Math.max(0,Math.floor((b.x-1)*sx)),top=Math.max(0,Math.floor((b.y-1)*sy));
      const image=await sharp(after).extract({left,top,width:Math.min(m.width-left,Math.ceil((b.w+2)*sx)),height:Math.min(m.height-top,Math.ceil((b.h+2)*sy))}).png().toBuffer();
      pieces.push({image,metadata:await sharp(image).metadata()});
    }
    const total=pieces.reduce((s,p)=>s+p.metadata.width,0),tall=Math.max(...pieces.map(p=>p.metadata.height));
    let x=0;
    await sharp({create:{width:total,height:tall,channels:3,background:'white'}}).composite(pieces.map(p=>{const v={input:p.image,left:x,top:0};x+=p.metadata.width;return v;})).png().toFile(join(audit,'dominant-'+id+'-neighbours-native.png'));
    const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
    facts.push({page:id,main:page.panels[0].id,afterSource:after,kept:final,beforeHash:hash(before),afterHash:hash(after),identical:hash(before)===hash(after),boxes:page.panels.map(p=>({id:p.id,box:p.box}))});
  }
  writeFileSync(join(audit,'dominant-trials.json'),JSON.stringify(facts,null,2)+'\n');
  console.log('PASS: five same-engine reading-size comparisons and five unresized neighbour boards saved.');
  console.log(facts.map(p=>p.page+': '+(p.identical?'pixel-identical':'changed')).join('\n'));
}
