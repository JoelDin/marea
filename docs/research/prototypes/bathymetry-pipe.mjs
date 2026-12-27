import {load} from './lib.mjs';import fs from 'fs';import zlib from 'zlib';import {PNG} from 'pngjs';import {contours} from 'd3-contour';
const T=(n,f)=>{const t=performance.now();const r=f();console.log(`[${n}] ${(performance.now()-t).toFixed(0)} ms`);return r};
const kb=n=>(n/1024).toFixed(0)+' KB';
const g=await load('../dl/galicia.tif');const {w,h,d}=g;const R=1/960,W0=g.bbox[0],N0=g.bbox[3];
const lon=i=>W0+(i+.5)*R,lat=j=>N0-(j+.5)*R;
// 1 land mask by directed scanline crossings (OSM: land on the LEFT of way direction)
const osm=JSON.parse(fs.readFileSync('../dl/overpass.json'));let pts=0;
const land=T('landmask',()=>{const rows=Array.from({length:h},()=>[]);
 for(const e of osm.elements){const G=e.geometry;pts+=G.length;for(let k=1;k<G.length;k++){const a=G[k-1],b=G[k];if(a.lat===b.lat)continue;const up=b.lat>a.lat;const lo=Math.min(a.lat,b.lat),hi=Math.max(a.lat,b.lat);
  for(let j=Math.max(0,Math.ceil((N0-hi)/R-.5));j<h;j++){const y=lat(j);if(y<lo)break;if(y>=hi)continue;rows[j].push([a.lon+(b.lon-a.lon)*(y-a.lat)/(b.lat-a.lat),up])}}}
 const m=new Uint8Array(w*h);let bad=0,none=0;for(let j=0;j<h;j++){const c=rows[j].sort((p,q)=>p[0]-q[0]);if(!c.length){none++;continue}
  for(let k=1;k<c.length;k++)if(c[k][1]===c[k-1][1])bad++;
  let s=c[0][1]?1:0,k=0;for(let i=0;i<w;i++){const x=lon(i);while(k<c.length&&c[k][0]<=x){s=c[k][1]?0:1;k++}m[j*w+i]=s}}
 console.log('ways',osm.elements.length,'pts',pts,'inconsistent crossings',bad,'rows without crossing',none);return m});
let a=0,b=0,c=0,e=0;const wetPos=[];for(let i=0;i<w*h;i++){const L=land[i],z=d[i];if(L&&z<0)a++;else if(!L&&z>=0){b++;wetPos.push(z)}else if(L)c++;else e++}
wetPos.sort((x,y)=>x-y);console.log('OSM land & DTM<0',a,'| OSM sea & DTM>=0',b,'median z there',wetPos[b>>1],'p95',wetPos[(b*.95)|0],'| both land',c,'| both sea',e);
// 2 exact anisotropic EDT to nearest land, keeping nearest cell
const dy=111320*R,dxAt=j=>dy*Math.cos(lat(j)*Math.PI/180);
const {dist,near}=T('EDT',()=>{const INF=1e20,near=new Int32Array(w*h),D=new Float64Array(w*h);
 // columns first (constant dy), then rows using per-row dx
 for(let i=0;i<w;i++){let last=-1;for(let j=0;j<h;j++){if(land[j*w+i])last=j;D[j*w+i]=last<0?INF:((j-last)*dy)**2;near[j*w+i]=last<0?-1:last*w+i}
  last=-1;for(let j=h-1;j>=0;j--){if(land[j*w+i])last=j;if(last>=0){const q=((last-j)*dy)**2;if(q<D[j*w+i]){D[j*w+i]=q;near[j*w+i]=last*w+i}}}}
 const v=new Int32Array(w),z=new Float64Array(w+1),f=new Float64Array(w),nn=new Int32Array(w);const O=new Float32Array(w*h),NN=new Int32Array(w*h);
 for(let j=0;j<h;j++){const s2=dxAt(j)**2;for(let i=0;i<w;i++){f[i]=D[j*w+i]/s2;nn[i]=near[j*w+i]}
  let k=-1;for(let q=0;q<w;q++){if(f[q]>=INF/s2)continue;let s=-Infinity;while(k>=0){s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k]);if(s<=z[k])k--;else break}if(k<0)s=-Infinity;k++;v[k]=q;z[k]=s;z[k+1]=Infinity}
  if(k<0){for(let i=0;i<w;i++){O[j*w+i]=1e9;NN[j*w+i]=-1}continue}
  let m=0;for(let q=0;q<w;q++){while(z[m+1]<q)m++;O[j*w+q]=Math.sqrt(((q-v[m])**2+f[v[m]])*s2);NN[j*w+q]=nn[v[m]]}}
 return {dist:O,near:NN}});
