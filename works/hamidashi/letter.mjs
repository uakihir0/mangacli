import {readFileSync,writeFileSync,existsSync,copyFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import polygonClipping from 'polygon-clipping';
const root=dirname(fileURLToPath(import.meta.url));
const backup=join(root,'out/lettering-review/art-only.yaml');
if(!existsSync(backup))copyFileSync(join(root,'manga.yaml'),backup);
const doc=YAML.parse(readFileSync(backup,'utf8'));
const measured=JSON.parse(readFileSync(join(root,'art/measurements.json')));
Object.assign(measured,JSON.parse(readFileSync(join(root,'art/finish-faces.json'))));
const sizes=JSON.parse(readFileSync(join(root,'art/source-sizes.json')));
const finishRegions=JSON.parse(readFileSync(join(root,'art/finish-regions.json')));
const finishMasses=JSON.parse(readFileSync(join(root,'art/finish-masses.json')));
const finishSkies=JSON.parse(readFileSync(join(root,'art/finish-skies.json')));
const finishContours=JSON.parse(readFileSync(join(root,'art/finish-contours.json')));
const lettering=JSON.parse(readFileSync(join(root,'lettering.json')));
doc.fonts={brush:'catalog:yuji-boku',calligraphy:'catalog:yuji-syuku',antique:'catalog:zen-antique',gothic:'catalog:noto-sans-jp@600',dialogue:{compose:[{font:'antique',ranges:['kana','punct'],scale:1.04},{font:'gothic'}],fallback:['gothic']},thought:'dialogue',whisper:'dialogue',shout:'catalog:zen-kaku-gothic-new@900',narration:'catalog:shippori-mincho@500'};
Object.assign(doc.characters,{mob1:{name:'級友Ａ'},mob2:{name:'級友Ｂ'},childSouma:{name:'幼いソウマ'},posterBoy:{name:'ポスターの少年'},classroomAdult:{name:'教室奥の大人'}});
for(const [who] of Object.values(measured).flat())if(who.startsWith('classmate'))doc.characters[who]={name:'背景の級友'+who.slice('classmate'.length)};
doc.defaults.balloon={fontSize:'18Q',writing:'vertical',lineHeight:1.25,padding:['0.45em','0.55em'],maxChars:7,autoPlace:{weights:{figure:0}}};
delete doc.styles;
const actionCuts={p6:['6deg',null,'-6deg'],p7:['-10deg','-7deg','12deg'],p8:['-10deg',null,'12deg'],p9:['10deg','-8deg','-11deg'],p12:['10deg',null,'-11deg'],p13:['-10deg',null,'12deg'],p16:['9deg',null,'9deg']};
const dominantPanels=new Set(['p6-1','p12-1','p13-1']);
for(const page of doc.pages){
  page.finish='manga';
  for(const panel of page.panels)if(dominantPanels.has(panel.id))panel.dominant={overlap:'6mm'};
  const cut=actionCuts[page.id];
  if(cut){
    page.layout.rows[0].slant=cut[0];
    if(cut[1])page.layout.rows[1].slant=cut[1];
    page.layout.rows.find(row=>row.cols.length>1).colSlant=[cut[2]];
    if(page.id==='p13')page.layout.rows[1].cols=[0.8,1.2];
    if(page.id==='p7')page.layout.rows[1].height='45mm';
    for(const [i,panel] of page.panels.entries())panel.border={width:i===0?'0.65mm':'0.45mm'};
  }
  if(['p2','p3','p4','p18','p19','p20'].includes(page.id))for(const panel of page.panels)panel.border={width:'0.4mm'};
  if(page.id==='p8')page.layout={split:'rows',sizes:[0.65,0.35],slant:['-10deg'],children:[{panel:'p8-1'},{split:{line:[['0%','0%'],['65%','100%']]},children:[{panel:'p8-2'},{panel:'p8-3'}]}]};
  if(page.id==='p19')page.layout.rows.at(-1).colSlant=['-6deg'];
  if(page.id==='p10'){
    page.mood='flashback';page.flashbackBorder='white';
    for(const panel of page.panels){delete panel.mood;delete panel.flashbackBorder;delete panel.border;}
  }
  for(const panel of page.panels)if(panel.id==='p11-1'){
    panel.mood='flashback';panel.flashbackBorder='white';delete panel.border;
  }
  if(page.id==='p17'){
    page.layout={template:'impact-diagonal',area:['16mm','18.5mm','150mm','146mm'],params:{angle:-1,ratio:0.67,bleed:false}};
    for(const [i,panel] of page.panels.entries()){
      panel.order=i+1;
      panel.border={width:i===0?'0.7mm':'0.4mm'};
      if(i>1)Object.assign(panel,{overlay:true,coords:'page',box:[i===2?'92.25mm':'16mm','177.53mm','73.75mm','60.97mm']});
    }
  }
  if(page.id==='p14')for(const [i,panel] of page.panels.entries())if(i){
    const x=i===1?87:9;
    delete panel.box;
    panel.polygon=[[`${x}mm`,'190mm'],[`${x+70}mm`,'176mm'],[`${x+70}mm`,'232mm'],[`${x}mm`,'246mm']];
    panel.knockout='1mm';
  }
}
for(const [id,people] of Object.entries(measured)){
  const a=doc.assets[id], [w,h]=sizes[id];a.anchors={};a.regions={};delete a.character;delete a.characters;
  people.forEach(([who,mx,my,x,y,fw,fh],i)=>{
    if(people.length>1){
      a.regions[`face-${who}`]=[Math.round(x*w),Math.round(y*h),Math.round(fw*w),Math.round(fh*h)];
      a.characters??={};
      a.characters[who]={anchors:{mouth:[Math.round(mx*w),Math.round(my*h)]},regions:{face:[Math.round(x*w),Math.round(y*h),Math.round(fw*w),Math.round(fh*h)]}};
      delete a.character;
      return;
    }
    a.anchors[`${who}-mouth`]=[Math.round(mx*w),Math.round(my*h)];
    a.regions[`face-${who}`]=[Math.round(x*w),Math.round(y*h),Math.round(fw*w),Math.round(fh*h)];
    if(i===0){a.character=who;a.anchors.mouth=a.anchors[`${who}-mouth`];a.regions.face=a.regions[`face-${who}`];}
    else a.regions.avoid=a.regions[`face-${who}`];
  });
  const paper=people.filter(p=>p[0]!=='nagui').map(p=>'face-'+p[0]);
  const keepBeta=[...(finishRegions[id]??[])];
  a.finish={style:'manga',lpi:60,betaTone:.7,paper,keepBeta};
}
for(const id of Object.keys(finishMasses))if(!measured[id])doc.assets[id].finish={style:'manga',lpi:60,betaTone:.7,keepBeta:finishRegions[id]};
for(const [id,sky] of Object.entries(finishSkies)){
  const a=doc.assets[id];a.regions??={};a.regions.sky=sky.sky;
  const [x,y,w,h]=sky.sky,rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const contour=finishContours[id],basis=contour?.basis,actual=sizes[id];
  const scale=([u,v])=>[Math.round(u/basis[0]*actual[0]),Math.round(v/basis[1]*actual[1])];
  const outer=contour?contour.sky.map(scale):rect(x,y,w,h),holes=[];
  for(const [ex,ey,ew,eh] of contour?[]:sky.exclude??[]){
    const left=Math.max(x,ex),top=Math.max(y,ey),right=Math.min(x+w,ex+ew),bottom=Math.min(y+h,ey+eh);
    if(left>=right||top>=bottom)continue;
    holes.push(rect(left,top,right-left,bottom-top));
  }
  if(contour){
    const excluded=[...(contour.exclude??[])];
    if(contour.moon){const [cx,cy,r]=contour.moon;excluded.push(Array.from({length:96},(_,i)=>[cx+r*Math.cos(i*Math.PI/48),cy+r*Math.sin(i*Math.PI/48)]));}
    holes.push(...excluded.map(points=>points.map(scale)));
  }
  const shape=holes.length?polygonClipping.difference([outer],...holes.map(hole=>[hole])):[[outer]];
  const encode=shape=>{
    const polygon=[];
    for(const rings of shape)for(const ring of rings){
      if(!polygon.length)polygon.push(...ring);
      else polygon.push(polygon[0],ring[0],...ring.slice(1),ring[0],polygon[0]);
    }
    return polygon;
  };
  const ys=shape.flat(2).map(point=>point[1]),minY=Math.min(...ys),maxY=Math.max(...ys);
  if(!ys.length)throw Error(id+': empty sky region');
  a.finish.regionTones=[{region:encode(shape),tone:sky.tone}];
  if(sky.rampEnd>minY&&sky.rampEnd<maxY){
    if(sky.tone.angle!=='180deg')throw Error(id+': rampEnd requires a vertical sky gradient');
    const lower={from:sky.tone.to+.04,to:sky.tone.to,angle:sky.tone.angle};
    const join=lower.from+(lower.to-lower.from)*(sky.rampEnd-minY)/(maxY-minY);
    a.finish.regionTones[0].tone=lower;
    const upper=polygonClipping.intersection(shape,[rect(0,0,actual[0],sky.rampEnd)]);
    if(!upper.length)throw Error(id+': empty upper sky region');
    a.finish.regionTones.push({region:encode(upper),tone:{...sky.tone,to:join}});
  }
}
const pct=n=>`${n}%`;
const backdrop={color:'white',feather:'2.5bmm',padding:'2bmm',opacity:0.95};
const placed={};
for(const page of doc.pages)for(const panel of page.panels){
  const id=panel.id;placed[id]=panel;
  const art=panel.layers[0];art.id=`art-${id}`;
  Object.assign(art,{size:['100%','100%'],at:['50%','50%'],fit:'cover'});
  if(id==='p1-1'||dominantPanels.has(id))delete art.size;
  if(id==='p10-4')Object.assign(art,{focus:[0.5,0]});
  if(['p13-3','p11-2'].includes(id))delete art.focus;
  if(id==='p7-2')Object.assign(art,{zoom:1.05,focus:[0.6,0.4]});
  if(id==='p8-2')Object.assign(art,{focus:[0.5,0.3]});
  if(id==='p8-3')Object.assign(art,{zoom:1.15,focus:[0.5,0.2]});
  if(id==='p17-2')Object.assign(art,{focus:[0.5,0]});
  for(const [i,b] of (lettering[id]?.b??[]).entries()){
    const [text,who,x,y,as='say',more={}]=b;
    const balloon={id:`${id}-dialogue-${i+1}`,balloon:text,...(x===null?{}:{at:[pct(x),pct(y)]}),as,...more};
    if(who){
      balloon.who=who;
      if(as==='offscreen')balloon.tail={offscreen:'top'};
    }
    if(as==='inverted'){balloon.shape='wavy';balloon.fill='black';balloon.color='white';}
    if(['shout','scream'].includes(as)){balloon.fontScale=as==='shout'?1.22:1.3;balloon.fontSize='19Q';}
    else if(!['narration','monologue','inverted','yell-box'].includes(as)){
      const length=text.replace(/\s/g,'').length;
      balloon.stroke={width:as==='think'||as==='whisper'?'0.2mm':length<=5?'0.22mm':length>=18?'0.28mm':'0.25mm'};
    }
    if(as==='whisper')balloon.fontSize='17Q';
    if(as==='monologue'){
      panel.layers.push({id:balloon.id,text,at:balloon.at,font:'dialogue',fontSize:'17Q',writing:'vertical',outline:'none',backdrop});
      continue;
    }
    if(id==='p5-2'&&i===1)balloon.tail='none';
    if(id==='p6-2')balloon.fontSize='18Q';
    if(id==='p13-3')balloon.fontScale=1.15;
    if(id==='p2-2'&&i===0)balloon.fontScale=1.1;
    if(['p3-2','p6-3','p9-4'].includes(id)&&i===1)balloon.connect={to:`${id}-dialogue-1`,style:'overlap'};
    panel.layers.push(balloon);
  }
  for(const [i,s] of (lettering[id]?.s??[]).entries()){
    const [text,x,y,angle,more={}]=s;
    panel.layers.push({id:`${id}-sound-${i+1}`,sfx:text,at:[pct(x),pct(y)],writing:'vertical',rotate:`${angle}deg`,...(['p7-4','p12-2'].includes(id)?{brush:{style:'speed'}}:{}),clip:'panel',...more});
  }
}
const text=(id,t,x,y,size,more={})=>placed[id].layers.push({text:t,at:[pct(x),pct(y)],fontSize:`${size}mm`,writing:'vertical',...more});
text('p1-1','<b>ハミダシ</b>',63,17,22,{font:'brush',writing:'horizontal',rotate:'-6deg',color:'white',outline:'0.7mm black'});
text('p1-1','その筆は、\n枠に収まらない。',87,39,5,{color:'black',outline:'none',backdrop});
text('p1-1','作画・構成　ハミダシ制作室',84,82,3,{writing:'horizontal',anchor:'right',outline:'none',backdrop});
text('p1-1','特別読切　二十頁',87,68,3.5,{outline:'none',backdrop});
text('p3-3','白石陽和',31,78,3,{font:'calligraphy',writing:'horizontal',rotate:'-5deg',outline:'none',backdrop});
text('p8-1','斬',47,85,6,{font:'narration',outline:'none',backdrop});
text('p14-1','<b>守</b>',75,29,62,{font:'brush',outline:'1.2mm white'});
text('p16-3','<ruby=しらいし／ひより>白石／陽和</ruby>',26,77,8,{font:'calligraphy',rotate:'-10deg',outline:'none',backdrop});
text('p17-4','筆坂颯真',44,60,3.5,{font:'calligraphy',writing:'horizontal',color:'#aaa',outline:'none'});
text('p19-4','ソウマ',56,69,8,{font:'calligraphy',writing:'horizontal',rotate:'-24deg',outline:'none'});
for(const [pid,copy] of [['p3','その名は、まだ誰も知らない。'],['p19','消えても、残るもの。']]){
  doc.pages.find(p=>p.id===pid).hashira={text:copy,fontSize:'2.5mm',align:'center'};
}
for(const [id,angle,ellipse] of [['p7-3','-6deg',['56%','43%','29%','43%']],['p7-4','-18deg',['53%','50%','34%','39%']],['p8-1','-12deg',['48%','49%','33%','43%']],['p12-1','-16deg',['40%','52%','35%','43%']],['p16-3','-65deg',['48%','49%','40%','44%']]]){
  placed[id].layers.splice(1,0,{id:`${id}-motion`,effect:'speed-lines',angle,color:id==='p16-3'?'white':'black',spacing:['1mm','3.2mm'],length:['18%','58%'],thickness:['0.08mm','0.28mm'],taper:'both',align:'random',cluster:0.55,opacity:0.7,clear:{ellipse},clip:'panel'});
}
placed['p13-1'].layers.splice(1,0,{id:'p13-1-focus',effect:'focus-lines',center:['42%','35%'],inner:['35%','42%'],innerJitter:0.45,angleJitter:0.85,count:90,thickness:['0.08mm','0.35mm'],taper:'in',cluster:0.5,clear:{ellipse:['42%','45%','34%','43%']},opacity:0.7,clip:'panel'});
const yaml=new YAML.Document(doc);
YAML.visit(yaml,{Seq(_,node){if(node.items.every(YAML.isScalar))node.flow=true;}});
writeFileSync(join(root,'manga.yaml'),yaml.toString({lineWidth:0}));
console.log(`Lettered ${Object.keys(lettering).length} panels, measured ${Object.keys(measured).length} assets; brush typography and hashira placed.`);
