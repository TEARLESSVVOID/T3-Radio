-- 客户端 / 服务器共享的协议常量
-- 事件名集中在这里，避免各处硬编码字符串

T3Radio = T3Radio or {}

T3Radio.Name = 'T3-radio'
T3Radio.Version = '0.1.0'

T3Radio.Events = {
  -- 客户端 -> 服务器
  Join = 't3radio:sv:join',
  Leave = 't3radio:sv:leave',
  Ptt = 't3radio:sv:ptt',
  Audio = 't3radio:sv:audio',

  -- 服务器 -> 客户端
  State = 't3radio:cl:state',
  Roster = 't3radio:cl:roster',
  PttResult = 't3radio:cl:pttResult',
  Talker = 't3radio:cl:talker',
  AudioDown = 't3radio:cl:audio',
  Notice = 't3radio:cl:notice',
}

-- 音频包格式：base64( [version:1][format:1][seq:2][payload...] )
T3Radio.Packet = {
  Version = 1,
  FormatAdpcm = 1,
  FormatImbe = 2, -- 预留：后续接自研 IMBE/AMBE 声码器
}
