fx_version 'cerulean'
game 'gta5'
lua54 'yes'
node_version '22'

name 't3-radio'
author 'T3-Radio'
description 'T3-Radio 自研语音通信'
version '0.1.0'

shared_script 'shared/config.lua'

client_scripts {
  'client/main.lua',
}

server_scripts {
  'server/voice_processing/backend.js',
}

ui_page 'client/index.html'

files {
  'client/index.html',
  'client/ui.js',
  'client/adpcm.js',
  'client/capture-worklet.js',
  'client/playback-worklet.js',
  'server/voice_processing/ambe.js',
  'server/voice_processing/ambe-codec.js',
  'server/voice_processing/ambe-pipeline.js',
  'server/voice_processing/ambe.wasm',
}
