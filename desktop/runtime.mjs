// Pinned Neutralinojs runtime for the Windows desktop shell. The binary and
// client library are downloaded from the publisher's GitHub releases, checked
// against the byte counts and SHA-256 digests below, and kept in private
// storage outside the checkout, the web build and the Companion installer.
import {createHash} from 'node:crypto'
import {copyFile,mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {unzipSync} from 'fflate'

export const neutralino={
  publisher:'Neutralinojs',
  license:'MIT',
  version:'6.11.0',
  archive:{
    url:'https://github.com/neutralinojs/neutralinojs/releases/download/v6.11.0/neutralinojs-v6.11.0.zip',
    bytes:8030897,
    sha256:'6f79cd5ade98a2c8bf0aefcf6f598d33ef8b7a3687fcabbe862f07ccec34c39e'
  },
  binary:{
    entry:'neutralino-win_x64.exe',
    bytes:2455040,
    sha256:'878d5a7c5057adfbdfdb5ae6ae410e06a3246cb5c5dec34b9990c058b1330fa6'
  },
  client:{
    url:'https://github.com/neutralinojs/neutralino.js/releases/download/v6.11.0/neutralino.js',
    bytes:17712,
    sha256:'d19626916ebe38515f789f26e05ebfec292b616cfa6e1e3b16397d2dfc4f3906'
  }
}

export const appId='dev.humanoit.desktop'
export const extensionId='dev.humanoit.host'
const here=fileURLToPath(new URL('./',import.meta.url))
export const repoRoot=fileURLToPath(new URL('../',import.meta.url))

export function desktopHome(env=process.env){
  const base=env.LOCALAPPDATA||join(homedir(),'AppData','Local')
  return join(base,'Humanoit','Desktop')
}

export function runtimePaths(home=desktopHome()){
  const runtime=join(home,'neutralino-v'+neutralino.version)
  return {
    home,
    runtime,
    // WebView2 keys its profile on the executable name. A distinct name keeps
    // Humanoit's storage and remembered connection apart from other apps.
    binary:join(runtime,'humanoit-desktop.exe'),
    client:join(runtime,'neutralino.js'),
    app:join(home,'app'),
    logs:join(home,'logs')
  }
}

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

function verify(bytes,{bytes:size,sha256},label){
  if(bytes.length!==size||digest(bytes)!==sha256)
    throw Error(label+' failed verification (expected '+size+' bytes, SHA-256 '+sha256+').')
  return bytes
}

async function verified(file,spec){
  try{
    verify(await readFile(file),spec,file)
    return true
  }catch{return false}
}

async function download(url,spec,label,request=fetch){
  const response=await request(url,{redirect:'follow',signal:AbortSignal.timeout(120_000)})
  if(!response.ok)throw Error('Could not download '+label+' (HTTP '+response.status+').')
  return verify(new Uint8Array(await response.arrayBuffer()),spec,label)
}

async function writeAtomic(file,bytes){
  await mkdir(dirname(file),{recursive:true})
  const tmp=file+'.'+process.pid+'.part'
  try{
    await writeFile(tmp,bytes)
    await rename(tmp,file)
  }finally{await rm(tmp,{force:true})}
}

// Download only what is missing or fails verification.
export async function ensureRuntime({paths=runtimePaths(),request=fetch,log=console.log}={}){
  if(!await verified(paths.binary,neutralino.binary)){
    log('Downloading Neutralinojs '+neutralino.version+' ('+(neutralino.archive.bytes/1048576).toFixed(1)+' MB) from GitHub…')
    const archive=await download(neutralino.archive.url,neutralino.archive,'Neutralinojs archive',request)
    const files=unzipSync(archive,{filter:file=>file.name===neutralino.binary.entry})
    const binary=files[neutralino.binary.entry]
    if(!binary)throw Error('The Neutralinojs archive does not contain '+neutralino.binary.entry+'.')
    await writeAtomic(paths.binary,verify(binary,neutralino.binary,neutralino.binary.entry))
  }
  if(!await verified(paths.client,neutralino.client)){
    log('Downloading the Neutralinojs client library…')
    await writeAtomic(paths.client,await download(neutralino.client.url,neutralino.client,'neutralino.js',request))
  }
  return paths
}

// Neutralinojs reads its config and resources from an app directory. Stage
// one in private storage so nothing it writes lands in the checkout. The
// extension command uses this Node.js executable and the checkout's host.
export async function stageApp({paths=runtimePaths(),node=process.execPath,root=repoRoot}={}){
  const config=JSON.parse(await readFile(join(here,'neutralino.config.json'),'utf8'))
  const host=join(root,'desktop','host.mjs')
  config.extensions=[{id:extensionId,command:'"'+node+'" "'+host+'"'}]
  await rm(join(paths.app,'resources'),{recursive:true,force:true})
  await mkdir(join(paths.app,'resources','js'),{recursive:true})
  for(const file of ['index.html','splash.js','splash.css'])
    await copyFile(join(here,'resources',file),join(paths.app,'resources',file))
  await copyFile(paths.client,join(paths.app,'resources','js','neutralino.js'))
  await copyFile(join(root,'public','humanoit-favicon.png'),join(paths.app,'resources','icon.png'))
  await writeFile(join(paths.app,'neutralino.config.json'),JSON.stringify(config,null,2))
  return paths.app
}
