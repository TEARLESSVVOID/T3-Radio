-- T3-Radio 主配置（客户端 / 服务端共用）
-- 修改后重启资源生效。
-- 信号塔：config/SignalTowers.lua
-- 频道表：config/channel.lua

Config = Config or {}

-- 语音通信
Config.Voice = {
    defaultChannel = '1',   -- 进服默认频道
    pttKey = 'CAPITAL',     -- 按键说话
}
