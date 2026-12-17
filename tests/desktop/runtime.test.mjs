import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {ensureRuntime,extensionId,neutralino,runtimePaths,stageApp} from '../../desktop/runtime.mjs'

test('the Neutralinojs runtime is pinned to verified release files',()=>{
  for(const spec of [neutralino.archive,neutralino.binary,neutralino.client]){
    assert.match(spec.sha256,/^[0-9a-f]{64}$/)
    assert.ok(Number.isInteger(spec.bytes)&&spec.bytes>0)
  }
  assert.ok(neutralino.archive.url.startsWith('https://github.com/neutralinojs/neutralinojs/releases/download/v'+neutralino.version+'/'))
  assert.ok(neutralino.client.url.startsWith('https://github.com/neutralinojs/neutralino.js/releases/download/v'+neutralino.version+'/'))
})

test('runtime files stay in private storage outside the checkout',()=>{
  const paths=runtimePaths(join('C:','Users','someone','AppData','Local','Humanoit','Desktop'))
  for(const path of Object.values(paths))assert.ok(!path.startsWith(process.cwd()))
})

test('a download that fails verification is rejected and not installed',async t=>{
  const home=await mkdtemp(join(tmpdir(),'humanoit-desktop-'))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const paths=runtimePaths(home)
  const request=async()=>new Response(new Uint8Array([1,2,3]))
  await assert.rejects(ensureRuntime({paths,request,log(){}}),/failed verification/)
  await assert.rejects(readFile(paths.binary),{code:'ENOENT'})
})

test('the staged app runs the checkout host with this Node.js',async t=>{
  const home=await mkdtemp(join(tmpdir(),'humanoit-desktop-'))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const paths=runtimePaths(home)
  // A synthetic stand-in: staging copies the client but never inspects it.
  await mkdir(paths.runtime,{recursive:true})
  await writeFile(paths.client,'// synthetic client')
  const app=await stageApp({paths,node:'C:/node/node.exe',root:process.cwd()})
  const config=JSON.parse(await readFile(join(app,'neutralino.config.json'),'utf8'))
  assert.deepEqual(config.extensions,[{id:extensionId,command:'"C:/node/node.exe" "'+join(process.cwd(),'desktop','host.mjs')+'"'}])
  assert.equal(config.modes.window.exitProcessOnClose,true)
  assert.deepEqual(config.nativeAllowList,['app.exit','app.broadcast','extensions.dispatch'])
  assert.equal(await readFile(join(app,'resources','js','neutralino.js'),'utf8'),'// synthetic client')
})

test('the desktop window asks WebView2 for the discrete GPU unless told not to',async()=>{
  const {webviewEnv}=await import('../../desktop/launch.mjs')
  assert.equal(webviewEnv({}).WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS,'--force_high_performance_gpu')
  assert.equal(webviewEnv({WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--foo'}).WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS,'--foo --force_high_performance_gpu')
  assert.equal(webviewEnv({},false).WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS,undefined)
})
