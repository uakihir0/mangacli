import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import polygonClipping from 'polygon-clipping';
import {flattenPath} from '../../src/geom/path.ts';
import {applyMat,matMul} from '../../src/geom/vec.ts';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit');
export const bounds=ps=>({x:Math.min(...ps.map(p=>p.x)),y:Math.min(...ps.map(p=>p.y)),w:Math.max(...ps.map(p=>p.x))-Math.min(...ps.map(p=>p.x)),h:Math.max(...ps.map(p=>p.y))-Math.min(...ps.map(p=>p.y))});
const inside=(p,r)=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h;
const segmentPoint=(a,b,p)=>{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);};
const pointIn=(p,ps)=>{let yes=false;for(let i=0,j=ps.length-1;i<ps.length;j=i++)if((ps[i].y>p.y)!==(ps[j].y>p.y)&&p.x<(ps[j].x-ps[i].x)*(p.y-ps[i].y)/(ps[j].y-ps[i].y)+ps[i].x)yes=!yes;return yes;};
export function distance(polys,r,dx=0,dy=0){
  if(![r.x,r.y,r.w,r.h].every(Number.isFinite)||r.w<0||r.h<0)throw new RangeError('Invalid face rectangle');
  const shifted={x:r.x-dx,y:r.y-dy,w:r.w,h:r.h},corners=[{x:shifted.x,y:shifted.y},{x:shifted.x+r.w,y:shifted.y},{x:shifted.x+r.w,y:shifted.y+r.h},{x:shifted.x,y:shifted.y+r.h}];
  let best=Infinity;
  for(const ps of polys){
    if(ps.some(p=>inside(p,shifted))||corners.some(p=>pointIn(p,ps)))return 0;
    for(let i=0;i<ps.length;i++){const a=ps[i],b=ps[(i+1)%ps.length];for(let j=0;j<4;j++){
      const c=corners[j],d=corners[(j+1)%4],cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return 0;
      best=Math.min(best,segmentPoint(a,b,c),segmentPoint(c,d,a),segmentPoint(c,d,b));
    }}
  }
  return best;
}
const phase=process.argv.includes('--before')?'before':'after';
const source=phase==='before'?join(audit,'author-pm-before/manga.yaml'):join(root,'manga.yaml');
if(process.argv.includes('--prepare')){
  const d=YAML.parse(readFileSync(source,'utf8'));
  for(const p of d.pages)for(const k of p.panels)for(const b of k.layers)if(b.balloon){b.tail='none';delete b.tails;if(b.connect)b.connect=[];}
  writeFileSync(join(root,'author-pm-body-measure.yaml'),YAML.stringify(d,{lineWidth:0}));
}else if(process.argv.includes('--measure')){
  const doc=YAML.parse(readFileSync(source,'utf8')),dir=join(root,'out/author-pm-body-'+phase),layout=JSON.parse(readFileSync(join(dir,'author-pm-body-measure.layout.json'),'utf8'));
  const raw=new Map(doc.pages.flatMap(p=>p.panels.flatMap(k=>k.layers.filter(b=>b.balloon&&b.as!=='monologue').map(b=>[b.id,{...b,panel:k.id,page:p.id}]))));
  const records=[],geometry=[];
  const live=process.argv.includes('--live')?new Map(JSON.parse(readFileSync(join(audit,'author-pm-live-bodies.json'),'utf8')).map(b=>[b.id,b.points])):null;
  for(const [index,p] of layout.entries()){
    const name='author-pm-body-measure-'+String(p.geom.physical[0]).padStart(3,'0')+(p.geom.id==='p14'?'-015':'')+'.ir.json';
    const ir=JSON.parse(readFileSync(join(dir,name),'utf8')),faces=[],bodies=new Map(),glyphs=new Map();
    const walk=(n,m=[1,0,0,1,0,0],clips=[])=>{
      if(n.transform&&n.kind==='group')m=matMul(m,n.transform);
      if(n.clip)clips=[...clips,...flattenPath(n.clip,.03).map(x=>x.pts.map(q=>applyMat(m,q)))];
      if(n.kind==='image'){
        const a=doc.assets[n.assetKey];if(a){const tr=matMul(m,n.transform??[1,0,0,1,0,0]),d=n.dest,s=n.sourceRect;
          const all=[...Object.entries(a.regions??{}).filter(([k])=>k==='face'||k.startsWith('face-')).map(([who,r])=>({who,r})),...Object.entries(a.characters??{}).filter(([,c])=>c.regions?.face).map(([who,c])=>({who,r:c.regions.face}))];
          for(const {who,r} of all){const ps=[[r[0],r[1]],[r[0]+r[2],r[1]],[r[0]+r[2],r[1]+r[3]],[r[0],r[1]+r[3]]].map(([x,y])=>applyMat(tr,{x:d.x+(x-s.x)/s.w*d.w,y:d.y+(y-s.y)/s.h*d.h})),box=bounds(ps);
            const panel=p.elements.find(e=>e.id===n.tag?.elementId)?.panel;
            if(!faces.some(f=>f.panel===panel&&Math.abs(f.box.x-box.x)<.001&&Math.abs(f.box.y-box.y)<.001))faces.push({who:who==='face'?(a.character??who):who.replace('face-',''),panel,box,required:Math.max(3,.2*box.w)});
          }
        }
      }
      if(n.kind==='path'&&raw.has(n.tag?.elementId)&&['fill','ink'].includes(n.tag.role)&&n.paint){
        if(live&&raw.get(n.tag.elementId).as!=='shock'){
          const ids=[n.tag.elementId,...[...raw.values()].filter(b=>b.connect?.to===n.tag.elementId).map(b=>b.id)];
          for(const id of ids)if(!bodies.has(id)){
            if(!live.has(id))throw new Error('Missing live body '+id);
            const poly=live.get(id).map(q=>applyMat(m,q));let rings=[[[...poly.map(q=>[q.x,q.y])]]];
            for(const clip of clips)rings=polygonClipping.intersection(rings,[[clip.map(q=>[q.x,q.y])]]);
            bodies.set(id,rings.flatMap(p=>p.map(r=>r.map(([x,y])=>({x,y})))));
          }
        }else{
        const polys=flattenPath(n.path,.03).filter(p=>p.closed&&p.pts.length>2).map(p=>p.pts.map(q=>applyMat(m,q)));
        const kept=[];for(const poly of polys){let rings=[[[...poly.map(q=>[q.x,q.y])]]];for(const clip of clips)rings=polygonClipping.intersection(rings,[[clip.map(q=>[q.x,q.y])]]);kept.push(...rings.flatMap(p=>p.map(r=>r.map(([x,y])=>({x,y})))));}
        const id=n.tag.elementId;bodies.set(id,[...(bodies.get(id)??[]),...kept]);
        }
      }
      if(n.kind==='path'&&raw.has(n.tag?.elementId)&&n.tag.role==='text'){
        const id=n.tag.elementId;glyphs.set(id,[...(glyphs.get(id)??[]),...flattenPath(n.path,.05).flatMap(p=>p.pts.map(q=>applyMat(m,q)))]);
      }
      for(const c of n.children??[])walk(c,m,clips);
    };walk(ir.root);
    for(const [id,polys] of bodies){
      const b=raw.get(id),local=faces.filter(f=>f.panel===b.panel),box=bounds(polys.flat()),checks=local.map(f=>({face:f.who,distance:Math.max(0,distance(polys,f.box)-.4),required:f.required}));
      records.push({id,page:b.page,panel:b.panel,box,checks,offenders:checks.filter(c=>c.distance+.01<c.required)});
      const panel=p.panels.find(k=>k.id===b.panel),points=glyphs.get(id)??[],matrix=ir.root.transform??[1,0,0,1,0,0];
      geometry.push({id,page:b.page,panel:b.panel,box,polys,faces:local,at:b.at,as:b.as,text:points,textBox:points.length?bounds(points):null,panelPolygon:panel.polygon.map(q=>applyMat(matrix,q)),panelBox:panel.box});
    }
  }
  writeFileSync(join(audit,'author-pm-clearance-'+phase+'.json'),JSON.stringify(records,null,2)+'\n');
  writeFileSync(join(audit,'author-pm-geometry-'+phase+'.json'),JSON.stringify(geometry)+'\n');
  const offenders=records.filter(r=>r.offenders.length);
  console.log('Measured '+records.length+' rendered tail-free bodies against every face in the same panel; 0.4mm conservative ink/halo guard.');
  console.log(JSON.stringify(offenders.map(r=>({id:r.id,offenders:r.offenders})),null,2));
  console.log('Offending bodies: '+offenders.length);
}
