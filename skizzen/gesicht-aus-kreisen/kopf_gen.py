import numpy as np, sys
from kopf import head_fields, light
from gen import blur, ramp, hx, tohex, svg, PALS

VARIANTEN={
 'klein':  [(7,0.55,1.1),(4.5,0.65,1.1),(3,0.75,1.15),(2,0.85,1.2)],
 'mittel': [(15,0.45,1.1),(10,0.55,1.1),(6.5,0.7,1.15),(4.2,0.8,1.2)],
 'gross':  [(30,0.4,1.05),(20,0.5,1.1),(13,0.62,1.15),(8.5,0.75,1.2)],
}

def build(pal_id,variante,seed=7,W=450,H=600):
    P=PALS[pal_id]; rng=np.random.default_rng(seed)
    X,Y,Z,M,lips,ink=head_fields(W,H,(-1.0,1.0),(-1.25,1.42))
    Z=blur(Z,2)
    S=light(X,Y,Z,M)
    v=np.clip(0.18+0.85*S,0,1)
    paper=hx(P['paper']); grey=hx(P['grey'])
    TG=np.ones((H,W,3))*paper
    sk=ramp(P['skin'])(v); lp=ramp(P['lips'])(np.clip(v*1.1,0,1))
    lw=(0.9*lips)[...,None]
    tg=sk*(1-lw)+lp*lw
    tg=tg*(1-ink[...,None])+hx(P['ink'])*ink[...,None]
    TG[M]=tg[M]
    C=np.ones((H,W,3))*paper
    yy,xx=np.mgrid[0:H,0:W]
    circles=[]
    def box(cx,cy,r):
        x0,x1=max(0,int(cx-r)),min(W,int(cx+r)+2); y0,y1=max(0,int(cy-r)),min(H,int(cy+r)+2)
        if x0>=x1 or y0>=y1: return None
        return slice(y0,y1),slice(x0,x1)
    def paint(kind,cx,cy,r,col,a,sw=0):
        circles.append(dict(k=kind,x=cx,y=cy,r=r,c=tohex(col),a=round(a,3),sw=round(sw,2)))
        b=box(cx,cy,r+sw)
        if b is None: return
        d=np.sqrt((xx[b]-cx)**2+(yy[b]-cy)**2)
        m=(np.abs(d-r)<=sw/2) if kind=='ring' else (d<=r)
        sub=C[b]; sub[m]=sub[m]*(1-a)+col*a; C[b]=sub
    # Hintergrund: Nester, Ringe, ausgestanzte Kreise, gleich fuer alle Varianten
    brg=np.random.default_rng(seed+1000)
    grey2=grey*0.55+paper*0.45
    if P.get('tint'): grey=hx(P['tint'][0]); grey2=hx(P['tint'][1])
    for _ in range(9):
        nx,ny=brg.uniform(0,W),brg.uniform(0,H); sc=brg.uniform(25,70)
        for i in range(int(brg.integers(18,40))):
            cx,cy=nx+brg.normal(0,sc),ny+brg.normal(0,sc*0.8)
            r=brg.lognormal(np.log(9),0.55); k=brg.random()
            ix,iy=int(np.clip(cx,0,W-1)),int(np.clip(cy,0,H-1))
            if M[iy,ix]: continue
            if k<0.5: paint('fill',cx,cy,r,grey2,brg.uniform(0.25,0.45))
            elif k<0.8: paint('ring',cx,cy,r,grey*0.9,0.75,sw=brg.uniform(0.3,0.7))
            else: paint('fill',cx,cy,r*brg.uniform(0.5,0.9),paper,1.0)
    for i in range(40):
        cx,cy=brg.uniform(0,W),brg.uniform(0,H); r=brg.lognormal(np.log(30),0.5)
        fl=brg.random()>0.6
        paint('fill' if fl else 'ring',cx,cy,r,grey2,0.2 if fl else 0.5,sw=brg.uniform(0.3,0.6))
    # Kopf
    passes=VARIANTEN[variante]
    Mg=blur(M.astype(float),3)>0.02
    feat=blur(np.maximum(ink,0.6*lips),2)>0.15
    detail=[(max(2.0,passes[-1][0]*0.45),0.85,1.0)] if variante!='klein' else []
    for pi,(R,alpha,spacing) in enumerate(passes+detail):
        only_feat=pi>=len(passes)
        step=R*spacing
        pts=[(x+rng.uniform(0,step),y+rng.uniform(0,step)) for y in np.arange(-step/2,H,step) for x in np.arange(-step/2,W,step)]
        rng.shuffle(pts)
        for cx,cy in pts:
            ix,iy=int(np.clip(cx,0,W-1)),int(np.clip(cy,0,H-1))
            if not Mg[iy,ix]: continue
            if only_feat and not feat[iy,ix]: continue
            r=R*rng.uniform(0.75,1.25)
            b=box(cx,cy,r)
            if b is None: continue
            d=np.sqrt((xx[b]-cx)**2+(yy[b]-cy)**2); m=d<=r
            if m.sum()<3: continue
            tg=TG[b][m]; cur=C[b][m]
            col=np.clip(cur.mean(0)+(tg.mean(0)-cur.mean(0))/alpha,0,1)
            if rng.random()<0.15 and r>2.2:
                kind='ring'; sw=max(0.35,min(1.4,r*0.07)); a=0.85; col=col*0.85
                mm=np.abs(d[m]-r)<=sw/2+0.5
                new=cur.copy(); new[mm]=cur[mm]*(1-a)+col*a
            else:
                kind='fill'; sw=0; a=alpha*rng.uniform(0.85,1.15)
                new=cur*(1-a)+col*a
            gain=np.abs(cur-tg).sum()-np.abs(new-tg).sum()
            if gain<0.10*m.sum()*(1 if kind=='fill' else 0.2): continue
            paint(kind,cx,cy,r,col,a,sw)
        if pi in (1,2):
            for cx,cy in pts[:len(pts)//5]:
                ix,iy=int(np.clip(cx,0,W-1)),int(np.clip(cy,0,H-1))
                if M[iy,ix] and v[iy,ix]>0.82 and rng.random()<0.3:
                    paint('fill',cx,cy,R*rng.uniform(0.3,0.6),paper,0.95)
    return circles,TG

if __name__=='__main__':
    pal=sys.argv[1]; var=sys.argv[2]; out=sys.argv[3]
    c,TG=build(pal,var)
    open(out,'w').write(svg(c,PALS[pal]))
    print(var,len(c),'Kreise')
