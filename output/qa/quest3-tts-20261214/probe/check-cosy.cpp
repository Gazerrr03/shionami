// Header-only contract check for the Android cross-compile, not a synthesis test.
#include "cosyvoice.h"
#include <type_traits>
using AudioOutput = bool(*)(const float*,uint32_t,void*);
using Synthesis = bool(*)(cosyvoice_tts_context_t,const char*,float,AudioOutput,void*);
static_assert(std::is_same_v<cosyvoice_tts_audio_callback_t, AudioOutput>);
static_assert(std::is_same_v<decltype(&cosyvoice_tts_zero_shot_stream), Synthesis>);
static_assert(std::is_same_v<decltype(&cosyvoice_tts_cross_lingual_stream), Synthesis>);