// 3 slope + BPI
const sea=i=>!land[i]&&d[i]<0;
const slope=T('slope Horn',()=>{const s=new Float32Array(w*h);for(let j=1;j<h-1;j++){const dx=dxAt(j);for(let i=1;i<w-1;i++){const p=j*w+i;if(!sea(p))continue;const Z=(o)=>sea(p+o)?d[p+o]:d[p];
 const gx=((Z(1-w)+2*Z(1)+Z(1+w))-(Z(-1-w)+2*Z(-1)+Z(-1+w)))/(8*dx),gy=((Z(-w-1)+2*Z(-w)+Z(-w+1))-(Z(w-1)+2*Z(w)+Z(w+1)))/(8*dy);s[p]=Math.atan(Math.hypot(gx,gy))*180/Math.PI}}return s});
const bpi=T('BPI r=3 and r=10 (integral image)',()=>{const S=new Float64Array((w+1)*(h+1)),C=new Int32Array((w+1)*(h+1));for(let j=0;j<h;j++){let s=0,c=0;for(let i=0;i<w;i++){const p=j*w+i;if(sea(p)){s+=d[p];c++}S[(j+1)*(w+1)+i+1]=S[j*(w+1)+i+1]+s;C[(j+1)*(w+1)+i+1]=C[j*(w+1)+i+1]+c}}
 return [3,10].map(r=>{const o=new Float32Array(w*h);for(let j=0;j<h;j++)for(let i=0;i<w;i++){const p=j*w+i;if(!sea(p))continue;const x0=Math.max(0,i-r),x1=Math.min(w,i+r+1),y0=Math.max(0,j-r),y1=Math.min(h,j+r+1);const q=(A)=>A[y1*(w+1)+x1]-A[y0*(w+1)+x1]-A[y1*(w+1)+x0]+A[y0*(w+1)+x0];o[p]=d[p]-q(S)/q(C)}return o})});
const pct=(arr,f)=>{const v=[];for(let i=0;i<w*h;i++)if(f(i))v.push(arr[i]);v.sort((x,y)=>x-y);return [.05,.5,.9,.95,.99].map(q=>+v[(v.length*q)|0].toFixed(2))};
const shallow=i=>sea(i)&&d[i]>-100;console.log('0-100 m: slope deg p5/50/90/95/99',pct(slope,shallow),'BPI3',pct(bpi[0],shallow),'BPI10',pct(bpi[1],shallow));
// 4 quantised binary tiles
const enc=z=>Math.max(0,Math.min(65534,Math.round((100-z)*10)));
const N=128;for(const order of ['rowdelta'])T(`binary ${N} tiles gzip`,()=>{let tot=0,cnt=0,mx=0,totNear=0,cntNear=0;fs.rmSync('../out/bin',{recursive:true,force:true});fs.mkdirSync('../out/bin',{recursive:true});
 for(let ty=0;ty*N<h;ty++)for(let tx=0;tx*N<w;tx++){let any=false,nr=false;const u=new Uint16Array(N*N).fill(65535),L=new Uint8Array(N*N),F=new Uint8Array(N*N);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const y=ty*N+j,x=tx*N+i;if(y>=h||x>=w)continue;const p=y*w+x;u[j*N+i]=land[p]?65535:enc(d[p]);if(!land[p]){any=true;if(dist[p]<22224)nr=true}L[j*N+i]=land[p]}
  if(!any)continue;const hi=Buffer.alloc(N*N),lo=Buffer.alloc(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=j*N+i;const pr=i?u[k-1]:j?u[k-N]:0;let q=(u[k]-pr)&65535;q=((q<<1)^(q&32768?65535:0))&65535;hi[k]=q>>8;lo[k]=q&255}
  const z=zlib.gzipSync(Buffer.concat([hi,lo]),{level:9});tot+=z.length;cnt++;mx=Math.max(mx,z.length);if(nr){totNear+=z.length;cntNear++}fs.writeFileSync(`../out/bin/${tx}_${ty}.bin.gz`,z)}
 console.log('tiles',cnt,'total',kb(tot),'max',kb(mx),'| within 12 nm:',cntNear,kb(totNear))});
