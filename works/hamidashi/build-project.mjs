import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const root = dirname(fileURLToPath(import.meta.url));
const text = readFileSync(join(root, 'storyboard.md'), 'utf8');
const rows = {
  1: [[1, 1]], 2: [[1, .9], [2, 1.25], [1, .75]],
  3: [[2, 1.1], [1, .8], [2, 1.1]], 4: [[1, 1], [2, 1.2], [1, .8]],
  5: [[1, 1], [2, 1.25], [1, .9]], 6: [[1, 1.8], [2, 1]],
  7: [[2, .85], [1, .95], [1, 1.2]], 8: [[1, 1.7], [2, 1]],
  9: [[1, .9], [2, 1.3], [1, .8]], 10: [[2, 1], [1, 1.1], [1, .9]],
  11: [[1, 1.1], [2, 1.1], [1, .8]], 12: [[1, 1.8], [2, 1]],
  13: [[1, 1.8], [2, 1]], 14: [[1, 1]], 16: [[1, 1.2], [2, 1.3]],
  17: [[1, 1.4], [1, .8], [2, .9]], 18: [[1, .8], [2, 1.2], [1, 1]],
  19: [[2, .9], [1, 1], [2, 1.1]], 20: [[2, .9], [1, 1], [1, 1.1]],
};
const cast = {
  '1-1':['souma','nagui'], '2-1':['teacher'], '2-2':['teacher'], '2-3':['souma'],
  '3-1':['hiyori'], '3-2':['souma'], '3-3':['hiyori'], '3-4':['souma'], '3-5':['hiyori'],
  '4-1':['souma','hiyori'], '4-2':['hiyori'], '4-3':['souma'], '4-4':['hiyori'],
  '5-1':['souma','hiyori'], '5-2':['gensai','childSouma'], '5-3':['souma'], '5-4':['hiyori','nagui'],
  '6-1':['nagui','hiyori'], '6-2':['hiyori'], '6-3':['hiyori','nagui'],
  '7-1':['souma'], '7-2':['souma'], '7-3':['souma'], '7-4':['souma'],
  '8-1':['souma'], '8-2':['nagui'], '8-3':['souma','nagui'],
  '9-1':['souma'], '9-2':['souma'], '9-3':['hiyori','nagui'], '9-4':['hiyori'],
  '10-1':['souma'], '10-2':['gensai','childSouma'], '10-3':['gensai','childSouma'], '10-4':['gensai'],
  '11-1':['gensai'], '11-2':['souma'], '11-3':['hiyori'], '11-4':['souma'],
  '12-1':['souma'], '12-2':['nagui'], '12-3':['souma'],
  '13-1':['souma','nagui'], '13-2':['souma'], '13-3':['souma'],
  '14-1':['souma','nagui'], '14-2':['nagui'], '14-3':['hiyori'],
  '16-1':['nagui'], '16-2':['souma','hiyori'], '16-3':['souma'],
  '17-1':['nagui'], '17-2':['souma','hiyori'], '17-3':['souma'], '17-4':['souma'],
  '18-2':['souma'], '18-4':['teacher'], '19-1':['souma'], '19-2':['souma'],
  '19-3':['hiyori'], '19-4':['hiyori'], '19-5':['hiyori'],
  '20-1':['hiyori'], '20-2':['hiyori'], '20-3':['souma'], '20-4':['souma','hiyori'],
};
const panels = [...text.matchAll(/^- (\d+)-(\d+) (.+?) — (.+)$/gm)].map(m => ({
  id: `p${m[1]}-${m[2]}`, page: +m[1], number: +m[2], chars: cast[`${m[1]}-${m[2]}`] ?? [], direction: m[4], flashback: m[3].includes('回想'),
}));
const doc = {
  mangacli: 1, engine: 1,
  meta: {title: 'ハミダシ', lang: 'ja'},
  page: {size: 'B5', bleed: '3mm', color: 'mono', gutter: {col: '2.5mm', row: '5mm'}},
  book: {binding: 'right', readingDirection: 'rtl', firstPageSide: 'left', pageNumbers: {position: 'bottom-outer'}},
  characters: {souma:{name:'筆坂ソウマ'},hiyori:{name:'白石陽和'},gensai:{name:'筆坂ゲンサイ'},nagui:{name:'名喰い'},teacher:{name:'先生'}},
  defaults: {panel: {border: {width:'0.5mm'}}, balloon: {fontSize:'18bQ'}},
  assets: {}, pages: [],
};
for (const [p, rs] of Object.entries(rows)) {
  const page = {id:`p${p}`, ...(+p===14?{type:'spread'}:{}), layout:{rows:rs.map(([n,height])=>({cols:Array(n).fill(1),height}))}, panels:[]};
  for (const panel of panels.filter(x=>x.page===+p)) {
    const entry = {id:panel.id, layers:[{type:'image',placeholder:panel.id}]};
    if (+p===1 || (+p===14 && panel.number===1)) entry.bleed='all';
    if (+p===14 && panel.number>1) Object.assign(entry,{overlay:true,coords:'page',box:[panel.number===2?'87mm':'9mm','183mm','70mm','56mm'],z:2,knockout:'1.5mm',order:panel.number});
    page.panels.push(entry);
  }
  doc.pages.push(page);
}
writeFileSync(join(root,'manga.yaml'),YAML.stringify(doc));
writeFileSync(join(root,'art','panel-data.json'),JSON.stringify(panels,null,2)+'\n');
console.log(`${doc.pages.length} entries / ${doc.pages.length+1} physical pages / ${panels.length} panels`);
