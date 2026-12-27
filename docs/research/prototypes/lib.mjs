import {fromArrayBuffer} from 'geotiff'; import fs from 'fs';
export async function load(p){const b=fs.readFileSync(p);const t=await fromArrayBuffer(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
const im=await t.getImage();const [d]=await im.readRasters();return {im,d,w:im.getWidth(),h:im.getHeight(),bbox:im.getBoundingBox(),res:im.getResolution()}}
export function at(g,lat,lon){const x=(lon-g.bbox[0])/g.res[0]-.5,y=(g.bbox[3]-lat)/Math.abs(g.res[1])-.5;return g.d[Math.round(y)*g.w+Math.round(x)]}
