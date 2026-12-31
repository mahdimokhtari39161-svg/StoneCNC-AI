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
  assert.ok(result.warnings.some(message=>message.includes("گام عمق")));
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
