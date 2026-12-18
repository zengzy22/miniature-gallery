import { simple } from './edition.js';
import * as THREE from 'three';

export const pigment = { value: 0 };
export const keyDirection = { value: new THREE.Vector3() };

// A tapered filbert stamp with split tips and a ridge of paint on one edge.
// Centroids are locked to the underlying surface, with small rotations per stroke.
// Integrate broad marks first, then accumulate broken highlights on the lit side.
export const pigmentGLSL = `
uniform float uPigment;
uniform vec3 uKeyDirection;
float pigmentHash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
vec2 filbert(vec2 uv) {
  float pixel=length(fwidth(uv));
  uv.x+=pigmentHash(vec2(floor(uv.y),17.))*3.7;
  vec2 cell=floor(uv);
  float v=pigmentHash(cell);
  vec2 p=fract(uv)-.5;
  p.y+=(v-.5)*p.x*.55+.055*sin(p.x*4.+v*13.);
  p.x*=2.07;
  float taper=sqrt(max(.001,1.-p.x*p.x))*(.33+.18*p.x);
  float bristles=.84+.16*sin(21.*p.y+v*20.+2.*p.x)*(1.-smoothstep(.05,.24,pixel));
  float edge=abs(p.y)/max(.02,taper)+abs(p.x*p.x*p.x)*.21;
  float coverage=(1.-smoothstep(.58,1.04,edge))*smoothstep(.0,.075,.5-abs(p.x*.48));
  return vec2(coverage*(v-.5)*bristles,coverage*smoothstep(.46,.77,edge)*bristles*(1.-smoothstep(.06,.25,pixel)));
}
// Two overlapping arrangements of strokes. Broad pools of pigment are
// placed first. Short marks turn into edge accents only where light hits.
float pool(vec2 uv){
  vec2 cell=floor(uv);
  vec2 f=smoothstep(vec2(0.),vec2(1.),fract(uv));
  return mix(mix(pigmentHash(cell),pigmentHash(cell+vec2(1,0)),f.x),
    mix(pigmentHash(cell+vec2(0,1)),pigmentHash(cell+vec2(1,1)),f.x),f.y);
}
vec3 paintSurface(vec3 col,vec3 p,vec3 n,int kind,float night){
  float s=uPigment*(1.-night*.86);
  float incidence=dot(n,uKeyDirection);
  float val=dot(col,vec3(.21,.72,.07));
  float sun=smoothstep(.12,.84,incidence);
  if(kind==1 || kind==4){
    // Walls, roofs and paved surfaces are quiet. Treat each plane as one
    // brush pass, preserving the reds in shadow and the edge of the road.
    vec3 shadow=mix(col*vec3(.9,.92,1.12),vec3(.075,.117,.19),.055);
    vec3 lit=col*vec3(1.08,1.02,.93);
    return mix(col,mix(shadow,lit,sun),s);
  }

  vec2 uv;
  float bank=pool(p.xz*.16+p.y*.07);
  if(kind==3){
    // Ripples follow the fjord axis, with a little cross-chop in open water.
    uv=mat2(.94,.34,-.34,.94)*p.xz;
    uv.y+=bank*.48;
    uv*=vec2(.88,2.32);
  }else if(kind==2){
    uv=vec2(p.x-.87*p.y,p.z+.62*p.y)*vec2(2.36,4.1);
  }else{
    // Change the wash direction at the foot of each cliff.
    uv=mat2(.84,-.54,.54,.84)*p.xz;
    uv=vec2(uv.x+.61*p.y,uv.y-.82*p.y);
    uv+=vec2(bank,pool(p.xz*.25))*1.72;
    uv*=mix(vec2(.63,1.22),vec2(.16,.46),smoothstep(4.,21.,p.y));
  }
  float footprint=length(fwidth(uv));
  float fine=1.-smoothstep(.14,.68,footprint);
  vec2 wash=filbert(uv*.34+vec2(.27,.67))*(1.-smoothstep(.55,1.52,footprint));
  vec2 dab=filbert(uv+wash.x*.36)*fine;
  vec2 crossUV=kind==3 ? uv*vec2(.8,1.13) : mat2(.8,-.6,.6,.8)*uv;
  vec2 drag=filbert(crossUV+vec2(.35,.48))*fine;
  vec2 brush=wash*.67+dab+drag*.55;

  if(kind==3){
    float sky=pool(p.xz*.026+vec2(bank*.08,.44));
    float gleam=smoothstep(.34,.9,sky+brush.x*.12);
    vec3 sea=col*vec3(.71,.87,1.14)*(.80+.36*sky);
    sea+=vec3(.29,.41,.64)*(.01+.21*gleam)*smoothstep(.022,.16,val);
    sea+=vec3(.25,.38,.53)*(.17*brush.x+.22*brush.y)*(.10+.67*gleam)*smoothstep(.08,.6,bank);
    sea+=vec3(.64,.78,.88)*smoothstep(.32,.54,dab.x+drag.x*.32)*gleam*.28;
    return mix(col,sea,s);
  }

  float broken=brush.x*(kind==2?.83:.41);
  float band=smoothstep(.05,.46,incidence+broken);
  vec3 shade=col*vec3(.61,.75,.98)+vec3(.013,.024,.05);
  vec3 gold=col*vec3(1.10,1.025,.87);
  vec3 body=mix(shade,gold,band)*(1.+broken*.45);
  float catchLight=smoothstep(.17,.45,brush.x)*sun;
  if(kind==2){
    body+=vec3(.69,.78,.32)*catchLight*.68;
    body+=vec3(.78,.79,.43)*brush.y*sun*.27;
  }else{
    body+=vec3(.62,.65,.48)*catchLight*min(1.,val*4.)*.075;
  }
  return mix(col,body,s);
}
`;

