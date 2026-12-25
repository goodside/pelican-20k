// Execute the unmodified upstream C++ tracker once off the UI thread.
async function music(data) {
  const {sin,cos,exp,pow,max} = Math
  const {instance} = await WebAssembly.instantiate(data,{env:{
    sinf:sin, cosf:cos, expf:exp, powf:pow, fmaxf:max,
    exp2f:x=>2**x, fmod:(x,y)=>x%y
  }})
  const {render,memory} = instance.exports
  return new Int16Array(memory.buffer,render(),44100*165)
}
