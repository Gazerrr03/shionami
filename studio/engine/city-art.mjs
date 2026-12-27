// One shared surface shader for the kit. Tint and UVs come straight from
// Blender's mesh source. Lighting constants are in linear scene space.
import * as T from 'three'
import { faceVertex } from './city-greetings.mjs'
import { lightPoints, lanternField } from './city-lights.mjs'

export const skies = {
  morning: ['早雾', .08, 1.15, [.78, .37, .57], 3.85, [1, .8, .54], [.306, .384, .589], [.433, .568, .884], .00052],
  azur: ['晴昼', 0, 1.1, [.48, .78, .58], 3.87, [1, .868, .671], [.257, .346, .580], [.213, .471, .816], .00046],
  hikari: ['午后', .017, 1.063, [-.735, .673, .428], 4.23, [1, .862, .657], [.284, .379, .557], [.285, .512, .821], .00045],
  apricot: ['夕照', .65, 1.32, [-.9, .32, .5], 4.28, [1, .571, .29], [.27, .274, .478], [.65, .369, .32], .00057],
  indigo: ['暮色', 1, .72, [-.8, .31, .24], .38, [.49, .51, 1], [.073, .113, .253], [.115, .173, .412], .00090],
  night: ['夜航', 1, .39, [.26, .74, .564], .16, [.40, .52, 1], [.04, .063, .16], [.047, .094, .25], .00087],
}

// Tileable density and gradients for wind-driven, sunlit high clouds.
// Only the field is baked. The two cloud heights intersect each eye's
// world ray independently and advect at different speeds during play.
function cloudField() {
  const n = 256, density = new Float32Array(n*n)
  const pixels = new Uint8Array(n*n*4)
  let seed = 1381
  const fade = x => x*x*(3-2*x)
  for (let m = 8, a = .52; m <= 128; m *= 2, a *= .51) {
    const knots = Float32Array.from({length:m*m}, () => {
      seed = (Math.imul(1664525,seed) + 1013904223) >>> 0
      return seed / 4294967296
    })
    const at = (x,z) => knots[(z%m)*m + x%m]
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const u = x*m/n, v = z*m/n, i = Math.floor(u), j = Math.floor(v)
      const s = fade(u-i), t = fade(v-j)
      density[z*n+x] += a*((1-t)*((1-s)*at(i,j)+s*at(i+1,j))+t*((1-s)*at(i,j+1)+s*at(i+1,j+1)))
    }
  }
  const at = (x,z) => density[((z+n)%n)*n+(x+n)%n]
  const slope = d => T.MathUtils.clamp(128 + d*1024,0,255)
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = (z*n+x)*4
    pixels[k] = Math.min(255,255*at(x,z))
    pixels[k+1] = slope(at(x+1,z)-at(x-1,z))
    pixels[k+2] = slope(at(x,z+1)-at(x,z-1))
    pixels[k+3] = 255
  }
  const tex = new T.DataTexture(pixels,n,n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = tex.needsUpdate = true
  return tex
}

const clouds = /* glsl */ `
  uniform sampler2D sora, yoizora;
  uniform float evening, exposureSky;
  uniform vec3 sunDir;
  uniform vec3 seaWind;
  vec3 cloudPaint(sampler2D tex, vec2 st) {
    // The longitude is periodic. Do not use the discontinuity at the
    // wrap as a derivative or one column will choose a coarse mip level.
    vec2 dx = dFdx(st), dy = dFdy(st);
    dx.x -= .94 * round(dx.x / .94);
    dy.x -= .94 * round(dy.x / .94);
    vec3 layer = textureGrad(tex, st, dx, dy).rgb;
    return mix(layer, textureGrad(tex, st + vec2(.94, 0.), dx, dy).rgb, max(0., 1. - 16.666667 * st.x));
  }
  vec3 sky(vec3 dir) {
    // Distant painted cumulus follows the slow offshore current. Keep
    // the upper night sky and the direction of the sun fixed in the world.
    float u = atan(-dir.z,dir.x)*.47746483 + .475;
    float v = clamp(asin(clamp(dir.y,-1.,1.))*1.25 + .048,.002,.984);
    vec2 st = vec2(.94*fract(u+seaWind.z),v);
    vec2 stars = vec2(.94*fract(u),v);
    vec3 tint = cloudPaint(sora,st);
    if (evening > .0) {
      vec3 dusk = cloudPaint(yoizora,st);
      if (v > .595) dusk = mix(dusk,cloudPaint(yoizora,stars),smoothstep(.595,.725,v));
      tint = mix(tint,dusk,evening);
    }
    vec3 blue = mix(vec3(.025, .294, .789), vec3(.048, .087, .28), evening);
    vec3 result = mix(tint, blue, smoothstep(.463, .695, dir.y));
    float s = clamp(dot(dir, sunDir), 0., 1.);
    return (result + vec3(1., .77, .49) * (pow(s, 56.) * .333 + smoothstep(.99985, .99992, s))) * exposureSky;
  }
`

// Use each eye’s current asymmetric projection, including for wrist crops.
// The street compositor and the full scene share exactly the same rays and paint.
export const skyRay = /* glsl */ `
  vec3 worldRay(vec2 xy) {
    vec2 axis = vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
    vec2 ray = (xy + projectionMatrix[2].xy)/axis;
    return vec3(ray,-1.) * mat3(viewMatrix);
  }`
