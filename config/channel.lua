-- T3-Radio 频道预设表
-- 目前作为区域 / 频道数据源，供后续电台界面与权限逻辑使用；
-- 语音后端当前按频道 ID 字符串转发，不依赖本文件。

Config = Config or {}

Config.Zones = {
	{
		name = 'Statewide',
		nacIds = { '141', '110' },
		channels = {
			{
				name = 'DISP',
				type = 'conventional',
				frequency = 154.755,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 54, visibleToNacs = { 141 } },
			},
			{
				name = 'C2C',
				type = 'trunked',
				frequency = 856.1125,
				frequencyRange = { 856.000, 859.000 },
				coverage = 500,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 25, visibleToNacs = { 141 } },
			},
			{
				name = '10-1',
				type = 'conventional',
				frequency = 154.785,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 47, visibleToNacs = { 141 } },
			},
			{
				name = 'OPS-1',
				type = 'conventional',
				frequency = 154.815,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 40, visibleToNacs = { 141 } },
			},
		},
	},
	{
		name = 'Los Santos',
		nacIds = { '141' },
		channels = {
			{
				name = 'DISP',
				type = 'conventional',
				frequency = 460.250,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { visibleToNacs = { 141 } },
			},
			{
				name = 'C2C',
				type = 'trunked',
				frequency = 460.325,
				frequencyRange = { 460.325, 462.325 },
				coverage = 250,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 25, visibleToNacs = { 141 } },
			},
			{
				name = '10-1',
				type = 'conventional',
				frequency = 460.275,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 47, visibleToNacs = { 141 } },
			},
			{
				name = 'OPS-1',
				type = 'conventional',
				frequency = 462.450,
				allowedNacs = { '50' },
				scanAllowedNacs = { '141' },
				gps = { color = 40, visibleToNacs = { 141 } },
			},
		},
	},
	{
		name = 'Blaine County',
		nacIds = { '141' },
		channels = {
			{
				name = 'DISP',
				type = 'conventional',
				frequency = 155.070,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 52, visibleToNacs = { 141 } },
			},
			{
				name = 'C2C',
				type = 'trunked',
				frequency = 155.220,
				frequencyRange = { 155.220, 157.220 },
				coverage = 250,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 25, visibleToNacs = { 141 } },
			},
			{
				name = '10-1',
				type = 'conventional',
				frequency = 155.100,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 47, visibleToNacs = { 141 } },
			},
			{
				name = 'OPS-1',
				type = 'conventional',
				frequency = 157.350,
				allowedNacs = { '141' },
				scanAllowedNacs = { '110', '200' },
				gps = { color = 40, visibleToNacs = { 141 } },
			},
		},
	},
}

-- ------------------------------------------------------------
-- 频道 ID 与索引
-- 客户端和服务端都用这几个函数生成 / 查找频道，保证两侧一致。
-- ------------------------------------------------------------
local function slug(value)
	return (tostring(value or ''):gsub('%s+', ''):gsub('[^%w_%-]', '-'))
end

function Config.channelId(zoneName, channelName)
	return slug(zoneName) .. '-' .. slug(channelName)
end

-- 展平成一条条可加入的频道：[{ id, zoneIndex, chanIndex, zone, name, frequency, ... }]
function Config.buildChannels()
	local list = {}
	for zi, zone in ipairs(Config.Zones) do
		for ci, channel in ipairs(zone.channels) do
			list[#list + 1] = {
				id = Config.channelId(zone.name, channel.name),
				zoneIndex = zi,
				chanIndex = ci,
				zone = zone.name,
				name = channel.name,
				frequency = channel.frequency,
				type = channel.type,
				coverage = channel.coverage,
				allowedNacs = channel.allowedNacs,
				scanAllowedNacs = channel.scanAllowedNacs,
				nacIds = zone.nacIds,
			}
		end
	end
	return list
end

function Config.findChannel(id)
	for _, entry in ipairs(Config.buildChannels()) do
		if entry.id == id then return entry end
	end
	return nil
end

-- 某个区域里的频道列表，供界面上下切换
function Config.zoneChannels(zoneIndex)
	local out = {}
	for _, entry in ipairs(Config.buildChannels()) do
		if entry.zoneIndex == zoneIndex then out[#out + 1] = entry end
	end
	return out
end
