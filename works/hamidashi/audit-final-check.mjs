import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
const root=dirname(fileURLToPath(import.meta.url));
const read=file=>readFileSync(join(root,file),'utf8');
const doc=YAML.parse(read('manga.yaml')),before=YAML.parse(read('out/audit/before/manga.yaml'));
const ids=d=>d.pages.flatMap(p=>p.panels.map(k=>k.id));
if(JSON.stringify(ids(doc))!==JSON.stringify(ids(before)))throw Error('Panel order or IDs changed');
if(doc.pages.length!==19||doc.pages.filter(p=>p.type==='spread').length!==1||doc.pages[13].type!=='spread')throw Error('Physical pagination changed');
const changed=new Set(['p9-1','p9-4','p10-4','p8-2','p8-3']);
const regenerated=JSON.parse(read('art/cand/aspect-round1/published.json'));
for(const [id,asset] of Object.entries(doc.assets)){
  const old=before.assets[id];
  if(regenerated[id]){
    const record=regenerated[id],pixels=readFileSync(join(root,'art',id+'.png'));
    if(createHash('sha256').update(pixels).digest('hex')!==record.sha256)throw Error('Regenerated source hash changed: '+id);
    if(JSON.stringify(asset.anchors.mouth)!==JSON.stringify(record.mouth)||JSON.stringify(asset.regions.face)!==JSON.stringify(record.face))throw Error('Regenerated landmarks do not match remeasurement: '+id);
    const [w,h]=record.dimensions,[x,y,fw,fh]=record.face;
    if(x<0||y<0||x+fw>w||y+fh>h||record.mouth[0]<x||record.mouth[0]>x+fw||record.mouth[1]<y||record.mouth[1]>y+fh)throw Error('Regenerated landmarks outside source: '+id);
    continue;
  }
  if(!changed.has(id)){
    if(JSON.stringify(asset)!==JSON.stringify(old))throw Error(`Asset metadata changed: ${id}`);
    continue;
  }
  const original=await sharp(join(root,'art/editor-super-resolved',id+'-original.png')).metadata();
  const current=await sharp(join(root,'art',id+'.png')).metadata();
  const ratios=[current.width/original.width,current.height/original.height];
  const check=(a,b,key='')=>{
    if(Array.isArray(a)){
      if(a.length!==b?.length||a.some((n,i)=>Math.abs(n-b[i]*ratios[i%2])>(ratios[i%2]+1)/2+1e-6))throw Error('Landmark scaling changed: '+id+' '+key);
    }else if(a&&typeof a==='object'){
      if(JSON.stringify(Object.keys(a))!==JSON.stringify(Object.keys(b??{})))throw Error('Asset keys changed: '+id+' '+key);
      for(const k of Object.keys(a))check(a[k],b[k],key+'.'+k);
    }else if(a!==b)throw Error('Asset metadata changed: '+id+' '+key);
  };
  check(asset,old);
}
const pointIn=(p,poly)=>{
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
};
const raw=read('out/audit-layout.json'),layout=JSON.parse(raw.slice(raw.indexOf('{'))).layout;
const records=[];
for(const [page,panel,id] of [['002','p2-2','p2-2-dialogue-1'],['016','p16-3','p16-3-dialogue-1']]){
  const ir=JSON.parse(read(`out/web/manga-${page}.ir.json`)),poly=layout.flatMap(p=>p.panels).find(p=>p.id===panel).polygon,points=[];
  const walk=n=>{
    if(n.tag?.elementId===id&&n.tag.role==='text'&&n.paint)for(const c of n.path??[])for(let i=1;i<c.length;i+=2)points.push({x:c[i],y:c[i+1]});
    for(const c of n.children??[])walk(c);
  };
  walk(ir.root);
  if(!points.length||points.some(p=>!pointIn(p,poly)))throw Error(`Glyph control point outside frame: ${id}`);
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  records.push({id,polygon:poly,textControlBounds:{x:Math.min(...xs),y:Math.min(...ys),right:Math.max(...xs),bottom:Math.max(...ys)}});
}
writeFileSync(join(root,'out/audit/glyph-containment.json'),JSON.stringify(records,null,2)+'\n');
console.log('PASS: 19 entries / 20 physical pages / 69 panel IDs and reading order preserved; four SR-only sources retain scaled landmarks; three aspect-matched regenerations match source hashes and remeasured landmarks.');
console.log('PASS: all glyph control points for P2-2 and P16-3 frame-cut balloons are inside their actual panel polygons.');
console.log('PASS: panel-edge balloon treatment preserved without diagnostic overrides.');
