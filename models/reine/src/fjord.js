// All distances are in scene units (6 m). Wave phases travel in world space.
// Only their projected width depends on zoom. No scrolling colour maps.
// A passing crest catches light along a tapered arc. Each arc has its
// own extent, curvature and lifetime inside a travelling wave packet.
export const glintGLSL = `
varying float vWaveDistance;
float sunArc(vec2 p,float t,float px){
  vec2 cell=floor(p);
  vec3 r=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
  r+=dot(r,r.yxz+33.33);
  r=fract((r.xxy+r.yzz)*r.zyx);
  vec2 f=fract(p)-.5;
  f.x+=(r.x-.5)*.18;
  float q=f.x/(.13+.26*r.y);
  f.y+=.16*(r.z-.5)*q+.054*sin(2.4*q+6.28*r.x)+.51*(r.y-.5);
  float life=sin(t*(1.54+r.x)+6.28*r.z);
  float w=(.028+.044*r.z)*max(0.,1.-q*q);
  float aa=max(.011,.29*px);
  return (1.-smoothstep(max(0.,w-aa),w+aa,abs(f.y)))*
         (1.-smoothstep(.42,.99,abs(q)))*smoothstep(-.21,.96,life)*w/(w+aa*.4);
}`;
export const fjordWater = `
  #include <color_fragment>
  vec2 fjordSlope;
  vec3 fjordAuroraGlow = vec3(0.0);
  {
    float t=uWaterTime;
    vec2 p=vWaterXZ;
    float d=max(0.,vCoast);
    float px=max(.008,length(fwidth(p)));
    float night=uWaterNight;
    vec2 wind=vec2(.22,.9755);
    vec2 along=vec2(wind.y,-wind.x);
    float x=dot(p,along), z=dot(p,wind);
    float coast=vOpenness;
    float sea=smoothstep(.65,4.2,d);

    // Basin and shoal colours stay fixed as the wind changes.
    float sand=.5+.25*sin(x*.14+z*.055)+.25*cos(.203*z-.071*x);
    // A narrow, dark apron beneath quays. Reserve the broad turquoise
    // wash for sheltered inlets rather than outlining the entire island.
    float inlet=smoothstep(.22,.81,sand)*(.22+.78*coast);
    float shelf=1.-smoothstep(.16,1.1+3.2*inlet,d);
    float harbour=1.-smoothstep(.46,1.17,length((p-vec2(-21.,12.))/vec2(52.,17.)));
    shelf*=(.34+.66*inlet)*(1.-.68*harbour)*(1.-.78*night);
    float basin=.5+.24*sin(.058*x-.037*z+2.6*sand)+.26*cos(.049*z+.02*x);
    vec3 deep=mix(uDeep*vec3(.88,.84,.96),vec3(.048,.135,.235),.35*(1.-night));
    vec3 shallow=mix(uShallow,vec3(.115,.32,.36),.32*(1.-night));
    vec3 water=mix(deep,shallow,(.26+.38*sand)*shelf);
    water=mix(water,uShoreCol,.14*shelf*coast);
    water*=.84+.32*basin;
    water*=mix(vec3(.24,.36,.48),vec3(1.),smoothstep(.06,1.05,d));

    // Cross swell bends the short crests. The envelope passes more slowly
    // than the wave train, leaving patches of quiet water between gusts.
    float a=sin(.22*x+.42*z-.89*t);
    float b=sin(.38*x-.23*z+.47*t);
    float gust=.5+.26*sin(.17*z+.14*x-.41*t+.42*b)+.24*cos(.24*z-.09*x-.49*t+.53*a);
    float swell=sin(1.17*z-.24*x-1.33*t+.86*a)+.68*sin(.96*z+.55*x-1.04*t+b);
    float s1=3.93*z+.57*x-2.60*t+2.18*a+1.73*b;
    float s2=5.37*z-1.18*x-3.16*t+1.31*swell-2.15*b;
    float s3=7.33*z+1.83*x-3.68*t+1.46*b;
    float chop=sin(s1)+.67*sin(s2)+.42*sin(s3);
    float fine=1.-smoothstep(.16,.58,px);
    float broad=1.-smoothstep(.38,1.45,px);
    float strength=(.08+.92*sea)*(.14+.86*gust);
    float lee=1.-smoothstep(.2,1.18,length((p-vec2(-64.,14.))/vec2(14.,10.)));
    strength*=1.-.62*lee;
    fjordSlope=(wind*(.035*swell*broad+.042*chop*fine)+along*.024*sin(s2)*fine)*strength;
    float breakUp=smoothstep(.32,.91,gust+.14*a);
    float breeze=smoothstep(-.49,.79,sin(.11*x+.21*z-.53*t+.7*a)+.72*cos(.21*x-.12*z+.28*t));
    float exposure=(.14+.86*breeze)*(.22+.78*breakUp);
    vec2 waves=vec2(x+.12*t,z-.49*t+.34*a+.26*b);
    float arc=sunArc(waves/vec2(3.36,1.27),t,px);
    float fleck=sunArc((waves+vec2(2.1+.04*t,-.09*t))/vec2(1.63,.83),t*.81,px);
    float glints=(arc+.52*fleck)*exposure*fine;
    float silver=smoothstep(1.36,2.08,swell+.27*b)*broad*breakUp;
    water=mix(water,uFoam,(.34*glints+.015*silver)*sea*(1.-.76*lee)*(1.-.93*night));

    // Each pulse starts offshore and thins out at the rocks. Modulate
    // its length along the waterline, including shelter from the stilt houses.
    float run=vWaveDistance+.08*a+.066*sin(x*1.37+z*.73-.83*t);
    float phase=3.63*run+2.07*t+.51*b;
    float width=max(.22,min(.98,.60*fwidth(phase)));
    float line=1.-smoothstep(.045,.24+width,abs(mod(phase+3.14159,6.28318)-3.14159));
    float patches=.5+.22*sin(.52*x+.48*z-.68*t)+.28*cos(1.26*z-.77*x+.47*t);
    float shoal=smoothstep(.12,.58,d)*(1.-smoothstep(.84,2.24,vWaveDistance));
    float slope=length(vec2(dFdx(vWaveDistance),dFdy(vWaveDistance)))/px;
    float foam=line*shoal*smoothstep(.42,.84,patches)*(.08+.92*coast)*smoothstep(.13,.42,slope);
    water=mix(water,uFoam,foam*.53*(1.-night*.92)*(1.-smoothstep(.22,.78,px)));
    // Sweeping, shimmering night Aurora Borealis reflections across the dark fjord water!
    float aNight = smoothstep(0.28, 0.78, night);
    if (aNight > 0.005) {
      vec2 ap = p * 0.0052;
      float w1 = sin(ap.x * 4.2 + ap.y * 2.1 - t * 0.42) + 0.55 * cos(ap.x * 7.8 - ap.y * 5.3 + t * 0.34);
      float w2 = sin(ap.y * 5.6 - ap.x * 3.1 + t * 0.36 + w1 * 0.9);
      float curtain1 = exp(-pow((ap.y * 2.1 + ap.x * 0.75 + 0.38 * w1 + 0.16 * sin(t * 0.25)) * 2.15, 2.0));
      float curtain2 = exp(-pow((ap.y * 1.8 - ap.x * 0.55 + 0.65 + 0.42 * w2) * 1.95, 2.0));
      float coronaR = length((p - vec2(45.0, -45.0)) * vec2(0.0068, 0.0092) + vec2(0.18 * w1, 0.14 * w2));
      float corona = exp(-pow((coronaR - 0.85 - 0.08 * sin(t * 0.48)) * 3.4, 2.0)) * 0.72;
      float rays = 0.58 + 0.42 * sin(ap.x * 26.0 + ap.y * 14.0 - t * 1.35 + w1 * 3.2);
      float ripple = 0.64 + 0.36 * sin(swell * 2.0 + chop * 0.5 + t * 1.15);
      float bandA = clamp((curtain1 + curtain2 * 0.85) * rays, 0.0, 1.35);
      vec3 emerald = vec3(0.12, 0.92, 0.58);
      vec3 cyan = vec3(0.14, 0.72, 0.94);
      vec3 violet = vec3(0.56, 0.28, 0.92);
      vec3 aurCol = mix(emerald, cyan, smoothstep(-0.35, 0.65, w2));
      aurCol = mix(aurCol, violet, smoothstep(0.35, 1.05, curtain2 * 0.8 + corona * 0.7));
      float env = (0.35 + 0.65 * sea) * aNight * ripple * (0.65 + 0.35 * basin);
      fjordAuroraGlow = aurCol * (bandA * 0.28 + corona * 0.24) * env;
      water += fjordAuroraGlow * 0.25;
    }
    diffuseColor.rgb=water;
  }`;

export const waveNormal = `
  #include <normal_fragment_begin>
  normal=normalize(mat3(viewMatrix)*vec3(-fjordSlope.x,1.,-fjordSlope.y));
`;
