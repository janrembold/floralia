import numpy as np

def g(X,Y,cx,cy,sx,sy,a,rot=0.0):
    dx,dy=X-cx,Y-cy
    if rot:
        c,s=np.cos(rot),np.sin(rot); dx,dy=c*dx+s*dy,-s*dx+c*dy
    return a*np.exp(-(dx/sx)**2-(dy/sy)**2)

def halfwidth(Y):
    t=np.clip(Y/1.05,-1,1)
    base=np.sqrt(np.clip(1-np.abs(t)**2.2,0,None))
    taper=1-0.30*np.clip(t,0,None)**1.6   # narrower jaw/chin
    cheek=1+0.03*np.exp(-((Y-0.1)/0.3)**2)
    return 0.61*base*taper*cheek

def face_fields(W=600,H=800, xr=(-1.0,1.0), yr=(-1.333,1.333), rot=0.0):
    x=np.linspace(*xr,W); y=np.linspace(*yr,H)
    X0,Y0=np.meshgrid(x,y)
    c,s_=np.cos(rot),np.sin(rot)
    X=c*X0+s_*Y0; Y=-s_*X0+c*Y0
    A=halfwidth(Y)
    u=np.clip(X/np.maximum(A,1e-4),-1,1)
    t=np.clip(Y/1.05,-1,1)
    M=(np.abs(X)<A)
    inside=np.sqrt(np.clip(1-u**2,0,None))
    Z=0.6*inside*np.sqrt(np.clip(1-t**2,0,None))**0.6
    F=np.zeros_like(X)
    for s in (-1,1):
        F+=g(X,Y,s*0.25,-0.04,0.16,0.085,-0.085)          # eye socket
        F+=g(X,Y,s*0.25,-0.035,0.10,0.05,0.045)         # closed lid
        F+=g(X,Y,s*0.27,-0.20,0.19,0.05,0.025,rot=s*0.12) # brow ridge
        F+=g(X,Y,s*0.40,0.15,0.15,0.10,0.05)            # cheekbone (high)
        F+=g(X,Y,s*0.40,0.42,0.12,0.13,-0.03)           # cheek hollow
        F+=g(X,Y,s*0.07,0.36,0.04,0.032,0.025)          # nostril wing
        F+=g(X,Y,s*0.56,-0.35,0.10,0.2,-0.025)          # temple
    ridge=np.clip((Y+0.06)/0.38,0,1)
    F+=np.exp(-(X/0.045)**2)*(0.015+0.10*ridge**1.5)*np.clip((0.36-Y)/0.05,0,1)*np.clip((Y+0.12)/0.08,0,1)
    F+=g(X,Y,0,0.325,0.055,0.045,0.05)                  # tip
    F+=g(X,Y,0,0.405,0.08,0.022,-0.035)                 # under nose
    F+=g(X,Y,0,0.46,0.025,0.035,-0.012)                 # philtrum
    up=g(X,Y,0,0.53,0.16,0.032,0.05)+g(X,Y,-0.06,0.518,0.06,0.025,0.018)+g(X,Y,0.06,0.518,0.06,0.025,0.018)
    lo=g(X,Y,0,0.62,0.14,0.048,0.075)
    F+=up+lo
    F+=g(X,Y,0,0.568,0.13,0.016,-0.03)                  # mouth line
    F+=g(X,Y,0,0.72,0.11,0.03,-0.022)                   # chin groove
    F+=g(X,Y,0,0.84,0.12,0.08,0.035)                    # chin
    Z=(Z+F*inside**0.5)*M
    lips=np.clip((up+lo)/0.03,0,1)*M
    ink=np.zeros_like(X)
    for s in (-1,1):
        dx=(X-s*0.25)*s   # positive = outward
        # upper lid line of closed almond eye: arc bulging down, flick outward
        cy=-0.03+0.032*(1-(dx/0.12)**2)
        flick=np.clip((dx-0.07)/0.06,0,1)
        cy=cy-0.035*flick**2
        th=0.006+0.006*np.clip((dx+0.05)/0.15,0,1)
        lid=np.exp(-((Y-cy)/th)**2)*(dx>-0.12)*(dx<0.14)
        ink=np.maximum(ink,lid)
        # brow: slim arched
        bx=(X-s*0.26)*s
        by=-0.215-0.045*(1-((bx-0.02)/0.17)**2)+0.03*np.clip(bx/0.17,0,1)**2
        w=0.012*np.clip(1-((bx+0.12)/0.32),0.15,1)
        brow=np.exp(-((Y-by)/w)**2)*(bx>-0.14)*(bx<0.18)
        ink=np.maximum(ink,0.7*brow)
    # mouth line ink & nostrils
    ml=np.exp(-((Y-0.567-0.012*(X/0.15)**2)/0.006)**2)*(np.abs(X)<0.15)
    ink=np.maximum(ink,0.6*ml)
    for s in (-1,1):
        ink=np.maximum(ink,0.6*g(X,Y,s*0.04,0.385,0.018,0.009,1.0))
    return X,Y,Z,M,lips,ink

def shade(X,Y,Z,M):
    dy,dx=np.gradient(Z, Y[:,0], X[0,:])
    N=np.stack([-dx,-dy,np.ones_like(Z)]);N/=np.linalg.norm(N,axis=0)
    L=np.array([-0.38,-0.42,0.82]);L/=np.linalg.norm(L)
    lam=np.clip(np.tensordot(L,N,1),0,1)
    Hh=np.array([0,0,1.0])+L; Hh/=np.linalg.norm(Hh)
    spec=np.clip(np.tensordot(Hh,N,1),0,1)**30
    lap=(np.roll(Z,1,0)+np.roll(Z,-1,0)+np.roll(Z,1,1)+np.roll(Z,-1,1)-4*Z)
    cav=np.clip(1+lap*1500,0.55,1.1)
    S=(0.3+0.75*lam)*cav+0.05*spec
    return np.clip(S,0,1)*M

def hair_neck(X,Y):
    A=halfwidth(Y)
    hx=np.abs(X)
    top=-1.22
    outer=0.78*np.sqrt(np.clip(1-((Y-0.0)/1.22)**2,0,None))
    outer=np.where(Y>0.0, 0.78-0.05*Y + 0.03*np.sin(Y*6), outer)
    hairA=(hx<outer)&(Y<1.25)
    part=-0.16
    hl=-0.66-0.07*np.exp(-((X-part)/0.10)**2)+0.30*(np.abs(X-part*0.5)/0.62)**2.4
    face_open=(Y>hl)&(hx<A*0.985)
    hair=hairA&~face_open
    neckw=0.205+0.04*np.clip(Y-1.0,0,None)
    neck=(hx<neckw)&(Y>0.5)&(Y<1.32)&~((hx<A)&(Y>hl))
    return hair,neck,hl
