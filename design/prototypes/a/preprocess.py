import json,numpy as np,base64,math
from PIL import Image
from scipy import ndimage as nd
import contourpy
R='./fixtures/'
A='./design/prototypes/a/'
z=np.array(Image.open(R+'emodnet/wcs_dtm2024_amarina_deflate.tif')).byteswap().astype(float)
W,E,S,N=-7.80,-7.14,43.56,43.92
px=1/960
lon=-8+px*(np.arange(960)+.5); lat=44-px*(np.arange(480)+.5)
ci=(lon>W)&(lon<E); ri=(lat>S)&(lat<N)
z=z[np.ix_(ri,ci)]; lon=lon[ci]; lat=lat[ri]
z=z[::-1]; lat=lat[::-1]              # south to north
ny,nx=z.shape; K=math.cos(math.radians(43.7))
kx=111320*K; ky=111320
def q(line): return [[round((x-W)*1e5),round((y-S)*1e5)] for x,y in line]
def simp(P,tol):
    P=np.asarray(P,float); keep=np.zeros(len(P),bool); keep[[0,-1]]=True; st=[(0,len(P)-1)]; sc=np.array([kx,ky]); M=P*sc
    if np.allclose(P[0],P[-1]) and len(P)>4:
        m=int(np.argmax(((M-M[0])**2).sum(1))); keep[m]=True; st=[(0,m),(m,len(P)-1)]
    while st:
        a,b=st.pop()
        if b<=a+1: continue
        d=M[b]-M[a]; L=np.hypot(*d) or 1e-9; D=abs(d[0]*(M[a+1:b,1]-M[a,1])-d[1]*(M[a+1:b,0]-M[a,0]))/L
        i=int(np.argmax(D))
        if D[i]>tol: keep[a+1+i]=True; st+=[(a,a+1+i),(a+1+i,b)]
    return P[keep]
def delta(line):
    Q=q(line); o=[Q[0][0],Q[0][1]]
    for a,b in zip(Q,Q[1:]):
        if a!=b: o+=[b[0]-a[0],b[1]-a[1]]
    return o
# --- land polygon: DTM zero line, spliced with the OSM coastline where we have it
pad=np.pad(z,1,constant_values=-50)
pl=np.r_[lon[0]-px*.01,lon,lon[-1]+px*.01]; pa=np.r_[lat[0]-px*.01,lat,lat[-1]+px*.01]
rings=[np.asarray(r) for r in contourpy.contour_generator(pl,pa,pad).lines(0.0)]
rings.sort(key=lambda r:-len(r)); main=rings[0][:-1]
osm=json.load(open(R+'emodnet/osm_overpass_coastline_xove.json'))['elements']
ways=[np.array([[p['lon'],p['lat']] for p in w['geometry']]) for w in osm]
closed=[w for w in ways if np.allclose(w[0],w[-1])]; op=[w for w in ways if not np.allclose(w[0],w[-1])]
start=[w for w in op if not any(np.allclose(w[0],v[-1]) for v in op)][0]; chain=[start]
while True:
    nx_=[w for w in op if np.allclose(w[0],chain[-1][-1])]
    if not nx_: break
    chain.append(nx_[0])
print('chain',len(chain),'of',len(op)); C=np.vstack([chain[0]]+[c[1:] for c in chain[1:]])
near=lambda p:int(np.argmin(((main-p)*[K,1]).__pow__(2).sum(1)))
i0,i1=near(C[0]),near(C[-1]); print('gap m',[np.hypot(*((main[i]-p)*[kx,ky])) for i,p in((i0,C[0]),(i1,C[-1]))])
# two arcs between i0 and i1: the discarded one runs along the OSM chain
def arc(a,b): return main[a:b+1] if a<=b else np.vstack([main[a:],main[:b+1]])
f,g=arc(i0,i1),arc(i1,i0)
d=lambda s:np.mean([np.min(((C-p)*[K,1]).__pow__(2).sum(1)) for p in s[::5]])
rest = g if d(f)<d(g) else arc(i0,i1)[::-1]   # from end of chain back to its start
land=np.vstack([C,rest]); 
inwin=lambda r:(r[:,0].mean()>-7.553)&(r[:,0].mean()<-7.394)&(r[:,1].mean()>43.685)
isl=[r for r in rings[1:] if not inwin(r) and len(r)>8]
def onedge(p): return p[0]<lon[0]+px or p[0]>lon[-1]-px or p[1]<lat[0]+px or p[1]>lat[-1]-px
dash=[];cur=[]
for p in rest:
    if onedge(p):
        if len(cur)>2: dash.append(np.array(cur))
        cur=[]
    else: cur.append(p)
