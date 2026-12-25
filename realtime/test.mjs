// Run the checked-in page from disk or under a local project URL.
// Instrument WebGL and Web Audio in the headless test, never in the release.
import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {measure,times} from './metrics.mjs'
const args=process.argv.slice(2)
const channel=args.includes('--edge')?'msedge':'chrome'
const quality=args.includes('--native')?'full':'auto'
const root=fileURLToPath(new URL('../',import.meta.url))
const output=resolve(root,'realtime','work',channel+'-'+quality)
const file=new URL('../docs/index.html',import.meta.url)
const html=readFileSync(file)
let url=file,server
mkdirSync(output,{recursive:true})
const save=(name,data)=>writeFileSync(resolve(output,name),data)
const browser=await chromium.launch({
  headless:true,chromiumSandbox:true,args:['--enable-gpu','--mute-audio'],
  ...(process.env.CHROME?{executablePath:process.env.CHROME}:{channel})
})
try{
  if(args.includes('--http')){
    // Serve only the checked-in HTML, mounted at the project subpath.
    server=createServer((req,res)=>{
      if(req.url!=='/pelican-20k/')return res.writeHead(404).end()
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html)
    })
    await new Promise((ok,fail)=>{
      server.once('error',fail)
      server.listen(0,'127.0.0.1',ok)
    })
    url=new URL('http://127.0.0.1:'+server.address().port+'/pelican-20k/')
  }
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[],network=[]
  page.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID|WebGL:/.test(m.text()))errors.push(m.text().slice(0,500))
  })
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',req=>{if(!req.url().startsWith('blob:'))network.push(req.url())})
  await page.addInitScript(()=>{
    const trace=window.trace={frames:[],samples:0,loading:[]}
    const stamp=what=>trace.loading.push([what,Math.round(performance.now())])
    document.addEventListener('DOMContentLoaded',()=>stamp('document'))
    watch(WebGL2RenderingContext.prototype,'linkProgram',()=>stamp('link'))
    watch(WebGL2RenderingContext.prototype,'deleteShader',()=>stamp('linked'))
    watch(AudioBuffer.prototype,'getChannelData',()=>stamp('stereo'))
    function watch(obj,name,fn){
      const real=obj[name]
      obj[name]=function(...args){
        const result=real.apply(this,args)
        fn.apply(this,args)
        return result
      }
    }
    const p=WebGL2RenderingContext.prototype
    watch(p,'bindFramebuffer',(_,fb)=>{trace.final=!fb})
    watch(p,'uniform4fv',(_,u)=>{
      const w=u[4],h=u[5]
      if(w===24&&h===14){trace.time=u[0];trace.height=0}
      else if(!trace.height){trace.height=h;trace.samples=u[7];trace.scene=u[93]}
    })
    watch(p,'drawArrays',function(){
      if(!trace.final)return
      trace.gl=this
      if(!trace.source)stamp('cover/probe')
      if(trace.record){
        if(trace.wait) this.readPixels(0,0,1,1,this.RGBA,this.UNSIGNED_BYTE,new Uint8Array(4))
        trace.frames.push([trace.time,performance.now(),trace.height,trace.samples,trace.scene])
      }
      if(trace.capture){
        trace.capture(this.canvas.toDataURL().split(',')[1])
        trace.capture=null
      }
    })
    watch(AudioBufferSourceNode.prototype,'start',function(){trace.source=this})
  })
  const before=Date.now()
  const response=await page.goto(url.href)
  if(server){
    assert.equal(response.status(),200)
    assert((await response.body()).equals(html))
  }
  await page.waitForFunction(()=>!start.disabled||start.hidden,null,{timeout:120000})
  assert.deepEqual(errors,[])
  const info=await page.evaluate(()=>{
    const g=trace.gl
    const ext=g.getExtension('WEBGL_debug_renderer_info')
    return {gpu:ext&&g.getParameter(ext.UNMASKED_RENDERER_WEBGL),loading:trace.loading,
      canvas:[g.drawingBufferWidth,g.drawingBufferHeight],err:g.getError()}
  })
  info.bytes=html.length
  info.readyMs=Date.now()-before
  info.browser=browser.version()
  info.sync=args.includes('--sync')
  const {loading,...summary}=info
  console.log(channel,quality,summary)
  if(args.includes('--startup'))console.log('Startup',JSON.stringify(loading))
  assert.deepEqual(info.canvas,[1920,1080])
  assert.equal(info.err,0)
  for(const [width,height] of [[390,844],[844,390],[1280,720]]){
    await page.setViewportSize({width,height})
    const rect=await page.locator('#start').boundingBox()
    assert(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width&&rect.y+rect.height<=height)
    await page.screenshot({path:resolve(output,'cover-'+width+'.png')})
  }
  await page.evaluate(([q,w])=>{
    profile.value=q
    profile.dispatchEvent(new Event('change'))
    trace.record=true
    trace.wait=w
  },[quality,args.includes('--sync')])
  await page.locator('#start').click()
  await page.waitForFunction(()=>trace.frames.at(-1)?.[0]>.25)
  const sound=await page.evaluate(()=>{
    const {buffer,loop}=trace.source
    const a=buffer.getChannelData(0),b=buffer.getChannelData(1)
    let peak=0,difference=0
    for(let i=0;i<a.length;i+=113){
      peak=Math.max(peak,Math.abs(a[i]),Math.abs(b[i]))
      difference+=Math.abs(a[i]-b[i])
    }
    return [buffer.numberOfChannels,buffer.sampleRate,buffer.length,loop,peak>.05&&peak<=1,difference>1]
  })
  assert.deepEqual(sound,[2,44100,3638250,true,true,true])

  if(args.includes('--full')){
    let cursor=0
    for(let i=0;i<(args.includes('--twice')?2:1);i++){
      await page.waitForFunction(()=>trace.frames.at(-1)[0]>81,null,{timeout:100000})
      await page.waitForFunction(()=>trace.frames.at(-1)[0]<1,null,{timeout:5000})
      const f=await page.evaluate(n=>trace.frames.slice(n),cursor)
      const end=f.findIndex((a,k)=>k&&a[0]<f[k-1][0])
      assert(end>0&&f[end-1][0]>81&&f[end][0]<1)
      const frames=f.slice(0,end+1)
      const result=measure(frames)
      assert.deepEqual([...new Set(frames.map(f=>f[4]))],[0,1,2,3,4,5,6])
      assert(frames.slice(1,-1).every((f,k)=>f[0]>frames[k][0]),'Repeated audio timestamp')
      if(quality==='full')assert(frames.every(f=>f[2]===1080||f[4]===1),'Unexpected resolution reduction')
      console.log('Loop '+(i+1),JSON.stringify(result))
      save('loop-'+(i+1)+'.json',JSON.stringify({info,result,frames}))
      cursor+=end
    }
  }

  await page.keyboard.press('Space')
  await page.waitForFunction(()=>trace.source.context.state==='suspended')
  await page.keyboard.press('m')
  await page.waitForFunction(()=>mute.getAttribute('aria-label')==='Unmute')
  await page.keyboard.press('m')
  await page.keyboard.press('i')
  await page.evaluate(()=>trace.record=false)
  await page.waitForFunction(()=>!stats.hidden)
  for(let i=0;i<3;i++)await page.keyboard.press('q')
  assert.equal(await page.locator('#profile').inputValue(),quality)
  const paused=await page.evaluate(()=>trace.time)
  await page.keyboard.press('ArrowRight')
  assert(Math.abs(await page.evaluate(()=>trace.time)-(paused+5)%82.5)<.001)
  await page.keyboard.press('ArrowLeft')
  assert(Math.abs(await page.evaluate(()=>trace.time)-paused)<.001)
  async function shot(t){
    const value=await page.evaluate(t=>new Promise(resolve=>{
      trace.capture=resolve
      scrub.value=t
      scrub.dispatchEvent(new Event('input'))
      scrub.dispatchEvent(new Event('change'))
    }),t)
    return Buffer.from(value,'base64')
  }
  if(args.includes('--bench')){
    const rows=[]
    for(const t of times){
      const {samples,scene}=await page.evaluate(t=>{
        const samples=[]
        const one=new Uint8Array(4)
        const g=trace.gl
        scrub.value=t
        for(let i=0;i<6;i++){
          const before=performance.now()
          scrub.dispatchEvent(new Event('input'))
          g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,one)
          if(i)samples.push(+(performance.now()-before).toFixed(2))
        }
        scrub.dispatchEvent(new Event('change'))
        return {samples,scene:trace.scene}
      },t)
      const medianMs=[...samples].sort((a,b)=>a-b)[2]
      rows.push({t,scene,medianMs,samples})
      console.log(t,medianMs)
    }
    save('times.json',JSON.stringify({info,rows},null,2))
  }
  const first=await shot(0)
  save('0.png',first)
  if(args.includes('--capture')){
    for(const t of [...times,82.49])
      save(t+'.png',await shot(t))
  }
  const last=await shot(82.5)
  save('end.png',last)
  console.log('First and last frames byte identical:',first.equals(last))
  assert(first.equals(last),'Discontinuous loop endpoint')
  await shot(51)
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>trace.source.context.state==='running'&&trace.time>51.1)
  await page.keyboard.press('Space')
  assert.equal(await page.evaluate(()=>trace.gl.getError()),0)
  assert.deepEqual(errors,[])
  assert.deepEqual(network,[url.href])
  console.log('OK: one file, WebGL, stereo, scrub, shortcuts, profiles, mute, pause, resume.')
}finally{
  server?.close()
  await browser.close()
}
