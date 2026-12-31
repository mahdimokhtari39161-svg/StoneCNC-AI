(() => {
  "use strict";
  const core=window.StoneCncToolpathCore,$=id=>document.getElementById(id);
  const rootSvg=$("drawing"),design=$("design"),preview=$("toolpathPreview");
  const summary=$("toolpathSummary"),details=$("toolpathDetails");
  const buildButton=$("buildToolpathPreview"),exportButton=$("exportToolpathPlan");
  if(!core||!rootSvg||!design||!preview||!buildButton)return;
  let lastPlan=null;
  const svgEl=(tag,attrs={})=>{
    const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
    return node;
  };
  const markStale=()=>{
    if(!lastPlan)return;
    lastPlan=null;exportButton.disabled=true;
    summary.dataset.state="idle";
    summary.textContent="وضعیت: طرح یا ابعاد تغییر کرده‌اند؛ پیش‌نمایش قبلی پاک شد. مسیر را دوباره بسازید.";
    details.replaceChildren();resetPreview();
  };
  function resetPreview(){
    const w=Number($("width").value)||600,h=Number($("height").value)||400;
    preview.setAttribute("viewBox","0 0 "+w+" "+h);preview.replaceChildren();
    preview.append(svgEl("rect",{x:1,y:1,width:Math.max(1,w-2),height:Math.max(1,h-2),fill:"#e6e0d4",stroke:"#8b867d","stroke-width":2}));
    const label=svgEl("text",{x:w/2,y:h/2,fill:"#57534c","text-anchor":"middle","font-size":Math.max(10,Math.min(18,w/35))});
    label.textContent="برای استخراج مسیر ابزار، ابتدا طرح برداری بسازید.";preview.append(label);
  }
  function numberList(value){
    return (String(value||"").match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g)||[]).map(Number);
  }
  function pointsFor(node,warnings){
    const tag=node.tagName.toLowerCase(),attr=name=>Number(node.getAttribute(name)||0);
    if(tag==="g")return null;
    if(tag==="path"){
      const d=node.getAttribute("d")||"",moves=d.match(/[Mm]/g)||[];
      if(moves.length>1){warnings.push("یک مسیر مرکب با چند نقطه شروع فعلاً از استخراج کنار گذاشته شد.");return null;}
      try{
        const total=node.getTotalLength();
        if(!Number.isFinite(total)||total<0.01)return null;
        const count=Math.max(12,Math.min(900,Math.ceil(total/4))),points=[];
        for(let i=0;i<=count;i++){const p=node.getPointAtLength(total*i/count);points.push({x:p.x,y:p.y});}
        return {points,closed:/[zZ]\s*$/.test(d),sourceType:"path"};
      }catch(_){warnings.push("یک مسیر SVG در مرورگر قابل نمونه‌برداری نبود.");return null;}
    }
    if(tag==="circle"||tag==="ellipse"){
      const cx=attr("cx"),cy=attr("cy"),rx=tag==="circle"?attr("r"):attr("rx"),ry=tag==="circle"?attr("r"):attr("ry");
      if(!(rx>0&&ry>0))return null;
      const points=[];
      for(let i=0;i<=64;i++){const a=Math.PI*2*i/64;points.push({x:cx+Math.cos(a)*rx,y:cy+Math.sin(a)*ry});}
      return {points,closed:true,sourceType:tag};
    }
    if(tag==="rect"){
      const x=attr("x"),y=attr("y"),width=attr("width"),height=attr("height");
      if(!(width>0&&height>0))return null;
      if(attr("rx")>0||attr("ry")>0){warnings.push("مستطیل گوشه‌گرد برای پیش‌نمایش مسیر کنار گذاشته شد.");return null;}
      return {points:[{x,y},{x:x+width,y},{x:x+width,y:y+height},{x,y:y+height},{x,y}],closed:true,sourceType:"rect"};
    }
    if(tag==="line")return {points:[{x:attr("x1"),y:attr("y1")},{x:attr("x2"),y:attr("y2")}],closed:false,sourceType:"line"};
    if(tag==="polygon"||tag==="polyline"){
      const values=numberList(node.getAttribute("points"));
      if(values.length<4||values.length%2!==0)return null;
      const points=[];
      for(let i=0;i<values.length;i+=2)points.push({x:values[i],y:values[i+1]});
      const closed=tag==="polygon";
      if(closed&&(points[0].x!==points.at(-1).x||points[0].y!==points.at(-1).y))points.push({...points[0]});
      return {points,closed,sourceType:tag};
    }
    if(tag==="text"||tag==="image")warnings.push("متن یا تصویر مرجع مسیر برش نیست و از پیش‌نمایش کنار گذاشته شد.");
    return null;
  }
  function extractPaths(widthMm,heightMm){
    const warnings=[],paths=[],box=rootSvg.viewBox?.baseVal;
    const sourceW=box&&box.width>0?box.width:(Number($("width").value)||600);
    const sourceH=box&&box.height>0?box.height:(Number($("height").value)||400);
    const sx=widthMm/sourceW,sy=heightMm/sourceH;
    let skippedTransforms=0,pointTotal=0,halted=false;
    function visit(node,parentMatrix){
      if(!node||halted)return;
      const tag=node.tagName?.toLowerCase();if(!tag)return;
      const localMatrix=core.parseTransform(node.getAttribute("transform")||"");
      if(!localMatrix){skippedTransforms++;warnings.push("یک عنصر با تبدیل SVG پشتیبانی‌نشده از استخراج کنار گذاشته شد.");return;}
      const matrix=core.multiplyMatrix(parentMatrix,localMatrix);
      if(tag==="g"){for(const child of Array.from(node.children))visit(child,matrix);return;}
      const geometry=pointsFor(node,warnings);if(!geometry)return;
      const points=geometry.points.map(p=>{
        const transformed=core.transformPoint(matrix,p);
        return {x:transformed.x*sx,y:transformed.y*sy};
      });
      if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))){warnings.push("یک عنصر دارای مختصات نامعتبر حذف شد.");return;}
      pointTotal+=points.length;
      if(pointTotal>12000){warnings.push("برای جلوگیری از بار زیاد مرورگر، استخراج پس از ۱۲۰۰۰ نقطه متوقف شد.");halted=true;return;}
      paths.push({id:"path-"+(paths.length+1),label:"عنصر "+(paths.length+1)+" · "+geometry.sourceType,sourceType:geometry.sourceType,closed:geometry.closed,points});
    }
    for(const child of Array.from(design.children))visit(child,[1,0,0,1,0,0]);
    if(skippedTransforms)warnings.push(skippedTransforms+" عنصر دارای تبدیل SVG نامعتبر یا پشتیبانی‌نشده حذف شد.");
    return {paths,warnings,sourceW,sourceH};
  }
  function addPathPreview(path,toolDiameter){
    const pointString=path.points.map(p=>p.x.toFixed(3)+","+p.y.toFixed(3)).join(" "),color=path.compensationError?"#d64e42":path.safe?"#1aa78f":"#d64e42";
    preview.append(
      svgEl("polyline",{points:pointString,fill:"none",stroke:color,"stroke-width":toolDiameter,"stroke-linecap":"round","stroke-linejoin":"round",opacity:0.23}),
      svgEl("polyline",{points:pointString,fill:"none",stroke:color,"stroke-width":Math.max(0.65,toolDiameter*0.09),"stroke-linecap":"round","stroke-linejoin":"round"})
    );
    const first=path.points[0],last=path.points[path.points.length-1],radius=Math.max(1,toolDiameter/2);
    preview.append(svgEl("circle",{cx:first.x,cy:first.y,r:radius,fill:"#69c7b7",stroke:"#17202a","stroke-width":0.6}),
      svgEl("circle",{cx:last.x,cy:last.y,r:radius,fill:"#d9ad69",stroke:"#17202a","stroke-width":0.6}));
  }
  function renderPlan(plan){
    const width=plan.dimensions_mm.width,height=plan.dimensions_mm.height,tool=plan.tool.diameter_mm||1;
    preview.setAttribute("viewBox","0 0 "+width+" "+height);preview.replaceChildren();
    preview.append(svgEl("rect",{x:0,y:0,width,height,fill:"#e6e0d4",stroke:"#5b625f","stroke-width":Math.max(0.7,Math.min(width,height)/500)}));
    const grid=svgEl("g",{stroke:"#ffffff","stroke-width":0.45,opacity:0.55}),spacing=Math.max(10,Math.round(Math.min(width,height)/10/10)*10);
    for(let x=spacing;x<width;x+=spacing)grid.append(svgEl("line",{x1:x,y1:0,x2:x,y2:height}));
    for(let y=spacing;y<height;y+=spacing)grid.append(svgEl("line",{x1:0,y1:y,x2:width,y2:y}));
    preview.append(grid);for(const path of plan.paths)addPathPreview(path,tool);
  }
  function renderDetails(plan){
    details.replaceChildren();
    const entries=[
      ...plan.blockers.map(t=>({text:"مانع: "+t,state:"bad"})),
      ...plan.warnings.map(t=>({text:"هشدار: "+t,state:"warn"})),
      ...plan.limitations.map(t=>({text:"محدودیت: "+t,state:"warn"}))
    ];
    for(const item of entries){const li=document.createElement("li");li.textContent=item.text;li.dataset.state=item.state;details.append(li);}
  }
  function build(){
    const width=Number($("width").value),height=Number($("height").value),thickness=Number($("thickness").value);
    const depth=Number($("depth").value),tool=Number($("tool").value);
    if(!(width>0&&height>0&&thickness>0)){summary.dataset.state="blocked";summary.textContent="ابتدا ابعاد معتبر قطعه را وارد کنید.";return;}
    const extracted=extractPaths(width,height);
    const plan=core.analyze({
      width_mm:width,height_mm:height,stockThickness_mm:thickness,depth_mm:depth,toolDiameter_mm:tool,
      clearance_mm:Number($("pathClearance").value||0),
      stepDown_mm:$("pathStepDown").value===""?null:Number($("pathStepDown").value),
      compensationMode:$("pathCompensation").value,
      paths:extracted.paths,sourceWarnings:extracted.warnings
    });
    plan.sourceViewBox={width:extracted.sourceW,height:extracted.sourceH};plan.previewOnly=true;lastPlan=plan;
    renderPlan(plan);renderDetails(plan);exportButton.disabled=false;
    summary.dataset.state=plan.status==="blocked"?"blocked":"ok";
    const m=plan.metrics;
    summary.textContent=(plan.status==="blocked"?"پیش‌نمایش تولید شد، اما بررسی هندسی رد شده است.":"پیش‌نمایش مسیر استخراج شد؛ این نتیجه فقط برای بررسی هندسی است.")+
      "\nتعداد مسیر: "+m.pathCount+"  |  طول مرکز مسیر: "+m.totalCenterlineLength_mm+" mm"+
      "\nمسیرهای داخل حاشیه: "+m.safePathCount+"  |  مسیرهای دارای تداخل با حاشیه قطعه: "+m.blockedPathCount+
      (plan.operation.depthPasses!==null?"  |  تعداد پاس عمق نظری: "+plan.operation.depthPasses:"")+
      "\nجبران ابزار: "+({centerline:"روی خط طرح",inside:"داخل مسیر بسته",outside:"خارج مسیر بسته"}[plan.tool.compensationMode]||"نامشخص")+
      "\nوضعیت ماشین: هیچ G-code تولید نشده است.";
    $("camStatus").textContent=plan.status==="blocked"?"وضعیت: پیش‌نمایش مسیر دارای مانع هندسی است":"وضعیت: فقط پیش‌نمایش هندسی مسیر ابزار";
  }
  function clear(){
    lastPlan=null;exportButton.disabled=true;details.replaceChildren();
    summary.dataset.state="idle";summary.textContent="وضعیت: پیش‌نمایش مسیر پاک شد.";resetPreview();
  }
  function downloadPlan(){
    if(!lastPlan)return;
    const blob=new Blob([JSON.stringify(lastPlan,null,2)],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="stonecnc-toolpath-preview.json";document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  buildButton.addEventListener("click",build);
  $("clearToolpathPreview").addEventListener("click",clear);
  exportButton.addEventListener("click",downloadPlan);
  ["width","height","thickness","depth","tool","pathClearance","pathStepDown","pathCompensation"].forEach(id=>$(id).addEventListener("input",markStale));
  const observer=new MutationObserver(markStale);observer.observe(design,{childList:true,subtree:true,attributes:true,characterData:true});
  resetPreview();
  window.StoneCncToolpath=Object.freeze({getLastPlan:()=>lastPlan,buildPreview:build,clearPreview:clear});
})();
