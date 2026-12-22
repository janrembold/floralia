"""Skulpturaler Kopf von vorne: glatter Schaedel, geschlossene Augen, keine Haare."""
import numpy as np
from face import g

def halfwidth(Y):
    # Schaedel oben breit und rund, Kiefer zum Kinn hin schmal
    t=np.clip((Y+0.07)/1.10,-1,1)
    base=np.clip(1-np.abs(t)**2.6,0,None)**0.5*(1-0.12*np.clip(-t,0,None)**3)
    taper=1-0.40*np.clip(t,0,None)**1.8
    cheek=1+0.03*np.exp(-((Y-0.12)/0.25)**2)
    return 0.70*base*taper*cheek

def head_fields(W,H,xr,yr):
    x=np.linspace(*xr,W); y=np.linspace(*yr,H)
    X,Y=np.meshgrid(x,y)
    A=halfwidth(Y)
    M=np.abs(X)<A
    u=np.clip(X/np.maximum(A,1e-4),-1,1)
    t=np.clip((Y+0.07)/1.10,-1,1)
    inside=np.sqrt(np.clip(1-u**2,0,None))
    Z=0.62*inside*np.sqrt(np.clip(1-t**2,0,None))**0.45
    F=np.zeros_like(X)
    for s in (-1,1):
        F+=g(X,Y,s*0.25,-0.02,0.17,0.10,-0.11)            # Augenhoehle
        F+=g(X,Y,s*0.245,0.0,0.115,0.06,0.075)            # schweres Oberlid (geschlossen)
        F+=g(X,Y,s*0.25,0.055,0.10,0.03,0.02)             # Unterlid
        F+=g(X,Y,s*0.27,-0.20,0.17,0.05,0.025,rot=s*0.25) # Brauenbogen
        F+=g(X,Y,s*0.41,0.16,0.15,0.10,0.06)              # Wangenknochen
        F+=g(X,Y,s*0.40,0.45,0.12,0.14,-0.035)            # Wangenmulde
        F+=g(X,Y,s*0.075,0.37,0.045,0.035,0.035)          # Nasenfluegel
        F+=g(X,Y,s*0.58,-0.30,0.12,0.22,-0.015)           # Schlaefe
        F+=g(X,Y,s*0.155,0.59,0.025,0.025,-0.02)             # Mundwinkel
    ridge=np.clip((Y+0.10)/0.45,0,1)
    F+=np.exp(-(X/0.05)**2)*(0.02+0.15*ridge**1.4)*np.clip((0.37-Y)/0.05,0,1)*np.clip((Y+0.14)/0.08,0,1)
    F+=g(X,Y,0,0.33,0.06,0.05,0.075)                     # Nasenspitze
    F+=g(X,Y,0,0.42,0.09,0.025,-0.04)                    # unter der Nase
    F+=g(X,Y,0,0.475,0.025,0.035,-0.015)                 # Philtrum
    up=g(X,Y,0,0.537,0.13,0.03,0.05)+g(X,Y,-0.06,0.523,0.06,0.025,0.02)+g(X,Y,0.06,0.523,0.06,0.025,0.02)
    lo=g(X,Y,0,0.625,0.115,0.045,0.075)
    F+=up+lo
    F+=g(X,Y,0,0.578,0.12,0.014,-0.035)                   # Mundspalte
    F+=g(X,Y,0,0.735,0.12,0.03,-0.03)                    # Kinnfalte
    F+=g(X,Y,0,0.85,0.11,0.07,0.035)                     # Kinn
    Z=(Z+F*inside**0.5)*M
    lips=np.clip((up+lo)/0.035,0,1)*M
    # feine Lidfuge (Relieflinie, keine aufgemalte Wimper)
    lid=np.zeros_like(X)
    for s in (-1,1):
        dx=(X-s*0.245)*s
        cy=0.03+0.024*(1-(dx/0.12)**2)-0.03*np.clip((dx-0.06)/0.08,0,1)**2
        th=0.006+0.007*np.clip((dx+0.06)/0.18,0,1)
        lid=np.maximum(lid,np.exp(-((Y-cy)/th)**2)*np.clip(1-(dx/0.15)**4,0,1)*(dx>-0.12)*(dx<0.15))
    mouth=np.exp(-((Y-0.578-0.012*(X/0.15)**2)/0.007)**2)*np.clip(1-(X/0.14)**4,0,1)
    return X,Y,Z,M,lips,np.maximum(lid,0.8*mouth)

def light(X,Y,Z,M,L=(-0.5,-0.42,0.75),amb=0.12):
    px=X[0,1]-X[0,0]
    dy,dx=np.gradient(Z,px)
    N=np.stack([-dx,-dy,np.ones_like(Z)]);N/=np.linalg.norm(N,axis=0)
    L=np.array(L,float);L/=np.linalg.norm(L)
    lam=np.clip(np.tensordot(L,N,1),0,1)
    # Schlagschatten ueber das Hoehenfeld
    lxy=np.hypot(L[0],L[1]); d=L[:2]/lxy; rise=L[2]/lxy*px
    sh=np.zeros_like(Z)
    H,W=Z.shape
    for k in range(1,90):
        ox,oy=int(round(d[0]*k)),int(round(d[1]*k))
        Zs=np.full_like(Z,-1.0)
        ys=slice(max(0,oy),H+min(0,oy)); yd=slice(max(0,-oy),H+min(0,-oy))
        xs=slice(max(0,ox),W+min(0,ox)); xd=slice(max(0,-ox),W+min(0,-ox))
        Zs[yd,xd]=Z[ys,xs]
        sh=np.maximum(sh,np.clip((Zs-(Z+k*rise))/0.01,0,1)*np.exp(-k/45))
    lam=lam*(1-0.85*sh)
    # Kantenabdunklung, damit die Silhouette auch auf der Lichtseite steht
    rim=np.clip(1-N[2],0,1)**2
    S=amb+(1-amb)*lam**0.9
    S=S*(1-0.45*rim)
    lap=(np.roll(Z,1,0)+np.roll(Z,-1,0)+np.roll(Z,1,1)+np.roll(Z,-1,1)-4*Z)/px**2
    S=S*np.clip(1+lap*0.004,0.6,1.05)
    return np.clip(S,0,1)*M
