import json
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent
out = root / 'out/finish-authoring'
out.mkdir(parents=True, exist_ok=True)
missing = ['p1-1','p4-1','p7-2','p7-4','p9-3','p11-3','p12-3','p14-1','p14-3','p17-4','p18-1']
for start in range(0,len(missing),4):
    sheet = Image.new('RGB',(1600,1100),'#ddd')
    for i,panel in enumerate(missing[start:start+4]):
        im = Image.open(root / 'art' / (panel+'.png')).convert('RGB')
        im.thumbnail((780,510))
        d = ImageDraw.Draw(im)
        for v in range(10,100,10):
            x,y=round(im.width*v/100),round(im.height*v/100)
            d.line((x,0,x,im.height),fill='#b04040',width=1)
            d.line((0,y,im.width,y),fill='#b04040',width=1)
            d.text((x+1,0),str(v),fill='red')
            d.text((1,y),str(v),fill='red')
        x,y=i%2*800,i//2*550
        sheet.paste(im,(x+10,y+30)); ImageDraw.Draw(sheet).text((x+10,y+8),panel,fill='black')
    sheet.save(out / ('missing-'+str(start//4)+'.png'))
measurements=json.loads((root / 'art/measurements.json').read_text())
measurements.update(json.loads((root / 'art/finish-faces.json').read_text()))
outlines=json.loads((root / 'art/finish-head-outlines.json').read_text())
heads=[]
for panel,people in measurements.items():
    im=Image.open(root / 'art' / (panel+'.png')).convert('RGB')
    for who,_,_,x,y,w,h in people:
        if who=='nagui': continue
        box=[max(0,round((x-w*.7)*im.width)),max(0,round((y-h*1.3)*im.height)),min(im.width,round((x+w*1.7)*im.width)),min(im.height,round((y+h*1.25)*im.height))]
        outline=outlines[panel+'/'+who]
        if isinstance(outline,dict): box=outline['box']
        tile=im.crop(box).resize((300,270))
        d=ImageDraw.Draw(tile)
        for v in range(10,100,10):
            d.line((v*3,0,v*3,270),fill='#773b3b')
            d.line((0,v*2.7,300,v*2.7),fill='#773b3b')
            if v%20==0:d.text((v*3,0),str(v),fill='red');d.text((0,v*2.7),str(v),fill='red')
        fx,fy,fw,fh=x*im.width,y*im.height,w*im.width,h*im.height
        d.rectangle(((fx-box[0])*300/(box[2]-box[0]),(fy-box[1])*270/(box[3]-box[1]),(fx+fw-box[0])*300/(box[2]-box[0]),(fy+fh-box[1])*270/(box[3]-box[1])),outline='orange',width=2)
        heads.append({'id':panel+'/'+who,'box':box,'image':tile})
for start in range(0,len(heads),20):
    sheet=Image.new('RGB',(1500,1200),'#ddd')
    for i,head in enumerate(heads[start:start+20]):
        x,y=i%5*300,i//5*300
        sheet.paste(head['image'],(x,y+30));ImageDraw.Draw(sheet).text((x+5,y+8),head['id'],fill='black')
    sheet.save(out / ('heads-'+str(start//20)+'.png'))
(out / 'head-boxes.json').write_text(json.dumps([{k:v for k,v in h.items() if k!='image'} for h in heads],indent=2)+'\n')
