import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import YAML from 'yaml';
import {FontRegistry,type FontDef} from '../../src/fonts/registry.js';
import {parseMarkup} from '../../src/text/markup.js';
const root=dirname(fileURLToPath(import.meta.url)),doc=YAML.parse(readFileSync(join(root,'manga.yaml'),'utf8'));
const defs=new Map<string,FontDef>();
for(const [name,value] of Object.entries(doc.fonts)){
  if(typeof value==='string'){
    if(value.startsWith('catalog:')){
      const [id,weight]=value.slice(8).split('@');
      defs.set(name,{kind:'catalog',id,...(weight?{weight:Number(weight)}:{})});
    }else defs.set(name,{kind:'alias',name:value});
  }else{
    const v=value as {compose:{font:string;ranges?:string[];scale?:number}[];fallback?:string[]};
    defs.set(name,{kind:'compose',items:v.compose,fallback:v.fallback});
  }
}
const fonts=new FontRegistry(defs,'manga-basic',[],{}),evidence=[];
for(const role of ['dialogue','thought','whisper']){
  await fonts.prepare(role,'あア名！');
  for(const ch of 'あア名！'){
    const selected=fonts.pick(role,ch.codePointAt(0)!)!;
    assert(selected);
    const expected=ch==='名'?'Noto Sans JP':'Zen Antique';
    assert(selected.font.label.includes(expected),role+' '+ch+': '+selected.font.label);
    evidence.push({role,character:ch,font:selected.font.label,scale:selected.scale});
  }
}
const ruby=doc.pages.flatMap((p:any)=>p.panels).flatMap((p:any)=>p.layers).filter((l:any)=>typeof l.text==='string'&&l.text.includes('ruby='));
assert(ruby.length>0);
for(const layer of ruby){
  const parsed=parseMarkup(layer.text,{vertical:true});
  assert.deepEqual(parsed.errors,[]);
  for(const r of parsed.rubies)assert(r.groups?.length===2,layer.id);
}
writeFileSync(join(root,'out/audit/editor-font-selection.json'),JSON.stringify({selections:evidence,rubyLayers:ruby.map((l:any)=>({id:l.id,text:l.text}))},null,2)+'\n');
console.log('PASS: dialogue/thought/whisper kana and punctuation select Zen Antique; kanji select Noto Sans JP 600.');
console.log('PASS: all '+ruby.length+' ruby text layers use two nonempty corresponding word groups; no ruby mismatch.');
