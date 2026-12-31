const IMAGE_SIZE=1024;
export function mmToWorld(mm,stockWidthMm,modelWidth=4){
 if(![mm,stockWidthMm,modelWidth].every(Number.isFinite)||stockWidthMm<=0||modelWidth<=0)throw new TypeError("Valid physical dimensions are required.");
 return mm*modelWidth/stockWidthMm;
}
export function gridFor(stockWidthMm,stockHeightMm,segments=320){
 if(![stockWidthMm,stockHeightMm,segments].every(Number.isFinite)||stockWidthMm<=0||stockHeightMm<=0||segments<16)throw new TypeError("Valid stock dimensions and mesh resolution are required.");
 return {cols:Math.floor(segments)+1,rows:Math.max(161,Math.round(segments*stockHeightMm/stockWidthMm)+1)};
}
export function sampleInk(data,u,v,width=IMAGE_SIZE,height=IMAGE_SIZE,radius=1){
 if(!data||data.length<width*height*4)throw new TypeError("A complete RGBA height-map image is required.");
 const x=Math.max(0,Math.min(width-1,Math.round(Math.max(0,Math.min(1,u))*(width-1))));
 const y=Math.max(0,Math.min(height-1,Math.round(Math.max(0,Math.min(1,v))*(height-1))));
 const r=Math.max(0,Math.min(3,Math.floor(radius)));let maxInk=0;
 for(let py=Math.max(0,y-r);py<=Math.min(height-1,y+r);py++)for(let px=Math.max(0,x-r);px<=Math.min(width-1,x+r);px++){
  const i=(py*width+px)*4,lum=data[i]*.299+data[i+1]*.587+data[i+2]*.114;
  maxInk=Math.max(maxInk,Math.max(0,Math.min(1,(225-lum)/150)));
 }
 return maxInk;
}
export function reliefOffsetWorld(ink,raised,reliefDepthMm,stockWidthMm,modelWidth=4){
 return (raised?1:-1)*Math.max(0,Math.min(1,Number(ink)||0))*mmToWorld(reliefDepthMm,stockWidthMm,modelWidth);
}
