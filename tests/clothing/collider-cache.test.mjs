import assert from 'node:assert/strict'
import {test} from 'node:test'
import {bodyColliders,gripCollider} from '../../src/clothing/cloth-contact.js'
import {Box3,Vector3} from 'three'

// A synthetic two-triangle floor. No character data is needed.
const triangles=new Uint32Array([0,1,2,0,2,3])
const floor=y=>new Float32Array([-1,y,-1, 1,y,-1, 1,y,1, -1,y,1])

test('body colliders are reused across wrapper objects and alternating buffers',()=>{
  const rest=floor(0),posed=floor(.5)
  const a=bodyColliders({triangles},{positions:rest})[0]
  const b=bodyColliders({triangles},{positions:posed})[0]
  // Fitting alternates between the rest and posed buffers, often with a
  // fresh {triangles} wrapper. Neither may force a full rebuild.
  assert.equal(bodyColliders({triangles},{positions:rest})[0],a)
  assert.equal(bodyColliders({triangles},{positions:posed})[0],b)
  assert.notEqual(a,b)
  assert.equal(a.tree.closest(0,1,0,Infinity,null),true)
  assert.ok(Math.abs(a.tree.dy-1)<1e-6)
})

test('a reused collider still follows a buffer edited in place',()=>{
  const positions=floor(0)
  const body={triangles}
  bodyColliders(body,{positions})
  positions.set(floor(.25))
  const {tree}=bodyColliders(body,{positions})[0]
  assert.equal(tree.closest(0,1,0,Infinity,null),true)
  assert.ok(Math.abs(tree.dy-.75)<1e-6)
})

test('a grip reuses the shared full-body tree for the same buffers',()=>{
  const positions=floor(0),body={triangles}
  const shared=bodyColliders(body,{positions})[0].tree
  const box=new Box3(new Vector3(-.2,-.2,-.2),new Vector3(.2,.2,.2))
  assert.equal(gripCollider({triangles},{positions},box),shared)
})
