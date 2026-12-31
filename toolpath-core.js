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
    const expression=/([A-Za-z]+)\s*\(([^)]*)\)/g;
    const numberPattern=/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
    let matrix=IDENTITY_MATRIX.slice(),offset=0,matched=false,match;
    while((match=expression.exec(source))){
      const gap=source.slice(offset,match.index);
      if(gap.replace(/[\s,]+/g,""))return null;
      const raw=match[2],values=(raw.match(numberPattern)||[]).map(Number);
      if(raw.replace(numberPattern,"").replace(/[\s,]+/g,"")||values.some(v=>!finite(v)))return null;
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
    if(!matched||source.slice(offset).replace(/[\s,]+/g,""))return null;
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
  const cross=(a,b)=>a.x*b.y-a.y*b.x;
  const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
  const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y});
  const mul=(a,k)=>({x:a.x*k,y:a.y*k});
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function signedArea(points){
    let area=0;
    for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a.x*b.y-b.x*a.y;}
    return area/2;
  }
  function orient(a,b,c){return cross(sub(b,a),sub(c,a));}
  function onSegment(a,b,p){
    return Math.abs(orient(a,b,p))<EPS&&p.x>=Math.min(a.x,b.x)-EPS&&p.x<=Math.max(a.x,b.x)+EPS&&p.y>=Math.min(a.y,b.y)-EPS&&p.y<=Math.max(a.y,b.y)+EPS;
  }
  function segmentsIntersect(a,b,c,d){
    const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
    if(((o1>EPS&&o2< -EPS)||(o1< -EPS&&o2>EPS))&&((o3>EPS&&o4< -EPS)||(o3< -EPS&&o4>EPS)))return true;
    return onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b);
  }
  function hasSelfIntersection(points,closed=true){
    const count=closed?points.length:points.length-1;
    for(let i=0;i<count;i++){
      const a=points[i],b=points[(i+1)%points.length];
      if(dist(a,b)<EPS)continue;
      for(let j=i+1;j<count;j++){
        if(j===i+1||(closed&&i===0&&j===count-1))continue;
        const c=points[j],d=points[(j+1)%points.length];
        if(dist(c,d)<EPS)continue;
        if(segmentsIntersect(a,b,c,d))return true;
      }
    }
    return false;
  }
  function offsetClosedPath(inputPoints,offsetDistance,mode){
    if(!Array.isArray(inputPoints)||inputPoints.length<4)return {error:"برای جبران شعاع ابزار حداقل سه رأس بسته لازم است."};
    if(!positive(offsetDistance))return {error:"فاصله جبران شعاع ابزار معتبر نیست."};
    const points=inputPoints.map(p=>({x:Number(p.x),y:Number(p.y)}));
    if(points.some(p=>!finite(p.x)||!finite(p.y)))return {error:"مختصات مسیر بسته معتبر نیست."};
    if(dist(points[0],points[points.length-1])<EPS)points.pop();
    const compact=[];
    for(const p of points)if(!compact.length||dist(compact[compact.length-1],p)>EPS)compact.push(p);
    if(compact.length>2&&dist(compact[0],compact[compact.length-1])<EPS)compact.pop();
    if(compact.length<3)return {error:"مسیر بسته رأس کافی ندارد."};
    if(hasSelfIntersection(compact,true))return {error:"مسیر اولیه خودتقاطع دارد؛ جبران ابزار قابل اعتماد نیست."};
    const area=signedArea(compact);
    if(Math.abs(area)<EPS)return {error:"مساحت مسیر تقریباً صفر است و جهت داخل/خارج قابل تشخیص نیست."};
    if(mode!=="inside"&&mode!=="outside")return {error:"حالت جبران ابزار ناشناخته است."};
    const side=Math.sign(area)*(mode==="inside"?1:-1),output=[],miterLimit=8;
    for(let i=0;i<compact.length;i++){
      const prev=compact[(i+compact.length-1)%compact.length],current=compact[i],next=compact[(i+1)%compact.length];
      const e1=sub(current,prev),e2=sub(next,current),l1=Math.hypot(e1.x,e1.y),l2=Math.hypot(e2.x,e2.y);
      if(l1<EPS||l2<EPS)return {error:"یک ضلع مسیر طول صفر دارد."};
      const d1=mul(e1,1/l1),d2=mul(e2,1/l2);
      const n1=mul({x:-d1.y,y:d1.x},side),n2=mul({x:-d2.y,y:d2.x},side);
      const q1=add(current,mul(n1,offsetDistance)),q2=add(current,mul(n2,offsetDistance));
      const denominator=cross(d1,d2);
      let corner;
      if(Math.abs(denominator)<EPS){
        const combined=add(n1,n2),length=Math.hypot(combined.x,combined.y);
        if(length<EPS)return {error:"گوشه موازی یا برگشتی برای جبران ابزار معتبر نیست."};
        corner=add(current,mul(combined,offsetDistance/length));
      }else{
        const t=cross(sub(q2,q1),d2)/denominator;
        corner=add(q1,mul(d1,t));
      }
      if(!finite(corner.x)||!finite(corner.y))return {error:"محاسبه هندسی جبران ابزار نامعتبر شد."};
      if(dist(corner,current)>offsetDistance*8)output.push(q1,q2);
      else output.push(corner);
    }
    const resultArea=signedArea(output);
    if(Math.abs(resultArea)<EPS||Math.sign(resultArea)!==Math.sign(area))return {error:"قطر ابزار برای این گوشه یا فضای داخلی بیش از حد بزرگ است؛ مسیر جبران‌شده فرو می‌ریزد."};
    if(output.length===compact.length){
      for(let i=0;i<compact.length;i++){
        const sourceEdge=sub(compact[(i+1)%compact.length],compact[i]);
        const offsetEdge=sub(output[(i+1)%output.length],output[i]);
        if(sourceEdge.x*offsetEdge.x+sourceEdge.y*offsetEdge.y<=EPS){
          return {error:"عرض مؤثر مسیر از قطر ابزار کمتر است؛ offset به شکل کاذب برگشته و باید رد شود."};
        }
      }
    }
    if(hasSelfIntersection(output,true))return {error:"مسیر جبران‌شده خودتقاطع دارد؛ احتمال تنگی یا هم‌پوشانی گوشه‌ها وجود دارد."};
    output.push({...output[0]});
    return {points:output,areaBefore:area,areaAfter:resultArea,offset_mm:offsetDistance,mode};
  }
  function analyze(input){
    input=input||{};
    const blockers=[],warnings=Array.isArray(input.sourceWarnings)?input.sourceWarnings.slice(0,100):[];
    const width=Number(input.width_mm),height=Number(input.height_mm),thickness=Number(input.stockThickness_mm);
    const depth=Number(input.depth_mm),toolDiameter=Number(input.toolDiameter_mm);
    const clearance=input.clearance_mm===undefined?0:Number(input.clearance_mm);
    const stepDown=input.stepDown_mm===undefined||input.stepDown_mm===null||input.stepDown_mm===""?null:Number(input.stepDown_mm);
    const compensationMode=["centerline","inside","outside"].includes(input.compensationMode)?input.compensationMode:"centerline";
    if(input.compensationMode!==undefined&&!["centerline","inside","outside"].includes(input.compensationMode))warnings.push("حالت جبران ابزار ناشناخته بود؛ مسیر روی خط طرح نگه داشته شد.");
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
      let points=Array.isArray(raw?.points)?raw.points.map(p=>({x:Number(p?.x),y:Number(p?.y)})):[];
      if(points.length<2||points.some(p=>!finite(p.x)||!finite(p.y))){
        blockers.push("یکی از مسیرهای استخراج‌شده دارای مختصات نامعتبر است.");
        continue;
      }
      const closed=Boolean(raw.closed),label=raw.label||("مسیر "+(i+1));
      let compensationApplied=compensationMode==="centerline",compensationError=null;
      if(compensationMode!=="centerline"){
        if(!closed)warnings.push(label+" باز است؛ جبران داخل/خارج فقط برای مسیر بسته انجام می‌شود.");
        else{
          const offset=offsetClosedPath(points,toolDiameter/2,compensationMode);
          if(offset.error){compensationError=offset.error;blockers.push(label+": "+offset.error);}
          else{points=offset.points;compensationApplied=true;}
        }
      }
      const bounds=boundsOf(points),length=lengthOf(points);
      const withinStock=width>0&&height>0&&points.every(p=>
        p.x>=margin-EPS&&p.y>=margin-EPS&&p.x<=width-margin+EPS&&p.y<=height-margin+EPS
      );
      if(!withinStock)blockers.push(label+" به حاشیه ایمن اطراف قطعه نزدیک یا از آن خارج می‌شود.");
      paths.push({
        id:String(raw.id||("path-"+(i+1))),label:String(label).slice(0,120),
        sourceType:String(raw.sourceType||"unknown"),closed,points,bounds,
        length_mm:Number(length.toFixed(3)),compensationApplied,compensationError,
        withinStock,safe:withinStock&&!compensationError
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
      tool:{diameter_mm:toolDiameter,clearance_mm:clearance,requiredEdgeMargin_mm:margin,compensationMode,compensationDistance_mm:compensationMode==="centerline"||!positive(toolDiameter)?0:toolDiameter/2},
      metrics:{
        pathCount:paths.length,pointCount:totalPoints,
        totalCenterlineLength_mm:Number(totalLength.toFixed(3)),
        safePathCount:paths.filter(p=>p.safe).length,
        blockedPathCount:paths.filter(p=>!p.safe).length
      },
      blockers,warnings:[...new Set(warnings)],paths,
      limitations:[
        "جبران شعاع ابزار فقط offset چندضلعی دوبعدی با اتصال گوشه‌ای محدودشده است؛ رفع خودکار همه حلقه‌ها و offset صنعتی منحنی‌ها انجام نمی‌شود.",
        "برخورد با گیره، فیکسچر، اسپیندل، طول ابزار و محدوده محورها بررسی نشده است.",
        "هیچ G-code، پست‌پروسسور یا فرمان ماشین در این فایل وجود ندارد."
      ]
    };
  }
  return Object.freeze({analyze,boundsOf,lengthOf,parseTransform,multiplyMatrix,transformPoint,signedArea,hasSelfIntersection,offsetClosedPath});
});
