import numpy as np, sys, json
from face import *
from face import g

def hx(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16) for i in (0,2,4)],float)/255
def tohex(c): c=np.clip(c,0,1); return '#%02x%02x%02x'%tuple((c*255+0.5).astype(int))

def blur(a,s):
    if s<=0: return a
    r=int(3*s); k=np.exp(-(np.arange(-r,r+1)/s)**2/2); k/=k.sum()
    a=np.apply_along_axis(lambda v: np.convolve(np.pad(v,r,mode='edge'),k,'valid'),0,a)
    a=np.apply_along_axis(lambda v: np.convolve(np.pad(v,r,mode='edge'),k,'valid'),1,a)
    return a

def ramp(stops):
    ts=np.array([t for t,_ in stops]); cs=np.array([hx(c) for _,c in stops])
    def f(v):
        v=np.clip(v,0,1)
        return np.stack([np.interp(v,ts,cs[:,i]) for i in range(3)],-1)
    return f

PALS={
 'saphir-kupfer':dict(paper='#F5F0E5',grey='#C9C6C0',tint=('#B9C3CC','#E6E2D8'),
    skin=[(0,'#182E48'),(0.28,'#285B88'),(0.5,'#8E5A52'),(0.62,'#BE6945'),(0.78,'#D8A453'),(0.92,'#EBD3A8'),(1,'#F5F0E5')],
    lips=[(0,'#2A1A22'),(0.35,'#7A2426'),(0.65,'#A8402E'),(0.85,'#C9744E'),(1,'#F0C9A4')],
    hair=[(0,'#0F1D2E'),(0.35,'#182E48'),(0.65,'#285B88'),(0.85,'#9DB3C8'),(1,'#F5F0E5')],
    ink='#182E48'),
 'kamelie':dict(paper='#E9E2D9',grey='#C4BDB8',
    skin=[(0,'#210F1B'),(0.25,'#510E22'),(0.4,'#92142A'),(0.53,'#C42D33'),(0.64,'#D84B67'),(0.76,'#EB998B'),(0.88,'#F5D0C0'),(1,'#E9E2D9')],
    lips=[(0,'#210F1B'),(0.4,'#92142A'),(0.75,'#C42D33'),(1,'#E57681')],
    hair=[(0,'#171418'),(0.4,'#383539'),(0.75,'#706F6D'),(0.9,'#AFA9A4'),(1,'#E9E2D9')],
    ink='#210F1B'),
 'mondstein':dict(paper='#172237',grey='#2C3A55',dark=True,
    skin=[(0,'#1E2B45'),(0.25,'#3E4E78'),(0.45,'#8F9AC6'),(0.7,'#91A7BE'),(0.88,'#DAE8E7'),(1,'#FFFFFF')],
    lips=[(0,'#5A3A3A'),(0.5,'#C98A4E'),(1,'#F1B66C')],
    hair=[(0,'#0E1626'),(0.5,'#26355A'),(0.85,'#4A5A88'),(1,'#7D8BB8')],
    ink='#0B1220'),
}