if len(cur)>2: dash.append(np.array(cur))
# --- land mask on the grid
from matplotlib.path import Path
XX,YY=np.meshgrid(lon,lat); pts=np.c_[XX.ravel(),YY.ravel()]
mask=np.zeros(ny*nx,bool)
for r in [np.vstack([land,land[:1]])]+[c for c in closed]+isl: mask^=Path(r).contains_points(pts) if False else (~mask&Path(r).contains_points(pts))
mask=mask.reshape(ny,nx)
# --- distance field and water lines (2x upsampled)
up=2; m2=nd.zoom(mask.astype(float),up,order=1)>.5
la2=np.linspace(lat[0],lat[-1],m2.shape[0]); lo2=np.linspace(lon[0],lon[-1],m2.shape[1])
dist=nd.distance_transform_edt(~m2,sampling=[(la2[1]-la2[0])*ky,(lo2[1]-lo2[0])*kx])
ds=nd.gaussian_filter(dist,1.2)
dep=np.where(mask,0,np.maximum(-z,0)); dep2=nd.zoom(nd.gaussian_filter(np.maximum(-z,0),1),up,order=1)
view=(-7.72,-7.24,43.62,43.82)
lv=[];x=90;k=0
while x<4600: lv.append(x);x+=95+9*k;k+=1
print('levels',len(lv),lv)
MAXD=46
wl=[]
def add(i,r):
    # resample ~110 m so that weight can vary along the line
    s=np.r_[0,np.cumsum(np.hypot(np.diff(r[:,0])*kx,np.diff(r[:,1])*ky))]
    if s[-1]<500: return
    # break where cutting left a jump
    n=max(4,int(s[-1]/110)); t=np.linspace(0,s[-1],n)
    rr=np.c_[np.interp(t,s,r[:,0]),np.interp(t,s,r[:,1])]
    st=np.hypot(np.diff(rr[:,0])*kx,np.diff(rr[:,1])*ky)
    wl.append([i]+delta(rr))
dm=np.where(dep2>MAXD,np.nan,ds)
cg=contourpy.contour_generator(lo2,la2,np.ma.masked_invalid(dm))
for i,l in enumerate(lv):
    for r in cg.lines(l):
        if len(r)<8: continue
        ok=(r[:,0]>view[0])&(r[:,0]<view[1])&(r[:,1]>view[2])
        parts=[r] if ok.all() else [q_ for q_ in np.split(r,np.flatnonzero(np.diff(ok.astype(int)))+1) if len(q_)>8 and q_[0][0]>view[0] and q_[0][0]<view[1] and q_[0][1]>view[2]]
        for r in parts: add(i,r)
# --- exposure to the NW swell: open fraction of rays, 270..20 degrees
exp=np.zeros((ny,nx)); dirs=np.radians([285,300,315,330,345,0,15])
for a in dirs:
    op_=np.ones((ny,nx))
    for step in range(1,70):
        dx=int(round(math.sin(a)*step*1.38)); dy=int(round(math.cos(a)*step))
        sh=np.zeros_like(mask); 
        ys=slice(max(0,-dy),min(ny,ny-dy)); xs=slice(max(0,-dx),min(nx,nx-dx))
        yt=slice(max(0,dy),min(ny,ny+dy)); xt=slice(max(0,dx),min(nx,nx+dx))
        sh[ys,xs]=mask[yt,xt]; op_[sh]=np.minimum(op_[sh],min(1,step/70))
    exp+=op_/len(dirs)
