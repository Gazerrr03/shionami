// Orthographic field sheets for the surveyor's book. Stream the same
// little-endian vertex and index buffers as the walkable world. Nothing
// here allocates Blender objects or takes the GPU away from an exposure.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

namespace {
struct V {
    float x,y,z,u,v;
    std::uint8_t red,green,blue,kind;
};
static_assert(sizeof(V)==24);
struct Pos { float x,y,z; };
Pos operator-(Pos p, Pos q) { return {p.x-q.x,p.y-q.y,p.z-q.z}; }
Pos cross(Pos a, Pos b) {
    return {a.y*b.z-b.y*a.z,a.z*b.x-b.z*a.x,a.x*b.y-b.x*a.y};
}
float unit(float v) { return std::max(0.f,std::min(1.f,v)); }
float rgb(float a) { return std::max(0.f,std::min(255.f,a)); }
struct Color {
    float r,g,b;
    Color operator*(float f) const { return {r*f,g*f,b*f}; }
    Color operator+(Color c) const { return {r+c.r,g+c.g,b+c.b}; }
};
Color mix(Color a,Color b,float t) { return a*(1-t)+b*t; }
struct Pixel {
    std::uint8_t r,g,b,k;
    Color color() const { return {float(r),float(g),float(b)}; }
};
Pixel pigment(Color c,int k) {
    return {std::uint8_t(rgb(c.r)),std::uint8_t(rgb(c.g)),std::uint8_t(rgb(c.b)),std::uint8_t(k)};
}
enum { Sea=19, Grass=14, Leaf=21, Glass=18, Sky=255, Pane=23, Bulb=17, Ridge=4 };
struct Draw {
    int width, height;
    float left, top, ppm, nearX, farX;
    bool elevation;
    std::vector<float> z;
    std::vector<Pixel> paint;
    std::vector<Pos> projected;
    std::vector<float> ground;
    std::vector<std::uint16_t> coast;

    Draw(int w,int h,float x,float y,float scale,float cut,float depth) :
        width(w),height(h),left(x),top(y),ppm(scale),nearX(cut),farX(cut-depth),
        elevation(depth>0),z(w*h,-10000.f),paint(w*h,Pixel{0,0,0,Sky}),ground(w,float(h)) {}

    Pos project(float x,float y,float h) const {
        if (elevation) return {(y-left)*ppm,(top-h)*ppm,x};
        return {(x-left)*ppm,(top-y)*ppm,h};
    }
    void triangle(Pos a,Pos b,Pos c,Color base,int tag,int layer) {
        const auto ab=b-a,ac=c-a;
        auto n=cross(ab,ac);
        if (std::abs(n.z)<.0002f) return;
        if (elevation) {
            if (std::min({a.z,b.z,c.z})>nearX || std::max({a.z,b.z,c.z})<farX) return;
        } else if (std::max({a.z,b.z,c.z})<-.25f && tag!=Sea) return;
        const int x0=std::max(0,int(std::floor(std::min({a.x,b.x,c.x}))));
        const int x1=std::min(width-1,int(std::floor(std::max({a.x,b.x,c.x}))));
        const int y0=std::max(0,int(std::floor(std::min({a.y,b.y,c.y}))));
        const int y1=std::min(height-1,int(std::floor(std::max({a.y,b.y,c.y}))));
        if (x0>x1 || y0>y1) return;
        float inv=1.f/n.z;
        float dx=ac.y*inv,dy=-ac.x*inv,ex=-ab.y*inv,ey=ab.x*inv;
        float az=(n.z<0?-1.f:1.f)*ppm;
        float sx=n.x*az,sy=n.y*az,sz=std::abs(n.z);
        float sun=(-sx*.587f-sy*.4f+sz*.73f)/std::sqrt(sx*sx+sy*sy+sz*sz);
        float shine=.78f+.36f*sun;
        if(tag==Leaf || layer==1) {
            base=mix(base,{118,165,104},.217f);
            shine=.83f+.37f*sun;
        }
        if(tag==Glass || tag==Pane) base=mix(base,{105,173,195},.6f);
        if(tag==Grass) base=mix(base,{165,190,117},.26f);
        if(tag==Bulb) shine=1.12f;
        if(layer==2 && (tag==Ridge || tag==0)) base=mix(base,{83,106,135},.137f);
        Pixel ink=pigment(base*shine,layer==5 ? 254 : tag);
        for (int y=y0;y<=y1;++y) {
            float mu=(x0+.5f-a.x)*dx+(y+.5f-a.y)*dy;
            float nu=(x0+.5f-a.x)*ex+(y+.5f-a.y)*ey;
            for (int x=x0;x<=x1;++x,mu+=dx,nu+=ex) {
                if (mu<-.00002f || nu<-.00002f || mu+nu>1.00002f) continue;
                float depth=a.z+ab.z*mu+ac.z*nu;
                if (elevation && (depth>nearX || depth<farX)) continue;
                int i=y*width+x;
                // Base plan and the hardscape share the same terrain top.
                if (depth>=z[i]) { z[i]=depth; paint[i]=ink; }
            }
        }
    }

