// Pane.xy is in street-view coordinates, +X right and +Y down. The mask
// spans the physical panel. Do not scale the ray or move the room behind it.
float opacity = saturate(GlassOpacity) * Pane.z;
// Existing street display windows can reach 1.03. Only tagged instances
// use the opening texture, and their gain was decoded before room sampling.
if (Pane.z < .5 || WindowData.w < 1.1)
    return float4(Interior,opacity);

float2 size = clamp(float2(MaskWidth,MaskHeight),.1,1.);
float2 offset = clamp(float2(MaskX,-MaskY),-1.,1.);
float2 q = (saturate(Pane.xy)-.5*(1.-size)*(1.+offset))/size;
float style = floor(clamp(MaskStyle,0.,2.)+.5);
float2 texels = q*239.;
float2 gx = ddx(texels), gy = ddy(texels);
float level = min(3.,.5*log2(max(1.,max(dot(gx,gx),dot(gy,gy)))));
float2 uv = (float2(256.*style,0.)+8.5+saturate(q)*239.)/float2(1024.,256.);
float3 mask = Texture2DSampleLevel(OpeningMask,OpeningMaskSampler,uv,level).rgb;
if (any(q<0.) || any(q>1.)) mask = float3(0.,0.,0.);

// Linear R = clear area, G = metal edge, B = contact shadow.
// Opaque blanks keep the room from leaking around the metal panel.
float3 cover = float3(.012,.023,.035)*(1.-.55*mask.b) + float3(.069,.095,.117)*mask.g;
return float4(lerp(cover,Interior,mask.r),lerp(1.,opacity,mask.r));

