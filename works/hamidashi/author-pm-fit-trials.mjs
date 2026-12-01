import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
import {flattenPath} from '../../src/geom/path.ts';
import {applyMat,matMul} from '../../src/geom/vec.ts';
import {distance} from './author-pm-clearance.mjs';
const root=dirname(fileURLToPath(import.meta.url)),audit=join(root,'out/audit'),source=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const geo=JSON.parse(readFileSync(join(audit,'author-pm-geometry-after.json'),'utf8')),fontCache=new Map(),results=[];
const p19=process.argv.includes('--p19'),sharp=process.argv.includes('--sharp');
const sharpTrials=[['p2-2',[4,6],[0]],['p6-2',[3,4],[0]],['p7-1',[-3,-4],[0]],['p12-1',[1,2],[0]],['p13-3',[3,4],[0]],['p16-1',[1.5,2.5],[0]],['p16-2',[0],[-3,-5]]].map(([id,xs,ys])=>{const at=geo.find(g=>g.id===id+'-dialogue-1').at.map(parseFloat);return [id,xs.map(x=>at[0]+x),ys.map(y=>at[1]+y)];});
const p16=process.argv.includes('--sharp-p16');
const trials=p16?[['p16-2',[84,87,90],[10,12,14]],['p16-3',[24,25,26],[10,11]]]:sharp?[...sharpTrials,['p16-3',[28],[8,11,14]]]:p19?[['p19-5',[66],[75]]]:[['p16-3',[18,22,26],[8,11,14]],['p16-2',[93.2,94.5,96],[18,20,22]],['p2-3',[70,75,80],[10,15,20]]];
for(const [panel,xs,ys] of trials){
  for(const x of xs)for(const y of ys){
    const doc=structuredClone(source),page=doc.pages.find(p=>p.panels.some(k=>k.id===panel)),b=page.panels.find(k=>k.id===panel).layers.find(b=>b.balloon);
    b.at=[x+'%',y+'%'];b.tail='none';
    const r=await render({yaml:YAML.stringify(doc),filename:join(root,'manga.yaml')},{baseDir:root,pages:[page.id],profile:'web',layoutOnly:true,keepLists:true,throwOnError:false,fontCache}),polys=[];
    const walk=(n,m=[1,0,0,1,0,0])=>{if(n.kind==='group'&&n.transform)m=matMul(m,n.transform);if(n.kind==='path'&&n.tag?.elementId===b.id&&['fill','ink'].includes(n.tag.role)&&n.paint)polys.push(...flattenPath(n.path,.04).filter(p=>p.closed).map(p=>p.pts.map(q=>applyMat(m,q))));for(const c of n.children??[])walk(c,m);};
    for(const list of r.lists??[])walk(list.root);
    const faces=geo.find(b=>b.panel===panel).faces,checks=faces.map(f=>({who:f.who,clearance:Math.max(0,distance(polys,f.box)-.4),required:f.required})),diagnostics=r.diagnostics.filter(d=>d.message.includes(b.id));
    const row={panel,x,y,checks,diagnostics:diagnostics.map(d=>({code:d.code,severity:d.severity,message:d.message}))};results.push(row);
    if(checks.every(c=>c.clearance>=c.required)&&!diagnostics.some(d=>d.severity!=='info')){
      if(p16){delete b.tail;const normal=await render({yaml:YAML.stringify(doc),filename:join(root,'manga.yaml')},{baseDir:root,pages:[page.id],profile:'web',layoutOnly:true,throwOnError:false,fontCache});row.tailDiagnostics=normal.diagnostics.filter(d=>d.message.includes(b.id)).map(d=>({code:d.code,severity:d.severity,message:d.message}));}
      console.log(JSON.stringify(row));
    }
  }
}
writeFileSync(join(audit,'author-pm-fit-trials'+(p16?'-sharp-p16':sharp?'-sharp':p19?'-p19':'')+'.json'),JSON.stringify(results,null,2)+'\n');