    // The dashed datum on a plan is a genuine vertical plane through
    // this scene. Fill the section below its road and terrain crossings.
    void transect(Pos a,Pos b,Pos c) {
        if (std::min({a.z,b.z,c.z})>nearX || std::max({a.z,b.z,c.z})<nearX) return;
        Pos cut[3];
        int count=0;
        for (int j=0;j<3;++j) {
            if ((a.z<=nearX)!=(b.z<=nearX)) {
                const float t=(nearX-a.z)/(b.z-a.z);
                cut[count++]={a.x+t*(b.x-a.x),a.y+t*(b.y-a.y),nearX};
            }
            auto tmp=a; a=b; b=c; c=tmp;
        }
        if (count!=2) return;
        Pos p=cut[0],q=cut[1];
        if (p.x>q.x) std::swap(p,q);
        if (q.x-p.x<.00001f) return;
        for (int x=std::max(0,int(p.x));x<std::min(width,int(q.x)+1);x++) {
            const float y=p.y+unit((x+.5f-p.x)/(q.x-p.x))*(q.y-p.y);
            ground[x]=std::min(ground[x],y);
        }
    }

    void draw(const V* raw,const std::uint32_t* faces,int points,int count,
              const float* transform,int layer) {
        const float ox=transform[0],oy=transform[1],oz=transform[2];
        const float c=std::cos(transform[3]),s=std::sin(transform[3]);
        projected.resize(points);
        for (int j=0;j<points;++j) {
            float x=raw[j].x*transform[4],y=raw[j].y*transform[5];
            projected[j]=project(ox+x*c-y*s,oy+y*c+x*s,oz+raw[j].z*transform[6]);
        }
        for (int j=0;j<3*count;j+=3) {
            auto i=faces[j],k=faces[j+1],l=faces[j+2];
            const V &a=raw[i],&b=raw[k],&d=raw[l];
            Pos p=projected[i],q=projected[k],r=projected[l];
            if (elevation && layer==3) transect(p,q,r);
            triangle(p,q,r,{(a.red+b.red+d.red)/3.f,(a.green+b.green+d.green)/3.f,
                           (a.blue+b.blue+d.blue)/3.f},a.kind,layer);
        }
    }

