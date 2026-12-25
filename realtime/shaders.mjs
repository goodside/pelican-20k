// Read the upstream files in place. Fail the build if a patch loses its
// anchor so that an upstream change cannot silently alter an entire scene.
import {readFileSync} from 'node:fs'

const read = file=>readFileSync(new URL(file,import.meta.url),'utf8').replace(/\r/g,'')
const original = name=>read('../sh/'+name+'.glsl')
function edit(source, from, to) {
  if (source.split(from).length!==2) throw Error('Expected one occurrence of '+from)
  return source.replace(from,()=>to)
}
function compact(s) {
  return s.replace(/\/\*[^]*?\*\//g,' ').replace(/\/\/[^\n]*/g,'')
    .replace(/^[ \t]*#([^\n]*)/gm,'\x01#$1\x01').split('\x01')
    .map(x=>x.startsWith('#')?'\n'+x+'\n':x.trim().replace(/\s+/g,' ')
      .replace(/(?<![\w.+-]) | (?![\w.+-])/g,'')).join('').replace(/\n+/g,'\n').trim()+'\n'
}
export function sources() {
  let common = edit(original('common'),'N,A,F;', 'N,A,F,M,Hh;')
  common = edit(common,'float h1(float n){',`float h1(float n){
    if(n==floor(n)&&abs(n)<512.)return texelFetch(Hh,ivec2(int(n)+512,0),0).x;`)
  const scenes = Array.from({length:7},(_,i)=>original('s'+i))
  // Retain camera-space depth in the spare alpha channel. Negative values
  // identify the foreground subject for the shutter and aperture filter.
  scenes[3] = edit(scenes[3],'return vec4(c,1.);',
    'return vec4(c,(h.y>0.?-1.:1.)*clamp(t*dot(rd,U[5].xyz),.02,2000.));')
  let flock='int riderID;\n'+scenes[6]
  flock=edit(flock,'e=t;bm=d.y;', 'riderID=i;e=t;bm=d.y;')
  // Store the rider number and path length in one float. The sign marks a
  // captured ray. Avoiding multiple render targets here prevents ANGLE from
  // compiling a second copy of this unusually expensive program at first use.
  flock=edit(flock,'return vec4(c,1.);',
    'return vec4(c,(cp>.5?-1.:1.)*((bm>0.?float(riderID+1)*512.:0.)+min(bt,511.99)));')
  flock=edit(flock,'c=hole(ro,rd,cp);','if(U[6].w>0.){c=space(rd);cp=0.;}else c=hole(ro,rd,cp);')
  // Once all 13 birds have disappeared, empty ray segments and invisible
  // exhaust would otherwise cost up to 90 x 13 intersection tests per pixel.
  flock=edit(flock,'bool seg(vec3 a,vec3 b){','bool seg(vec3 a,vec3 b){if(B>=33.)return false;')
  flock=edit(flock,'if(TD){','if(B<33.&&TD){')
  // The lens transform depends on the director, not on the viewing ray.
  // Evaluate it once per trail point. Columns 21/22 keep the two unprojected
  // positions used for motion blur. Column 23 holds a bounding sphere.
  let tl=read('../src/tl.glsl')
  const project=flock.slice(flock.indexOf('vec4 len('),flock.indexOf('vec4 render('))
  tl=edit(project,'vec4 len(vec4 p)','vec4 len(vec4 p,vec4 target,vec3 viewer)')
    .replaceAll('Q.','target.').replaceAll('-RO','-viewer')+tl
  tl=edit(tl,'k=int(gl_FragCoord.x);','col=int(gl_FragCoord.x),k=col<21?col:col==22?1:0;')
  tl=edit(tl,'if(k==20)O.w=m;',`if(k==20)O.w=m;
    if(col<18)O=len(O,V[17],C);
    if(col==23){
      float r=m>54.?0.:O.w;
      O=vec4(O.xyz+(m>0.?vec3(0.):J*1.6*r),17.*r*r*(m>0.?8.:1.));
    }`)
  // Snap the fully zoomed-out pose to the opening values. Reconstructing it
  // with pow and mix otherwise leaves a few pixels off by one colour level.
  tl=edit(tl,'b<31.25?0.:V[17].w);','b<31.25?0.:V[17].w);if(k==1.)V[17].xyz=vec3(3.05,.3,2.3);')
  flock=edit(flock,project,'').replace(/len\((dt\(.*?,i\))\)/g,'$1')
  flock=edit(flock,flock.slice(flock.indexOf('vec4 X=dt(18,i);'),flock.indexOf('float t=max(-g-sqrt(h)')),
    `vec4 sphere=dt(23,i);if(sphere.w>0.){
       vec3 o=a-sphere.xyz;
       float g=dot(o,w),h=g*g-dot(o,o)+sphere.w;
       if(h>0.&&g<sqrt(h)&&-g<e+sqrt(h)){
         vec4 X=dt(18,i),D=dt(20,i);vec3 Y=dt(19,i).xyz;
    `)
  // This scene always uses the centre of the shutter. A depth-aware resolve
  // uses heading and speed to estimate the blur afterwards.
  flock=edit(flock,'-(D.w>0.?vec3(0.):go(i))','')
  // Pass the straight approach and the curved segments through the same
  // call site. Otherwise the driver inlines the entire flock three times.
  flock=edit(flock,'p=(ro-Q.xyz)/s,v=rd;', 'p=(ro-Q.xyz)/max(s,1.),v=rd;')
  flock=edit(flock,'if(s<=0.){seg(ro,ro+rd*400.);return space(rd);}', 'bool straight=s<=0.;')
  flock=edit(flock,'if(c>0.&&seg(ro,ro+rd*(far?400.:(-b-sqrt(ds))*s)))return vec3(0.);',
    'far=far||straight;float reach=far?400.:(-b-sqrt(ds))*s;')
  flock=edit(flock,'if(!far)for(int i=0;i<90;i++){',`
    for(int i=(straight||c>0.)?-1:0;i<90;i++){
      vec3 a0=ro,a1=ro+rd*reach,o=p;
      if(i>=0){`)
  flock=edit(flock,'v+=a*dt;vec3 o=p;p+=v*dt;','v+=a*dt;p+=v*dt;')
  flock=edit(flock,'TR=tr;if(seg(un(o)*s+Q.xyz,un(p)*s+Q.xyz))return ac;',`
        a0=un(o)*s+Q.xyz;
        a1=un(p)*s+Q.xyz;
      }
      TR=tr;
      bool hit=seg(a0,a1);
      if(straight)return space(rd);
      if(hit)return ac;
      if(far)break;
      if(i<0)continue;`)
  // Keep the 221-segment exhaust loop out of the expensive ray marcher.
  const trails=flock.slice(flock.indexOf('if(B<33.&&TD)'),flock.indexOf('c+=TC;')+6)
  const trailProgram=`
    const int NP=13;
    vec4 dt(int k,int i){return texelFetch(M,ivec2(k,i+1),0);}
    void main(){
      ivec2 f=ivec2(gl_FragCoord.xy);
      vec4 base=texelFetch(A,f,0);
      float vis=abs(base.w),rider=floor(vis/512.);
      vec3 rd=ray(gl_FragCoord.xy),ro=RO,c=vec3(0.),TC=vec3(0.);
      float bt=vis-512.*rider,cp=base.w<0.?1.:0.,th=dot(Q.xyz-ro,rd);
      bool TD=true;
    `+trails+`
      float depth=bt*dot(rd,U[5].xyz);
      O=vec4(base.xyz+c,rider>0.?-rider-clamp(log2(1.+depth)/12.,0.,.99):0.);
    }`
  flock=edit(flock,trails,'')
  scenes[6]=flock
  const post=edit(original('post'),'uniform sampler2D M;','')
  return [common,...scenes,original('bloom'),post,tl,
    read('sample.glsl'),read('resolve.glsl'),trailProgram].map(compact)
}
