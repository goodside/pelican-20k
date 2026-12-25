// UI, playback and rendering budgets. No network, frame cache or video decoder.
const duration=82.5, sampleRate=44100
let ready=false, started=false, playing=false, seeking=false
let renderFrame, gl, loop, ctx, gain, source, origin, time=0, frameId, next=0
let count=0, statsAt=0, lastDraw=0, lastScene=-1, idleTimer
let weight=1, ceiling=1, fast=0, elapsed=0, windowFrames=0
const scales=[1080,900,810,720,630,540,486,432,396,360,324,288,270,252,234,216,198,180,162,144,126]

function fail(err) {
  console.error(err)
  cancelAnimationFrame(frameId)
  if(ctx)ctx.suspend()
  ready=playing=false
  cover.hidden=false
  controls.hidden=true
  start.hidden=true
  statusText.hidden=false
  statusText.textContent=err.message || 'This browser could not start the demo.'
}
const statusText=document.getElementById('status')

function soundtrack(wasm,workerCode) {
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}))
    const worker=new Worker(url)
    worker.onerror=e=>{worker.terminate();URL.revokeObjectURL(url);reject(Error(e.message))}
    worker.onmessage=({data})=>{
      worker.terminate()
      URL.revokeObjectURL(url)
      if(data.error)return reject(Error(data.error))
      const sound=new AudioBuffer({numberOfChannels:2,length:sampleRate*duration,sampleRate})
      for(let c=0;c<2;c++){
        const out=sound.getChannelData(c)
        for(let i=0;i<out.length;i++)out[i]=data[i*2+c]*(.8414/32768)
      }
      resolve(sound)
    }
    worker.postMessage(wasm,[wasm.buffer])
  })
}

async function boot({stages,wasm,font,random,workerCode}) {
  let progress=0,musicReady=false
  const report=()=>{
    start.style.setProperty('--progress',Math.round((.8*progress+.2*musicReady)*100)+'%')
    start.textContent=progress===1?(musicReady?'Calibrating…':'Synthesizing audio…'):'Preparing shaders…'
  }
  const [sound,video]=await Promise.all([
    soundtrack(wasm,workerCode).then(data=>{musicReady=true;report();return data}),
    renderer(screenGL,stages,font,random,(n,total)=>{
      progress=n/total
      if(n===5)stage.classList.add('ready')
      report()
    })
  ])
  gl=video.gl
  renderFrame=video.frame
  loop=sound
  // Probe a demanding part of the flock at quarter pixel count. These
  // draws and the cover are in one task, so no benchmark frames are shown.
  const timings=[],probe=new Uint8Array(4)
  for(let i=0;i<3;i++){
    const now=performance.now()
    renderFrame(60.4+i*.01,540,1,false)
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,probe)
    timings.push(performance.now()-now)
  }
  ceiling=Math.min(1,4.8/Math.max(1,Math.min(...timings)-1.5))
  weight=ceiling
  // Force any remaining first-use driver work before starting the clock.
  for(const t of [0,8,12,16,36,43,49,67])renderFrame(t,90)
  renderFrame(23,1080,ceiling>.5?24:1,ceiling<=.5)
  if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL setup failed. Try another hardware-accelerated browser.')
  ready=true
  start.textContent='Play with sound'
  start.disabled=false
  full.hidden=!document.fullscreenEnabled
}

function plan(t) {
  // Cost varies sharply even within the last scene. Spend spare time on AA
  // first and keep the drawing buffer at 1920 x 1080 in every mode.
  const b=t/1.875
  const zone=b<4||b>=42?0:b<8?1:b<12?2:b<18?3:b<22?4:b<26?5:b<28.75?6:b<33?7:8
  if(zone!==lastScene)weight=ceiling
  const budget=profile.value==='full'?1:profile.value==='eco'?Math.min(weight,.06):weight
  const units=[1,1,4,7,2,4,1,1,4][zone]
  const cost=budget<.45?[26,1,8.75,5.25,3,7,1.36,t<58?1.5:1.04,9]:[8,1,10,7,2.4,7,1.5,1.15,10]
  const allowance=budget*cost[zone]
  let samples=Math.min(units,Math.max(1,Math.floor(allowance)))
  if(samples===3 && zone!==3)samples=2
  let rows=1080
  if(allowance<1)rows=scales.find(h=>h<=1080*Math.sqrt(allowance))||126
  if(zone===0)rows=Math.max(540,rows)
  if(profile.value==='eco')rows=Math.min(540,rows)
  return {rows,samples,lens:zone===6||(zone===3&&samples<3),zone}
}

