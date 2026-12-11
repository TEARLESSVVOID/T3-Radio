fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'T3-radio'
author 'TEARLESSVVOID'
description 'T3-Radio - 完全自研的 FiveM 无线电台通信系统'
version '0.1.0'

shared_scripts {
  'config/config.lua',
  'config/channels.lua',
  'shared/protocol.lua',
  'shared/radio_util.lua',
}

client_scripts {
  'client/nui.lua',
  'client/main.lua',
  'client/ptt.lua',
}

server_scripts {
  'server/channels.lua',
  'server/relay.lua',
  'server/main.lua',
}

ui_page 'web/index.html'

files {
  'web/index.html',
  'web/css/*.css',
  'web/js/*.js',
  'web/js/audio/*.js',
}
