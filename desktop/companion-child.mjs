// Companion as a child of the desktop host. It is the same service as
// npm run companion, but it exits when the host's stdin pipe closes, so a
// crashed or killed host never leaves Companion running in the background.
import {companionServer} from '../companion/main.mjs'

const server=companionServer()
function stop(code=0){
  server.close()
  server.closeAllConnections()
  process.exit(code)
}
server.on('error',error=>{
  console.error(error.code==='EADDRINUSE'?'Port 5868 is in use. Close the other Humanoit Companion and reopen Humanoit.':'Could not start Humanoit Companion: '+error.message)
  process.exit(1)
})
server.listen(5868,'127.0.0.1',()=>console.log('Humanoit Companion ready at http://127.0.0.1:5868'))
process.stdin.on('end',()=>stop())
process.stdin.on('error',()=>stop())
process.stdin.resume()
process.once('SIGINT',()=>stop())
process.once('SIGTERM',()=>stop())