// 5 terrain RGB tiles z10 & pyramid
T('terrain-RGB z6-z10 (256px, bilinear)',()=>{const res={};for(let z=6;z<=10;z++){const n=2**z;const X=l=>Math.floor((l+180)/360*n),Y=l=>{const s=Math.sin(l*Math.PI/180);return Math.floor((.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n)};let tot=0,cnt=0;
 for(let ty=Y(44.0999);ty<=Y(41.8001);ty++)for(let tx=X(-9.5999);tx<=X(-6.9001);tx++){const png=new PNG({width:256,height:256});let any=false;for(let y=0;y<256;y++){const la=Math.atan(Math.sinh(Math.PI*(1-2*(ty+(y+.5)/256)/n)))*180/Math.PI,gy=(N0-la)/R-.5;for(let x=0;x<256;x++){const gx=((tx+(x+.5)/256)/n*360-180-W0)/R-.5;let v=0;const i0=Math.floor(gx),j0=Math.floor(gy);if(i0>=0&&j0>=0&&i0<w-1&&j0<h-1){const p=j0*w+i0,fx=gx-i0,fy=gy-j0;v=(d[p]*(1-fx)+d[p+1]*fx)*(1-fy)+(d[p+w]*(1-fx)+d[p+w+1]*fx)*fy;if(sea(p))any=true;else v=Math.max(v,0)&&0}
  const q=Math.round((v+10000)*10),o=(y*256+x)*4;png.data[o]=q>>16;png.data[o+1]=q>>8&255;png.data[o+2]=q&255;png.data[o+3]=255}}if(!any)continue;const bf=PNG.sync.write(png,{colorType:2,deflateLevel:9});tot+=bf.length;cnt++}res[z]=[cnt,kb(tot)]}console.log(JSON.stringify(res))});
// 6 contours
T('contours',()=>{const lv=[5,10,20,30,50,100,200];const v=new Float64Array(w*h);for(let i=0;i<w*h;i++)v[i]=sea(i)?d[i]:0;const fc={type:'FeatureCollection',features:[]};let n=0;
 for(const c of contours().size([w,h]).thresholds(lv.map(x=>-x).sort((x,y)=>x-y))(v)){const lines=[];for(const P of c.coordinates)for(const r of P){let seg=[];for(const[x,y]of r){const edge=x<=.5||y<=.5||x>=w-.5||y>=h-.5;if(edge){if(seg.length>1)lines.push(seg);seg=[]}else seg.push([+(W0+x*R).toFixed(4),+(N0-y*R).toFixed(4)])}if(seg.length>4)lines.push(seg)}
  // Douglas-Peucker 0.0004 deg
  const dp=(p,t)=>{if(p.length<3)return p;const keep=new Uint8Array(p.length);keep[0]=keep[p.length-1]=1;const st=[[0,p.length-1]];while(st.length){const[a,b]=st.pop();let m=0,k=-1;const A=p[a],B=p[b],L=Math.hypot(B[0]-A[0],B[1]-A[1]);for(let i=a+1;i<b;i++){const q=L?Math.abs((B[0]-A[0])*(A[1]-p[i][1])-(A[0]-p[i][0])*(B[1]-A[1]))/L:Math.hypot(p[i][0]-A[0],p[i][1]-A[1]);if(q>m){m=q;k=i}}if(m>t){keep[k]=1;st.push([a,k],[k,b])}}return p.filter((_,i)=>keep[i])};
  const s=lines.map(l=>dp(l,.0004)).filter(l=>l.length>3);s.forEach(l=>n+=l.length);fc.features.push({type:'Feature',properties:{depth:-c.value},geometry:{type:'MultiLineString',coordinates:s}})}
 const s=JSON.stringify(fc);fs.writeFileSync('../out/contours.json',s);console.log('vertices',n,'raw',kb(s.length),'gz',kb(zlib.gzipSync(s).length))});
// 7 seabed raster
const cls=[0,1,2,3,4,5];const sb=T('seabed parse+raster 250k',()=>{const F=JSON.parse(fs.readFileSync('../dl/sub_250k.json')).features;const o=new Uint8Array(w*h);const inv=([x,y])=>[x/6378137*180/Math.PI,(2*Math.atan(Math.exp(y/6378137))-Math.PI/2)*180/Math.PI];
 for(const f of F)for(const P of f.geometry.coordinates){const E=[];let lo=90,hi=-90;for(const r of P){const q=r.map(inv);for(let k=1;k<q.length;k++){E.push([q[k-1],q[k]]);lo=Math.min(lo,q[k][1]);hi=Math.max(hi,q[k][1])}}
  for(let j=Math.max(0,Math.ceil((N0-hi)/R-.5));j<h&&lat(j)>=lo;j++){const y=lat(j),xs=[];for(const[a,b]of E)if((a[1]>y)!==(b[1]>y))xs.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));xs.sort((p,q)=>p-q);for(let k=0;k+1<xs.length;k+=2)for(let i=Math.max(0,Math.ceil((xs[k]-W0)/R-.5));i<w&&lon(i)<xs[k+1];i++)o[j*w+i]=f.properties.folk_5cl}}return o});
