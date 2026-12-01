import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent
measurements = json.loads((root / 'art/measurements.json').read_text())
measurements.update(json.loads((root / 'art/finish-faces.json').read_text()))
outlines = json.loads((root / 'art/finish-head-outlines.json').read_text())
masses = json.loads((root / 'art/finish-masses.json').read_text())
contours = json.loads((root / 'art/finish-contours.json').read_text())
for panel, contour in contours.items():
    bw,bh = contour['basis']
    masses[panel] = [[(x/bw*100,y/bh*100) for x,y in polygon] for polygon in contour['masses']]
regions = {}
evidence = []
(root / 'out/finish-authoring').mkdir(parents=True,exist_ok=True)

def rectangles(selected):
    active, result = {}, []
    for row in range(selected.shape[0]+1):
        runs = set()
        if row < selected.shape[0]:
            edges = np.diff(np.pad(selected[row].astype(np.int8), (1, 1)))
            runs = set(zip(np.where(edges == 1)[0].tolist(), np.where(edges == -1)[0].tolist()))
        for run in list(active):
            if run not in runs:
                start = active.pop(run)
                result.append([run[0], start, run[1]-run[0], row-start])
        for run in runs: active.setdefault(run, row)
    return sorted(result, key=lambda r:(r[1],r[0]))

def crown_extensions(lum, head, box, face_top):
    out = np.zeros(lum.shape,dtype=bool)
    left,top,right,bottom = box
    assert 0<=left<right<=lum.shape[1] and 0<=top<bottom<=lum.shape[0]
    bottom = min(bottom,face_top)
    if bottom<=top or right<=left: return out
    dark = lum[top:bottom,left:right]<76
    seed = head[top:bottom,left:right]
    runs,parents,touches,seeded,previous = [],[],[],[],[]
    def find(i):
        while parents[i]!=i:
            parents[i]=parents[parents[i]]
            i=parents[i]
        return i
    for y,row in enumerate(dark):
        edges=np.diff(np.pad(row.astype(np.int8),(1,1)))
        current=[]
        for x,z in zip(np.where(edges==1)[0].tolist(),np.where(edges==-1)[0].tolist()):
            i=len(runs)
            runs.append((y,x,z));parents.append(i)
            touches.append(y==0 or x==0 or z==dark.shape[1])
            seeded.append(bool(np.any(seed[y,x:z])))
            for j in previous:
                _,a,b=runs[j]
                if b<x: continue
                if a>z: break
                p,q=find(i),find(j)
                if p!=q:
                    parents[q]=p
                    touches[p]|=touches[q]
                    seeded[p]|=seeded[q]
            current.append(i)
        previous=current
    for i,(y,x,z) in enumerate(runs):
        p=find(i)
        if seeded[p] and not touches[p]: out[top+y,left+x:left+z]=1
    return out&~head

toy=np.full((8,8),255,dtype=np.uint8)
toy[2:5,2:5]=0;toy[:2,6:]=0
seed=np.zeros((8,8),dtype=bool);seed[4,4]=1;seed[1,6]=1
expected=np.zeros((8,8),dtype=bool);expected[2:5,2:5]=1;expected&=~seed
assert np.array_equal(crown_extensions(toy,seed,[0,0,8,8],7),expected)
assert not crown_extensions(np.full((8,8),255),seed,[0,0,8,8],7).any()
try:
    crown_extensions(toy,seed,[-1,0,8,8],7)
except AssertionError:
    pass
else:
    raise AssertionError('Invalid crown authoring box accepted')

extension_counts = {}
for panel in sorted(set(measurements)|set(masses)):
    image = Image.open(root / 'art' / (panel + '.png')).convert('L')
    w,h = image.size
    selected = np.zeros((h,w),dtype=bool)
    faces = Image.new('1',(w,h))
    for who,_,_,x,y,fw,fh in measurements.get(panel,[]):
        if who == 'nagui': continue
        ImageDraw.Draw(faces).rectangle((round(x*w),round(y*h),round((x+fw)*w)-1,round((y+fh)*h)-1),fill=1)
        entry = outlines[panel+'/'+who]
        box = [max(0,round((x-fw*.7)*w)),max(0,round((y-fh*1.3)*h)),min(w,round((x+fw*1.7)*w)),min(h,round((y+fh*1.25)*h))]
        if isinstance(entry,dict): box,points=entry['box'],entry['points']
        else: points=entry
        polygon=[(round(box[0]+px/100*(box[2]-box[0])),round(box[1]+py/100*(box[3]-box[1]))) for px,py in points]
        mask=Image.new('1',(w,h));ImageDraw.Draw(mask).polygon(polygon,fill=1)
        head=np.array(mask)
        crown_box=entry.get('crownBox',box) if isinstance(entry,dict) else box
        extra=crown_extensions(np.asarray(image),head,crown_box,round(y*h)) if not isinstance(entry,dict) or entry.get('extendCrown',True) else np.zeros(head.shape,dtype=bool)
        extension_counts[panel+'/'+who]=int(extra.sum())
        ys,xs=np.where(extra)
        review_box=[min(px for px,py in polygon),min(py for px,py in polygon),max(px for px,py in polygon),max(py for px,py in polygon)]
        if len(xs): review_box=[min(review_box[0],int(xs.min())),min(review_box[1],int(ys.min())),max(review_box[2],int(xs.max())+1),max(review_box[3],int(ys.max())+1)]
        selected |= head|extra
        evidence.append({'id':panel+'/'+who,'box':box,'polygon':polygon,'reviewBox':review_box,'crownExtensionPixels':int(extra.sum()),'extensionRects':rectangles(extra)})
    for index, polygon in enumerate(masses.get(panel,[])):
        mask=Image.new('1',(w,h));ImageDraw.Draw(mask).polygon([(round(x*w/100),round(y*h/100)) for x,y in polygon],fill=1)
        contour=contours.get(panel,{})
        for hole in contour.get('massHoles',{}).get(str(index),[]):
            bw,bh=contour['basis']
            ImageDraw.Draw(mask).polygon([(round(x/bw*w),round(y/bh*h)) for x,y in hole],fill=0)
        mass=np.array(mask)
        if 'massInkCutoff' in contour:
            mass &= np.array(image)<contour['massInkCutoff']
        selected |= mass
    selected &= ~(np.array(faces)&(np.array(image)>=76))
    rects=rectangles(selected)
    restored=np.zeros((h,w),dtype=bool)
    for x,y,rw,rh in rects:
        assert 0<=x<x+rw<=w and 0<=y<y+rh<=h
        restored[y:y+rh,x:x+rw]=1
    assert np.array_equal(restored,selected),panel
    assert not np.any(restored&np.array(faces)&(np.array(image)>=76)),panel
    regions[panel]=rects
assert len(evidence)==len(outlines)==89
assert rectangles(np.zeros((2,3),dtype=bool))==[]
assert rectangles(np.ones((2,3),dtype=bool))==[[0,0,3,2]]
(root / 'art/finish-regions.json').write_text(json.dumps(regions,separators=(',',':'))+'\n')
(root / 'out/finish-authoring/authored-heads.json').write_text(json.dumps(evidence,indent=2)+'\n')
print(f'Authored {len(evidence)} source-traced heads and {len(masses)} monster/burst assets; bounded source-ink crown extensions: {sum(extension_counts.values())} pixels on {sum(n>0 for n in extension_counts.values())} heads. Face paper pixels excluded; not closed-component-only selection or source-pixel changes.')
