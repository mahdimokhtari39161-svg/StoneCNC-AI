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
