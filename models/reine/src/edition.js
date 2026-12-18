// Version is independent of art style. Load only the selected terrain mesh.
export const simple = new URLSearchParams(location.search).get('version') !== 'studio';

// Retain a manually framed view for A/B inspection. Direct visits still
// start at the harbour. A new tab has its own independent camera.
export function bindEditions(readView) {
  const storageKey = 'reine.editionSwitch';
  for (const link of document.querySelectorAll('[data-version]')) {
    const current = link.dataset.version === (simple ? 'simple' : 'studio');
    link.classList.toggle('active', current);
    if (current) {
      link.setAttribute('aria-current', 'page');
      link.addEventListener('click', (e) => e.preventDefault());
    } else {
      link.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        try {
          sessionStorage.setItem(storageKey, JSON.stringify({ ...readView(), dest: link.dataset.version }));
        } catch {
          /* Storage is optional. The links always work. */
        }
      });
    }
  }
  try {
    const view = JSON.parse(sessionStorage.getItem(storageKey));
    sessionStorage.removeItem(storageKey);
    if (view?.dest === (simple ? 'simple' : 'studio')) return view;
  } catch {
    /* No saved comparison. */
  }
}

// No sampled colour, stroke or noise inputs. Light, elevation and contact
// occlusion describe the shape. Footways and common yards share one swatch.
export const plainLand = `
  #include <color_fragment>
  {
    float altitude = smoothstep(6.,22.,vTerrainPos.y);
    float cliff = smoothstep(.10,.34,1.-normalize(vTerrainNorm).y);
    // Broad, continuous transitions across the headland and the village.
    float inland = smoothstep(.15,10.,(vSite.z-128.)*.25);
    float exposure = .36+.22*inland+.20*normalize(vTerrainNorm).x;
    exposure += .16*sin(dot(vTerrainPos.xz,vec2(.091,.048)))+
                .13*cos(dot(vTerrainPos.xz,vec2(.026,-.138)));
    float tBio = smoothstep(.06,.96,exposure);
    vec3 lawn = mix(mix(uMeadow[0],uMeadow[1],min(1.,tBio*2.)),uMeadow[2],max(0.,tBio*2.-1.));
    lawn = mix(lawn,uGSnowTint,uGWinter*.82);
    vec3 stone = mix(uGCliffDark*.78,uGCliffMid,smoothstep(.15,.85,exposure));
    diffuseColor.rgb=mix(lawn,stone,max(altitude*(.44+.56*cliff), cliff*.82));
    float cap=smoothstep(86.,106.,vTerrainPos.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,uGSnowTint,cap*.88);
    int surface=int(vSite.x+.5);
    if(surface==1) diffuseColor.rgb=uRoad*.86;
    if(surface==2) diffuseColor.rgb=mix(uPath*.82,uRoad,.18);
    if(surface==3) diffuseColor.rgb=mix(uPath*.84,uRoad,.24);
    if(surface==5) diffuseColor.rgb=vec3(.042,.16,.24);
    diffuseColor.rgb*=1.-vSite.y/255.*mix(.32,.84,uGShadowDepth);
  }
`;
// Colour comes from a smooth depth ramp, the actual coast and travelling
// wave phases. Wave trains use different periods and headings so the crests
// separate and rejoin. Derivative widths suppress subpixel flicker.
export const plainWater = `
  #include <color_fragment>
  vec3 fjordAuroraGlow = vec3(0.0);
  {
    float t=uWaterTime;
    vec2 p=vWaterXZ;
    float d=max(0.,vCoast);
    float px=max(.008,length(fwidth(p)));
    float a=dot(p,vec2(.981,-.194));
    float b=dot(p,vec2(.194,.981));
    float current=sin(.035*a-.021*b-.09*t)+.63*cos(.041*b+.012*a+.08*t);
    float swell=sin(.34*b+.096*a-.57*t+1.5*current)+.62*sin(.085*b-.21*a-.33*t-current);
    float shelter=.5+.25*sin(a*.084+b*.16)+.25*cos(.16*a-.037*b);
    float shoal=1.-smoothstep(.35,1.8+2.6*shelter,d);
    vec3 body=mix(uDeep*vec3(.84,.90,.98),uShallow,.04+shoal*(.26+.34*shelter));
    body=mix(body,uShoreCol,shoal*shoal*.28*(1.-uWaterNight*.8));
    // Soften distant waves before they resolve into stripes at map scale.
    float detail=1.-smoothstep(.13,.72,px);
    float basin=sin(.014*a+.019*b+1.1*current)+.57*cos(.022*a-.013*b-.46*current);
    body*=.96+.032*swell*detail+.048*basin;
    body*=mix(vec3(.24,.36,.48),vec3(1.),smoothstep(.15,1.25,d));

    // Wind pushes overlapping short crests across the open water.
    float gust=.55*sin(a*.37+b*.21-.48*t)+.45*cos(b*.44-a*.13+.31*t);
    float choppy=b+.21*sin(.71*a+b*.36-.41*t)+.49*gust;
    float wave=sin(choppy*6.1+a*.46-t*1.73+.85*swell);
    wave+=.65*sin(b*4.7-a*1.26-t*1.48+1.6*gust)+.45*sin(b*8.4+a*1.76-t*2.18-2.3*gust);
    wave+=.20*sin(5.48*b-3.1*a-t*1.32+1.1*swell);
    float fine=1.-smoothstep(.108,.48,px);
    float gleam=smoothstep(1.36,1.94,wave)*(.05+.94*smoothstep(-.15,1.24,swell*.48+gust));
    float light=(1.-uWaterNight*.92)*smoothstep(1.,3.3,d);
    body*=1.+wave*.014*fine;
    body=mix(body,uFoam,gleam*.065*light*fine);

    // Broken arcs advance towards land and fade on contact with the rock.
    float drift=.39+.26*sin(.46*a+.57*b-.42*t)+.20*sin(b*.98-a*.16+.57*t)+.17*gust+.11*sin(1.77*b+1.4*a-.97*t);
    float front=d+.064*swell+.138*sin(.73*t+.29*a);
    float aa=min(.31,max(.042,fwidth(front)*.64));
    float crest=1.-smoothstep(.023,.086+aa,abs(front-.92));
    float echo=1.-smoothstep(.014,.065+aa,abs(front-1.56-.14*sin(.62*t+.39*b)));
    float foam=crest*smoothstep(.33,.78,drift)+echo*.38*smoothstep(.64,.96,drift);
    body=mix(body,uFoam,foam*.38*mix(.08,1.,vOpenness)*(1.-uWaterNight*.88)*(1.-smoothstep(.24,.81,px)));

    // Sweeping, shimmering night Aurora Borealis reflections across the dark fjord water!
    float aNight = smoothstep(0.28, 0.78, uWaterNight);
    if (aNight > 0.005) {
      float seaOpen = smoothstep(0.35, 3.2, d);
      vec2 ap = p * 0.0052;
      float w1 = sin(ap.x * 4.2 + ap.y * 2.1 - t * 0.42) + 0.55 * cos(ap.x * 7.8 - ap.y * 5.3 + t * 0.34);
      float w2 = sin(ap.y * 5.6 - ap.x * 3.1 + t * 0.36 + w1 * 0.9);
      float curtain1 = exp(-pow((ap.y * 2.1 + ap.x * 0.75 + 0.38 * w1 + 0.16 * sin(t * 0.25)) * 2.15, 2.0));
      float curtain2 = exp(-pow((ap.y * 1.8 - ap.x * 0.55 + 0.65 + 0.42 * w2) * 1.95, 2.0));
      float coronaR = length((p - vec2(45.0, -45.0)) * vec2(0.0068, 0.0092) + vec2(0.18 * w1, 0.14 * w2));
      float corona = exp(-pow((coronaR - 0.85 - 0.08 * sin(t * 0.48)) * 3.4, 2.0)) * 0.72;
      float rays = 0.58 + 0.42 * sin(ap.x * 26.0 + ap.y * 14.0 - t * 1.35 + w1 * 3.2);
      float ripple = 0.68 + 0.32 * sin(swell * 2.2 + wave * 0.55 + t * 1.1);
      float bandA = clamp((curtain1 + curtain2 * 0.85) * rays, 0.0, 1.35);
      vec3 emerald = vec3(0.12, 0.92, 0.58);
      vec3 cyan = vec3(0.14, 0.72, 0.94);
      vec3 violet = vec3(0.56, 0.28, 0.92);
      vec3 aurCol = mix(emerald, cyan, smoothstep(-0.35, 0.65, w2));
      aurCol = mix(aurCol, violet, smoothstep(0.35, 1.05, curtain2 * 0.8 + corona * 0.7));
      float env = (0.35 + 0.65 * seaOpen) * aNight * ripple;
      fjordAuroraGlow = aurCol * (bandA * 0.26 + corona * 0.22) * env;
      body += fjordAuroraGlow * 0.25;
    }
    diffuseColor.rgb=body;
  }
`;
