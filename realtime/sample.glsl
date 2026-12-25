// One sample per draw keeps the ray marcher out of an outer dynamic loop.
// Additional lens samples accumulate additively in the half-float scene buffer.
void main(){
  vec2 f=gl_FragCoord.xy, o=vec2(0.);
  float count=U[1].w, i=AAP;
  if(count>1.){
    if(U[23].w>0.){
      vec4 j=fract(i*vec4(.8566,.7339,.6287,.5386)+vec4(h2(f),h2(f+7.),h2(f+13.),h2(f+29.)));
      o=j.xy-.5;
      BL=(fract(i/count+h2(f+3.))-.5)*U[23].w;
      AP=sqrt(j.z)*vec2(cos(j.w*6.2832),sin(j.w*6.2832));
    }else if(count==2.)o=(i-.5)*vec2(.5,.32);
    else o=i==0.?o:i==1.?vec2(.375,.125):i==2.?vec2(-.125,.375):vec2(-.25,-.375);
  }
  vec4 a=render(f+o);
  vec3 c=mix(vec3(0.),a.xyz,greaterThanEqual(a.xyz,vec3(0.)));
  O=vec4(min(c,vec3(count>1.?6.:60.)),a.w)/count;
}
