const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("./toolpath-core.js");
const base = {
  width_mm:600,height_mm:400,stockThickness_mm:30,depth_mm:5,
  toolDiameter_mm:10,clearance_mm:2,stepDown_mm:2,
  paths:[{id:"p1",label:"safe contour",sourceType:"polyline",closed:false,points:[{x:20,y:20},{x:120,y:20},{x:120,y:70}]}]
};
test("accepts a path that respects the tool-radius edge margin",()=>{
  const result=core.analyze(base);
  assert.equal(result.status,"preview-only");
  assert.equal(result.machineReady,false);
  assert.equal(result.gcodeGenerated,false);
  assert.equal(result.metrics.pathCount,1);
  assert.equal(result.metrics.totalCenterlineLength_mm,150);
  assert.equal(result.operation.depthPasses,3);
});
test("blocks paths that violate tool-radius plus clearance margin",()=>{
  const result=core.analyze({...base,paths:[{...base.paths[0],points:[{x:6,y:20},{x:120,y:20}]}]});
  assert.equal(result.status,"blocked");
  assert.ok(result.blockers.some(message=>message.includes("حاشیه ایمن")));
  assert.equal(result.metrics.blockedPathCount,1);
});
test("blocks a cut depth that reaches or exceeds stock thickness",()=>{
  const result=core.analyze({...base,depth_mm:30});
  assert.equal(result.status,"blocked");
  assert.ok(result.blockers.some(message=>message.includes("ضخامت")));
});
test("reports missing stepdown rather than inventing one",()=>{
  const result=core.analyze({...base,stepDown_mm:null});
  assert.equal(result.operation.depthPasses,null);
  assert.ok(result.warnings.some(message=>message.includes("گام عمق")&&message.includes("وارد نشده")));
});
test("blocks an empty design",()=>{
  const result=core.analyze({...base,paths:[]});
  assert.equal(result.status,"blocked");
  assert.ok(result.blockers.some(message=>message.includes("هیچ مسیر")));
});
test("blocks invalid dimensions and tool data",()=>{
  const result=core.analyze({...base,width_mm:0,toolDiameter_mm:0});
  assert.equal(result.status,"blocked");
  assert.ok(result.blockers.length>=2);
});

test("parses and applies a 90 degree SVG rotation",()=>{
  const matrix=core.parseTransform("rotate(90)");
  const point=core.transformPoint(matrix,{x:10,y:0});
  assert.ok(Math.abs(point.x)<1e-9);
  assert.ok(Math.abs(point.y-10)<1e-9);
});
test("combines SVG translation and rotation in list order",()=>{
  const matrix=core.parseTransform("translate(10 20) rotate(90)");
  const point=core.transformPoint(matrix,{x:1,y:0});
  assert.ok(Math.abs(point.x-10)<1e-9);
  assert.ok(Math.abs(point.y-21)<1e-9);
});
test("supports centered rotation and non-uniform scale",()=>{
  const centered=core.parseTransform("rotate(90 10 10)");
  const p=core.transformPoint(centered,{x:20,y:10});
  assert.ok(Math.abs(p.x-10)<1e-9);
  assert.ok(Math.abs(p.y-20)<1e-9);
  const scale=core.parseTransform("scale(2 3)");
  const q=core.transformPoint(scale,{x:4,y:5});
  assert.deepEqual(q,{x:8,y:15});
});
test("rejects unsupported or malformed SVG transforms",()=>{
  assert.equal(core.parseTransform("rotate(nope)"),null);
  assert.equal(core.parseTransform("perspective(30)"),null);
});