exp=nd.gaussian_filter(exp,2)
# --- structure: slope plus headland (little land around but close to shore)
gy,gx=np.gradient(nd.gaussian_filter(np.where(mask,2,z),1.0)); slope=np.hypot(gx/(px*kx),gy/(px*ky))
stt=np.clip(slope/.05,0,1); lf=nd.gaussian_filter(mask.astype(float),7)
head=np.clip(1-abs(lf-.22)/.25,0,1)
stt=nd.gaussian_filter(.55*stt+.45*head,2)
b64=lambda a:base64.b64encode(np.ascontiguousarray(a).astype(np.uint8).tobytes()).decode()
# --- contours
sm=nd.gaussian_filter(z,.9); G=contourpy.contour_generator(lon,lat,np.where(mask,np.maximum(sm,.5),sm))
iso={}
for l in (5,10,20,30,50,100,150,200): iso[l]=[delta(simp(r,14)) for r in G.lines(-float(l)) if len(r)>(14 if l>20 else 9)]
GL=contourpy.contour_generator(lon,lat,nd.gaussian_filter(np.where(mask,z,0),1.6)); hill={}
for l in (50,100,200,300,400,500): hill[l]=[delta(simp(r,25)) for r in GL.lines(float(l)) if len(r)>20]
# --- soundings, coarse to fine
rng=np.random.default_rng(7); snd=[]
cand=[(j,i) for j in range(2,ny-2) for i in range(2,nx-2) if not mask[j-1:j+2,i-1:i+2].any() and z[j,i]<-2]
rng.shuffle(cand)
for rad in (2400,1300,750):
    for j,i in cand:
        x,y=lon[i],lat[j]
        if not(view[0]-.05<x<view[1]+.05): continue
        rr=rad*(.7 if dep[j,i]<30 else 1.0)
        if all((x-a)**2*kx*kx+(y-b)**2*ky*ky>rr*rr for a,b,*_ in snd): snd.append((x,y,round(-z[j,i]),rad))
snd=[[round((x-W)*1e5),round((y-S)*1e5),d,{2400:0,1300:1,750:2}[r]] for x,y,d,r in snd]
# --- forecast, real fixtures
mj=json.load(open(R+'open-meteo/marine-hourly-all-vars-xove.json'))['hourly']; fj=json.load(open(R+'open-meteo/forecast-hourly-xove.json'))['hourly']
i0=mj['time'].index('2026-12-26T23:00'); H=170
fc={k:[None if v is None else round(v,2) for v in mj[s][i0:i0+H]] for k,s in dict(hs='wave_height',hd='wave_direction',tp='wave_period',sst='sea_surface_temperature',cv='ocean_current_velocity',cd='ocean_current_direction').items()}
j0=0
for k,s in dict(ws='wind_speed_10m',wd='wind_direction_10m',wg='wind_gusts_10m',cc='cloud_cover',pr='pressure_msl').items(): fc[k]=[fj[s][0]]+[round(v,1) for v in fj[s][:H-1]]
td=[]
from datetime import datetime
for x in json.load(open(R+'meteogalicia/mareas-foz-2026-12-27_2027-01-02.json'))['mareas']:
    for t in x['listaMareas']:
        h=(datetime.fromisoformat(x['data'][:10]+'T'+t['hora'])-datetime(2026,12,27)).total_seconds()/3600
        td.append([round(h,4),t['altura'],t['idTipoMarea']])
D=dict(W=W,S=S,E=E,N=N,grid=dict(nx3=exp[::3,::3].shape[1],nx=nx,ny=ny,x0=float(lon[0]),y0=float(lat[0]),d=px),depth=b64(np.clip(np.round(np.where(mask,0,np.maximum(-z,1))),0,255)),exp=b64(exp[::3,::3]*255),str=b64(np.clip(stt/.7,0,1)[::3,::3]*255),
 land=delta(land),solid=delta(C),dash=[delta(x) for x in dash],islO=[delta(c) for c in closed],islD=[delta(c) for c in isl],iso=iso,hill=hill,lv=lv,wl=wl,snd=snd,fc=fc,tide=td)
s=json.dumps(D,separators=(',',':'),ensure_ascii=False); open(A+'data.js','w').write('// Generado por preprocess.py. EMODnet DTM 2024 (CC BY 4.0), OpenStreetMap (ODbL), MeteoGalicia, Open-Meteo (CC BY 4.0).\nwindow.MAREA='+s+';\n')
print(len(s)//1024,'KB',{k:len(json.dumps(v))//1024 for k,v in D.items()}, 'wl',len(wl),sum(len(w)//2 for w in wl),'snd',len(snd),nx,ny)
print('maxes',exp.max(),stt.max())
