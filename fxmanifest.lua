fx_version 'cerulean'
game 'gta5'
lua54 'yes'
node_version '22'

name 't3-radio'
author 'T3-Radio'
description 'T3-Radio 自研语音通信'
version '0.1.0'

shared_scripts {
  'config/config.lua',
  'config/SignalTowers.lua',
  'config/channel.lua',
  'config/emote.lua',
}

client_scripts {
  'client/cl_emote.lua',
  'client/cl_main.lua',
}

server_scripts {
  'server/sv_auth.lua',
  'server/sv_codeplug.js',
  'server/voice_processing/sv_backend.js',
}

ui_page 'client/ui/cl_ui.html'

files {
  'client/ui/cl_ui.html',
  'client/ui/cl_sounds.js',
  'client/ui/cl_radio.js',
  'client/ui/cps/*',
  'client/ui/cps/**/*',
  'client/ui/fonts/*',
  'client/ui/fonts/**/*',
  'client/ui/models/*',
  'client/ui/models/**/*',
  'client/ui/sounds/*',
  'client/ui/sounds/**/*',
  'client/audio/cl_audio.js',
  'client/audio/cl_adpcm.js',
  'client/audio/cl_capture-worklet.js',
  'client/audio/cl_playback-worklet.js',
  'server/voice_processing/ambe.js',
  'server/voice_processing/ambe-codec.js',
  'server/voice_processing/ambe-pipeline.js',
  'server/voice_processing/ambe.wasm',
}