def build(pal_id, seed=7, count=1.0, size=1.0, W=450, H=600):
    P=PALS[pal_id]; rng=np.random.default_rng(seed)
    dark=P.get('dark',False)
    X,Y,Z,M,lips,ink=face_fields(W,H,xr=(-1.12,1.12),yr=(-1.42,1.57),rot=0.07)
    Z=blur(Z,2.5)
    hair,neck,hl=hair_neck(X,Y)
    face=M&(Y>hl)
    S=shade(X,Y,Z,M)
    v=np.zeros((H,W))
    v[face]=((0.22+0.78*S)*(1-0.9*ink))[face]
    # neck: shadow under jaw
    nv=0.3+0.7*np.clip((Y-0.95)/0.4,0,1)*(1-0.6*np.clip(np.abs(X)/0.25,0,1)**2)
    nv=0.22+0.78*np.clip((Y-0.92)/0.4,0,1)**1.6+0.12*np.clip((X+0.1)/0.3,0,1)
    v[neck]=np.clip(nv,0,1)[neck]
    hair&=~neck
    # hair strands
    ang=0.6*np.sin(Y*2.2+X*1.5)
    strand=0.5+0.5*np.sin((X*np.cos(ang)-0.15*Y)*13+3*np.sin(Y*3))
    hv=0.18+0.55*strand**2+0.2*np.clip(-(X+0.3)*0.8-Y*0.3,0,1)
    hv=np.clip(hv+np.clip((Y-0.55)/0.7,0,1)**1.5,0,1)
    v[hair]=hv[hair]
    subj=face|neck|hair
    skin=ramp(P['skin']); lipr=ramp(P['lips']); hairr=ramp(P['hair'])
    TG=np.ones((H,W,3))*hx(P['paper'])
    v=np.where(face&(lips>0.3), np.clip(v*0.85+0.25*g(X,Y,0.03,0.6,0.05,0.012,1.0),0,1), v)
    lw=lips[...,None]*face[...,None]
    skinc=skin(v)*(1-lw)+lipr(v)*lw
    inkc=hx(P['ink'])
    skinc=skinc*(1-ink[...,None]*face[...,None])+inkc*ink[...,None]*face[...,None]
    TG[face|neck]=skinc[face|neck]
    TG[hair]=hairr(v)[hair]
    # detail field -> radius factor
    vb=blur(v,1.5)
    gy,gx=np.gradient(vb); gm=np.hypot(gx,gy)
    det=np.clip(gm*14+ink*1.2+lips*0.7,0,1)
    det=blur(det,6); det=det/det.max()
    rf=np.clip(1-0.8*det**0.6,0.2,1)
    rf[hair]=np.maximum(rf[hair],0.7)
    circles=[]
    # canvas for error tracking
    C=np.ones((H,W,3))*hx(P['paper'])
    yy,xx=np.mgrid[0:H,0:W]
    def disc_idx(cx,cy,r):
        x0,x1=max(0,int(cx-r)),min(W,int(cx+r)+2); y0,y1=max(0,int(cy-r)),min(H,int(cy+r)+2)
        if x0>=x1 or y0>=y1: return None
        m=(xx[y0:y1,x0:x1]-cx)**2+(yy[y0:y1,x0:x1]-cy)**2<=r*r
        return (slice(y0,y1),slice(x0,x1),m)
    def add(kind,cx,cy,r,col,alpha,sw=0):
        circles.append(dict(k=kind,x=cx,y=cy,r=r,c=tohex(col),a=round(alpha,3),sw=sw))
        if kind=='ring':
            sl=disc_idx(cx,cy,r+sw/2)
            if sl is None: return
            ys,xs,m=sl
            d=np.sqrt((xx[ys,xs]-cx)**2+(yy[ys,xs]-cy)**2)
            m=m&(d>=r-sw/2)
        else:
            sl=disc_idx(cx,cy,r)
            if sl is None: return
            ys,xs,m=sl
        sub=C[ys,xs]; sub[m]=sub[m]*(1-alpha)+col*alpha; C[ys,xs]=sub

    # ---------- background ----------
    bgmask=~subj
    dist=blur(subj.astype(float),40)
    paper=hx(P['paper']); grey=hx(P['grey'])
    nests=[(rng.uniform(0,W),rng.uniform(0,H)) for _ in range(9)]
    grey2=grey*0.6+paper*0.4
    for (nx,ny) in nests:
        n=int(rng.integers(18,40)*count)
        sc=rng.uniform(25,70)
        for i in range(n):
            cx,cy=nx+rng.normal(0,sc),ny+rng.normal(0,sc*0.8)
            ix,iy=int(np.clip(cx,0,W-1)),int(np.clip(cy,0,H-1))
            if subj[iy,ix] and rng.random()<0.85: continue
            r=rng.lognormal(np.log(9*size),0.55)
            k=rng.random()
            if k<0.5: add('fill',cx,cy,r,grey2,rng.uniform(0.25,0.5))
            elif k<0.8: add('ring',cx,cy,r,grey*0.9,0.8,sw=rng.uniform(0.3,0.7))
            else: add('fill',cx,cy,r*rng.uniform(0.5,0.9),paper,1.0)  # ausgestanzt
    for i in range(int(40*count)):
        cx,cy=rng.uniform(0,W),rng.uniform(0,H)
        r=rng.lognormal(np.log(30*size),0.5)
        fl=rng.random()>0.6
        add('fill' if fl else 'ring',cx,cy,r,grey2,0.22 if fl else 0.55,sw=rng.uniform(0.3,0.6))
    # ---------- subject: greedy, nur Kreise die das Bild verbessern ----------
    passes=[(26,0.32,1.1),(16,0.45,1.1),(10,0.6,1.1),(6,0.72,1.15),(3.6,0.82,1.2),(2.0,0.9,1.2)]
    for pi,(R,alpha,spacing) in enumerate(passes):
        R*=size
        step=R*spacing/np.sqrt(count)
        pts=[(xv+rng.uniform(0,step),yv+rng.uniform(0,step)) for yv in np.arange(-step/2,H,step) for xv in np.arange(-step/2,W,step)]
        rng.shuffle(pts)
        for (cx,cy) in pts:
            ix,iy=int(np.clip(cx,0,W-1)),int(np.clip(cy,0,H-1))
            if not subj[iy,ix]: continue
            r=R*rng.uniform(0.7,1.3)
            if pi==5 and ink[iy,ix]<0.3 and lips[iy,ix]<0.5: continue
            dsl=disc_idx(cx,cy,r)
            if dsl is None: continue
            ys,xs,m=dsl
            if m.sum()<3: continue
            tg=TG[ys,xs][m]; cur=C[ys,xs][m]
            col=tg.mean(0)
            col=np.clip(cur.mean(0)+(col-cur.mean(0))/alpha,0,1)
            k=rng.random()
            if k<0.14 and r>2.2:
                sw=max(0.3,min(1.0,r*0.07)); kind='ring'; a_=0.85; col=col*0.85
                d=np.sqrt((xx[ys,xs]-cx)**2+(yy[ys,xs]-cy)**2)[m]
                mm=np.abs(d-r)<=sw/2+0.5
                new=cur.copy(); new[mm]=cur[mm]*(1-a_)+col*a_
            else:
                kind='fill'; a_=alpha*rng.uniform(0.85,1.15)
                new=cur*(1-a_)+col*a_
            gain=np.abs(cur-tg).sum()-np.abs(new-tg).sum()
            if gain<(0.10 if pi<4 else 0.16)/count**1.5*m.sum()*(1 if kind=='fill' else 0.2): continue
            add(kind,cx,cy,r,col,a_, sw if kind=='ring' else 0)
        # ausgestanzte Lichtkreise in hellen Partien
        if pi in (2,3):
            for (cx,cy) in pts[:len(pts)//6]:
                ix,iy=int(np.clip(cx,0,W-1)),int(np.clip(cy,0,H-1))
                if face[iy,ix] and v[iy,ix]>0.8 and rng.random()<0.25:
                    add('fill',cx,cy,R*rng.uniform(0.3,0.6),paper,0.95)
    for i in range(int(len(circles)*0.06)):
        cx,cy=rng.uniform(0,W),rng.uniform(0,H)
        ix,iy=int(cx),int(cy)
        if not subj[iy,ix]: continue
        r=rng.lognormal(np.log(9*size),0.5)
        col=TG[iy,ix]*0.8
        add('ring',cx,cy,r,col,0.8,sw=rng.uniform(0.3,0.8))
    return circles,TG,C

def svg(circles,P,W=450,H=600):
    out=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}mm" height="{H}mm" viewBox="0 0 {W} {H}">',
         f'<rect width="{W}" height="{H}" fill="{P["paper"]}"/>']
    for c in circles:
        if c['k']=='ring':
            out.append(f'<circle cx="{c["x"]:.2f}" cy="{c["y"]:.2f}" r="{c["r"]:.2f}" fill="none" stroke="{c["c"]}" stroke-width="{c["sw"]:.2f}" stroke-opacity="{c["a"]}"/>')
        else:
            out.append(f'<circle cx="{c["x"]:.2f}" cy="{c["y"]:.2f}" r="{c["r"]:.2f}" fill="{c["c"]}" fill-opacity="{c["a"]}"/>')
    out.append('</svg>')
    return '\n'.join(out)

if __name__=='__main__':
    pal=sys.argv[1]; seed=int(sys.argv[2]); count=float(sys.argv[3]); size=float(sys.argv[4]); out=sys.argv[5]
    circles,TG,C=build(pal,seed,count,size)
    open(out,'w').write(svg(circles,PALS[pal]))
    from PIL import Image
    Image.fromarray((TG*255).astype(np.uint8)).save(out.replace('.svg','-ziel.png'))
    print(pal,len(circles),'circles')