function present(t) {
  const {rows,samples,lens,zone}=plan(t)
  const info=renderFrame(t,rows,samples,lens)
  const now=performance.now(),dt=now-lastDraw
  // A slow frame at a cut shouldn't immediately change resolution.
  if(playing&&!seeking&&zone===lastScene&&profile.value!=='full'&&zone!==1&&dt<300){
    // Keep headroom for 30 fps on smaller GPUs. Learn within each scene,
    // without letting a tough passage degrade the rest of the film.
    const target=ceiling<.45?26:20
    elapsed+=Math.min(dt,65)
    windowFrames++
    if(windowFrames===8||(windowFrames>=3&&elapsed>windowFrames*40)){
      const mean=elapsed/windowFrames
      if(mean>target){
        weight=Math.max(.01,weight*Math.max(.5,target*.89/mean))
        fast=0
      }else if(mean<target*.76&&weight<ceiling){
        if(++fast>=6){
          weight=Math.min(ceiling,weight*1.2)
          fast=0
        }
      }else fast=0
      elapsed=windowFrames=0
    }
  }else elapsed=fast=windowFrames=0
  lastScene=zone
  lastDraw=now
  if(!stats.hidden && ++count && (now-statsAt>=500 || !playing)){
    const rate=playing?Math.round(count*1000/(now-statsAt))+' fps':'Paused'
    stats.textContent=rate+'  ·  '+info.rows+'p  ·  '+info.samples+'×'
    count=0
    statsAt=now
  }
  if(!playing||seeking||!stage.classList.contains('quiet')){
    if(!seeking)scrub.value=t
    scrub.style.setProperty('--progress',100*t/duration+'%')
    const s=Math.floor(t)
    position.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' / 1:22.5'
  }
}

function tick(timestamp){
  if(!playing||seeking)return
  if(timestamp>=next-.7){
    const t=(ctx.currentTime-origin)%duration
    if(t!==time){time=t;present(t)}
    // Keep an absolute 60 Hz phase even on 100/120/144 Hz displays.
    // A fixed delay after each presented frame would discard too many ticks.
    if(!next)next=timestamp
    next=Math.max(next+1000/60,timestamp+1)
  }
  frameId=requestAnimationFrame(tick)
}
function transport(){
  if(source)source.stop()
  source=ctx.createBufferSource()
  source.buffer=loop
  source.loop=true
  source.connect(gain)
  origin=ctx.currentTime-time
  source.start(0,time)
}
function reveal(){
  stage.classList.remove('quiet')
  clearTimeout(idleTimer)
  if(playing&&!seeking)idleTimer=setTimeout(()=>stage.classList.add('quiet'),2100)
}
function toggle(){
  if(!ready||seeking)return
  if(!started){
    ctx=new AudioContext()
    gain=ctx.createGain()
    gain.connect(ctx.destination)
    transport()
    started=true
    stage.classList.remove('poster')
    cover.hidden=true
    controls.hidden=false
    present(0)
  }
  playing=!playing
  if(playing){
    ctx.resume().catch(fail)
    next=0
    lastScene=-1
    statsAt=performance.now()
    count=0
    frameId=requestAnimationFrame(tick)
  }else{
    ctx.suspend()
    cancelAnimationFrame(frameId)
    present(time)
  }
  playIcon.setAttribute('d',playing?'M5 4h5v16H5zm9 0h5v16h-5z':'M6 3l15 9L6 21z')
  pause.title=playing?'Pause (Space)':'Play (Space)'
  pause.setAttribute('aria-label',playing?'Pause':'Play')
  reveal()
}
function soundToggle(){
  const on=gain.gain.value===0
  gain.gain.value=on?1:0
  mute.title=on?'Mute (M)':'Unmute (M)'
  mute.setAttribute('aria-label',on?'Mute':'Unmute')
  volumeIcon.setAttribute('d',on?'M15 8q4 4 0 8m3-11q7 7 0 14':'M15 8l7 8m0-8l-7 8')
  reveal()
}
function seekTo(t){
  if(!seeking){
    seeking=true
    cancelAnimationFrame(frameId)
    ctx.suspend()
  }
  time=Math.min(duration-1/sampleRate,Math.max(0,t))
  present(time)
  reveal()
}
function commitSeek(){
  if(!seeking)return
  seeking=false
  transport()
  if(playing){
    next=0
    ctx.resume().catch(fail)
    frameId=requestAnimationFrame(tick)
  }
  reveal()
}
function showStats(){
  stats.hidden=!stats.hidden
  meter.setAttribute('aria-pressed',String(!stats.hidden))
  count=0
  statsAt=performance.now()
  if(!playing)present(time)
  reveal()
}
function fullscreen(){
  if(document.fullscreenElement)document.exitFullscreen()
  else if(document.fullscreenEnabled)document.documentElement.requestFullscreen().catch(()=>{})
}
function choose(){
  weight=ceiling
  lastScene=-1
  if(started&&!playing)present(time)
  reveal()
}
start.onclick=pause.onclick=toggle
screenGL.onclick=()=>{if(started)toggle()}
screenGL.onwebglcontextlost=()=>fail(Error('WebGL context lost. Reload the page to restart.'))
mute.onclick=soundToggle
full.onclick=fullscreen
meter.onclick=showStats
profile.onchange=()=>{profile.blur();choose()}
scrub.oninput=()=>seekTo(scrub.valueAsNumber)
scrub.onchange=commitSeek
stage.onpointermove=reveal
controls.onfocusin=reveal
document.onvisibilitychange=()=>{
  if(document.hidden&&started){
    commitSeek()
    if(playing)toggle()
  }
}
window.onkeydown=e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.target===profile)return
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)toggle()}
  if(!started)return
  if(e.code==='ArrowRight'||e.code==='ArrowLeft'){
    e.preventDefault()
    seekTo((time+(e.code==='ArrowRight'?5:-5)+duration)%duration)
    scrub.value=time
    commitSeek()
  }
  if(e.repeat)return
  if(e.code==='KeyF')fullscreen()
  if(e.code==='KeyM')soundToggle()
  if(e.code==='KeyI')showStats()
  if(e.code==='KeyQ'){profile.selectedIndex=(profile.selectedIndex+1)%profile.length;choose()}
}
export default data=>boot(data).catch(fail)
