// Qwen3-TTS Quest probe. All times on the headset, no playback or network calls.
#include "qwen.h"
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>
#include <sys/resource.h>
using Clock = std::chrono::steady_clock;
static double now_ms() {return std::chrono::duration<double,std::milli>(Clock::now().time_since_epoch()).count();}
static long peak_kib() { rusage u{}; getrusage(RUSAGE_SELF, &u); return u.ru_maxrss; }
#include "audio.h"
struct Chunk { double ready; int samples; };
struct Turn {
    double start, stopAt = -1;
    std::vector<float> pcm;
    std::vector<Chunk> chunks;
    bool cancelAfterStart = false; Playback* playback=nullptr;
};
static bool cancelled(void* ctx) {
    auto& t=*static_cast<Turn*>(ctx);
    return t.stopAt >= 0 && now_ms()>=t.stopAt;
}
static bool chunk(const float* data,int count,void* ctx) {
    auto& t=*static_cast<Turn*>(ctx);
    const double now=now_ms();
    if(cancelled(ctx)) return false;
    if(t.cancelAfterStart && t.chunks.empty()) t.stopAt=now+100;
    t.chunks.push_back({now-t.start,count});
    t.pcm.insert(t.pcm.end(),data,data+count); if (t.playback) t.playback->feed(data,count);
    return true;
}
static std::vector<float> loadpcm(const char *name) {
    std::ifstream file(name, std::ios::binary | std::ios::ate);
    if(!file || file.tellg()<=0) std::exit(2);
    std::vector<float> pcm(size_t(file.tellg())/sizeof(float));
    file.seekg(0); file.read((char*)pcm.data(),pcm.size()*sizeof(float));
    if(!file) std::exit(2);
    return pcm;
}
static void require(bool ok) {
    if(!ok) {fprintf(stderr,"Error: %s\n",qt_last_error()); std::exit(3);}
}
int main(int argc, char** argv) {
    if(argc!=4) return 1;
    setvbuf(stdout,nullptr,_IOLBF,0);
    auto raw=loadpcm("raw.pcm"), padded=loadpcm("padded.pcm");
    std::ifstream ref("ref.txt"); std::string transcript;
    if(!std::getline(ref,transcript) || transcript.empty()) return 2;
    qt_init_params init{};
    qt_init_default_params(&init);
    init.talker_path=argv[1]; init.codec_path=argv[2]; init.device=argv[3];
    double begin=now_ms();
    auto* model=qt_init(&init);
    require(model!=nullptr);
    printf("{\"initMs\":%.2f,\"peakKiB\":%ld}\n",now_ms()-begin,peak_kib());
    qt_voice_ref original{}, extended{};
    std::string tag,mode,lang,text;
    int limit;
    while(std::cin>>tag>>mode>>lang>>limit && std::getline(std::cin,text)) {
        if(tag.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_-")!=std::string::npos || limit<1 || limit>150) return 4;
        if(text.size()<2) return 4;
        if(mode!="raw" && mode!="direct" && !original.ref_spk_emb) {
            begin=now_ms();
            require(qt_extract_voice_ref(model,raw.data(),(int)raw.size(),&original)==QT_STATUS_OK);
            double first=now_ms();
            if(raw.size()!=padded.size())
                require(qt_extract_voice_ref(model,padded.data(),(int)padded.size(),&extended)==QT_STATUS_OK);
            printf("{\"referenceMs\":%.2f,\"paddedReferenceMs\":%.2f,\"peakKiB\":%ld}\n",first-begin,now_ms()-first,peak_kib());
        }
        qt_tts_params p{};
        qt_tts_default_params(&p);
        p.text=text.c_str()+1; p.lang=lang.c_str(); p.seed=27; p.max_new_tokens=limit;
        if(mode=="raw") {
            p.ref_audio_24k=raw.data(); p.ref_n_samples=(int)raw.size(); p.ref_text=transcript.c_str();
        } else if(mode!="direct") {
            p.ref_spk_emb=original.ref_spk_emb; p.ref_spk_dim=original.ref_spk_dim;
            if(mode!="vector") {
                const auto& codes=(mode=="original" || !extended.ref_codes)? original : extended;
                p.ref_text=transcript.c_str(); p.ref_codes=codes.ref_codes; p.ref_T=codes.ref_T;
            }
        }
        Turn t{}; t.pcm.reserve(300000); t.chunks.reserve(160);
        t.cancelAfterStart=mode=="interrupt";
        p.on_chunk=chunk; p.on_chunk_user_data=&t;
        p.cancel=cancelled; p.cancel_user_data=&t;
        fprintf(stderr,"[Probe] %s\n",tag.c_str());
        Playback out; t.start=now_ms(); if(mode=="live"){t.playback=&out;out.open(t.start);}
        if(mode=="early") t.stopAt=t.start+100;
        auto status=qt_synthesize(model,&p,nullptr);
        double end=now_ms(); out.close();
        if(status!=QT_STATUS_CANCELLED) require(status==QT_STATUS_OK);
        printf("{\"id\":\"%s\",\"mode\":\"%s\",\"status\":%d,\"totalMs\":%.2f,\"cancelLagMs\":%.2f,\"peakKiB\":%ld,\"chunks\":[",tag.c_str(),mode.c_str(),status,end-t.start,t.stopAt<0?-1:end-t.stopAt,peak_kib());
        bool first=true;
        for(auto &c:t.chunks) {printf("%s[%.2f,%d]",first?"":",",c.ready,c.samples);first=false;}
        puts("]}");
        if(!t.pcm.empty()) {
            std::ofstream dest(tag+".f32",std::ios::binary);
            dest.write((const char*)t.pcm.data(),t.pcm.size()*sizeof(float));
            if(!dest) return 5;
        }
    }
    qt_voice_ref_free(&extended); qt_voice_ref_free(&original); qt_free(model);
    return 0;
}
