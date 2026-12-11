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
-- 频道名与频率来自 config/channel.lua 的 Config.Zones。
-- channels 字段仅为旧版兼容保留，界面已经改为按区域读取。
-- ------------------------------------------------------------
Config.Voice = {
	channels = { '1', '2', '3', '4', '5', '6', '7', '8' },
	requirePower = true,
	zoneIndex = 1,            -- 开机默认区域
	channelIndex = 1,         -- 开机默认频道
	scanDwellMs = 1600,       -- 扫描每个频道的停留时间
	emergencyHoldMs = 9000,   -- 紧急呼叫最长保持时间
	batteryStart = 100,       -- 开机电量（%）
	batteryDrainPerMin = 0.35,-- 开机状态下每分钟掉电（%）
	volumes = {               -- 0 ~ 1
		voice = 0.85,           -- 语音音量
		sfx = 0.9,              -- 音效音量
		radio3d = 0.45,         -- 3D 衰减强度（0 = 不衰减）
	},
	gain = {
		mic = 1.0,              -- 上行增益
		noiseGate = 0.008,      -- 静噪门限，低于此值视为底噪
	},
}

-- ------------------------------------------------------------
-- 频道权限
-- 客户端只申请，放行由服务端 sv_auth.lua 决定。
-- NAC 是 P25 里的网络接入码，这里当作“谁有资格用这个频道”。
-- ------------------------------------------------------------
Config.permissions = {
	enabled          = true,
	requireToken     = true,          -- 加入频道时必须带上 Config.authToken
	bypassAce        = 't3radio.admin',-- 拥有该 ACE 权限的玩家可用所有频道
	defaultNacs      = { '141' },     -- 没接职业系统时的默认 NAC
	joinCooldownMs   = 500,           -- 同一玩家两次申请的最小间隔
	-- QBX / QBCore：有框架就取职业名，没装则返回 nil 走 defaultNacs
	getJob           = function(src)
		local ok, player = pcall(function() return exports.qbx_core:GetPlayer(src) end)
		if ok and player and player.PlayerData and player.PlayerData.job then
			return player.PlayerData.job.name
		end
		return nil
	end,
	jobNacs          = {
		-- 执法：141
		police    = { '141' },
		lspd      = { '141' },
		sheriff   = { '141' },
		bcso      = { '141' },
		sasp      = { '141' },
		sahp      = { '141' },
		trooper   = { '141' },
		-- 医疗：110
		ambulance = { '110' },
		ems       = { '110' },
		doctor    = { '110' },
		-- 消防：200
		fire      = { '200' },
		safr      = { '200' },
		-- 调度：两套都放行
		dispatch  = { '141', '110' },
		doj       = { '141', '110' },
	},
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