export const skyColor = /* glsl */ `${clouds}
  uniform sampler2D cloudMap;
  vec3 paintSky(vec3 eye) {
    vec3 dir = normalize(eye);
    vec3 color = sky(dir);
    // Flatten the distant horizon, never the head pose. The upper
    // layer catches the sun through gaps in the lower layer.
    vec2 ray = dir.xz / max(.115, dir.y);
    vec2 origin = cameraPosition.xz;
    vec2 low = origin + ray * max(70.,590.-cameraPosition.y);
    vec2 high = origin + ray * max(70.,970.-cameraPosition.y);
    vec3 a = texture2D(cloudMap,low*vec2(.00042,.00074)-seaWind.xy).rgb;
    float b = texture2D(cloudMap,high*vec2(.00097,.00134)-2.*seaWind.xy).r;
    float density = a.r + .31*(b-.5);
    float veil = smoothstep(.543,.69,density) * smoothstep(.135,.50,dir.y);
    float rim = clamp(.5 + dot(a.gb-.5,sunDir.xz)*1.7,0.,1.);
    float light = smoothstep(.50,.92,dot(dir,sunDir));
    vec3 silver = mix(vec3(.43,.656,.91),vec3(1.,.955,.879),.54*rim+.46*light);
    vec3 twilight = mix(vec3(.096,.123,.32),vec3(.67,.247,.23),rim*light);
    vec3 haze = mix(silver,twilight,evening)*exposureSky;
    return mix(color,haze,veil*(.47+.14*rim));
  }`

