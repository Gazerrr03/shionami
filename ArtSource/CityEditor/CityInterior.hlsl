// The atlas layout and the five room faces + three cutouts follow
// ArtSource/RainInteriors/InteriorGlass.hlsl. One sample for the closest
// wall, three samples for the premultiplied layers. No texture per building.
// Pane = street-facing UV, front mask, phase. WindowData = cm, cm, style, gain.
if (Pane.z < 0.5) return float3(0,0,0);
float2 sizeCm = max(WindowData.xy, float2(1.0,1.0));
float variant = clamp(floor(WindowData.z+0.5),0.0,7.0);
float style = fmod(variant,4.0);
float2 paneUV = saturate(Pane.xy);
float3 N = normalize(float3(Outward.xy,0) + float3(1e-7,0,0));
float3 R = cross(N,float3(0,0,1));
float3 V = normalize(ToEye);
float facing = max(0.0001,dot(V,N));

// A ribbon gets equal-width openings. The room behind each opening always
// has the atlas aspect ratio. Wider/taller rooms grow uniformly in XYZ.
// The clear aperture crops this room on all axes, never stretches it.
float roomH = max(280.0,sizeCm.y);
float bays = max(1.0,floor(sizeCm.x/(1.5*roomH)+0.75));
float span = sizeCm.x/bays;
roomH = max(roomH,span/1.5);
float2 roomSize = float2(1.5,1.0)*roomH;
float2 aperture = float2(span,sizeCm.y);
float tileX = paneUV.x*bays;
float bay = min(floor(tileX),bays-1.0);
float phase = frac(saturate(Pane.w)*0.9999 + bay*0.618034);
float2 localUV = float2(tileX-bay,paneUV.y);
float2 cropOffset = float2(0.26+0.48*phase,0.37);
float2 uv = saturate((localUV*aperture + (roomSize-aperture)*cropOffset)/roomSize);
float2 dir = float2(-dot(V,R),V.z)*float2(3.2/4.2,3.2/2.8)*DepthScale/facing;
float2 tile = float2(fmod(style,2.0),floor(style*.5))*2048.0+16.0;

float2 t = lerp(uv,1.0-uv,step(0.0,dir))/max(abs(dir),float2(1e-7,1e-7));
float depth = min(1.0,min(t.x,t.y));
float2 hit = saturate(uv+dir*depth);
float2 coord = hit;
float4 rect = float4(0,0,1152,768);
if (depth < 1.0) {
    if (t.x <= t.y) {
        coord = float2(dir.x>0 ? 1-depth : depth,hit.y);
        rect = float4(dir.x>0 ? 1616 : 1184,0,400,768);
    } else {
        coord = float2(hit.x,dir.y>0 ? 1-depth : depth);
        rect = float4(1184,dir.y>0 ? 800 : 1216,832,384);
    }
}
// Derive the footprint before the room resets at the next opening. Select
// the wall mip from the continuous hit position. Gutters are 16 pixels.
float2 footprint = paneUV*sizeCm/roomSize*float2(1152,768);
float2 gx = ddx(footprint), gy = ddy(footprint);
float lod = min(4.0,.5*log2(max(1.0,max(dot(gx,gx),dot(gy,gy)))));
float2 hitUV = (tile+rect.xy+.5+coord*(rect.zw-1.0))/4096.0;
float3 wallPos = float3(hit,depth)*float3(1152.0,768.0,400.0);
float3 wx = ddx(wallPos), wy = ddy(wallPos);
float wallLod = min(4.0,.5*log2(max(1.0,max(dot(wx,wx),dot(wy,wy)))));
#define LL59_SAMPLE(U,L) ((variant>=4.0)?Texture2DSampleLevel(AtlasV2,AtlasV2Sampler,U,L):Texture2DSampleLevel(Atlas,AtlasSampler,U,L))
float3 result = LL59_SAMPLE(hitUV,wallLod).rgb;
float mid = (style==0 ? 1.87 : (style==3 ? 1.65 : 1.98))/3.2;
float nearD = (style==0 ? .45 : (style==1 ? 1.09 : (style==2 ? .74 : .89)))/3.2;
float topD = (style==0 ? .67 : (style==1 ? 1.46 : (style==2 ? .94 : .19)))/3.2;
float2 q = uv + dir*mid;
float4 plate = LL59_SAMPLE((tile+float2(.5,800.5)+saturate(q)*float2(1151,767))/4096.0,lod);
result = (depth>=mid) ? result*(1.0-plate.a)+plate.rgb : result;
q = uv + dir*nearD;
q.y = (q.y-1.0)*(2.8/1.52)+1.0;
plate = LL59_SAMPLE((tile+float2(.5,1600.5)+saturate(q)*float2(1151,415))/4096.0,lod);
result = (depth>=nearD && q.y>=0.0) ? result*(1.0-plate.a)+plate.rgb : result;
q = uv + dir*topD;
q.y *= (2.8/1.94);
plate = LL59_SAMPLE((tile+float2(1184.5,1632.5)+saturate(q)*float2(831,383))/4096.0,lod);
result = (depth>=topD && q.y<=1.0) ? result*(1.0-plate.a)+plate.rgb : result;

#undef LL59_SAMPLE
// A dark joint and reveal belong to the actual aperture, not the cropped image.
float2 edgeCm = min(localUV,1.0-localUV)*aperture;
float edgeDist = min(edgeCm.x,edgeCm.y);
float2 fw = clamp(fwidth(paneUV*sizeCm)*.5,.20,1.4);
float joint = smoothstep(1.5-fw.x,1.5+fw.x,edgeCm.x)*smoothstep(1.5-fw.y,1.5+fw.y,edgeCm.y);
float reveal = lerp(.43,1.0,smoothstep(0.0,8.5,edgeDist));
float graze = pow(1.0-saturate(facing),3.1);
float3 glazing = float3(.016,.036,.065)*(.043+.92*graze);
float gain = max(0.0,WindowData.w)*Radiance*(.93+.14*phase);
return glazing + lerp(float3(.005,.009,.013), result*(reveal*(1.0-.94*graze)*gain),joint);
