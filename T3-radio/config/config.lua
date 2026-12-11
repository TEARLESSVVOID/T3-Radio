-- T3-Radio 核心配置
-- 只保留运行参数；频道表在 config/channels.lua

Config = {}

-- 调试日志
Config.Debug = false

-- 默认按键：玩家可在「设置 > 按键绑定 > FiveM」中修改
Config.Keybinds = {
  ptt = 'LMENU',
  menu = 'F5',
}

Config.Radio = {
  startPowered = false,
  defaultChannel = 1,
  defaultVolume = 6,
  txTimeoutMs = 60000, -- 单次发射上限，防止卡键长期占频
}

-- 自研语音链路参数：采集、编码、传输、解码全部在 NUI 与服务器事件中完成
Config.Audio = {
  sampleRate = 8000, -- 窄带语音，ADPCM 4 bit/样本
  frameMs = 20,
  framesPerPacket = 4,
  jitterMs = 120,
  maxPacketBytes = 512, -- base64 后的单包上限
  vad = {
    enabled = true,
    thresholdDb = -38,
    hangMs = 240,
  },
}

-- 服务器转发限流（按每个发射者计算）
Config.Net = {
  maxPacketsPerSecond = 60,
  maxBytesPerSecond = 8192,
}