const vertexShader = /* glsl */ `
  #include <common>
  #include <shadowmap_pars_vertex>
  #include <clipping_planes_pars_vertex>
  attribute vec4 pigment;
  ${faceVertex}
  uniform float tide;
  varying vec3 worldAt;
  varying vec2 texUV;
  varying vec4 paint;
  varying vec3 sash;
  varying vec3 roomAt;
  void main() {
    vec4 p = vec4(position, 1.);
    #ifdef NEIGHBOUR
      p.xyz = incline(p.xyz);
    #endif
    #ifdef USE_INSTANCING
      #ifdef TANK
        // Deform the living mesh in local space before the swimmer's own
        // trajectory. Fins follow the tail beat and trailing arms lag behind
        // the jelly's contraction. Rocks use the same light without flexing.
        float phase = dot(instanceMatrix[3].xz, vec2(.82, .492));
        if (pigment.a > .499) {
          float beat = 2.74*tide + phase;
          float tentacle = max(0., -position.z);
          float pulse = sin(beat-5.1*tentacle);
          p.xy *= 1.+ .15*pulse;
          p.z = p.z*(1.-.25*pulse) + .015*sin(beat-.83);
          p.x += tentacle*.119*sin(beat-8.3*tentacle);
          p.y += tentacle*.168*cos(beat-4.7*tentacle);
        } else if (pigment.a > .249) {
          float beat = 12.41*tide + phase + position.x*13.05;
          p.y += (.0032+.053*smoothstep(.0,.231,-p.x))*sin(beat);
          p.x += .008*sin(beat)*sin(beat)*smoothstep(.12,.22,-p.x);
        }
      #endif
      if (abs(pigment.a - 37./255.) < .001) {
        float h = max(0.,-position.z);
        float wind = 1.733*tide + dot(instanceMatrix[3].xz, vec2(.131,.048));
        float shiver = 5.88*tide + 8.61*position.x + 6.14*position.y - h*5.733;
        vec2 gust = vec2(.077*sin(wind-.57*h)+.069*cos(wind*1.723),
                         .058*sin(wind*.74+.88) + .067*cos(wind*.567-.88*h));
        vec2 curl = vec2(.034*sin(shiver),.024*cos(shiver*.78));
        p.xy += h*(h*gust+curl);
        p.z += .313*dot(p.xy-position.xy,p.xy-position.xy);
      }
      // Synchronous bend for the whole crown, a much smaller quiver per
      // spray. Use the same phase at all distances, anchored to the trunk.
      if (abs(pigment.a - 21./255.) < .001 && position.z > .098) {
        float phase = dot(instanceMatrix[3].xz, vec2(.39,.241)) + 1.73*tide;
        float bend = smoothstep(.024,6.,position.z);
        float flicker = dot(position.xyz,vec3(4.1,2.731,6.316))+3.12*tide;
        float wind = sin(phase + .48*position.y)*.046 + sin(.47*phase)*.028;
        p.xy += vec2(.918,.372)*(wind*bend + .011*sin(flicker));
      }
      p = instanceMatrix * p;
    #endif
    vec4 worldPosition = modelMatrix * p;
    vec4 mvPosition = viewMatrix * worldPosition;
    gl_Position = projectionMatrix * mvPosition;
    worldAt = worldPosition.xyz;
    texUV = uv;
    paint = pigment;
    sash = vec3(position.x, position.z, 0.);
    roomAt = vec3(position.x,position.z,-position.y);
    #ifdef USE_INSTANCING
      sash.z = dot(instanceMatrix[3].xz, vec2(.552, .737));
      // Smooth normals from the actual blown surface. Neighbouring triangles
      // share the same resolved normals even at the 2 pi seam of the bowl.
      if (abs(pigment.a - 35./255.) < .001) {
        float r = sqrt(max(0., 1. - uv.y*uv.y));
        sash = mat3(instanceMatrix)*vec3(r*cos(uv.x),r*sin(uv.x),uv.y);
      }
    #endif
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * worldPosition;
    #endif
    #include <clipping_planes_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <shadowmap_pars_fragment>
  #include <clipping_planes_pars_fragment>
  ${clouds}
  uniform sampler2D swatch, ink, swell, streetGrid;
  uniform vec3 busPos, busDir;
  #ifndef ROAD_PROBE
    uniform sampler2D mirrorMap;
    uniform vec4 mirrorCenter;
    uniform vec3 mirrorNormal;
    uniform mat4 mirrorView;
    uniform sampler2D poolMap;
    uniform mat4 poolProjection;
  #endif
  uniform float tide, falloff, contours, lamplight, houseLevel, hanabi, poolLevel;
  uniform sampler2D celebration;
  uniform vec3 sunTint, fill, horizon;
  uniform vec4 lamp[10];
  uniform vec3 soles[2];
  uniform vec3 warm[10];
  varying vec3 worldAt;
  varying vec2 texUV;
  varying vec4 paint;
  varying vec3 sash;
  varying vec3 roomAt;

  vec3 ripples(vec3 eye, vec3 body) {
    vec2 st = worldAt.xz * vec2(.01073, -.03042) + vec2(tide * .0035, 0.);
    float a = texture2D(swell, st).r;
    float b = texture2D(swell, st * 1.51 - vec2(0., tide * .0037)).r;
    vec3 norm = normalize(vec3((a - .48) * .215, 1., (b - .51) * .22));
    vec3 r = reflect(-eye, norm);
    float f = .15 + .54 * pow(clamp(1. - dot(eye, norm), 0., 1.), 5.);
    float sun = pow(max(dot(r, sunDir), 0.), 365.);
    vec3 base = body * mix(vec3(.80, .94, .98), vec3(.106, .119, .31), evening);
    float caps = texture2D(swell, worldAt.xz * vec2(.0171, -.0471) - vec2(0., tide * .00994)).r;
    float glints = smoothstep(.68, .86, a) * smoothstep(.79, .88, caps);
    vec3 fireworks = vec3(0.);
    if (hanabi>.5 && worldAt.y<.25 && worldAt.z>4.) {
      // The reflected angular panorama uses the eye mirrored below sea
      // level. Short wavelets broaden the vertical column under each star.
      vec2 uv = vec2(.5+atan(r.z,r.x)*.15915494, asin(clamp(r.y,-1.,1.))*.6366198);
      uv.y += (a-.5)*.071;
      vec2 shimmer = vec2(.003*(b-.5), .074*(caps-.21));
      vec3 trace = texture2D(celebration, uv).rgb;
      trace += .521*texture2D(celebration, uv+shimmer).rgb;
      trace += .235*texture2D(celebration, uv+2.15*shimmer).rgb;
      float depth = length(cameraPosition - worldAt);
      float steep = smoothstep(.035,.241,eye.y);
      float ripple = .121+.879*smoothstep(.092,.901,caps);
      fireworks = trace*(.329+.327*caps)*smoothstep(-.17,.013,uv.y)
          * mix(1., ripple, steep)/(1.+depth*.0021+steep*.562);
    }
    #ifndef ROAD_PROBE
    if (abs(worldAt.y-poolLevel)<.071 && abs(worldAt.x-44.56)<12. && abs(worldAt.z+200.)<13.8) {
      vec4 at = poolProjection*vec4(worldAt,1.);
      vec2 uv = .5+.5*at.xy/max(.001,at.w);
      vec2 gradient = vec2(a-.481, b-.48);
      vec2 jitter = vec2(.018,.071)*gradient;
      vec3 glimpse = texture2D(poolMap,uv+jitter).rgb;
      glimpse += .62*texture2D(poolMap,uv+.617*jitter).rgb;
      glimpse += .32*texture2D(poolMap,uv+2.178*jitter).rgb;
      float rim = min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
      float appear = smoothstep(.0,.035,rim) * (1.-smoothstep(20.,35.,distance(cameraPosition,worldAt)))
                    * smoothstep(.0,.14,eye.y)*(1.-smoothstep(.019,.071,abs(worldAt.y-poolLevel)))
                    * smoothstep(187.,197.,-worldAt.z) * (1.-smoothstep(10.,12.,abs(worldAt.x-44.56)));
      float ripple = .46+.47*pow(clamp(1.-eye.y,0.,1.),2.);
      vec3 green = mix(base*(.698+.427*a),glimpse*.516,ripple);
      vec3 creek = green+sunTint*.721*sun+vec3(.38,.48,.498)*glints;
      float archShade = smoothstep(193.,201.35,-worldAt.z);
      // Let the shadow of the span darken the sill, then open out to the
      // bluer moving water below the bridge. No hard reflection seam.
      vec3 outflow = mix(base * (.765 + .381 * a), sky(r), f) + sunTint * sun * 2.;
      return mix(outflow,mix(vec3(.025,.078,.083)*(.76+a*.31),creek,.28+.72*archShade),appear);
    }
    #endif
    return fireworks + mix(base * (.765 + .381 * a), sky(r), f) + sunTint * sun * 2.
        + mix(vec3(1.2, 1.66, 1.69), vec3(.138, .09, .043), evening) * glints;
  }

  void main() {
    #include <clipping_planes_fragment>
    #ifdef BROOK_PROBE
      if (worldAt.y < poolLevel-.001) discard;
    #endif
    vec3 eye = cameraPosition - worldAt;
    float d = max(.001, length(eye));
    eye /= d;
    vec3 n = normalize(cross(dFdx(worldAt), dFdy(worldAt)));
    float tag = floor(paint.a * 255. + .5);
    #ifdef TANK
      bool store = false;
      tag = mod(tag,64.);
    #else
      bool store = tag >= 64.;
      if (store) tag -= 64.;
    #endif
    bool lantern = tag == 34.;
    bool bell = tag == 35.;
    bool house = tag == 38. || tag == 43.;
    bool windowBay = tag == 28. || tag == 33. || lantern || bell || house;
    #ifdef SHOPWINDOW
      if ((!gl_FrontFacing && !windowBay) || (!lantern && d >= 16.)) discard;
    #else
      if (windowBay && (lantern || d < 16.)) discard;
    #endif
    if (windowBay) tag = bell ? 26. : lantern ? 18. : house ? tag - 20. : tag - 10.;
    if (bell) n = normalize(sash);
    vec3 color = sRGBTransferEOTF(vec4(paint.rgb, 1.)).rgb;
    vec2 du = dFdx(texUV), dv = dFdy(texUV);
    if (tag < 16.) {
      vec2 tile = vec2(mod(tag, 4.), 3. - floor(tag / 4.));
      vec2 coords = .25 * (tile + .003 + .994 * fract(texUV));
      color *= textureGrad(swatch, coords, du * .2485, dv * .2485).rgb * 1.124;
    } else if (tag == 16. || tag == 20.) {
      color *= textureGrad(ink, texUV, du, dv).rgb;
    }

    float sun = max(0., dot(n, sunDir));
    float shade = 1.;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow light = directionalLightShadows[0];
      vec4 sc = vDirectionalShadowCoord[0];
      float bias = light.shadowBias * (1. + 2.8 * (1. - sun));
      float edge = max(abs(sc.x - .5), abs(sc.y - .5));
      shade = mix(getShadow(directionalShadowMap[0], light.shadowMapSize,
           light.shadowIntensity, bias, light.shadowRadius, sc), 1., smoothstep(.443, .5, edge));
    #endif
    vec3 ambient = fill * (.92 + .347 * n.y);
    vec3 diffuse = sunTint * sun * shade;
    vec3 local = vec3(0.);
    vec3 reflected = vec3(0.);
    if (lamplight > .01 && d < 52.) {
      for (int j = 0; j < 10; ++j) {
        vec3 l = lamp[j].xyz - worldAt;
        float dist2 = dot(l,l);
        float strength = lamp[j].w * max(0., 1. - dist2 * .009);
        local += warm[j] * strength * (.24 + .76 * max(0., dot(n, normalize(l)))) / (1.6 + dist2);
        if (tag == 3. && strength > .001) {
          vec3 h = normalize(eye + normalize(l));
          reflected += warm[j] * strength * pow(max(0., dot(h, n)), 140.) * .139;
        }
      }
      local *= lamplight * (1. - smoothstep(28., 52., d));
    }
    if (evening > .34 && d > 28. && tag < 16.) {
      vec2 uv = (vec2(1170., 1080.) + vec2(worldAt.x, -worldAt.z)*1.5) / 2048.;
      vec4 lampPlane = texture(streetGrid, uv);
      float dz = lampPlane.w * 127.5 - worldAt.y;
      float gate = smoothstep(-.8, 1.6, dz) * (1.-smoothstep(6., 12., dz));
      local += lampPlane.rgb * gate * (.54 + .64*max(n.y,0.))*evening*evening*smoothstep(28.,52.,d);
    }
    if (evening > .62 && d < 86. && tag < 16.) {
      vec3 side = vec3(-busDir.z, 0., busDir.x);
      for (int k = 0; k < 2; k++) {
        float mirror = float(k)*2.-1.;
        vec3 beam = busPos + side*.782*mirror - worldAt;
        float r2 = dot(beam, beam);
        if(r2 < 675.) {
          vec3 aim = normalize(busDir + side*.078*mirror - vec3(0., .211, 0.));
          float spot = smoothstep(.863, .977, dot(aim, -normalize(beam)));
          float strength = 26. * evening * spot / (r2 + 3.5);
          local += vec3(1., .79, .49)*strength;
          if (tag == 3.) {
            vec3 h = normalize(eye + normalize(beam));
            reflected += vec3(1., .83, .53)*pow(max(0.,dot(h,n)), 69.)*strength*5.;
          }
        }
      }
    }
    // The three pools of bounced light in a shop are local to its two
    // counters and the service area. They remain visible across the street
    // without evicting any of the ten closest street lights.
    if (store && d < 24.) {
      vec3 a = roomAt - vec3(-1.91,2.13,1.989);
      vec3 b = roomAt - vec3(.828,2.13,-1.539);
      vec3 c = roomAt - vec3(-2.391,2.13,-2.03);
      vec3 e = roomAt - vec3(-2.51,1.986,4.101);
      float pool = 1.96/(1.4+dot(a,a)) + 1.75/(1.4+dot(b,b)) + 1.72/(1.4+dot(c,c)) + 1.21/(.96+dot(e,e));
      local += vec3(1.,.68,.38) * (.094+evening*.621)*pool*(1.-smoothstep(20.,24.,d));
    }
    // Tint the sky fill under deep eaves. Hold some cyan in walkways and
    // ambient blue in white plaster, even when the sun is behind the house.
    ambient += vec3(.004,.011,.042)*(1.-min(1.,sun*shade*1.86))*(1.-evening);
    vec3 lit = color * (ambient + diffuse + local);
    if (tag == 19.) {
      lit = ripples(eye, color);
      if (-worldAt.z > 207. && -worldAt.z < 231. && worldAt.x>28. && worldAt.x<57.) {
        float bank = smoothstep(207.,210.,-worldAt.z)*(1.-smoothstep(226.,230.,-worldAt.z));
        lit *= mix(vec3(1.),vec3(.36,.48,.514)+.261*sun*shade,bank);
      }
    } else if (tag == 17. || tag == 22.) {
      lit = color * (tag == 17. ? 1.108 + 1.721 * evening : 1.85 + .8 * evening);
    } else if (tag == 18. || tag == 23.) {
      // Window bays get a second, translucent interior pass. Opaque
      // shoji and the back of a solid front door stay intact.
      #ifndef SHOPWINDOW
        if (!gl_FrontFacing && tag == 18. && d < 16.) discard;
      #endif
      float value = clamp(texUV.y * .56 + .589, .47, 1.17);
      if (tag == 18.) {
        vec3 tint = color * mix(vec3(.42, .63, .78), vec3(.06, .155, .29), evening);
        lit = mix(tint * value, sky(reflect(-eye, n)), .19);
      } else {
        lit = mix(color * vec3(.387, .53, .65), vec3(2.31, 1.012, .343), evening) * value;
      }
    } else if (tag == 27.) {
      // Four bays on the distant shell. Keep the household pattern stable
      // between frames and across any number of camera orbits.
      float cell = (sash.x + 3.4) / 1.7;
      float number = floor(cell) + floor(sash.y/3.04)*7.;
      float open = fract(sin(sash.z + 31.672*number)*4375.52);
      float band = smoothstep(.09, .22, fract(cell)) * (1.-smoothstep(.81,.94,fract(cell)));
      float f = mix(band, .69, smoothstep(196., 460., d));
      vec3 amber = mix(vec3(.88,.35,.12), vec3(1.78,.92,.35), open);
      lit = color*(ambient+.25*diffuse) + amber * (.02+step(.47,open)*f*evening*evening);
    } else if (tag == 20.) {
      // Preserve dark numerals on a timetable under its own canopy lamp.
      lit = color * (min(vec3(.767), ambient + diffuse + local) + .166 + .812 * evening);
    } else if (tag == 37.) {
      float dyed = .842+.127*sin(12.235*sash.x-6.756*sash.y+1.86*tide);
      lit = color * (ambient*1.55 + .749*diffuse + local + .138 + .13*evening)*dyed;
    } else if (tag == 36.) {
      lit = color * (ambient * 1.701 + diffuse + local + .196);
    } else if (tag == 21.) {
      // Mottled colour breaks up the larger sprays of the middle LOD.
      // Trunk-local coordinates keep this pattern attached in the breeze.
      vec2 uv = roomAt.xz + vec2(.37,.814)*roomAt.y;
      float sap = texture2D(swell, uv*.24).r;
      float sunlit = smoothstep(.39,.64,sap);
      float rim = pow(max(0.,dot(-eye,sunDir)),2.) * (1. - evening);
      vec3 trans = sunTint * rim * (.013 + .14*sunlit) * shade;
      lit = color * (ambient * vec3(1.39, 1.43, 1.28) + diffuse * .88 + local + trans);
      lit *= mix(vec3(.762,.839,.893),vec3(1.158,1.13,1.064),sunlit);
    } else if (tag == 24.) {
      lit += color * ambient * .47;
    } else if (tag == 25.) {
      lit = color * sky(reflect(-eye, n));
      #ifndef ROAD_PROBE
        vec3 local = worldAt-mirrorCenter.xyz;
        float size = mirrorCenter.w;
        if (size > .01 && dot(local,local)<.16*size*size) {
          vec3 tangent = local - dot(local,mirrorNormal)*mirrorNormal;
          vec3 normal = normalize(tangent + sqrt(max(.001,.493*size*size - dot(tangent,tangent)))*mirrorNormal);
          vec3 ray = reflect(-eye,normal);
          vec4 v = mirrorView * vec4(ray,0.);
          vec2 sampleAt = .5 + .5*v.xy/max(.001,v.w);
          vec2 uv = min(sampleAt,1.-sampleAt);
          float edge = smoothstep(.008,.063,min(uv.x,uv.y));
          vec3 road = texture2D(mirrorMap,clamp(sampleAt,.001,.999)).rgb;
          lit = mix(color * sky(ray),road*vec3(.87,.946,1.)+vec3(.029,.033,.039),.97*edge*step(.02,v.w));
        }
      #endif
    } else if (tag == 26.) {
      float rim = pow(1. - abs(dot(eye, n)), 2.);
      lit = (.19 + .81 * rim) * sky(reflect(-eye, n)) + color * (.2 + rim + local * .65);
    }
    if (tag == 3. && evening > .62) {
      vec3 r = reflect(-eye, n);
      float gloss = mix(.08, .3, pow(1. - clamp(dot(n, eye), 0., 1.), 4.));
      lit += reflected * evening + gloss * evening * (.35 * sky(r) + local * vec3(.65, .53, .39));
    }
    #ifdef TANK
      // Water patterns follow world positions and the illumination from
      // overhead tank lights. The camera can leave them completely behind.
      vec2 bed = worldAt.xy + vec2(.243,.55)*worldAt.z;
      float rip = texture2D(swell,bed*.073 + vec2(.032,-.019)*tide).r;
      float glint = texture2D(swell,bed.yx*.102 + vec2(.026,.013)*tide).r;
      float network = smoothstep(.86,.99,1.-abs(glint+rip-1.143));
      float spot = .37 + .18*cos(3.813*worldAt.x + 1.763*glint) + .61*max(0.,n.y);
      if (tag < 16.) {
        vec3 teal = vec3(.57,.96,1.12);
        lit = color * (vec3(.31,.42,.57) + spot*teal*(.718 + .329*network));
        lit += vec3(.013,.062,.077)*network*spot;
      } else lit *= .93 - .27*evening;
    #endif
    if (contours > .5 && tag < 16. && n.y > .55) {
      float grad = fwidth(worldAt.y);
      float nearest = abs(fract(worldAt.y + .5) - .5);
      float idx = abs(fract(worldAt.y * .2 + .5) - .5) * 5.;
      float line = 1. - smoothstep(.15, 1., nearest / max(.001, grad));
      if (grad > .002) lit = mix(lit, vec3(.02, .29, .34), line * (idx < grad ? .92 : .53));
    }
    float air = exp(-pow(d * falloff, 1.27));
    float opacity = 1.;
    #ifdef CLERESTORY
      float facing = clamp(dot(eye,n),0.,1.);
      float pewter = pow(1.-facing,2.71);
      vec3 glitter = mix(sky(reflect(-eye,n)),sky(-eye),.57);
      float stained = smoothstep(.041,.321, max(color.r,color.b)-color.g + abs(color.r-color.g));
      opacity = .196 + .372*pewter + .33*stained;
      lit = mix(glitter, color*(.569 + ambient + local),.54+.207*stained)+.087*evening;
    #endif
    #ifdef LAGOON
      opacity = .271 + .604*pow(1.-max(0.,eye.y),3.34);
    #endif
    #ifdef SHOPWINDOW
      float paneEdge = pow(clamp(1.-dot(eye,n),0.,1.),3.);
      float solid = lantern ? 0. : smoothstep(10.25, 16., d);
      float stripe = .5+.5*cos(108.*texUV.x + .53*sin(texUV.y*16.));
      opacity = mix(.138 + .48*paneEdge + .017*stripe + .059*evening, 1., solid);
      vec3 sheen = mix(vec3(.051,.166,.193), sky(reflect(-eye,n)), .403+.46*paneEdge);
      lit = mix(sheen + vec3(.329,.184,.032)*evening,lit,solid);
      if (house) {
        // Keep the privacy screens. In the clear bays the curtain rails,
        // ceramics and the first few metres of the room are visible.
        float paper = step(22., tag);
        float panel = mix(.282,.783,paper) + .044*stripe;
        opacity = mix(mix(panel, .94, paneEdge), 1., solid);
        vec3 daylight = mix(sheen, vec3(.468,.487,.453), paper);
        vec3 lamp = mix(sheen + vec3(.228,.111,.029), vec3(1.716,.783,.261), paper);
        lit = mix(mix(daylight,lamp,evening), lit,solid);
      }
      if (!gl_FrontFacing && windowBay) {
        if (lantern || bell) discard;
        float paper = step(22., tag);
        opacity = mix(.057+.125*paneEdge, .77+.09*stripe, paper);
        lit = mix(sheen, vec3(.84,.8,.7)*(.78-.44*evening), paper);
      }
      if (bell) {
        vec3 reflectedRay = reflect(-eye,n);
        float edge = pow(clamp(1. - dot(n,eye),0.,1.),1.688);
        float spark = pow(max(0.,dot(reflectedRay,sunDir)),238.);
        float rim = .74*smoothstep(.63,.93,edge);
        vec3 light = sky(reflectedRay)*(.16+.67*edge) + sunTint*spark*1.17;
        vec3 stain = mix(color,vec3(1.,.775,.634),.171*evening);
        opacity = mix(.447+.532*edge,1.,solid);
        lit = stain*(ambient + local + .277 + rim) + light + vec3(.15,.155,.19)*rim;
      }
    #endif
    // Receive the two ankle contact shadows on the actual floor or stair.
    if (n.y > .62 && d < 12.) {
      for (int k = 0; k < 2; ++k) {
        vec3 foot = soles[k] - worldAt;
        float near = (1. - smoothstep(.065, .37, foot.y)) * smoothstep(-.04,.02,foot.y);
        lit *= 1. - .39 * near * (1. - smoothstep(.001, .07, dot(foot.xz,foot.xz)));
      }
    }
    gl_FragColor = vec4(mix(horizon, lit, air) * houseLevel, opacity);
    #include <colorspace_fragment>
  }
`

