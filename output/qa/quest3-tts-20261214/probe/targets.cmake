add_executable(mate-probe ../probe.cpp)
target_link_libraries(mate-probe PRIVATE qwen-core)
link_ggml_backends(mate-probe)

add_executable(live-probe ../live.cpp)
target_link_libraries(live-probe PRIVATE qwen-core aaudio)
link_ggml_backends(live-probe)
