(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports) module.exports=api;
  if(root) root.StoneCncToolpathCore=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const EPS=1e-7;
  const finite=v=>typeof v==="number"&&Number.isFinite(v);
  const positive=v=>finite(v)&&v>0;
  const IDENTITY_MATRIX=[1,0,0,1,0,0];
  function multiplyMatrix(a,b){
    return [
      a[0]*b[0]+a[2]*b[1],
      a[1]*b[0]+a[3]*b[1],
      a[0]*b[2]+a[2]*b[3],
      a[1]*b[2]+a[3]*b[3],
      a[0]*b[4]+a[2]*b[5]+a[4],
      a[1]*b[4]+a[3]*b[5]+a[5]
    ];
  }
  function transformPoint(matrix,point){
    return {
      x:matrix[0]*point.x+matrix[2]*point.y+matrix[4],
      y:matrix[1]*point.x+matrix[3]*point.y+matrix[5]
    };
  }
  function parseTransform(value){
    const source=String(value||"").trim();
    if(!source)return IDENTITY_MATRIX.slice();
    const expression=/([A-Za-z]+)\\s*\\(([^)]*)\\)/g;
    const numberPattern=/[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?/g;
    let matrix=IDENTITY_MATRIX.slice(),offset=0,matched=false,match;
    while((match=expression.exec(source))){
      const gap=source.slice(offset,match.index);
      if(gap.replace(/[\\s,]+/g,""))return null;
      const raw=match[2],values=(raw.match(numberPattern)||[]).map(Number);
      if(raw.replace(numberPattern,"").replace(/[\\s,]+/g,"")||values.some(v=>!finite(v)))return null;
      const name=match[1],v=values;
      let next=null;
      if(name==="matrix"&&v.length===6)next=v.slice();
      else if(name==="translate"&&(v.length===1||v.length===2))next=[1,0,0,1,v[0],v.length===2?v[1]:0];
      else if(name==="scale"&&(v.length===1||v.length===2))next=[v[0],0,0,v.length===2?v[1]:v[0],0,0];
      else if(name==="rotate"&&(v.length===1||v.length===3)){
        const angle=v[0]*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
        const rotation=[c,s,-s,c,0,0];
        if(v.length===1)next=rotation;
        else{
          const toCenter=[1,0,0,1,v[1],v[2]],fromCenter=[1,0,0,1,-v[1],-v[2]];
          next=multiplyMatrix(multiplyMatrix(toCenter,rotation),fromCenter);
        }
      }else if(name==="skewX"&&v.length===1)next=[1,0,Math.tan(v[0]*Math.PI/180),1,0,0];
      else if(name==="skewY"&&v.length===1)next=[1,Math.tan(v[0]*Math.PI/180),0,1,0,0];
      if(!next||next.some(v=>!finite(v)))return null;
      matrix=multiplyMatrix(matrix,next);
      offset=expression.lastIndex;matched=true;
    }
    if(!matched||source.slice(offset).replace(/[\\s,]+/g,""))return null;
    return matrix;
  }
  function boundsOf(points){
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    return {minX:Math.min(...xs),minY:Math.min(...ys),maxX:Math.max(...xs),maxY:Math.max(...ys)};
  }
  function lengthOf(points){
    let length=0;
    for(let i=1;i<points.length;i++) length+=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y);
    return length;
  }
  function analyze(input){
    input=input||{};
    const blockers=[],warnings=Array.isArray(input.sourceWarnings)?input.sourceWarnings.slice(0,100):[];
    const width=Number(input.width_mm),height=Number(input.height_mm),thickness=Number(input.stockThickness_mm);
    const depth=Number(input.depth_mm),toolDiameter=Number(input.toolDiameter_mm);
    const clearance=input.clearance_mm===undefined?0:Number(input.clearance_mm);
    const stepDown=input.stepDown_mm===undefined||input.stepDown_mm===null||input.stepDown_mm===""?null:Number(input.stepDown_mm);
    if(!positive(width)||!positive(height)) blockers.push("ابعاد عرض و ارتفاع قطعه باید بزرگ‌تر از صفر باشند.");
    if(!positive(thickness)) blockers.push("ضخامت واقعی قطعه معتبر نیست.");
    if(!finite(depth)||depth<0) blockers.push("عمق عملیات نامعتبر است.");
    else if(depth>=thickness) blockers.push("عمق باید از ضخامت قطعه کمتر باشد تا از عبور ناخواسته ابزار جلوگیری شود.");
    else if(depth===0) warnings.push("عمق عملیات صفر است؛ این فقط پیش‌نمایش هندسه دوبعدی خواهد بود.");
    if(!positive(toolDiameter)) blockers.push("قطر ابزار باید از روی ابزار واقعی وارد شود.");
    if(!finite(clearance)||clearance<0) blockers.push("فاصله اضافه از لبه نمی‌تواند منفی باشد.");
    if(toolDiameter>0&&width>0&&height>0&&toolDiameter+2*Math.max(0,clearance)>=Math.min(width,height)){
      blockers.push("قطر ابزار و حاشیه انتخاب‌شده برای ابعاد قطعه بیش از حد بزرگ است.");
    }
    if(stepDown!==null&&!positive(stepDown)) warnings.push("گام عمق نامعتبر است؛ تعداد پاس‌ها محاسبه نشد.");
    if(stepDown===null) warnings.push("گام عمق وارد نشده است؛ تعداد پاس‌های عمقی محاسبه نشده‌اند.");

    const source=Array.isArray(input.paths)?input.paths:[];
    const paths=[];
    let totalLength=0,totalPoints=0;
    const margin=(positive(toolDiameter)?toolDiameter/2:0)+(finite(clearance)&&clearance>=0?clearance:0);
    for(let i=0;i<source.length;i++){
      const raw=source[i];
      const points=Array.isArray(raw?.points)?raw.points.map(p=>({x:Number(p?.x),y:Number(p?.y)})):[];
      if(points.length<2||points.some(p=>!finite(p.x)||!finite(p.y))){
        blockers.push("یکی از مسیرهای استخراج‌شده دارای مختصات نامعتبر است.");
        continue;
      }
      const bounds=boundsOf(points),length=lengthOf(points);
      const withinStock=width>0&&height>0&&points.every(p=>
        p.x>=margin-EPS&&p.y>=margin-EPS&&p.x<=width-margin+EPS&&p.y<=height-margin+EPS
      );
      if(!withinStock) blockers.push("مسیر "+(raw.label||("شماره "+(i+1)))+" به حاشیه ایمن اطراف قطعه نزدیک یا از آن خارج می‌شود.");
      paths.push({
        id:String(raw.id||("path-"+(i+1))),
        label:String(raw.label||("مسیر "+(i+1))).slice(0,120),
        sourceType:String(raw.sourceType||"unknown"),
        closed:Boolean(raw.closed),
        points,bounds,length_mm:Number(length.toFixed(3)),
        withinStock,safe:withinStock
      });
      totalLength+=length;totalPoints+=points.length;
    }
    if(!paths.length) blockers.push("هیچ مسیر برداری قابل استفاده‌ای در میز طراحی پیدا نشد.");
    const depthPasses=stepDown&&stepDown>0&&depth>0?Math.ceil(depth/stepDown):null;
    if(depthPasses!==null&&depthPasses>1000) blockers.push("تعداد پاس‌های عمقی بیش از حد زیاد است؛ گام عمق را بازبینی کنید.");
    return {
      schema:"stonecnc.toolpath-preview.v1",application:"StoneCNC AI",
      mode:"2D centerline path preview",generatedAt:new Date().toISOString(),units:"mm",
      machineReady:false,gcodeGenerated:false,postProcessorEnabled:false,
      status:blockers.length?"blocked":"preview-only",
      dimensions_mm:{width,height,stockThickness:thickness},
      operation:{depth_mm:depth,stepDown_mm:stepDown,depthPasses},
      tool:{diameter_mm:toolDiameter,clearance_mm:clearance,requiredEdgeMargin_mm:margin},
      metrics:{
        pathCount:paths.length,pointCount:totalPoints,
        totalCenterlineLength_mm:Number(totalLength.toFixed(3)),
        safePathCount:paths.filter(p=>p.safe).length,
        blockedPathCount:paths.filter(p=>!p.safe).length
      },
      blockers,warnings:[...new Set(warnings)],paths,
      limitations:[
        "مسیرها روی خط مرکز هندسه رسم شده‌اند و جبران شعاع ابزار اعمال نشده است.",
        "برخورد با گیره، فیکسچر، اسپیندل، طول ابزار و محدوده محورها بررسی نشده است.",
        "هیچ G-code، پست‌پروسسور یا فرمان ماشین در این فایل وجود ندارد."
      ]
    };
  }
  return Object.freeze({analyze,boundsOf,lengthOf,parseTransform,multiplyMatrix,transformPoint});
});
