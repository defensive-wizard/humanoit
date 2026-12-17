// Neutralinojs extension for the Windows desktop shell. Neutralinojs starts
// this process with its connection details on stdin. It serves the local
// editor build, starts Companion as a child process and stops both when the
// desktop window closes or the Neutralinojs connection drops.
import {spawn,execFile} from 'node:child_process'
import {once} from 'node:events'
import {createWriteStream,mkdirSync} from 'node:fs'
import {access} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {extensionId,repoRoot,runtimePaths} from './runtime.mjs'

// Only origins Companion already trusts for a local editor build.
export const editorPorts=[5848,5850,5872]
const companionBase='http://127.0.0.1:5868'

const paths=runtimePaths()
mkdirSync(paths.logs,{recursive:true})
const logFile=createWriteStream(join(paths.logs,'host.log'),{flags:'w'})
function log(...parts){
  const line=new Date().toISOString()+' '+parts.join(' ')
  logFile.write(line+'\n')
  console.log(line)
}

const state={phase:'starting',message:'Starting Humanoit…'}
let socket,editorServer,companion,stopping=false

function call(method,data){
  if(socket?.readyState!==WebSocket.OPEN)return
  socket.send(JSON.stringify({id:randomUUID(),method,accessToken:config.nlToken,data}))
}
function publish(next){
  Object.assign(state,next)
  log('['+state.phase+']',state.message,state.url||'')
  call('app.broadcast',{event:'humanoit:status',data:state})
}

async function readConfig(){
  let text=''
  process.stdin.setEncoding('utf8')
  const done=once(process.stdin,'end')
  process.stdin.on('data',chunk=>{text+=chunk})
  await Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error('Neutralinojs did not send connection details.')),10_000))])
  return JSON.parse(text)
}

function connect(){
  const url='ws://127.0.0.1:'+config.nlPort+'?extensionId='+encodeURIComponent(extensionId)+
    '&connectToken='+encodeURIComponent(config.nlConnectToken)
  socket=new WebSocket(url)
  const timer=setTimeout(()=>{if(socket.readyState!==WebSocket.OPEN)shutdown('Could not connect to Neutralinojs.')},15_000)
  socket.addEventListener('open',()=>{clearTimeout(timer);log('Connected to Neutralinojs')})
  socket.addEventListener('message',({data})=>{
    let message
    try{message=JSON.parse(data)}catch{return}
    // The splash asks for the current state when it loads, so a fast
    // start-up never races its event listener.
    if(message.event==='humanoit:hello')call('app.broadcast',{event:'humanoit:status',data:state})
    if(message.event==='windowClose')shutdown('Window closed')
  })
  // Neutralinojs drops the socket when it exits for any reason.
  socket.addEventListener('close',()=>shutdown('Neutralinojs closed'))
  socket.addEventListener('error',()=>{})
}

async function startEditor(){
  try{await access(join(repoRoot,'output','web','editor.html'))}
  catch{throw Error('The editor build is missing. Run npm run desktop from the checkout to build it.')}
  const {serveEditor}=await import('../scripts/start-editor.mjs')
  const {webServer}=await import('../deploy/web.mjs')
  for(const port of editorPorts){
    const server=webServer()
    try{
      const url=await serveEditor(port,{server})
      // serveEditor reuses an identical editor already running on this port.
      if(server.listening)editorServer=server
      else log('Reusing the identical editor already served at',url)
      return url+'editor'
    }catch(error){
      server.close()
      log('Editor port',port,'unavailable:',error.message)
    }
  }
  throw Error('Ports '+editorPorts.join(', ')+' are in use by other applications. Close one and reopen Humanoit.')
}

async function companionRunning(){
  try{
    const response=await fetch(companionBase+'/',{redirect:'error',signal:AbortSignal.timeout(1500)})
    return response.ok&&(await response.text()).includes('Humanoit Companion')
  }catch{return false}
}

async function startCompanion(){
  if(await companionRunning()){
    log('Using the Humanoit Companion that is already running')
    return
  }
  const out=createWriteStream(join(paths.logs,'companion.log'),{flags:'w'})
  await once(out,'open')
  // A pipe on stdin lets the child exit even if this host is killed.
  companion=spawn(process.execPath,[fileURLToPath(new URL('./companion-child.mjs',import.meta.url))],{
    cwd:repoRoot,windowsHide:true,stdio:['pipe',out,out],
    env:{...process.env,HUMANOIT_EDITOR_ORIGIN:''}
  })
  let exited=false
  companion.once('exit',code=>{
    exited=true
    if(!stopping)publish({phase:'warning',message:'Humanoit Companion stopped (exit code '+code+'). See '+join(paths.logs,'companion.log')+'.'})
  })
  for(let i=0;i<80&&!exited;i++){
    if(await companionRunning())return log('Humanoit Companion started, pid',companion.pid)
    await new Promise(resolve=>setTimeout(resolve,250))
  }
  throw Error('Humanoit Companion did not start. See '+join(paths.logs,'companion.log')+'.')
}

// Stop Companion and everything it started, such as Python workers.
function stopCompanion(){
  if(!companion||companion.exitCode!==null)return Promise.resolve()
  return new Promise(resolve=>{
    const timer=setTimeout(resolve,5000)
    companion.once('exit',()=>{clearTimeout(timer);resolve()})
    if(process.platform==='win32')
      execFile('taskkill',['/pid',String(companion.pid),'/T','/F'],{windowsHide:true},()=>companion.kill())
    else companion.kill('SIGTERM')
  })
}

async function shutdown(reason){
  if(stopping)return
  stopping=true
  log('Shutting down:',reason)
  setTimeout(()=>process.exit(0),8000).unref()
  try{
    editorServer?.close()
    editorServer?.closeAllConnections()
    await stopCompanion()
  }finally{
    log('Stopped')
    logFile.end(()=>process.exit(0))
  }
}

process.once('SIGINT',()=>shutdown('SIGINT'))
process.once('SIGTERM',()=>shutdown('SIGTERM'))
process.once('SIGBREAK',()=>shutdown('SIGBREAK'))

const config=await readConfig().catch(error=>{log(error.message);process.exit(1)})
connect()
try{
  publish({phase:'starting',message:'Starting the editor server…'})
  const url=await startEditor()
  publish({phase:'starting',message:'Starting Humanoit Companion…'})
  await startCompanion()
  if(!stopping)publish({phase:'ready',message:'Opening the editor…',url})
}catch(error){
  if(!stopping)publish({phase:'error',message:error.message})
}