export function cityArt(st, world, textures, signal, walk, motion) {
  const { scene, renderer, camera } = st
  const sun = new T.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(st.vista ? 768 : 2048)
  sun.shadow.radius = 1.09
  scene.add(sun, sun.target)
  const dome = new T.PlaneGeometry(2, 2)
  const make = value => ({ value })
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.lights),
    sora: make(textures.sora), yoizora: make(textures.yoizora),
    seaWind: make(new T.Vector3()), cloudMap: make(cloudField()),
    swatch: make(textures.surfaces), ink: make(textures.lettering), swell: make(textures.ripples),
    contours: make(0), tide: make(0), evening: make(0), sunDir: make(new T.Vector3()), exposureSky: make(1),
    sunTint: make(new T.Vector3()), fill: make(new T.Vector3()), horizon: make(new T.Vector3()), falloff: make(0),
    hanabi: make(0), celebration: make(null),
    houseLevel: make(1), lamplight: make(0), streetGrid: make(lanternField(world)),
    poolMap: make(null), poolLevel: make(-1000), poolProjection: make(new T.Matrix4()),
    mirrorMap: make(null), mirrorView: make(new T.Matrix4()),
    mirrorNormal: make(new T.Vector3()), mirrorCenter: make(new T.Vector4(0,0,0,0)),
    busPos: make(new T.Vector3(0, -100, 0)), busDir: make(new T.Vector3(1, 0, 0)),
    soles: make([new T.Vector3(0,-1000,0), new T.Vector3(0,-1000,0)]),
    lamp: make(Array.from({ length: 10 }, () => new T.Vector4())),
    warm: make(Array.from({ length: 10 }, () => new T.Color())),
  }
  const dots = lightPoints(scene, world, uniforms)
  const buses = [...motion.actors.values()].filter(a => a.id.startsWith('windbus-'))
  const material = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
    side: T.DoubleSide, clipping: true, lights: true, shadowSide: T.DoubleSide })
  const resident = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
    defines: { NEIGHBOUR: 1 }, side: T.DoubleSide, clipping: true, lights: true, shadowSide: T.DoubleSide })
  const surface = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
    defines: { LAGOON: 1 }, transparent: true, depthWrite: false, clipping: true, lights: true })
  const canopy = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
    defines: { CLERESTORY: 1 }, transparent: true, depthWrite: false, clipping: true,
    lights: true, side: T.DoubleSide, forceSinglePass: true })
  const tank = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
    defines: { TANK: 1 }, side: T.DoubleSide, clipping: true, lights: true, shadowSide: T.DoubleSide })
  const glass = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader,
    defines: { SHOPWINDOW: 1 }, transparent: true, depthWrite: false, clipping: true, lights: true,
    side: T.DoubleSide, forceSinglePass: true })
  const sky = new T.Mesh(dome, new T.ShaderMaterial({
    uniforms, depthWrite: false, depthTest: true,
    vertexShader: `${skyRay}
      varying vec3 eye;
      void main() {
        eye = worldRay(position.xy);
        gl_Position = vec4(position.xy,1.,1.);
      }`,
    fragmentShader: `${skyColor}
      varying vec3 eye;
      void main() {
        gl_FragColor = vec4(paintSky(eye), 1.);
        #include <colorspace_fragment>
      }`,
  }))
  sky.frustumCulled = false
  sky.renderOrder = 999
  // Vista writes sky and streets together. Mirror views still use this mesh.
  if (!st.vista) scene.add(sky)
  const windowDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
  windowDepth.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec4 pigment;\nvarying float pane;\n' +
      shader.vertexShader.replace('void main() {', 'void main() { pane = pigment.a * 255.;')
    shader.fragmentShader = 'varying float pane;\n' + shader.fragmentShader.replace('void main() {',
      'void main() { if(abs(pane-18.)<.25 || abs(pane-23.)<.25 || abs(pane-26.)<.25 || abs(pane-28.)<.25 || abs(pane-33.)<.25 || abs(pane-34.)<.25 || abs(pane-35.)<.25 || abs(pane-38.)<.25 || abs(pane-43.)<.25) discard;')
  }
  signal.addEventListener('abort', () => {
    windowDepth.dispose()
    sky.material.dispose()
    dome.dispose()
    tank.dispose()
    resident.dispose()
    surface.dispose()
    canopy.dispose()
    uniforms.streetGrid.value.dispose()
    uniforms.cloudMap.value.dispose()
    for (const tex of Object.values(textures)) { tex.dispose(); tex.image.close?.() }
  }, { once: true })

  let span = 0, last = -1
  const lights = world.lights.map(([x, y, z, tint, strength]) => ({
    p: new T.Vector3(x, z, -y), tint: new T.Color('#' + tint), intensity: strength * .058, d: 0,
  }))
  const interiors = new Map()
  for (const [x, y, z, col, strength, , address] of world.interiors ?? []) {
    if (!interiors.has(address)) interiors.set(address, [])
    interiors.get(address).push({
      p: new T.Vector3(x, z, -y), tint: new T.Color('#' + col), intensity: strength * .032,
    })
  }
  let chamber = '', mist = 0
  function weather(id) {
    const [, time, sky, direction, power, tint, fill, haze, falloff] = skies[id]
    uniforms.evening.value = time
    uniforms.exposureSky.value = sky
    uniforms.sunDir.value.set(...direction).normalize()
    uniforms.sunTint.value.set(...tint).multiplyScalar(power / Math.PI)
    uniforms.fill.value.set(...fill)
    uniforms.horizon.value.set(...haze)
    mist = falloff
    uniforms.falloff.value = mist
    dots.visible = time > .48
    span = 0
    last = -1
    renderer.shadowMap.needsUpdate = true
  }

  const ctr = new T.Vector3()
  const prev = new T.Vector3(1e6, 0, 0)
  function update(t, game, focus, forced, contours) {
    uniforms.contours.value = contours ? 1 : 0
    uniforms.tide.value = t
    // Both layers tile at integer multiples, including over a long session.
    uniforms.seaWind.value.set((t*.0021)%1, (t*.00123)%1, (t*.00112)%1)
    const rangeToCentre = camera.position.distanceTo(focus)
    // Air between the orbit camera and the focus is outside the town.
    uniforms.falloff.value = game ? mist : mist / (1 + rangeToCentre / 242.)
    if (game && uniforms.evening.value > .62) {
      let best = Infinity
      for (const a of buses) {
        const [x,y,z,angle, ,pitch] = a.pose
        const distance = (x-camera.position.x)**2 + (y+camera.position.z)**2
        if (distance >= best) continue
        const c = Math.cos(pitch)
        uniforms.busDir.value.set(Math.cos(angle)*c, Math.sin(pitch), -Math.sin(angle)*c)
        uniforms.busPos.value.set(x, z+.826, -y).addScaledVector(uniforms.busDir.value, 4.196)
        best = distance
      }
    } else uniforms.busPos.value.set(0,-100,0)
    const scale = game ? 37 : T.MathUtils.clamp(camera.position.distanceTo(focus) * .69, 29, 742)
    const width = game ? scale : 2 ** (Math.ceil(Math.log2(scale) * 3) / 3)
    if (game) {
      camera.getWorldDirection(ctr).multiplyScalar(13).add(camera.position)
      ctr.y = camera.position.y
    } else ctr.copy(focus)
    const relocate = sun.target.position.distanceTo(ctr) > width * .114
    if (relocate || span !== width || forced) {
      span = width
      const range = width * 3 + 135
      sun.target.position.copy(ctr)
      sun.position.copy(ctr).addScaledVector(uniforms.sunDir.value, range * .46)
      const cam = sun.shadow.camera
      Object.assign(cam, { near: 1, far: range, top: width, bottom: -width, right: width, left: -width })
      cam.updateProjectionMatrix()
      sun.shadow.bias = -.000122 * width / 37 * 245 / range
      renderer.shadowMap.needsUpdate = true
    }
    if ((t - last > (st.vista ? .24 : .073) && game) || t - last > .4 || forced) {
      last = t
      renderer.shadowMap.needsUpdate = true
    }
    // Only light the room being visited. Street lamps keep their own
    // exposure so changing the hour never leaves the player in the dark.
    const location = camera.position
    const house = game && walk.address(location.x, location.z)
    const floor = house ? Math.floor((location.y - house.origin[2]) / 3.04) : -1
    const inside = house && floor >= 0 && floor < house.levels
    const room = inside ? house.id + '/' + floor : ''
    if (forced || room !== chamber || prev.distanceToSquared(location) > 2.25) {
      chamber = room
      prev.copy(location)
      const evening = uniforms.evening.value
      const nearby = inside ? (interiors.get(house.id) ?? []).filter(l =>
        Math.floor((l.p.y - house.origin[2]) / 3.04) === floor) : lights
      const glow = inside ? 1 : evening > .34 ? evening ** 2 : 0
      uniforms.lamplight.value = glow
      if (glow) {
        if (!inside) {
          for (const light of lights) light.d = light.p.distanceToSquared(prev)
          lights.sort((a, b) => a.d - b.d)
        }
        for (let j = 0; j < 10; j++) {
          const light = nearby[j]
          if (!light) {
            uniforms.lamp.value[j].set(0, 0, 0, 0)
            continue
          }
          uniforms.lamp.value[j].set(...light.p, light.intensity)
          uniforms.warm.value[j].copy(light.tint)
        }
      }
    }
  }
  weather('azur')
  function dim(active, dt, seated) {
    const level = uniforms.houseLevel
    const target = active ? .102 : 1
    const prevLevel = level.value
    level.value = !seated || Math.abs(prevLevel-target)<.001 ? target :
      T.MathUtils.lerp(prevLevel,target,1-Math.exp(-5.13*dt))
    return level.value !== prevLevel
  }
  return { material, resident, sky, windowDepth, tank, surface, canopy, glass, weather, update, sun, dim }
}
