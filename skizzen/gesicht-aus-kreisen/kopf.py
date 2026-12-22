"""Stilisierte Frauenmaske von vorne: glatter Kopf, geschlossene Augen, keine Haare."""
import numpy as np
from face import g

def halfwidth(Y):
    # runder Oberkopf, volle Wangen, weicher schmaler Kiefer, kleines Kinn
    t=np.clip((Y+0.02)/1.0,-1,1)          # Scheitel -1.02, Kinn 0.98
    up=np.clip(1-np.clip(-t,0,None)**2.2,0,None)**0.5
    tp=np.clip(t,0,None)
    low=(1-0.52*tp**1.7)*np.clip(1-tp**4,0,None)**0.5
    cheek=1+0.04*np.exp(-((Y-0.18)/0.22)**2)
    return 0.70*up*low*cheek

def head_fields(W,H,xr,yr):
    x=np.linspace(*xr,W); y=np.linspace(*yr,H)
    X,Y=np.meshgrid(x,y)
    A=halfwidth(Y)
    M=np.abs(X)<A
    u=np.clip(X/np.maximum(A,1e-4),-1,1)
    t=np.clip((Y+0.02)/1.0,-1,1)
    inside=np.sqrt(np.clip(1-u**2,0,None))
    Z=0.60*inside*np.clip(1-t**2,0,None)**0.25
    F=np.zeros_like(X)
    for s in (-1,1):
        F+=g(X,Y,s*0.235,-0.01,0.15,0.09,-0.09)             # Augenhoehle, flach
        F+=g(X,Y,s*0.245,0.005,0.11,0.05,0.075)            # gewoelbtes Oberlid
        F+=g(X,Y,s*0.25,-0.14,0.16,0.045,0.025,rot=s*0.3)   # feiner Brauenbogen, angehoben
        F+=g(X,Y,s*0.38,0.15,0.13,0.08,0.055)              # hohe Wangenknochen
        F+=g(X,Y,s*0.33,0.28,0.15,0.12,0.025)              # volle Wange
        F+=g(X,Y,s*0.47,0.40,0.10,0.10,-0.03)              # Kontur unter dem Wangenknochen
        F+=g(X,Y,s*0.10,-0.05,0.04,0.06,-0.03)             # innerer Augenwinkel
        F+=g(X,Y,s*0.06,0.335,0.032,0.028,0.02)            # kleine Nasenfluegel
        F+=g(X,Y,s*0.15,0.555,0.022,0.022,-0.015)          # Mundwinkel
    ridge=np.clip((Y+0.05)/0.38,0,1)
    F+=np.exp(-(X/0.035)**2)*(0.01+0.09*ridge**1.6)*np.clip((0.32-Y)/0.05,0,1)*np.clip((Y+0.1)/0.08,0,1)
    F+=g(X,Y,0,0.30,0.045,0.04,0.05)                      # kleine Nasenspitze
    F+=g(X,Y,0,0.375,0.06,0.02,-0.03)                     # unter der Nase
    F+=g(X,Y,0,0.425,0.02,0.03,-0.012)                    # Philtrum
    # Lippen: Amorbogen und volle Unterlippe
    up=g(X,Y,0,0.488,0.12,0.026,0.04)+g(X,Y,-0.045,0.478,0.045,0.02,0.02)+g(X,Y,0.045,0.478,0.045,0.02,0.02)
    lo=g(X,Y,0,0.565,0.10,0.04,0.07)
    F+=up+lo
    F+=g(X,Y,0,0.522,0.11,0.010,-0.025)                   # Mundspalte
    F+=g(X,Y,0,0.665,0.09,0.025,-0.02)                    # Kinnfalte
    F+=g(X,Y,0,0.78,0.09,0.07,0.03)                       # kleines Kinn
    Z=(Z+F*inside**0.5)*M
    lips=np.clip((up+lo)/0.03,0,1)*M
    ink=np.zeros_like(X)
    for s in (-1,1):
        dx=(X-s*0.245)*s
        # Mandelform des geschlossenen Lids, Wimpernschwung nach aussen oben
        cy=0.03+0.022*(1-(dx/0.11)**2)-0.04*np.clip((dx-0.06)/0.08,0,1)**2
        th=0.005+0.009*np.clip((dx+0.05)/0.17,0,1)
        lid=np.exp(-((Y-cy)/th)**2)*(dx>-0.11)*(dx<0.15)*np.clip(1-((dx-0.02)/0.13)**8,0,1)
        ink=np.maximum(ink,lid)
        # schmale, hoch gewoelbte Braue
        bx=(X-s*0.25)*s
        by=-0.135-0.05*(1-((bx-0.03)/0.15)**2)+0.02*np.clip(bx/0.15,0,1)**2
        w=0.011*np.clip(1-(bx+0.12)/0.32,0.2,1)
        ink=np.maximum(ink,0.35*np.exp(-((Y-by)/w)**2)*(bx>-0.12)*(bx<0.17))
    mouth=np.exp(-((Y-0.524-0.010*(X/0.1)**2)/0.005)**2)*np.clip(1-(X/0.11)**4,0,1)
    ink=np.maximum(ink,0.6*mouth)
    for s in (-1,1): ink=np.maximum(ink,0.5*g(X,Y,s*0.035,0.355,0.014,0.007,1.0))
    return X,Y,Z,M,lips,ink

def light(X,Y,Z,M,L=(-0.42,-0.5,0.76),amb=0.22):
    px=X[0,1]-X[0,0]
    dy,dx=np.gradient(Z,px)
    N=np.stack([-dx,-dy,np.ones_like(Z)]);N/=np.linalg.norm(N,axis=0)
    L=np.array(L,float);L/=np.linalg.norm(L)
    lam=np.clip(np.tensordot(L,N,1),0,1)
    lxy=np.hypot(L[0],L[1]); d=L[:2]/lxy; rise=L[2]/lxy*px
    sh=np.zeros_like(Z); H,W=Z.shape
    for k in range(1,60):
        ox,oy=int(round(d[0]*k)),int(round(d[1]*k))
        Zs=np.full_like(Z,-1.0)
        ys=slice(max(0,oy),H+min(0,oy)); yd=slice(max(0,-oy),H+min(0,-oy))
        xs=slice(max(0,ox),W+min(0,ox)); xd=slice(max(0,-ox),W+min(0,-ox))
        Zs[yd,xd]=Z[ys,xs]
        sh=np.maximum(sh,np.clip((Zs-(Z+k*rise))/0.01,0,1)*np.exp(-k/30))
    lam=lam*(1-0.6*sh)
    rim=np.clip(1-N[2],0,1)**2
    S=amb+(1-amb)*lam**0.85
    S=S*(1-0.4*rim)
    lap=(np.roll(Z,1,0)+np.roll(Z,-1,0)+np.roll(Z,1,1)+np.roll(Z,-1,1)-4*Z)/px**2
    S=S*np.clip(1+lap*0.003,0.7,1.05)
    return np.clip(S,0,1)*M
