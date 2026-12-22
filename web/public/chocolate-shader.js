// The chocolate is one height field, lit once: moulded edges, slump and drips are all changes to
// that field. Units are squares of the bar: x runs 0-4, y runs 0-6 downwards.
export const VERTEX_SHADER = `
attribute vec2 a; varying vec2 p;
uniform vec2 uView, uOrigin; uniform float uCell;
void main(){
  p = mix(vec2(-.7,-.4), vec2(4.7,8.4), a);
  vec2 px = uOrigin + p*uCell;
  gl_Position = vec4(px.x/uView.x*2.-1., 1.-px.y/uView.y*2., 0., 1.);
}`;

export const FRAGMENT_SHADER = `
precision highp float;
varying vec2 p;
uniform sampler2D uRelief;
uniform float uMelt, uTime, uSheen, uPx;

float hash(vec2 q){ q=fract(q*vec2(.1031,.1130)); q+=dot(q,q.yx+33.33); return fract((q.x+q.y)*q.x*7.13); }
float noise(vec2 q){
  vec2 i=floor(q), f=q-i; f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 q){ return .55*noise(q)+.3*noise(q*2.1+7.3)+.15*noise(q*4.3+1.7); }

float has(vec2 c){ return c.x<0.||c.y<0.||c.x>3.||c.y>5. ? 0. : 1.; }
float stamp(vec2 q){ return smoothstep(.22,.78,texture2D(uRelief,q/vec2(4.,6.)).r)*(1.-smoothstep(.06,.42,uMelt)); }
vec2 cover(vec2 d, float s){ return smoothstep(-s,s,d+.5)-smoothstep(-s,s,d-.5); }

float soft, run, liq;          // 0-1 stages of melting

vec2 slump(vec2 q){
  float drip = noise(vec2(q.x*1.7+3.1,4.7));
  float low = clamp(q.y/6.,0.,1.1);
  q.y -= run*(1.+.06*sin(uTime*.5+q.x*2.))*(.04+.14*low+drip*(.12+.24*low));
  q.x += run*.07*sin(q.y*1.7+uTime*.23)+run*.04*sin(q.y*3.9+1.);
  return q;
}
// how much chocolate is here, 0-1, crossing .5 at the edge
float amount(vec2 q){
  float s = mix(.045,.5,run);
  vec2 b = floor(q-.5);
  float d=0.;
  for(int y=0;y<2;y++) for(int x=0;x<2;x++){
    vec2 c=b+vec2(x,y), w=cover(q-c-.5,s);
    d += has(c)*w.x*w.y;
  }
  return d;
}
float edge(){ return mix(.5,.30,run); }
// the bottom edge sags into drips: a wide root, a thin neck, a fat round end
float sag(vec2 q){
  if(run<.02||q.y<4.) return 0.;
  float base=floor(q.x*1.5), most=0.;
  for(int k=-1;k<2;k++){
    float h=base+float(k), z=hash(vec2(h,2.7)), z2=hash(vec2(h,9.1));
    float x=(h+.5+(z2-.5)*.4)/1.5;
    if(x<.1||x>3.9||z<.22) continue;
    float len=(.25+1.05*z)*run*run*(1.+.04*sin(uTime*.7+z*30.)), end=6.15+len;
    float r=mix(.42,.125+.05*z2,smoothstep(5.5,6.3,q.y))+(.05+.04*z)*smoothstep(end-.45,end-.05,q.y);
    float dx=abs(q.x-x-.03*sin(q.y*3.+z*9.))/r;
    most=max(most,len*exp(-dx*dx*dx));
  }
  return most*smoothstep(4.,5.9,q.y);
}

float height(vec2 q0, out float d){
  vec2 q = slump(q0);
  d = amount(vec2(q.x,q.y-sag(q0)));
  vec2 c=floor(q), l=q-c-.5;
  // moulded square: flat top, bevelled sides, pod pressed in
  vec2 e=abs(l)-(.445-.09); float box=length(max(e,0.))+min(max(e.x,e.y),0.)-.09;
  float bev=mix(.085,.36,soft);
  float top=clamp(-box/bev,0.,1.); top=mix(top,top*top*(3.-2.*top),.55);
  float pod=stamp(q);
  float solid=.42+.40*top*(1.-smoothstep(.15,.58,uMelt))-pod*.055;
  solid += .012*sin(q.x*.9+1.)*sin(q.y*.7);
  float h=solid*smoothstep(.0,1.,d);
  if(run>0.){
    float t=uTime*.16;
    vec2 f=q0*vec2(.85,.5)-vec2(0.,t);
    f+=vec2(noise(f*1.2+t*.4),noise(f*1.1-3.))*1.4;
    float fold=noise(f)*.75+noise(f*1.9+5.)*.25;
    float dome=1.-pow(1.-clamp((d-edge())/(1.-edge()),0.,1.),2.2);
    h=mix(h, dome*(.42+.50*fold), liq);
  }
  return h;
}
float box2(vec2 q, vec2 h, float s){ q=abs(q)-h; return (1.-smoothstep(-s,s,q.x))*(1.-smoothstep(-s,s,q.y)); }

void main(){
  soft=smoothstep(.02,.55,uMelt); run=smoothstep(.22,1.,uMelt); liq=smoothstep(.35,.9,uMelt);
  float d,dx,dy, e=mix(.014,.03,run);
  float h=height(p,d), hx=height(p+vec2(e,0.),dx), hy=height(p+vec2(0.,e),dy);
  float grad=length(vec2(dx-d,dy-d))/e;
  float a=clamp((d-edge())/max(grad*uPx,.0001)+.5,0.,1.);

  // cast shadow, one flat tone like a second ink
  float sh=0.;
  if(a<1.){
    vec2 o=mix(vec2(.05,.085),vec2(.03,.05),run);
    vec2 w=slump(p-o); float sd=amount(vec2(w.x,w.y-sag(p-o))); sh=smoothstep(edge()-.12,edge()+.12,sd)*.34;
  }
  if(a+sh<.004) discard;

  vec2 g=vec2(hx-h,hy-h)/e;
  vec3 n=normalize(vec3(-g*mix(.42,.62,liq),1.));

  float dif=dot(n,normalize(vec3(-.42,-.62,.66)));
  vec3 col=mix(mix(vec3(.125,.043,.020),vec3(.19,.075,.036),liq),vec3(.445,.215,.112),smoothstep(.05,1.,dif));
  col=mix(col*.62,col,smoothstep(.30,.62,h));

  float pod=stamp(slump(p));
  col*=1.-.34*pod;

  // two lamps: a window that catches the bevels, a long strip that crosses the flats
  vec3 r=2.*n.z*n-vec3(0.,0.,1.);
  vec2 v=r.xy+(p-vec2(2.,3.))*vec2(.034,.034);
  float win=box2(v-vec2(-.50,-.62),vec2(.26,.22),mix(.05,.10,liq))+.45*box2(v-vec2(.62,.5),vec2(.12,.34),.06);
  float along=v.x*.86+v.y*.5;
  float strip=1.-smoothstep(.030,mix(.042,.085,liq),abs(along+.055-uSheen));
  strip+=.6*(1.-liq)*(1.-smoothstep(.006,.014,abs(along-uSheen)));
  strip*=mix(smoothstep(.93,.985,n.z),1.,liq); // on a set bar only the flats carry the strip
  float wall=pod*(1.-pod)*4.;
  win*=1.-.55*wall;
  float shine=mix(smoothstep(.6,.95,d),1.,run)*(1.-.5*pod);
  col+=shine*(vec3(1.,.86,.74)*win*mix(.42,.80,liq)+vec3(1.,.83,.70)*strip*mix(.16,.20,liq));
  gl_FragColor=vec4(col*a, a+(1.-a)*sh);
}`;
