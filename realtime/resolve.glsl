// Estimate the shutter displacement from the same successive positions the
// director uses for each exhaust trail. Work in screen-height units.
uniform highp sampler2D Visibility;
vec3 camera(vec3 p){
  return vec3(dot(p,U[3].xyz),dot(p,U[4].xyz),dot(p,U[5].xyz));
}
vec2 shutter(vec2 p,vec3 v,float d){
  return clamp((v.xy*FOV*.5-p*v.z)*U[23].w/d,-.4,.4);
}
void main(){
  vec2 uv=gl_FragCoord.xy/R,ratio=vec2(R.y/R.x,1.),p=(uv-.5)/ratio;
  vec4 center=texelFetch(A,ivec2(gl_FragCoord.xy),0);
  bool coast=B<18., bird=center.w<0.;
  float depth=abs(center.w);
  float focus=dot((coast?BP+vec3(.4,3.3,0.):vec3(.3,4.3,0.))-RO,U[5].xyz);
  vec2 motion=vec2(0.);
  int id=-1;
  float zSpeed=0.;
  if(coast){
    if(!bird)motion=shutter(p,camera(vec3(1,0,0)),depth);
  }else{
    if(bird){
      id=int(depth)-1;
      depth=max(.25,exp2(fract(depth)*12.)-1.);
    }else{
      // Also find an approaching silhouette when the centre ray missed.
      depth=2000.;
      float nearest=1000.;
      for(int i=0;i<13;i++){
        vec4 a=texelFetch(M,ivec2(21,i+1),0);
        vec3 b=camera(a.xyz+texelFetch(M,ivec2(19,i+1),0).xyz*1.6*a.w-RO);
        if(b.z>.02){
          float r=length(p*b.z*2./FOV-b.xy)/a.w;
          if(r<5.&&r<nearest){nearest=r;id=i;}
        }
      }
    }
    if(id>=0){
      vec3 a=texelFetch(M,ivec2(21,id+1),0).xyz;
      vec3 v=2.5*(a-texelFetch(M,ivec2(22,id+1),0).xyz)-vec3(5.8,0,0);
      float z=bird?depth:max(camera(a-RO).z,.5);
      if(B<27.1&&id==0){
        // The lead rider passes close enough for perspective to change
        // appreciably over the shutter. Estimate depth on its sagittal plane,
        // even at pixels just outside the original silhouette.
        vec3 axis=cross(texelFetch(M,ivec2(18,1),0).xyz,texelFetch(M,ivec2(19,1),0).xyz);
        float plane=dot(a-RO,axis)*FOV/dot(camera(axis),vec3(p*2.,FOV));
        if(plane>.1&&plane<20.)z=plane;
      }
      motion=shutter(p,camera(v),z);
      zSpeed=clamp(camera(v).z*U[23].w/z,-.7,.7);
    }
  }
  float size=clamp((1./depth-1./focus)*FOV*(coast?.0275:.03),-.04,.04);
  if(!coast&&Q.w>0.)size=0.;
  vec3 c=vec3(0.);
  float n=0.,count=R.y>=720.?28.:20.;
  vec2 seed=vec2(h2(gl_FragCoord.xy+13.),h2(gl_FragCoord.xy+29.));
  float start=h2(gl_FragCoord.xy+3.);
  bool flyby=B<27.1&&id==0&&!coast;
  for(int i=0;i<28;i++){
    float k=float(i);
    if(k>=count)break;
    vec2 jitter=fract(k*vec2(.6287,.5386)+seed);
    float phi=jitter.y*6.2832;
    vec2 disc=sqrt(jitter.x)*vec2(cos(phi),sin(phi));
    vec2 off=size*disc;
    float time=.5-fract(k/count+start);
    vec2 o=motion*time/(1.+time*zSpeed);
    vec2 xy=uv+(off+o)*ratio;
    vec4 a=textureLod(A,xy,0.);
    if(!coast&&id>=0&&a.w>-.5){
      if(flyby)a=textureLod(Visibility,uv-disc*ratio*min(.04,.03*FOV/abs(focus)),0.);
      else if(!bird)a=textureLod(A,uv+off*ratio,0.);
    }
    float w=coast&&(a.w<0.)!=bird?.02:1.;
    c+=w*a.xyz;
    n+=w;
  }
  O=vec4(c/n,1.);
}
