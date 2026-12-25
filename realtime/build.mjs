import {readFileSync as file,writeFileSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {minify} from 'terser'
import {compressWithDefaultModel} from 'roadroller'
import {compile,dir} from './compile.mjs'
import {sources} from './shaders.mjs'
import {model,decodeBytes} from './codec.mjs'

const read=f=>file(resolve(dir,f),'utf8').replace(/\r/g,'')
const wasm=process.argv.includes('--reuse')?file(resolve(dir,'work/synth.wasm')):compile()
const font=file(resolve(dir,'../src/font.bin'))
const random=new Float32Array(JSON.parse(read('../src/web/h1.json')))
if(random.length!==1024||font.length!==475)throw Error('Unexpected upstream data layout')
const template=read('index.html').replace(/>\s+</g,'><').replace(/[\n\r]/g,'')
const css=template.match(/<style>(.*?)<\/style>/)[1]
const controls=template.match(/<nav .*?<\/nav>/)[0]
const shrink=async (js,module=false,global_defs={})=>
  (await minify(js,{ecma:2020,toplevel:true,module,compress:{passes:3,global_defs}})).code
const player=await shrink(read('renderer.js')+'\n'+read('player.js'),true)
const worker=await shrink(read('audio.js')+`
self.onmessage=async e=>{
  try{
    const pcm=await music(e.data)
    const stereo=pcm.slice();postMessage(stereo,[stereo.buffer])
  }catch(e){postMessage({error:e.message})}
}`)

// The static HTML and bootstrap stay outside the data block. The ES module,
// worker, CSS and GLSL share a compression dictionary with the binary inputs.
const parts=[css,controls,player,worker,...sources()]
if(parts.some(s=>s.includes('\0')))throw Error('Unexpected separator')
const src=Buffer.concat([Buffer.from(random.buffer),font,wasm,Buffer.from(parts.join('\0'))])
const patterns=model.sparseSelectors.map(mask=>{
  let s=''
  for(let i=1;mask;mask>>=1,i++)if(mask&1)s=i+s
  return s
}).join('0')
const {state,buf}=compressWithDefaultModel(src,model)
const data=String.fromCharCode(...buf.map(d=>d+32))
if(/<\/script|<!--/i.test(data)||!src.equals(decodeBytes(data,state,src.length,patterns)))
  throw Error('Packed data did not survive a round trip')

const loader=decodeBytes.toString()+`
async function startPlayer(){
  const bytes=decodeBytes(payload.textContent,__args__)
  const [css,controls,player,workerCode,...stages]=new TextDecoder().decode(bytes.subarray(__end__)).split('\\0')
  theme.textContent=css
  stage.insertAdjacentHTML('beforeend',controls)
  const url=URL.createObjectURL(new Blob([player],{type:'text/javascript'}))
  try{
    const module=await import(url)
    module.default({
      random:new Float32Array(bytes.buffer,0,1024),
      font:bytes.subarray(4096,4571),
      wasm:bytes.slice(4571,__end__),stages,workerCode
    })
  }finally{URL.revokeObjectURL(url)}
}
startPlayer().catch(e=>{document.body.style.visibility='visible';document.body.textContent=e.message})
`.replaceAll('__end__',String(4571+wasm.length)).replace('__args__',[state,src.length,JSON.stringify(patterns)].join(','))
const constants=Object.fromEntries(Object.entries(model).map(([k,v])=>['model.'+k,v]))
const license=read('../LICENSE').trim()
const bootstrap=await shrink(loader,false,constants)
if(/<\/script/i.test(bootstrap))throw Error('Unsafe script delimiter')
const html=template.replace('<style>'+css+'</style>','<style id=theme>body{background:#05090c;color:#fff;visibility:hidden}</style>')
  .replace(controls,'')
  .replace('/*DATA*/',()=>data)
  .replace('/*LOADER*/',()=>bootstrap)
  .replace('</html>',()=>'\n<!--\n'+license+'\n-->\n</html>\n')
mkdirSync(resolve(dir,'../docs'),{recursive:true})
writeFileSync(resolve(dir,'../docs/index.html'),html)
writeFileSync(resolve(dir,'../docs/.nojekyll'),'')
console.log('Wasm',wasm.length,'packed block',data.length,'HTML',Buffer.byteLength(html),'gzip',gzipSync(html).length)
