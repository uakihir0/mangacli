import { applyFilters } from '../../src/render/filters.js';

for (const luminance of [0, 82]) {
  const width = 256, height = 256, data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = luminance;
    data[i * 4 + 3] = 255;
  }
  const result = await applyFilters({data, width, height}, [{name:'manga',args:[],opts:{betaMinSize:1,lpi:60,betaTone:0.7,regionTones:[{region:[0,0,width,height],tone:0.35}]}}],25.4/600,{sourceRect:{x:0,y:0,w:width,h:height}});
  let black = 0, total = 0;
  for (let y = 40; y < height - 40; y++) for (let x = 40; x < width - 40; x++) {
    if (result.data[(y * width + x) * 4] === 0) black++;
    total++;
  }
  console.log(JSON.stringify({sourceLuminance:luminance,requestedFlatRegionalTone:0.35,printedBlackFraction:black/total}));
}
