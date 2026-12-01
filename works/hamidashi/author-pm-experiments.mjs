import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {render} from '../../src/api.ts';
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'out/audit');
const original=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
if(process.argv.includes('--filters')||process.argv.includes('--baseline')){
  const recipes={
    inkTone:['grayscale','levels(0.08,0.93,0.9)','posterize(4)',{halftone:{lpi:60,angle:'45deg'}}],
    lifted75:['grayscale','levels(-0.333333,1,1)','posterize(5)',{halftone:{lpi:60,angle:'45deg'}}],
    threshold:['grayscale','levels(0.08,0.93,0.9)','threshold(0.5)'],
    baseline:[]
  };
  writeFileSync(join(out,'author-pm-filter-recipes.json'),JSON.stringify(recipes,null,2)+'\n');
  for(const [name,filters] of Object.entries(recipes)){
    if(process.argv.includes('--baseline')?name!=='baseline':name==='baseline')continue;
    const doc=structuredClone(original);doc.pages=doc.pages.filter(p=>['p2','p6','p10'].includes(p.id));
    for(const p of doc.pages)for(const k of p.panels)for(const b of k.layers)if(b.image){b.filters=filters;if(name==='threshold')doc.assets[b.image].kind='lineart';}
    const file=join(root,'author-pm-filter-'+name+'.yaml');writeFileSync(file,YAML.stringify(doc,{lineWidth:0}));
    const r=await render(file,{profile:'web',format:'png',outDir:join(root,'out/author-pm-filter-'+name),emit:['ir','layout'],throwOnError:false});
    writeFileSync(join(out,'author-pm-filter-'+name+'-diagnostics.json'),JSON.stringify(r.diagnostics,null,2)+'\n');
    console.log(name+': '+r.files.length+' files; '+r.failures.length+' failures');
  }
}
if(process.argv.includes('--blur')){
  for(const [name,stroke] of Object.entries({before:null,requested:{style:'blur',blur:{width:'2mm',color:'white'}},solid:{style:'solid',blur:{width:'2mm',color:'white'}}})){
    const doc=structuredClone(original);doc.pages=doc.pages.filter(p=>p.id==='p11');
    const b=doc.pages[0].panels.find(p=>p.id==='p11-2').layers.find(b=>b.as==='monologue');
    if(stroke)b.stroke=stroke;
    const file=join(root,'author-pm-blur-'+name+'.yaml');writeFileSync(file,YAML.stringify(doc,{lineWidth:0}));
    const r=await render(file,{profile:'web',format:'png',outDir:join(root,'out/author-pm-blur-'+name),emit:['ir','layout'],throwOnError:false});
    console.log('blur '+name+': '+r.files.length+' files; '+r.failures.length+' failures');
  }
}
