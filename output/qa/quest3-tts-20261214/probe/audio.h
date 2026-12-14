#include <aaudio/AAudio.h>
#include <atomic>
#include <array>
#include <thread>
#include <algorithm>
// A single bounded utterance. The consumer never waits for synthesis in an audio callback.
struct Playback {
    std::vector<float> samples = std::vector<float>(150*1920);
    std::atomic<int> published{0};
    std::atomic<bool> finished{false};
    std::atomic<bool> invalid{false};
    double start=0;
    std::thread send;
    void feed(const float* src,int n) {
        int p=published.load();
        if(p+n>(int)samples.size()) {invalid=true; return;}
        for(int j=0;j<n;++j) {
            float x=src[j];
            if(!std::isfinite(x)||std::abs(x)>.8f) { invalid=true; return; }
            samples[p+j]=x*.35f;
        }
        published.store(p+n);
    }
    void open(double time) {
        start=time;
        send=std::thread([this]{
            AAudioStreamBuilder* b=nullptr;
            AAudioStream* s=nullptr;
            if(AAudio_createStreamBuilder(&b)!=AAUDIO_OK) {fprintf(stderr,"[Output] No builder\n");return;}
            AAudioStreamBuilder_setDirection(b,AAUDIO_DIRECTION_OUTPUT);
            AAudioStreamBuilder_setFormat(b,AAUDIO_FORMAT_PCM_FLOAT);
            AAudioStreamBuilder_setChannelCount(b,1);
            AAudioStreamBuilder_setSampleRate(b,24000);
            AAudioStreamBuilder_setSharingMode(b,AAUDIO_SHARING_MODE_SHARED);
            AAudioStreamBuilder_setUsage(b,AAUDIO_USAGE_GAME);
            auto err=AAudioStreamBuilder_openStream(b,&s);
            AAudioStreamBuilder_delete(b);
            if(err!=AAUDIO_OK||!s) {fprintf(stderr,"[Output] Open failed %s\n",AAudio_convertResultToText(err));return;}
            const int rate=AAudioStream_getSampleRate(s);
            if(rate!=24000 || AAudioStream_getChannelCount(s)!=1 || AAudioStream_getFormat(s)!=AAUDIO_FORMAT_PCM_FLOAT) {AAudioStream_close(s);return;}
            // Wait until the device has generated 1.84 s. This is the test's explicit prebuffer policy.
            while(published<44160 && !finished && !invalid) std::this_thread::sleep_for(std::chrono::milliseconds(2));
            if(invalid || published<=0) {AAudioStream_close(s);return;}
            int index=0;
            while(index<published&&std::abs(samples[index])<.009f*.35f) ++index;
            if(index>=published) {AAudioStream_close(s);return;}
            // Trim silence except for a short lead-in.
            int begin=std::max(0,index-1920);

            int offset=begin, starves=0; bool starved=false;
            double requested=now_ms()-start, onset=-1;
            int64_t pos=0,nanos=0; int count=0;
            err=AAudioStream_requestStart(s);
            while(err==AAUDIO_OK && !invalid && now_ms()-start<20000) {
                const bool done=finished.load();
                const int n=std::min(480,published.load()-offset);
                if(n<=0) {
                    if(done) break;
                    if(!starved) starves++;
                    starved=true;
                    std::this_thread::sleep_for(std::chrono::milliseconds(2)); continue;
                }
                starved=false;
                int wrote=AAudioStream_write(s,&samples[offset],n,300000000);
                if(wrote<0) {err=wrote;break;}
                offset+=wrote;
                if(AAudioStream_getTimestamp(s,CLOCK_MONOTONIC,&pos,&nanos)==AAUDIO_OK && pos>0) {
                    ++count;
                    if(pos>=index-begin && onset<0) onset=nanos/1.0e6-start+double(index-begin-pos)*1000/rate;
                }
            }
            for(int i=0;i<100 && pos<offset-begin;++i) {
                std::this_thread::sleep_for(std::chrono::milliseconds(5));
                AAudioStream_getTimestamp(s,CLOCK_MONOTONIC,&pos,&nanos);
            }
            fprintf(stderr,"[Output] status=%d rate=%d threshold=44160 trim=%d requestMs=%.2f onsetMs=%.2f stamps=%d frames=%d xruns=%d emptyEvents=%d produced=%d\n",(int)err,rate,begin,requested,onset,count,offset-begin,AAudioStream_getXRunCount(s),starves,published.load());
            AAudioStream_requestStop(s);
            AAudioStream_close(s);
        });
    }
    void close() {finished=true;if(send.joinable()) send.join();}
};