    float level(int x,int y) const {
        return z[std::clamp(y,0,height-1)*width+std::clamp(x,0,width-1)];
    }
    float occlusion(int x,int y,float h,int reach) const {
        float sum=0.f;
        for(int dx:{-reach,reach}) for(int dy:{-reach,reach})
            sum+=unit((level(x+dx,y+dy)-h)*(.55f*ppm/reach));
        return sum*.25f;
    }
    float shadow(int x,int y,float h) const {
        // Window of 18 metres, pointing northwest. The terrain's own
        // height contributes to the penumbra along every retaining wall.
        float high=0;
        for(int k=1;k<=int(ppm*18);k+=1+k/6) {
            const float t=float(k)/ppm;
            const float a=level(x-k,y-int(.677f*k));
            high=std::max(high,(a-h-t*1.287f)/(.18f*t+.16f));
            if (high>.994f) return 1.f;
        }
        return high;
    }
    // Three units per pixel on an eight-neighbour chamfer grid. Strokes
    // follow the actual shape of a breakwater even at a tile boundary.
    void measure() {
        if (elevation) return;
        const auto far=std::uint16_t(25*ppm*3);
        coast.resize(z.size());
        for (int y=0;y<height;y++) for (int x=0;x<width;x++) {
            int i=y*width+x;
            int d=(paint[i].k>=254 || paint[i].k==Sea || z[i]<-.003f)?far:0;
            if (x) d=std::min(d,coast[i-1]+3);
            if (y) {
                d=std::min(d,coast[i-width]+3);
                if(x) d=std::min(d,coast[i-width-1]+4);
                if(x+1<width) d=std::min(d,coast[i-width+1]+4);
            }
            coast[i]=std::uint16_t(d);
        }
        for (int y=height-1;y>=0;y--) for (int x=width-1;x>=0;x--) {
            int i=y*width+x,d=coast[i];
            if (x+1<width) d=std::min(d,coast[i+1]+3);
            if (y+1<height) {
                d=std::min(d,coast[i+width]+3);
                if(x) d=std::min(d,coast[i+width-1]+4);
                if(x+1<width) d=std::min(d,coast[i+width+1]+4);
            }
            coast[i]=std::uint16_t(d);
        }
    }
    Color sea(int x,int y,float shade) const {
        const float v=top-(y+.5f)/ppm,u=left+(x+.5f)/ppm;
        const float swell=.5f+.26f*std::sin(.032f*u+.072f*v)+.24f*std::sin(.117f*v-.0081f*u);
        const float wave=std::sin(v*3.1f-.014f*u+.58f*std::sin(.731f*u+v));
        const float shallow=unit((v+490.f)/676.f);
        Color c=mix({38,125,166},{92,198,202},shallow*.93f);
        c=c*(.966f+.083f*swell+.015f*wave);
        const float gap=coast[y*width+x]/(3.f*ppm);
        const float t=unit(1.f-gap/22.f);
        const float foam=.242f*unit(1.45f-gap)+.176f*unit(1.f-std::abs(gap-3.74f-.63f*wave)*1.84f)
                       +.111f*unit(1.f-std::abs(gap-9.86f-swell)*1.26f);
        return mix(mix(c,{141,230,204},t*t*.47f),{222,252,241},foam)*(1.f-.25f*shade);
    }
    Color plan(int x,int y,int i) const {
        auto k=paint[i].k;
        auto h=z[i];
        auto lake=k==Sea || k==Sky || h<-.003f;
        if (lake && h<0) h=0;
        const float shade=shadow(x,y,h);
        if (lake) return sea(x,y,shade);
        Color col=paint[i].color();
        const float ao=occlusion(x,y,h,2)*.643f+occlusion(x,y,h,std::max(3,int(ppm*1.266f)))*.357f;
        col=mix(col,{42,71,108},shade*.391f+ao*.243f);
        float r=col.r,g=col.g,b=col.b;
        float gray=r*.29f+g*.56f+b*.15f;
        col=mix({gray,gray,gray},col,1.092f);
        col=mix(col,{249,233,194},.076f);
        return {col.r*1.035f+4.5f,col.g*1.013f+6.f,col.b*.985f+7.5f};
    }
    Color profile(int x,int y,int i) const {
        float altitude=top-(y+.5f)/ppm;
        if(y+.5f>=ground[x] && altitude>=-2.f) {
            float a=(y-ground[x])/ppm;
            if (a<.276f) return {55,66,72};
            if (a<.704f) return {209,147,100};
            return mix({207,190,148},{244,232,200},unit(a/64.f));
        }
        if(altitude<=0.f || paint[i].k==Sea)
            return mix({61,148,178},{161,213,216},unit(-altitude*.35f));
        const Color sky{252,249,237};
        if(paint[i].k==Sky) return sky;
        const float d=nearX-z[i];
        Color c=paint[i].color();
        if(d<.131f) return mix(c,{42,58,75},.49f);
        const float air=std::min(.86f,.051f+.79f*unit(d/(nearX-farX)));
        return mix(c,{230,240,236},air);
    }
    void flush(std::uint8_t* dest,int x0,int y0,int w,int h,int samples) const {
        for(int j=0;j<h;j++) for(int k=0;k<w;k++) {
            Color total{0,0,0};
            for(int sy=0;sy<samples;sy++) for(int sx=0;sx<samples;sx++) {
                int x=x0+k*samples+sx,y=y0+j*samples+sy;
                int i=y*width+x;
                total=total+(elevation?profile(x,y,i):plan(x,y,i));
            }
            Pixel c=pigment(total*(1.f/(samples*samples)),0);
            *dest++=c.r; *dest++=c.g; *dest++=c.b;
        }
    }
};
}

extern "C" {
    void* field(int width,int height,float x,float y,float s,float cut,float depth) {
        return new Draw(width,height,x,y,s,cut,depth);
    }
    void render(void* buffer,void* bytes,int verts,int faces,float* transform,int layer) {
        auto p=static_cast<const V*>(bytes);
        auto t=reinterpret_cast<const std::uint32_t*>(p+verts);
        static_cast<Draw*>(buffer)->draw(p,t,verts,faces,transform,layer);
    }
    void sheet(void* buffer,void* pixels,int x0,int y0,int w,int h,int aa) {
        static_cast<Draw*>(buffer)->measure();
        static_cast<Draw*>(buffer)->flush(static_cast<std::uint8_t*>(pixels),x0,y0,w,h,aa);
    }
    void contour(void* buffer,float* heights,int n,int samples) {
        const auto& d=*static_cast<Draw*>(buffer);
        for(int i=0;i<n;++i) {
            const float t=d.ground[i*samples+samples/2];
            heights[i]=std::max(0.f,d.top-t/d.ppm);
        }
    }
    void drop(void* buffer) { delete static_cast<Draw*>(buffer); }
}
