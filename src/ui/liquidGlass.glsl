uniform sampler2D room;
uniform mat4 glassProjection;
uniform vec3 glassStyle; // transmission, blur, edge highlights
uniform vec2 extent;
uniform vec2 angle;
uniform float night;
uniform float reading;

// The rim is measured in canvas pixels. A reading pane has a narrower
// bevel and a quieter centre; both treatments use the same optics.
vec4 glass(sampler2D ink, vec2 uv) {
  vec2 sheet = vec2(textureSize(ink, 0));
  vec2 size = extent.x > 0. ? extent : sheet;
  vec2 p = (uv-1.)*sheet + .5*size;
  vec2 local = .5 + p/size;
  float radius = min(mix(77.,54.,reading), .5*min(size.x,size.y)-18.);
  vec2 q = abs(p)-.5*size+vec2(18.)+radius;
  float inside = radius-length(max(q,0.))-min(max(q.x,q.y),0.);
  float aa = max(.55, .6*fwidth(inside));
  if (inside < -18.) return vec4(0.);
  vec2 n = sign(p)*max(q,0.) / max(.01,length(max(q,0.)));
  float lip = 1.-smoothstep(0.,mix(35.,25.,reading),inside);
  vec2 bend = n*lip*lip*mix(41.,33.,reading)/sheet;
  vec4 ray = glassProjection * vec4(uv-.5-bend,0.,1.);
  vec2 at = .5+.5*ray.xy/max(ray.w,.001);
  vec2 fringe = .05*(glassProjection*vec4(bend,0.,0.)).xy/max(ray.w,.001);
  float lod = mix(2.45, .52, lip) * (2. * glassStyle.y);
  vec3 light = textureLod(room,at,lod).rgb;
  light.r = textureLod(room,at-fringe,lod).r;
  light.b = textureLod(room,at+fringe,lod).b;
  float luma = dot(light,vec3(.213,.715,.072));
  vec3 tint = mix(vec3(.019,.034,.060),vec3(.009,.017,.038),night);
  vec3 base = tint + light*vec3(.44,.54,.65)/(1.+(3.65+1.9*reading)*luma);
  // Vary the amount of filtered room light, independently of the ink.
  // At the midpoint retain the original tint and legibility compensation.
  float transmission = glassStyle.x * 2.;
  base = mix(tint, base, min(1., transmission));
  base = mix(base, light, max(0., transmission - 1.));
  float sweep = local.x-.46*local.y+angle.x*.65+angle.y*.38;
  float sky = 1.-smoothstep(.0,.48,abs(sweep+.16));
  float shine = 1.-smoothstep(.0,.22,abs(sweep-.71));
  float glint = max(sky,shine);
  float facing = abs(dot(n, normalize(vec2(-.60,.8)+angle*.56)));
  float band = 1.-smoothstep(2.,5.5,abs(inside-8.));
  float rim = 1.-smoothstep(2.3-aa,2.3+aa,inside);
  vec3 pearl = mix(vec3(.63,.91,1.),vec3(1.,.86,.75),local.x);
  base += (1.-.57*night)*(
    (1.-.60*reading)*(vec3(.039,.058,.078)*sky*local.y + vec3(.052,.039,.057)*shine*(1.-local.y))
    + 2.*glassStyle.z*(pearl*(lip*(.048+.085*glint) + rim*(.11+.39*glint+.38*facing))
    + band*(.022+.18*glint)*vec3(.74,.88,1.)));
  vec4 top = texture2D(ink,uv);
  vec3 color = mix(base,top.rgb,top.a);
  float alpha = smoothstep(-aa,aa,inside);
  float shadow = .31*smoothstep(-17.,1.,inside)*(.76-.46*n.y);
  float opacity = 1.-.06*min(1.,transmission)*(1.-top.a);
  return vec4(mix(vec3(.003,.011,.024),color,alpha),mix(shadow,opacity,alpha));
}
