// U, the director texture and the seven scenes are upstream's. Real-time
// mode keeps exactly one GPU frame in flight and never reads the picture back.
async function renderer(canvas, source, font, random, progress) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,powerPreference:'high-performance'})
  if(!gl || !gl.getExtension('EXT_color_buffer_float'))
    throw Error('Enable hardware acceleration and WebGL 2 with floating-point render targets.')
  gl.getExtension('OES_texture_float_linear')
  const parallel=gl.getExtension('KHR_parallel_shader_compile')
  const W=1920,H=1080, T=gl.TEXTURE_2D
  const U=new Float32Array(96)
  const programs=[],targets=[]
  const version='#version 300 es\n'
  const common=version+'precision highp float;precision highp int;precision highp sampler2D;\n'+source[0]
  function shader(type,text){
    const s=gl.createShader(type)
    gl.shaderSource(s,text)
    gl.compileShader(s)
    return s
  }
  const vertex=shader(gl.VERTEX_SHADER,version+'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}')
  const order=[9,7,8,3,10,0,1,2,4,5,11,6]
  for(const id of order){
    const fs=shader(gl.FRAGMENT_SHADER,common+source[id>=10?id+2:id+1]+(id<7?source[11]:''))
    const p=gl.createProgram()
    gl.attachShader(p,vertex)
    gl.attachShader(p,fs)
    gl.linkProgram(p)
    programs[id]={p,fs}
  }
  gl.flush()

  function bind(unit,t){
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.bindTexture(T,t)
  }
  function texture(unit,format,w,h,linear,mips=false){
    const tex=gl.createTexture()
    bind(unit,tex)
    gl.texStorage2D(T,mips?Math.floor(Math.log2(Math.max(w,h)))+1:1,format,w,h)
    gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,linear?gl.LINEAR:gl.NEAREST)
    gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,mips?
      (linear?gl.LINEAR_MIPMAP_LINEAR:gl.NEAREST_MIPMAP_NEAREST):(linear?gl.LINEAR:gl.NEAREST))
    if(unit!==0) for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
      gl.texParameteri(T,k,gl.CLAMP_TO_EDGE)
    return tex
  }
  function target(id,w,h){
    const old=targets[id]
    if(old && old.w===w && old.h===h)return old
    if(old){
      gl.deleteTexture(old.tex)
      gl.deleteFramebuffer(old.fb)
    }
    const tex=texture(1,id===5||id===6?gl.RGBA32F:gl.RGBA16F,w,h,id<3||id===7,id<5&&id!==2)
    const fb=gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,T,tex,0)
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Unsupported render target')
    return targets[id]={tex,fb,w,h}
  }
  // Same noise seed, random-value table and 5 x 8 font as the offline worker.
  const nz=new Uint8Array(262144)
  let x=1
  for(let i=0;i<65536;i++){x^=x<<13;x^=x>>>17;x^=x<<5;nz[i*4+1]=x>>>11}
  for(let i=0;i<65536;i++)nz[i*4]=nz[((((i>>8)+17)&255)*256+((i+37)&255))*4+1]
  const atlas=new Uint8Array(24*1024)
  function print(o,s){
    for(const c of s){
      for(let i=0;i<40;i++)atlas[o+(i%8)*1024+(i>>3)]=(font[(c.charCodeAt(0)-32)*5+(i>>3)]>>(i%8)&1)*255
      o+=6
    }
  }
  print(8192,'*** PELICAN.EXE *** 0% TEXTURES 0% MODELS 100% PELICAN ... GREETINGS TO EVERY BIRD ON A BIKE ...')
  print(16384,' .:-=+*#%@0173$&?XZ~')
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
  texture(0,gl.RGBA8,256,256,true)
  gl.texSubImage2D(T,0,0,0,256,256,gl.RGBA,gl.UNSIGNED_BYTE,nz)
  texture(2,gl.R8,1024,24,false)
  gl.texSubImage2D(T,0,0,0,1024,24,gl.RED,gl.UNSIGNED_BYTE,atlas)
  texture(4,gl.R32F,1024,1,false)
  gl.texSubImage2D(T,0,0,0,1024,1,gl.RED,gl.FLOAT,random)
  const timeline=target(5,24,14)
  bind(5,timeline.tex)
  const bloom=target(2,W/4,H/4)
  const output={fb:null,w:W,h:H}
  gl.disable(gl.DITHER)
  gl.blendFunc(gl.ONE,gl.ONE)

  function draw(id,dest){
    const {w,h,fb}=dest
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    gl.viewport(0,0,w,h)
    const {p,u}=programs[id]
    gl.useProgram(p)
    U[4]=w
    U[5]=h
    gl.uniform4fv(u,U)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }

  function frame(t,rows=H,samples=1,lens=true){
    U.fill(0)
    U[0]=t
    bind(3,null)
    draw(9,timeline)
    // Only the 384 bytes of camera and scene controls cross back to the CPU.
    gl.readPixels(0,0,24,1,gl.RGBA,gl.FLOAT,U)
    const id=U[93]|0
    const index=U[94]|0
    const photographic=U[95]>0
    if(id<=1)samples=1
    const trails=id===6&&U[1]<33
    let src=index?target(index,index===3?160:320,index===3?90:180):target(trails?6:0,rows/9*16,rows)
    bind(3,timeline.tex)
    bind(1,null)
    U[7]=samples
    for(let i=0;i<samples;i++){
      U[3]=i
      if(i===1)gl.enable(gl.BLEND)
      draw(id,src)
    }
    gl.disable(gl.BLEND)
    if(trails){
      // Only the close flyby needs colour behind a moving silhouette.
      if(U[1]<27.1){
        const sky=target(7,src.w,src.h)
        U[27]=1
        draw(6,sky)
        U[27]=0
        bind(5,sky.tex)
      }
      const dest=target(0,src.w,src.h)
      bind(1,src.tex)
      draw(11,dest)
      src=dest
    }
    bind(1,src.tex)
    if(photographic && lens){
      const dest=target(1,src.w,src.h)
      bind(1,src.tex)
      draw(10,dest)
      src=dest
      bind(1,src.tex)
    }
    if(U[81]>0){
      gl.generateMipmap(T)
      U[84]=src.w
      U[85]=src.h
      draw(7,bloom)
    }
    bind(3,bloom.tex)
    draw(8,output)
    return {scene:id,rows:src.h,samples}
  }

  let done=0
  for(const id of order){
    const q=programs[id]
    while(parallel && !gl.getProgramParameter(q.p,parallel.COMPLETION_STATUS_KHR)){
      if(gl.isContextLost())throw Error('GPU context lost. Reload to try again.')
      await new Promise(resolve=>setTimeout(resolve,30))
    }
    if(!gl.getProgramParameter(q.p,gl.LINK_STATUS)){
      console.error(id,gl.getShaderInfoLog(q.fs),gl.getProgramInfoLog(q.p))
      throw Error('Shader '+id+' failed to compile.')
    }
    gl.useProgram(q.p)
    q.u=gl.getUniformLocation(q.p,'U')
    ;['N','A','F','M','Hh','Visibility'].forEach((name,unit)=>gl.uniform1i(gl.getUniformLocation(q.p,name),unit))
    gl.deleteShader(q.fs)
    if(id===10)frame(23,720,2,false)
    progress(++done,order.length)
  }
  gl.deleteShader(vertex)
  return {frame,gl}
}
