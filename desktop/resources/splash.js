// Shown while the desktop host starts the editor server and Companion.
// The host reports progress over Neutralinojs events, then this window
// navigates to the local editor origin that Companion already trusts.
const status=document.querySelector('#status')
let navigated=false,heard=false

function show(state){
  if(navigated||!state)return
  heard=true
  status.textContent=state.message
  if(state.phase==='error'){
    document.body.classList.add('error')
    document.querySelector('#actions').hidden=false
  }
  // Accept only the loopback editor origins the host may serve.
  if(state.phase==='ready'&&/^http:\/\/127\.0\.0\.1:(5848|5850|5872)\/editor$/.test(state.url)){
    navigated=true
    location.replace(state.url)
  }
}

document.querySelector('#quit').onclick=()=>Neutralino.app.exit()
Neutralino.init()
Neutralino.events.on('humanoit:status',event=>show(event.detail))
Neutralino.events.on('ready',async()=>{
  // Ask until the host connects; it replies with its current state.
  for(let i=0;i<120&&!heard;i++){
    try{await Neutralino.extensions.dispatch('dev.humanoit.host','humanoit:hello')}catch{}
    await new Promise(resolve=>setTimeout(resolve,500))
  }
  if(!heard)
    show({phase:'error',message:'Humanoit did not start. Check that Node.js 22.12 or newer is installed, then see the logs in %LOCALAPPDATA%\\Humanoit\\Desktop\\logs.'})
})
