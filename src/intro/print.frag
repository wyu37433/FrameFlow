#version 300 es
precision highp float;
uniform vec2 res;
uniform bool floating;
uniform float t, radius, yaw, tilt, pitch;
uniform sampler2D typeMap, land, banner;
out vec4 pixel;
const float PI=3.14159265, TAU=6.28318531;
const vec3 paper=vec3(.976,.973,.965), black=vec3(.043), lilac=vec3(.80,.56,.99), ink=vec3(.15,.045,.2);
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float hash(vec2 p){
 vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),
 mix(hash(cell+vec2(0,1)),hash(cell+vec2(1,1)),f.x),f.y);
}
float edge(vec2 pos){
 return .767+.319*noise(pos*4.)+.139*noise(pos*14.)+.034*noise(pos*39.)+.006*noise(pos*90.);
}
vec3 splashes(vec2 p,vec3 base,float d){
 vec2 v=p/max(.001,d);
 float dotSize=.0152;
 vec3 check=mix(vec3(.12,.013,.18),lilac,mod(floor(p.x/dotSize)+floor(p.y/dotSize),2.));
 vec3 colors[4]=vec3[4](vec3(.986,.322,.013),check,vec3(.30,.414,.887),paper);
 for(int i=0;i<4;i++){
   float age=t-1.84-.119*float(i);
   if(age<=0.)continue;
   float r=age*1.65;
   if(d<r*.72){base=colors[i];continue;}
   if(d>1.32*r)continue;
   float dist=d-r*edge(v+float(i)*6.48);
   base=mix(base,colors[i],1.-smoothstep(-.001,.001,dist));
 }
 return base;
}
vec3 ring(vec2 p,float d){
 float a=mod(atan(p.y,p.x)+PI+.10*(1.-smoothstep(.65,1.63,t)),TAU);
 bool top=a<PI;
 float u=top?(a-.055)/(PI-.11):(a-PI-.27)/1.57;
 float off=top?u:.60+.38*u;
 float amount=smoothstep(.58,.97,t-off*.57);
 float thick=.003+.166*amount;
 float v=(.254-d)/thick+.5;
 if(u<0.||u>1.||v<0.||v>1.||amount==0.){
    vec2 mp=turn(.38)*(p-vec2(-.198,.132));
    if(abs(mp.x)<.06&&abs(mp.y)<.06){
      float stripe=abs(mod(mp.y+.017,.034)-.017);
      float e=max(length(vec2(max(abs(mp.x)-.041,0.),stripe))-.012,abs(mp.y)-.049);
      return mix(black,paper,smoothstep(1.24,1.48,t)*(1.-smoothstep(-.002,.002,e)));
    }
    return black;
 }
 vec2 uv=vec2(u,(v+float(!top))*.5);
 vec3 glyph=textureLod(typeMap,uv,0.).rgb;
 float wave=top?u:1.-u;
 float fill=smoothstep(-.02,.02,t-(top?1.10:1.03)-wave*(top?.56:.34)+.055*noise(p*40.));
 float aa=1.-smoothstep(.41,.5,abs(v-.5));
 float dotInk=1.-smoothstep(.66,.82,length(vec2((fract(u*9.)-.5)*1.8,(v-.5)*2.)));
 float color=mix(dotInk*aa,mix(glyph.g,glyph.r,fill),smoothstep(.05,.60,amount));
 return mix(black,paper,color);
}
vec2 globeUV(vec3 n){
 vec2 yz=turn(-pitch)*n.yz;
 return vec2((atan(n.x,yz.y)+yaw)/TAU+.5,asin(clamp(yz.x,-1.,1.))/PI+.5);
}
float grid(vec2 uv,float width){
 vec2 g=uv*vec2(16.,8.);
 vec2 f=abs(fract(g+.5)-.5);
 vec2 l=f/max(fwidth(g),vec2(.00001));
 return 1.-smoothstep(.05,width,min(l.x,l.y));
}
vec3 earth(vec2 q,float unit){
 float d=length(q);
 vec2 xy=turn(-tilt)*q;
 float z=sqrt(max(0.,1.-dot(q,q)));
 vec2 uv=globeUV(vec3(xy,z));
 vec2 rev=globeUV(vec3(xy,-z));
 float px=clamp(unit/670.,.86,2.3);
 float g=grid(uv,1.2*px);
 float back=grid(rev,px);
 float dash=step(.50,fract(3.*rev.x+rev.y*32.));
 float line=max(max(g,back*(.18+.31*dash)),smoothstep(1.-.0024/(radius),1.,d));
 float painted=smoothstep(-.08,.08,(t-.51)*5.2-(q.y+1.)+.115*sin(5.*q.x+t*6.));
 vec3 body=mix(mix(black,lilac,line*.8),mix(lilac,ink,line),painted);
 if(t<2.34)return body;
 float lod=clamp(log2(3072./(TAU*unit*radius*max(.06,z))),0.,6.);
 float continent=textureLod(land,uv,lod).r;
 float rim=textureLod(land,uv,lod+1.5).r;
 float shadow=textureLod(land,uv-vec2(.003,.009),lod+3.).r;
 vec2 textUV=uv*vec2(1.72,5.)+vec2(-.035+.026*(t-2.5),.49);
 vec3 tape=textureLod(banner,textUV,max(0.,lod+.35)).rgb;
 tape*=1.-.54*shadow;
 tape=mix(tape,vec3(.72,.44,1.),smoothstep(.08,.42,rim));
 vec3 blue=vec3(.245,.393,1.);
 blue+=.12*pow(z,3.)*vec3(.17,.18,.4);
 vec3 surface=mix(tape,blue,smoothstep(.22,.82,continent));
 float cap = 1.-smoothstep(.048,.085,min(uv.y,1.-uv.y));
 surface=mix(surface,blue,cap);
 vec2 seed=floor(uv*vec2(940.,470.));
 float sparkle=step(.96,hash(seed))*step(.68,continent)*max(0.,sin(10.*t+hash(seed+3.)*15.));
 surface+=sparkle*vec3(.99,.64,.47)*.82;
 surface*=.79+.21*sqrt(z);
 surface+=vec3(.085)*pow(max(0.,dot(vec3(q,z),normalize(vec3(-.43,-.64,1.)))),12.);
 surface+=.09*pow(1.-z,4.);
 float wipe=smoothstep(-.04,.035,(t-2.40)*4.95-(q.y+1.)+.29*(noise(q*6.)-.5)+.11*noise(q*21.));
 return mix(body,surface,wipe);
}
void main(){
 float unit=min(res.x,res.y);
 vec2 p=(vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)-.5*res)/unit;
 float d=length(p);
 if(floating){
  if(d>radius+1./unit){pixel=vec4(0.);return;}
  float a=1.-smoothstep(radius-.65/unit,radius+.65/unit,d);
  pixel=vec4(earth(p/radius,unit)*a,a);return;
 }
 vec3 c=black;
 if(t>.56&&t<2.16&&d<.37&&d>.135)c=ring(p,d);
 if(t>1.84)c=t>2.24+length(res)/unit*.43?paper:splashes(p,c,d);
 float reveal=smoothstep(2.26,2.86,t);
 if(reveal>0.){
 vec2 foot=(p-vec2(0.,.323))/vec2(.15,.016);
 c*=1.-.38*exp(-dot(foot,foot))*reveal;
 }
 if(d<radius+.002){
 vec3 sphere=earth(p/radius,unit);
 c=mix(sphere,c,smoothstep(radius-.65/unit,radius+.65/unit,d));
 }
 c+=(hash(gl_FragCoord.xy)-.5)*.017;
 pixel=vec4(c,1.);
}