for(const[n,f]of[['all sea',i=>!land[i]],['<3 nm',i=>!land[i]&&dist[i]<5556],['<1 km',i=>!land[i]&&dist[i]<1000],['A Marina <3nm',i=>!land[i]&&dist[i]<5556&&lon(i%w)>-8&&lat((i/w)|0)>43.5]]){const k=[0,0,0,0,0,0];let t=0;for(let i=0;i<w*h;i++)if(f(i)){k[sb[i]]++;t++}console.log('seabed share',n,t,'none/mudgrp/sand/coarse/mixed/rock %',k.map(x=>(100*x/t).toFixed(1)).join(' '))}
{const m=Buffer.from(sb.map((x,i)=>land[i]?7:x));console.log('seabed u8 whole-coast gz',kb(zlib.gzipSync(m,{level:9}).length),'mask gz',kb(zlib.gzipSync(Buffer.from(land),{level:9}).length))}
for(const[n,la,lo]of[['Xove default',43.72,-7.48],['off Xove',43.76,-7.48],['Viveiro mouth',43.71,-7.6],['Burela off',43.67,-7.33],['Vigo centre',42.24,-8.76],['Arousa centre',42.53,-8.9],['Coruna bay',43.39,-8.38],['Bares off',43.8,-7.68],['Finisterre W',42.9,-9.32]]){const p=Math.round((N0-la)/R-.5)*w+Math.round((lo-W0)/R-.5);const q=near[p];const br=q<0?null:(Math.atan2((q%w-p%w)*dxAt((p/w)|0),(((p/w)|0)-((q/w)|0))*dy)*180/Math.PI+360)%360;console.log(n,'land',land[p],'z',d[p].toFixed(1),'slope',slope[p].toFixed(2),'bpi3',bpi[0][p].toFixed(1),'bpi10',bpi[1][p].toFixed(1),'dist m',dist[p].toFixed(0),'bearing to shore',br?.toFixed(0),'seabed',sb[p])}
