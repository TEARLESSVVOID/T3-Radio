-- ============================================================
-- T3-Radio 配置文件
-- 修改后重启资源生效。
-- 频道预设：config/channel.lua
-- 信号塔坐标：config/SignalTowers.lua
-- ============================================================

Config = {}

-- ------------------------------------------------------------
-- 连接参数
-- 当前语音由 FXServer 内置 Node 后端处理，不依赖外部语音服务器；
-- 以下地址、端口、令牌保留给后续外部部署或远程调度使用。
-- ------------------------------------------------------------
Config.serverAddress  = '127.0.0.1'   -- 语音服务地址，默认本机
Config.serverPort     = 7777          -- 语音服务端口
Config.authToken      = 't3-radio-local' -- 访问令牌，正式开服前请更换
Config.dispatchNacId  = '3A7'           -- 调度标识（3 位十六进制）

-- ------------------------------------------------------------
-- 运行选项
-- ------------------------------------------------------------
Config.checkForUpdates = true         -- 启动时检查更新
Config.healthCheck     = true         -- 开启健康检查
Config.logLevel        = 3            -- 日志等级：0 错误 / 1 警告 / 2 精简 / 3 正常 / 4 调试 / 5 详细

-- ------------------------------------------------------------
-- 频道列表
-- ------------------------------------------------------------
Config.Voice = {
	channels = { '1', '2', '3', '4', '5', '6', '7', '8' },
	requirePower = true,
}

-- ------------------------------------------------------------
-- 按键绑定
-- 值为 FiveM 键位名；留空表示不绑定，交给玩家自行设置。
-- ------------------------------------------------------------
Config.controls = {
	talkRadioKey       = 'CAPITAL',   -- 按键说话
	toggleRadioKey     = 'F6',        -- 显示 / 隐藏电台
	closeRadioKey      = 'BACK',      -- 关闭电台界面
	powerBtnKey        = '',          -- 电源键
	channelUpKey       = 'PRIOR',     -- 上一个频道
	channelDownKey     = 'NEXT',      -- 下一个频道
	zoneUpKey          = '',          -- 上一个区域
	zoneDownKey        = '',          -- 下一个区域
	menuUpKey          = '',          -- 菜单上移
	menuDownKey        = '',          -- 菜单下移
	menuLeftKey        = '',          -- 菜单左移
	menuRightKey       = '',          -- 菜单右移
	menuHomeKey        = '',          -- 菜单主页
	menuBtn1Key        = '',          -- 菜单功能键 1
	menuBtn2Key        = '',          -- 菜单功能键 2
	menuBtn3Key        = '',          -- 菜单功能键 3
	emergencyBtnKey    = '',          -- 紧急按钮
	styleUpKey         = '',          -- 样式切换 +
	styleDownKey       = '',          -- 样式切换 -
	voiceVolumeUpKey   = '',          -- 语音音量 +
	voiceVolumeDownKey = '',          -- 语音音量 -
	sfxVolumeUpKey     = '',          -- 音效音量 +
	sfxVolumeDownKey   = '',          -- 音效音量 -
	volume3DUpKey      = '',          -- 3D 音量 +
	volume3DDownKey    = '',          -- 3D 音量 -

	softKey1Key        = 'Z',         -- 软键 1：电源
	softKey2Key        = 'X',         -- 软键 2：频道 -
	softKey3Key        = 'C',         -- 软键 3：频道 +
	softKey4Key        = 'V',         -- 软键 4：扫描
	softKey5Key        = 'B',         -- 软键 5：菜单
}
