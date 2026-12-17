// Windows desktop launcher: npm run desktop
// 1. Downloads and verifies the pinned Neutralinojs runtime (first run only).
// 2. Builds the local editor when the build is missing or out of date.
// 3. Opens the Neutralinojs window. Its host extension starts the editor
//    server and Companion and stops both when the window closes.
import {spawn,execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFile,writeFile,access} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {ensureRuntime,stageApp,repoRoot,runtimePaths} from './runtime.mjs'

const usage=`Usage: npm run desktop [-- --rebuild] [-- --setup] [-- --wait] [-- --integrated-gpu]
  --rebuild         Rebuild the editor before opening the window.
  --integrated-gpu  Render on the power-saving GPU instead of the discrete one.
  --setup           Download Neutralinojs, build and stage the app without opening it.
  --wait            Keep this terminal attached and print Neutralinojs output until the window closes.`

const stampFile=join(repoRoot,'output','web','.desktop-build')

// Identify the sources the build came from: tracked file contents, local
// edits and new files. Docs, tests and this shell do not affect the build.
const buildInputs=['--','.',':!desktop',':!docs',':!tests',':!*.md']
function sourceStamp(){
  try{
    const git=args=>execFileSync('git',[...args,...buildInputs],{cwd:repoRoot,encoding:'utf8',windowsHide:true,maxBuffer:256*1024*1024})
    return createHash('sha256').update(git(['ls-files','-s'])+git(['diff'])+git(['ls-files','--others','--exclude-standard'])).digest('hex')
  }catch{return 'unknown'}
}

async function needsBuild(stamp){
  try{await access(join(repoRoot,'output','web','editor.html'))}catch{return true}
  if(stamp==='unknown')return false
  return (await readFile(stampFile,'utf8').catch(()=>''))!==stamp
}

// One window per user: a second launch brings the open window forward, so
// closing either copy can never stop the Companion the other one uses.
function focusRunningWindow(){
  const script="$p=Get-Process humanoit-desktop -ErrorAction SilentlyContinue|Where-Object MainWindowHandle -ne 0|Select-Object -First 1;"+
    "if(!$p){exit 1};(New-Object -ComObject WScript.Shell).AppActivate($p.Id)|Out-Null"
  try{
    execFileSync('powershell',['-NoProfile','-NonInteractive','-Command',script],{stdio:'ignore',windowsHide:true})
    return true
  }catch{return false}
}

// WebView2 renders on the power-saving GPU by default, which is slow for the
// 3D viewport on laptops with a discrete GPU. Its GPU process is shared
// msedgewebview2.exe, so Windows per-app graphics settings cannot select the
// discrete GPU; Chromium's switch can. It has no effect on single-GPU PCs.
export function webviewEnv(env,discrete=true){
  const args=env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS?.trim()||''
  if(!discrete||args.includes('--force_high_performance_gpu'))return env
  return {...env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:(args+' --force_high_performance_gpu').trim()}
}

export async function main(argv=process.argv.slice(2)){
  const flags=new Set(argv)
  for(const flag of flags)if(!['--rebuild','--setup','--wait','--integrated-gpu'].includes(flag))throw Error(usage)
  if(process.platform!=='win32')throw Error('The Neutralinojs desktop shell currently targets Windows. Use npm run dev on other systems.')
  const [major,minor]=process.versions.node.split('.').map(Number)
  if(major<22||major===22&&minor<12)throw Error('Humanoit needs Node.js 22.12 or newer.')

  if(!flags.has('--setup')&&focusRunningWindow())return console.log('Humanoit is already open.')
  const paths=await ensureRuntime()
  const stamp=sourceStamp()
  if(flags.has('--rebuild')||await needsBuild(stamp)){
    console.log('Building the Humanoit editor. This takes a minute the first time…')
    const {buildLocalEditor}=await import('../scripts/start-editor.mjs')
    await buildLocalEditor()
    await writeFile(stampFile,stamp)
  }
  const app=await stageApp({paths})
  if(flags.has('--setup'))return console.log('Humanoit desktop is ready. Run npm run desktop to open it.')

  const wait=flags.has('--wait')
  const child=spawn(paths.binary,['--path='+app,'--res-mode=directory'],{
    cwd:app,detached:!wait,windowsHide:false,stdio:wait?'inherit':'ignore',
    env:webviewEnv(process.env,!flags.has('--integrated-gpu'))
  })
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)})
  console.log('Humanoit is opening in its own window. Logs: '+paths.logs)
  if(!wait)return child.unref()
  const [code]=await new Promise(resolve=>child.once('exit',(...result)=>resolve(result)))
  console.log('Humanoit window closed (exit code '+code+').')
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main().catch(error=>{console.error(error.message);process.exitCode=1})
}