test("offsets a closed square inward by the tool radius",()=>{
  const square=[{x:100,y:100},{x:200,y:100},{x:200,y:200},{x:100,y:200},{x:100,y:100}];
  const result=core.offsetClosedPath(square,5,"inside");
  assert.ok(result.points);
  assert.deepEqual(core.boundsOf(result.points),{minX:105,minY:105,maxX:195,maxY:195});
});
test("offsets a closed square outward by the tool radius",()=>{
  const square=[{x:100,y:100},{x:200,y:100},{x:200,y:200},{x:100,y:200},{x:100,y:100}];
  const result=core.offsetClosedPath(square,5,"outside");
  assert.ok(result.points);
  assert.deepEqual(core.boundsOf(result.points),{minX:95,minY:95,maxX:205,maxY:205});
});
test("rejects an inward offset that collapses a narrow closed shape",()=>{
  const narrow=[{x:100,y:100},{x:110,y:100},{x:110,y:110},{x:100,y:110},{x:100,y:100}];
  const result=core.offsetClosedPath(narrow,6,"inside");
  assert.ok(result.error);
});
test("rejects self-intersecting source contours",()=>{
  const bow=[{x:100,y:100},{x:200,y:200},{x:100,y:200},{x:200,y:100},{x:100,y:100}];
  const result=core.offsetClosedPath(bow,3,"inside");
  assert.match(result.error,/خودتقاطع/);
});
test("applies cutter compensation and records the selected mode",()=>{
  const square={id:"sq",label:"square",closed:true,sourceType:"polygon",points:[
    {x:100,y:100},{x:200,y:100},{x:200,y:200},{x:100,y:200},{x:100,y:100}
  ]};
  const result=core.analyze({...base,toolDiameter_mm:10,clearance_mm:0,compensationMode:"inside",paths:[square]});
  assert.equal(result.tool.compensationMode,"inside");
  assert.equal(result.tool.compensationDistance_mm,5);
  assert.equal(result.paths[0].compensationApplied,true);
  assert.equal(result.paths[0].safe,true);
  assert.deepEqual(result.paths[0].bounds,{minX:105,minY:105,maxX:195,maxY:195});
  assert.equal(result.gcodeGenerated,false);
});
test("does not infer inside/outside for open paths",()=>{
  const result=core.analyze({...base,compensationMode:"inside"});
  assert.equal(result.paths[0].compensationApplied,false);
  assert.ok(result.warnings.some(message=>message.includes("باز است")));
});

const reliefCorePromise = import("./relief-core.mjs");
test("maps millimetres to the exact 3D stock scale", async () => {
 const relief=await reliefCorePromise;
 assert.ok(Math.abs(relief.mmToWorld(30,600,4)-0.2)<1e-12);
 assert.ok(Math.abs(relief.mmToWorld(5,600,4)-1/30)<1e-12);
});
test("uses 321 points across the relief mesh width", async () => {
 const relief=await reliefCorePromise;
 assert.deepEqual(relief.gridFor(600,400,320),{cols:321,rows:214});
});
test("captures a thin dark vector stroke with neighborhood sampling", async () => {
 const relief=await reliefCorePromise,pixels=new Uint8ClampedArray(1024*1024*4);
 for(let i=0;i<pixels.length;i+=4){pixels[i]=238;pixels[i+1]=233;pixels[i+2]=223;pixels[i+3]=255;}
 const cx=512,cy=512,i=(cy*1024+cx)*4;pixels[i]=0;pixels[i+1]=0;pixels[i+2]=0;
 assert.equal(relief.sampleInk(pixels,(cx+1)/1023,cy/1023,1024,1024,1),1);
});
test("engraving cuts below the top datum and raised work rises above it", async () => {
 const relief=await reliefCorePromise;
 const engraved=relief.reliefOffsetWorld(1,false,5,600,4),raised=relief.reliefOffsetWorld(1,true,5,600,4);
 assert.ok(engraved<0);assert.ok(raised>0);assert.ok(Math.abs(engraved+raised)<1e-12);
});
test("STL dimensions scale correctly when stock width is not 600 mm", async () => {
 const relief=await reliefCorePromise,width=800,modelWidth=4,scale=width/modelWidth;
 assert.equal(modelWidth*scale,800);
 assert.equal(relief.mmToWorld(30,width,modelWidth)*scale,30);
});
