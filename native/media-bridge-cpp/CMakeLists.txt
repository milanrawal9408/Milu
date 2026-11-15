cmake_minimum_required(VERSION 3.20)
project(MiluMediaBridgeCpp LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(media-bridge main.cpp)

# Windows Runtime / C++/WinRT linking
target_link_libraries(media-bridge PRIVATE
    windowsapp.lib
)

set_target_properties(media-bridge PROPERTIES
    OUTPUT_NAME "media-bridge"
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_SOURCE_DIR}/../../resources"
)
