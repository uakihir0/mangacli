import sharp from 'sharp';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit');
const raw=readFileSync(join(root,'out/audit-layout.json'),'utf8'),layout=JSON.parse(raw.slice(raw.indexOf('{'))).layout;
const doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const tailWidthOverrides=[];
const scan=(value,path=[])=>{
  if(!value||typeof value!=='object')return;
  for(const [key,child]of Object.entries(value)){
    if(key==='tail'&&child&&typeof child==='object')for(const k of Object.keys(child))if(/width|breadth/i.test(k))tailWidthOverrides.push([...path,key,k].join('.'));
    scan(child,[...path,key]);
  }
};
scan(doc);
if(tailWidthOverrides.length)throw Error('Unexpected tail-width overrides: '+tailWidthOverrides.join(', '));
const pointIn=(q,poly)=>{
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>q.y)!==(b.y>q.y)&&q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
};
const crops=[],dashed=[],containment=[],coverage=[],sfx=[],shouts=[],reactions=[],captions=[];
const crop=async(page,bbox,name)=>{
  const number=page.id==='p14'?'014-015':page.id.slice(1).padStart(3,'0');
  const file=join(root,'out/web',`manga-${number}.png`),m=await sharp(file).metadata(),sx=m.width/page.trim[0],sy=m.height/page.trim[1];
  const left=Math.max(0,Math.floor((bbox.x-2)*sx)),top=Math.max(0,Math.floor((bbox.y-2)*sy));
  const width=Math.min(m.width-left,Math.ceil((bbox.w+4)*sx)),height=Math.min(m.height-top,Math.ceil((bbox.h+4)*sy));
  const buffer=await sharp(file).extract({left,top,width,height}).png().toBuffer();
  if(name)await sharp(buffer).toFile(join(out,name));
  return {buffer,width,height};
};
for(const page of layout){
  const manuscript=doc.pages.find(p=>p.id===page.id),panels=new Map(page.panels.map(p=>[p.id,p]));
  const balloons=new Map(manuscript.panels.flatMap(p=>p.layers.filter(l=>l.balloon).map(l=>[l.id,l])));
  const number=page.id==='p14'?'014-015':page.id.slice(1).padStart(3,'0');
  const ir=JSON.parse(readFileSync(join(root,'out/web',`manga-${number}.ir.json`),'utf8')),points=new Map();
  const walk=n=>{
    if(balloons.has(n.tag?.elementId)&&n.tag.role==='text'&&n.paint){
      const list=points.get(n.tag.elementId)??[];
      for(const c of n.path??[])for(let i=1;i<c.length;i+=2)list.push({x:c[i],y:c[i+1]});
      points.set(n.tag.elementId,list);
    }
    if(n.kind==='image'&&n.tag?.elementId?.startsWith('art-')){
      const panel=panels.get(n.tag.elementId.slice(4)),d=n.dest,t=n.transform??[1,0,0,1,0,0];
      if(panel){
        const b=panel.box,rect={x:d.x+t[4],y:d.y+t[5],w:d.w,h:d.h};
        if(rect.x>b.x+.05||rect.y>b.y+.05||rect.x+rect.w<b.x+b.w-.05||rect.y+rect.h<b.y+b.h-.05)throw Error('Image leaves a letterbox: '+panel.id);
        coverage.push(panel.id);
      }
    }
    for(const c of n.children??[])walk(c);
  };
  walk(ir.root);
  for(const e of page.elements){
    if(e.type==='sfx'){const name=e.id+'-sfx.png';await crop(page,e.bbox,name);sfx.push({id:e.id,crop:name});}
    const balloon=balloons.get(e.id);if(!balloon)continue;
    const list=points.get(e.id)??[],poly=panels.get(e.panel).polygon,bad=list.filter(q=>!pointIn(q,poly));
    if(!list.length||bad.length)throw Error('Balloon glyph outside polygon: '+e.id+' ('+bad.length+')');
    containment.push(e.id);
    if(balloon.as==='narration'){const name=e.id+'-caption.png';await crop(page,e.bbox,name);captions.push(name);}
    if(/^[!！?？]{2}$/.test(balloon.balloon)){const name=e.id+'-reaction.png';await crop(page,e.bbox,name);reactions.push(name);}
    if(['shout','scream'].includes(balloon.as)){shouts.push(e.id);await crop(page,e.bbox,e.id+'-shout.png');}
    if(balloon.tail!=='none'&&balloon.who&&!['monologue','shock'].includes(balloon.as))crops.push({id:e.id,...await crop(page,e.bbox,e.id==='p18-2-dialogue-1'?'editor-tails-native.png':undefined)});
    if(balloon.as==='whisper'){const name=e.id+'-dashed.png';await crop(page,e.bbox,name);dashed.push(name);}
  }
  if(page.id==='p16'){
    const name=page.elements.find(e=>e.id==='p16-3-text1');
    if(!name)throw Error('Missing compound ruby layer');
    await crop(page,name.bbox,'editor-compound-ruby-100.png');
  }
}
if(coverage.length!==69)throw Error('Expected 69 image placements, got '+coverage.length);
for(let start=0;start<crops.length;start+=6){
  const part=crops.slice(start,start+6),cw=Math.max(...part.map(c=>c.width)),ch=Math.max(...part.map(c=>c.height))+25,inputs=[];
  for(const [i,c]of part.entries()){
    const x=(i%3)*cw,y=Math.floor(i/3)*ch;
    inputs.push({input:Buffer.from(`<svg width="${cw}" height="25"><text x="4" y="19" font-size="16">${c.id}</text></svg>`),left:x,top:y});
    inputs.push({input:c.buffer,left:x,top:y+25});
  }
  await sharp({create:{width:cw*3,height:ch*2,channels:3,background:'white'}}).composite(inputs).png().toFile(join(out,`editor-tails-${1+start/6}.png`));
}
writeFileSync(join(out,'editor-proof.json'),JSON.stringify({imageCoverage:coverage,balloonGlyphContainment:containment,tailBalloons:crops.map(c=>c.id),tailWidthOverrides,dashedCrops:dashed,sfx,shouts,reactions,captions},null,2)+'\n');
console.log('PASS: all 69 image placements cover their complete panel bounds; no contain/letterbox placements.');
console.log('PASS: all '+containment.length+' balloon text paths remain inside their actual panel polygons.');
console.log('PASS: no explicit tail-width overrides; automatic pointed tails and default whisper width scale remain active.');
console.log('Saved '+crops.length+' native tail-balloon proofs in '+Math.ceil(crops.length/6)+' unresized boards, '+dashed.length+' dashed balloons, and editor-compound-ruby-100.png.');
console.log('Saved '+sfx.length+' native SFX crops; '+shouts.length+' shout/scream balloons indexed in the native boards.');