// Insert before tonemapping, retaining the material's original shadows and snow.
// In the reduced model the gouache option groups light into three values
// on the facets. It adds neither surface marks nor a screen-space pass.
const flatWash = `
uniform float uPigment;
uniform vec3 uKeyDirection;
vec3 paintSurface(vec3 col,vec3 p,vec3 n,int kind,float night){
  float light=dot(n,uKeyDirection);
  float value=.48*smoothstep(.02,.16,light)+.52*smoothstep(.53,.64,light);
  vec3 tint=mix(vec3(.74,.88,1.08),vec3(1.12,1.05,.91),value);
  return mix(col,col*tint+vec3(.006,.011,.027)*(1.-value),uPigment*(1.-night*.86));
}
`;
export function paintMaterial(mat, kind) {
  const prev = mat.onBeforeCompile,
    key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.uPigment = pigment;
    shader.uniforms.uKeyDirection = keyDirection;
    // A broken patch of sunlight spans the meadow, roofs and trees together.
    // Modulate direct light only, so the cool sky still fills cast shadows.
    if (!simple && kind !== 3) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec2 field=vEdgeWorldPos.xz;
        float opening=.48+.22*sin(.082*field.x+.055*field.y)
                    +.20*cos(.067*field.x-.113*field.y+.8)
                    +.10*sin(.21*field.y-.045*field.x);
        vec3 sunTint=mix(vec3(.63,.73,.84), vec3(1.23,1.15,1.04),smoothstep(.06,.91,opening));
        outgoingLight+=reflectedLight.directDiffuse*(sunTint-1.)*(1.-uGNightFactor);
        #include <opaque_fragment>`,
      );
    }
    const pos = kind === 2 && !simple ? 'vCanopyWPos' : 'vEdgeWorldPos';
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + (simple ? flatWash : pigmentGLSL))
      .replace(
        '#include <opaque_fragment>',
        `
        if(uPigment>.001){
          vec3 brushNormal=normalize(cross(dFdx(${pos}),dFdy(${pos})));
          outgoingLight=paintSurface(outgoingLight,${pos},brushNormal,${kind === 0 ? '(vSite.x>.5?4:0)' : kind},uGNightFactor);
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => key + '|nordic' + kind;
  return mat;
}
