import test from 'node:test';import assert from 'node:assert/strict';import * as c from './vector-solid-core.mjs';
const rect=(a,b,d,e)=>({points:[{x:a,y:b},{x:d,y:b},{x:d,y:e},{x:a,y:e},{x:a,y:b}]});
test('nested contours yield hole',()=>{const r=c.groupContours([rect(0,0,100,100),rect(20,20,80,80)]);assert.equal(r.regions.length,1);assert.equal(r.regions[0].holes.length,1)});
test('separate contours remain separate solids',()=>assert.equal(c.groupContours([rect(0,0,20,20),rect(40,0,60,20)]).regions.length,2));
test('third nested contour creates solid island',()=>assert.deepEqual(c.groupContours([rect(0,0,100,100),rect(20,20,80,80),rect(40,40,60,60)]).regions.map(x=>x.outerIndex),[0,2]));
test('open line becomes solid ribbon outline',()=>{const p=c.strokeOutline([{x:0,y:0},{x:20,y:0}],4);assert.equal(p.length,4);assert.equal(Math.min(...p.map(x=>x.y)),-2);assert.equal(Math.max(...p.map(x=>x.y)),2)});
test('multi-segment stroke has finite corners',()=>{const p=c.strokeOutline([{x:0,y:0},{x:10,y:0},{x:10,y:10}],2);assert.equal(p.length,6);assert.ok(p.every(x=>Number.isFinite(x.x)&&Number.isFinite(x.y)))});
test('SVG coordinates scale to millimetres',()=>{assert.deepEqual(c.toMillimetres({x:0,y:0},600,400,600,400),{x:-300,y:200})});
test('invalid dimensions are rejected',()=>assert.throws(()=>c.toMillimetres({x:1,y:1},0,400,600,400),/Valid SVG/));
