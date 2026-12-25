// Offline reference, same hardware and resolution. Use the checked-in
// WebGL renderer verbatim up to its video-encoding message handler.
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {times} from './metrics.mjs'

const input=new URL('../src/web/',import.meta.url)
const output=new URL('./work/original/',import.meta.url)
mkdirSync(output,{recursive:true})
const read=f=>readFileSync(new URL(f,input),'utf8').replace(/\r/g,'')
const source=read('pelican_web.js')
const runtime=read('render.js')
assert(source.endsWith(runtime))
assert(runtime.includes('// run{discard'))
const [sh,tail]=source.split('const SH=')[1].split(',H1=')
const head='const SH='+JSON.stringify(JSON.parse(sh))+',H1='+JSON.stringify(JSON.parse(tail.split(',FONT=')[0]))+
  ',FONT='+JSON.stringify([...readFileSync(new URL('../font.bin',input))])+';\n'
const browser=await chromium.launch({
  headless:true,chromiumSandbox:true,args:['--enable-gpu','--mute-audio'],
  ...(process.env.CHROME?{executablePath:process.env.CHROME}:{channel:'chrome'})
})
try{
  const page=await browser.newPage()
  await page.addScriptTag({content:head+runtime.slice(0,runtime.indexOf('// run{discard'))})
  const info=await page.evaluate(async()=>{
    const setup=await init()
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return {gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),canvas:[W,H],...setup}
  })
  info.browser=browser.version()
  console.log(info)
  assert.deepEqual(info.canvas,[1920,1080])
  assert.equal(info.err,0)
  const rows=[]
  for(const t of times){
    const {samples,png,scene,err}=await page.evaluate(async t=>{
      // frame() already calls gl.readPixels after its final pass.
      frame(t*30)
      const samples=[]
      for(let k=0;k<5;k++){
        const s=performance.now()
        frame(t*30)
        samples.push(+(performance.now()-s).toFixed(2))
      }
      const blob=await cv.convertToBlob()
      const png=await new Promise(resolve=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.readAsDataURL(blob)
      })
      return {samples,png,scene:U[93],err:gl.getError()}
    },t)
    assert.equal(err,0)
    const medianMs=[...samples].sort((a,b)=>a-b)[2]
    console.log(t,medianMs)
    rows.push({t,scene,medianMs,samples})
    writeFileSync(new URL(t+'.png',output),Buffer.from(png,'base64'))
  }
  writeFileSync(new URL('times.json',output),JSON.stringify({info,rows},null,2))
}finally{await browser.close()}
