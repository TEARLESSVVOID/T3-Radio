-- T3-Radio 客户端主逻辑
-- 电台状态、区域/频道、扫描、菜单、音量、3D 声像、电池与信号强度都在这里，
-- NUI 只负责画屏幕和收集鼠标点击。

local function now()
	return GetGameTimer()
end

local radio = {
	on = false,
	visible = true,
	focus = false,
	rid = '',
	zoneIndex = (Config.Voice and Config.Voice.zoneIndex) or 1,
	chanIndex = (Config.Voice and Config.Voice.channelIndex) or 1,
	entry = nil,
	scan = false,
	tx = false,
	rx = false,
	emergency = false,
	battery = (Config.Voice and Config.Voice.batteryStart) or 100,
	rssi = 0,
	tower = 0,
	volume = {
		voice = Config.Voice.volumes.voice,
		sfx = Config.Voice.volumes.sfx,
		radio3d = Config.Voice.volumes.radio3d,
	},
	metrics = { rx = 0, tx = 0, lost = 0, peers = 0, transcode = false },
	codeplug = nil,
	profile = nil,
	cpsOpen = false,
	cpsZones = {},
	cpSkin = nil,
	tot = 60,
	txInhibit = false,
	scanDwell = 1600,
	powerUpZone = 1,
	powerUpChannel = 1,
}

local menu = { open = false, stack = {}, cursor = 1 }
local totTimer = nil
local scanThread = nil
local lastJoinAt = 0

-- ------------------------------------------------------------ 推送

local function zoneEntry(zi)
	local list = radio.cpsZones or {}
	for _, item in ipairs(list) do
		if tonumber(item.index) == zi then return item end
	end
	return nil
end

local function zoneEnabled(zi)
	local item = zoneEntry(zi)
	return not (item and item.enabled == false)
end

local function zoneAlias(zi)
	local item = zoneEntry(zi)
	if item and item.alias and item.alias ~= '' then return item.alias end
	local zone = Config.Zones[zi]
	return zone and zone.name or ''
end

local function push(message)
	SendNUIMessage(message)
end

local function channelList()
	if not zoneEnabled(radio.zoneIndex) then return {} end
	return Config.zoneChannels(radio.zoneIndex)
end

local function channelScannable(_entry)
	return true
end

local function currentChannel()
	local list = channelList()
	return list[radio.chanIndex]
end

local function menuScreen()
	if not menu.open then return { open = false } end
	local top = menu.stack[#menu.stack]
	if not top then return { open = false } end
	return {
		open = true,
		title = top.title,
		cursor = menu.cursor,
		items = top.items,
		depth = #menu.stack,
	}
end

local function pushState()
	push({
		type = 'state',
		on = radio.on,
		visible = radio.visible,
		focus = radio.focus,
		rid = radio.rid,
		zoneIndex = radio.zoneIndex,
		chanIndex = radio.chanIndex,
		zone = zoneAlias(radio.zoneIndex),
		channel = radio.entry and radio.entry.id or '',
		alias = radio.entry and radio.entry.name or 'NO CH',
		frequency = radio.entry and radio.entry.frequency or 0,
		scan = radio.scan,
		tx = radio.tx,
		rx = radio.rx,
		emergency = radio.emergency,
		battery = math.floor(radio.battery + 0.5),
		rssi = radio.rssi,
		tower = radio.tower,
		volume = radio.volume,
		metrics = radio.metrics,
		menu = menuScreen(),
	})
end

local function toast(text, kind)
	push({ type = 'toast', text = text, kind = kind or 'info' })
end

-- ------------------------------------------------------------ 频道

local function requestJoin(id)
	if not id then return end
	if Config.Voice and Config.Voice.requirePower and not radio.on then
		toast('电台未开机', 'warn')
		return
	end
	local at = now()
	if at - lastJoinAt < 120 then return end
	lastJoinAt = at
	TriggerServerEvent('t3-radio:voice:request', Config.authToken, id)
end

local function selectChannel(index, join)
	local list = channelList()
	if #list == 0 then return end
	radio.chanIndex = ((index - 1) % #list) + 1
	radio.entry = list[radio.chanIndex]
	pushState()
	if join ~= false then
		requestJoin(radio.entry.id)
		push({ type = 'sound', name = 'knob' })
	end
end

local function selectZone(index, join)
	if #Config.Zones == 0 then return end
	radio.zoneIndex = ((index - 1) % #Config.Zones) + 1
	radio.chanIndex = 1
	selectChannel(1, join)
end

local function stepChannel(delta)
	if radio.scan then stopScan() end
	selectChannel(radio.chanIndex + delta)
end

-- ------------------------------------------------------------ 扫描

local function scanNext()
	if not radio.scan then return end
	local list = channelList()
	local total = #list
	if total == 0 then return end
	for step = 1, total do
		local nextIndex = ((radio.chanIndex + step - 1) % total) + 1
		local entry = list[nextIndex]
		if channelScannable(entry) then
			selectChannel(nextIndex)
			return
		end
	end
end

function stopScan()
	if not radio.scan then return end
	radio.scan = false
	pushState()
end

local function startScan()
	if radio.scan then
		stopScan()
		return
	end
	radio.scan = true
	toast('开始扫描', 'info')
	pushState()

	scanThread = CreateThread(function()
		while radio.scan do
			Wait(radio.scanDwell or Config.Voice.scanDwellMs or 1600)
			if not radio.scan then break end
			if not radio.on then break end
			-- 有人说话就停在当前频道，说完再继续扫
			if not radio.rx and not radio.tx then scanNext() end
		end
	end)
end

function stopScanThread()
	scanThread = nil
end

-- ------------------------------------------------------------ 音量

local function applyVolume()
	push({
		type = 'volume',
		voice = radio.volume.voice,
		sfx = radio.volume.sfx,
		noiseGate = (Config.Voice.gain and Config.Voice.gain.noiseGate) or 0,
	})
	pushState()
end

local function bumpVolume(kind, delta)
	local value = (radio.volume[kind] or 0) + delta
	radio.volume[kind] = math.max(0, math.min(1, value))
	push({ type = 'sound', name = 'knob' })
	applyVolume()
	toast(('%s %d%%'):format(kind == 'voice' and '语音音量' or (kind == 'sfx' and '音效音量' or '3D 强度'),
		math.floor(radio.volume[kind] * 100)), 'info')
end

-- ------------------------------------------------------------ 3D 声像

local function spatialOf(src)
	local myPed = PlayerPedId()
	if myPed == 0 or not DoesEntityExist(myPed) then return 0, 1 end

	local serverId = GetPlayerFromServerId(src)
	if serverId == -1 then return 0, 1 end
	local otherPed = GetPlayerPed(serverId)
	if otherPed == 0 or not DoesEntityExist(otherPed) then return 0, 1 end

	local me = GetEntityCoords(myPed)
	local them = GetEntityCoords(otherPed)
	local dx, dy, dz = them.x - me.x, them.y - me.y, them.z - me.z
	local dist = math.sqrt(dx * dx + dy * dy + dz * dz)

	-- 以玩家朝向为基准算左右声像
	local heading = math.rad(GetEntityHeading(myPed))
	local fx, fy = -math.sin(heading), math.cos(heading)
	local rx, ry = math.cos(heading), math.sin(heading)
	local forward = dx * fx + dy * fy
	local right = dx * rx + dy * ry
	local pan = 0
	if dist > 0.5 and (math.abs(forward) + math.abs(right)) > 0.01 then
		pan = math.max(-1, math.min(1, right / math.max(1.0, dist)))
	end

	local strength = radio.volume.radio3d
	local gain = 1.0
	if strength > 0 and dist > 4 then
		gain = 1 / (1 + ((dist - 4) / 22) * strength * 2.4)
	end
	return pan, math.max(0.15, math.min(1, gain))
end

-- ------------------------------------------------------------ 信号强度与电池

local function updateSignal()
	local me = GetEntityCoords(PlayerPedId())
	local best = nil
	local bestDist = math.huge
	for _, tower in ipairs(Config.SignalTowers or {}) do
		local dx, dy, dz = tower.x - me.x, tower.y - me.y, tower.z - me.z
		local dist = math.sqrt(dx * dx + dy * dy + dz * dz)
		if dist < bestDist then
			bestDist = dist
			best = tower
		end
	end

	radio.tower = math.floor(bestDist)
	local level = 0
	if bestDist < 600 then level = 5
	elseif bestDist < 1200 then level = 4
	elseif bestDist < 2200 then level = 3
	elseif bestDist < 3600 then level = 2
	elseif bestDist < 6000 then level = 1 end
	radio.rssi = level
end

CreateThread(function()
	while true do
		Wait(4000)
		if radio.on then updateSignal() end
		pushState()
	end
end)

CreateThread(function()
	local drain = (Config.Voice.batteryDrainPerMin or 0.35) / 60
	while true do
		Wait(30000)
		if radio.on and not radio.tx then
			radio.battery = math.max(0, radio.battery - drain * 30)
			if radio.battery <= 0 then
				radio.on = false
				radio.scan = false
				push({ type = 'power', value = false })
				push({ type = 'sound', name = 'unprogrammed' })
				toast('电量耗尽', 'error')
				pushState()
			end
		end
	end
end)

CreateThread(function()
	while true do
		Wait(5000)
		if radio.on then TriggerServerEvent('t3-radio:voice:stats') end
	end
end)

-- ------------------------------------------------------------ 开关机 / 焦点

local function setFocus(value)
	radio.focus = value
	SetNuiFocus(value, value)
	push({ type = 'focus', value = value })
end

local function setPower(value)
	radio.on = value
	if not value then
		radio.scan = false
		radio.tx = false
		radio.rx = false
		radio.emergency = false
		menu.open = false
		menu.stack = {}
	end
	push({ type = 'power', value = value })
	pushState()
end

local function togglePower()
	setPower(not radio.on)
end

local function toggleVisible()
	radio.visible = not radio.visible
	push({ type = 'visible', value = radio.visible })
	if not radio.visible and radio.focus then setFocus(false) end
end

-- ------------------------------------------------------------ 菜单

local function buildMainMenu()
	local entry = radio.entry
	return {
		title = entry and entry.zone or 'T3-RADIO',
		items = {
			{ label = '频道', value = entry and entry.name or '--', action = 'screen:channels' },
			{ label = '区域', value = entry and entry.zone or '--', action = 'screen:zones' },
			{ label = '扫描', value = radio.scan and '开' or '关', action = 'toggle:scan' },
			{ label = '音量', value = ('%d%%'):format(math.floor(radio.volume.voice * 100)), action = 'screen:volume' },
			{ label = '状态', value = ('RSSI %d'):format(radio.rssi), action = 'screen:info' },
			{ label = '关机', value = '', action = 'toggle:power' },
		},
	}
end

local function buildChannelMenu()
	local items = {}
	for index, entry in ipairs(channelList()) do
		items[#items + 1] = {
			label = entry.name,
			value = ('%.3f'):format(entry.frequency or 0),
			action = 'select:channel:' .. index,
			selected = index == radio.chanIndex,
		}
	end
	if #items == 0 then items[1] = { label = '无频道', value = '', action = 'back' } end
	return { title = '选择频道', items = items }
end

local function buildZoneMenu()
	local items = {}
	for index, zone in ipairs(Config.Zones) do
		items[#items + 1] = {
			label = zone.name,
			value = ('%d CH'):format(#zone.channels),
			action = 'select:zone:' .. index,
			selected = index == radio.zoneIndex,
		}
	end
	return { title = '选择区域', items = items }
end

local function buildVolumeMenu()
	return {
		title = '音量',
		items = {
			{ label = '语音', value = ('%d%%'):format(math.floor(radio.volume.voice * 100)), action = 'volume:voice' },
			{ label = '音效', value = ('%d%%'):format(math.floor(radio.volume.sfx * 100)), action = 'volume:sfx' },
			{ label = '3D 强度', value = ('%d%%'):format(math.floor(radio.volume.radio3d * 100)), action = 'volume:radio3d' },
		},
	}
end

local function buildInfoMenu()
	local m = radio.metrics
	return {
		title = '状态',
		items = {
			{ label = 'RID', value = radio.rid ~= '' and radio.rid or '----', action = 'noop' },
			{ label = '信号', value = ('%d/5 · %dm'):format(radio.rssi, radio.tower), action = 'noop' },
			{ label = '电量', value = ('%d%%'):format(math.floor(radio.battery)), action = 'noop' },
			{ label = '收/发', value = ('%d / %d'):format(m.rx, m.tx), action = 'noop' },
			{ label = '丢包', value = tostring(m.lost), action = 'noop' },
			{ label = '编码', value = m.transcode and 'AMBE+TX' or 'AMBE', action = 'noop' },
			{ label = '在线', value = ('%d'):format(m.peers), action = 'noop' },
		},
	}
end

local function menuAction(action)
	if action == 'screen:channels' then
		menu.stack[#menu.stack + 1] = buildChannelMenu()
		menu.cursor = 1
	elseif action == 'screen:zones' then
		menu.stack[#menu.stack + 1] = buildZoneMenu()
		menu.cursor = 1
	elseif action == 'screen:volume' then
		menu.stack[#menu.stack + 1] = buildVolumeMenu()
		menu.cursor = 1
	elseif action == 'screen:info' then
		menu.stack[#menu.stack + 1] = buildInfoMenu()
		menu.cursor = 1
	elseif action == 'toggle:scan' then
		startScan()
	elseif action == 'toggle:power' then
		togglePower()
	elseif action == 'back' then
		if #menu.stack > 1 then
			table.remove(menu.stack)
			menu.cursor = 1
		else
			menu.open = false
			menu.stack = {}
		end
	elseif action:find('^select:channel:') then
		selectChannel(tonumber(action:sub(16)) or 1)
		menu.open = false
		menu.stack = {}
	elseif action:find('^select:zone:') then
		selectZone(tonumber(action:sub(13)) or 1)
		menu.stack[#menu.stack] = buildChannelMenu()
		menu.cursor = 1
	elseif action:find('^volume:') then
		-- 音量项按左右键调，不在这里处理
		local kind = action:sub(8)
		radio.volume[kind] = radio.volume[kind] or 0
	end
	pushState()
end

local function openMenu()
	if not menu.open then
		menu.open = true
		menu.stack = { buildMainMenu() }
		menu.cursor = 1
	end
	pushState()
end

local function closeMenu()
	menu.open = false
	menu.stack = {}
	pushState()
end

local function menuNav(dir)
	if not menu.open then
		openMenu()
		return
	end
	local top = menu.stack[#menu.stack]
	if not top or #top.items == 0 then return end

	if dir == 'up' then
		menu.cursor = ((menu.cursor - 2) % #top.items) + 1
	elseif dir == 'down' then
		menu.cursor = (menu.cursor % #top.items) + 1
	elseif dir == 'left' or dir == 'right' then
		local item = top.items[menu.cursor]
		if item and item.action and item.action:find('^volume:') then
			local kind = item.action:sub(8)
			bumpVolume(kind, dir == 'right' and 0.05 or -0.05)
			top.items = buildVolumeMenu().items
		else
			menu.cursor = dir == 'right' and ((menu.cursor % #top.items) + 1)
				or (((menu.cursor - 2) % #top.items) + 1)
		end
	elseif dir == 'sel' then
		local item = top.items[menu.cursor]
		if item then menuAction(item.action) end
	end
	pushState()
end

-- ------------------------------------------------------------ 编程软件（CPS）
-- CPS 界面是参考项目的原版，这里只做数据对接：
--   codeplug 的页面/字段结构照它的 schema，zones 是 [{index, alias, enabled, channels}]

local SOFT_KEY_FALLBACK = { 'Power', 'Channel Down', 'Channel Up', 'Scan Toggle', 'Menu' }

local SOFT_KEY_ACTIONS = {
	['Power'] = 'power',
	['Channel Up'] = 'channelUp',
	['Channel Down'] = 'channelDown',
	['Zone Up'] = 'zoneUp',
	['Zone Down'] = 'zoneDown',
	['Scan Toggle'] = 'scan',
	['Menu'] = 'menu',
	['Emergency'] = 'emerg',
	['Volume Up'] = 'volUp',
	['Volume Down'] = 'volDown',
	['None'] = 'noop',
}

local function cpNum(page, key, fallback)
	local cp = radio.codeplug
	if cp and type(cp[page]) == 'table' then
		local value = tonumber(cp[page][key])
		if value then return value end
	end
	return fallback
end

local function cpFlag(page, key, fallback)
	local cp = radio.codeplug
	if cp and type(cp[page]) == 'table' then
		local value = cp[page][key]
		if value ~= nil then return value == true end
	end
	return fallback
end

local function zonePayload()
	local out = {}
	for zi in ipairs(Config.Zones) do
		local chans = {}
		for _, entry in ipairs(Config.zoneChannels(zi)) do
			chans[#chans + 1] = {
				alias = entry.name,
				key = ('%.3f'):format(entry.frequency or 0),
			}
		end
		out[#out + 1] = {
			index = zi,
			alias = zoneAlias(zi),
			enabled = zoneEnabled(zi),
			channels = chans,
		}
	end
	return out
end

local function applyCodeplug(cp, zones)
	radio.codeplug = (type(cp) == 'table') and cp or {}
	if type(zones) == 'table' and #zones > 0 then
		radio.cpsZones = zones
	end

	radio.tot = math.max(0, cpNum('radioWide', 'timeOutTimer', 60))
	radio.txInhibit = cpFlag('radioWide', 'txInhibit', false)
	radio.powerUpZone = math.max(1, math.floor(cpNum('radioWide', 'powerUpZone', 1)))
	radio.powerUpChannel = math.max(1, math.floor(cpNum('radioWide', 'powerUpChannel', 1)))
	radio.scanDwell = math.max(400, math.min(5000, cpNum('t3Radio', 'scanDwell', 1600)))

	radio.volume.voice = math.max(0, math.min(1, cpNum('t3Audio', 'voice', 85) / 100))
	radio.volume.sfx = math.max(0, math.min(1, cpNum('t3Audio', 'sfx', 90) / 100))
	radio.volume.radio3d = math.max(0, math.min(1, cpNum('t3Audio', 'radio3d', 45) / 100))
	local gate = math.max(0, math.min(0.2, cpNum('t3Audio', 'noiseGate', 1) / 100))
	push({
		type = 'volume',
		voice = radio.volume.voice,
		sfx = radio.volume.sfx,
		noiseGate = gate,
	})

	local keys = {}
	local labels = (type(radio.codeplug.t3Keys) == 'table') and radio.codeplug.t3Keys or {}
	for i = 1, 5 do
		local label = labels['soft' .. i] or SOFT_KEY_FALLBACK[i]
		keys['soft' .. i] = SOFT_KEY_ACTIONS[label] or 'noop'
	end
	push({
		type = 'softkeys',
		keys = keys,
		prefs = {
			boot = true,
			showRid = cpFlag('display', 'showRid', true),
		},
	})

	local skin = radio.codeplug.t3Radio and radio.codeplug.t3Radio.skin
	if type(skin) == 'string' and skin ~= '' and skin ~= radio.cpSkin then
		radio.cpSkin = skin
		push({ type = 'skin', name = skin })
	end

	local list = channelList()
	if #list == 0 then
		radio.entry = nil
	else
		radio.chanIndex = math.min(math.max(1, radio.chanIndex), #list)
		radio.entry = list[radio.chanIndex]
	end
	pushState()
end

local function cpsDevice()
	return {
		model = radio.cpSkin or 'T3-RADIO',
		serial = (radio.rid ~= '' and radio.rid) or '0000000',
		host = 'R37.00.00',
	}
end

local function pushCpsOpen()
	push({
		type = 'cps',
		value = true,
		codeplug = radio.codeplug or {},
		zones = zonePayload(),
		device = cpsDevice(),
	})
end

local function openCps()
	radio.cpsOpen = true
	SetNuiFocus(true, true)
	pushCpsOpen()
	TriggerServerEvent('t3-radio:codeplug:load')
end

local function closeCps()
	if not radio.cpsOpen then return end
	radio.cpsOpen = false
	push({ type = 'cps', value = false })
	SetNuiFocus(radio.focus, radio.focus)
end

RegisterCommand('cps', function()
	if radio.cpsOpen then closeCps() else openCps() end
end, false)

RegisterNUICallback('cpsPreview', function(data, cb)
	applyCodeplug(data and data.codeplug, radio.cpsZones)
	cb({ ok = true })
end)

RegisterNUICallback('cpsSave', function(data, cb)
	local cp = data and data.codeplug
	local zones = data and data.zones
	applyCodeplug(cp, zones)
	TriggerServerEvent('t3-radio:codeplug:save', { codeplug = cp, zones = zones })
	cb({ ok = true })
end)

RegisterNUICallback('cpsWrite', function(data, cb)
	local cp = data and data.codeplug
	local zones = data and data.zones
	applyCodeplug(cp, zones)
	TriggerServerEvent('t3-radio:codeplug:save', { codeplug = cp, zones = zones })
	toast('编组已写入电台', 'info')
	cb({ ok = true })
end)

RegisterNUICallback('cpsRead', function(_, cb)
	TriggerServerEvent('t3-radio:codeplug:load')
	cb({ ok = true })
end)

RegisterNUICallback('cpsClose', function(_, cb)
	closeCps()
	cb({ ok = true })
end)

RegisterNetEvent('t3-radio:codeplug:data', function(payload)
	local cp = payload and payload.codeplug
	local zones = payload and payload.zones
	applyCodeplug(cp, zones)
	if radio.cpsOpen then pushCpsOpen() end
end)

RegisterNetEvent('t3-radio:codeplug:saved', function()
	push({ type = 'cpsSaved' })
	toast('编组已存档', 'info')
end)

RegisterNetEvent('t3-radio:codeplug:error', function(text)
	toast('编组写入失败：' .. tostring(text or ''), 'error')
end)

-- ------------------------------------------------------------ 服务端事件

RegisterNetEvent('t3-radio:voice:joined', function(channelId, info)
	radio.entry = Config.findChannel and Config.findChannel(tostring(channelId)) or radio.entry
	if radio.entry then
		radio.zoneIndex = radio.entry.zoneIndex
		radio.chanIndex = radio.entry.chanIndex
	end
	push({ type = 'joined', channel = channelId, meta = info })
	pushState()
end)

RegisterNetEvent('t3-radio:voice:leave', function()
	push({ type = 'left' })
end)

RegisterNetEvent('t3-radio:rid:assigned', function(rid)
	radio.rid = tostring(rid or '')
	push({ type = 'rid', rid = radio.rid })
	pushState()
	print(('[t3-radio] 本机 RID: %s'):format(radio.rid))
end)

RegisterNetEvent('t3-radio:voice:rx', function(payload, from, seq, rid)
	if type(payload) ~= 'string' then return end
	if not radio.on then return end
	local pan, gain = spatialOf(tonumber(from) or 0)
	push({
		type = 'rx',
		payload = payload,
		from = from,
		seq = seq,
		rid = rid or '',
		pan = pan,
		gain = gain,
	})
end)

RegisterNetEvent('t3-radio:voice:talker', function(from, active, rid, emergency)
	if not radio.on then return end
	radio.rx = active == true
	push({
		type = 'talker',
		from = from,
		active = active == true,
		rid = rid or '',
		emergency = emergency == true,
	})
	pushState()
end)

RegisterNetEvent('t3-radio:voice:emergency', function(from, active, rid)
	push({ type = 'emergency', from = from, active = active == true, rid = rid or '' })
	if active then push({ type = 'sound', name = 'emerg' }) end
end)

RegisterNetEvent('t3-radio:voice:config', function(config)
	radio.metrics.transcode = config and config.transcode == true
	push({ type = 'config', ambe = config and config.ambe == true })
end)

RegisterNetEvent('t3-radio:voice:metrics', function(metrics)
	if type(metrics) ~= 'table' then return end
	radio.metrics = metrics
	radio.metrics.transcode = metrics.transcode == true
	pushState()
end)

local deniedText = {
	busy = '频道忙，稍后再发',
	emergency = '紧急呼叫占用中',
	token = '入网令牌无效',
	nac = '没有该频道权限',
	nochannel = '频道不存在',
	codec = '频道编码不兼容',
}

RegisterNetEvent('t3-radio:voice:denied', function(reason)
	push({ type = 'txDenied', reason = reason })
	push({ type = 'sound', name = 'deny' })
	toast(deniedText[reason] or ('发射被拒绝：' .. tostring(reason)), 'error')
end)

-- ------------------------------------------------------------ NUI 回调

RegisterNUICallback('codecCap', function(data, cb)
	TriggerServerEvent('t3-radio:voice:cap', data and data.ambe == true)
	cb({ ok = true })
end)

-- NUI 编码后的语音包：首字节 0=AMBE、1=ADPCM
RegisterNUICallback('voicePacket', function(data, cb)
	local payload = data and data.payload
	if type(payload) ~= 'string' or #payload == 0 or #payload > 512 then
		cb({ ok = false })
		return
	end
	if not radio.on then
		cb({ ok = false })
		return
	end
	TriggerServerEvent('t3-radio:voice:tx', payload, tonumber(data.seq) or 0)
	cb({ ok = true })
end)

RegisterNUICallback('uiLog', function(data, cb)
	print(('[t3-radio] %s'):format(tostring(data and data.text or '')))
	cb({ ok = true })
end)

RegisterNUICallback('uiReady', function(_, cb)
	pushState()
	push({ type = 'visible', value = radio.visible })
	push({ type = 'focus', value = radio.focus })
	cb({ ok = true })
end)

RegisterNUICallback('setFocus', function(data, cb)
	setFocus(data and data.value == true)
	cb({ ok = true })
end)

RegisterNUICallback('radioAction', function(data, cb)
	local action = data and data.action
	local value = data and data.value
	handleAction(action, value)
	cb({ ok = true })
end)

-- ------------------------------------------------------------ 动作分发

function handleAction(action, value)
	if action == 'power' then
		togglePower()
	elseif action == 'channelUp' then
		stepChannel(1)
	elseif action == 'channelDown' then
		stepChannel(-1)
	elseif action == 'zoneUp' then
		selectZone(radio.zoneIndex + 1)
	elseif action == 'zoneDown' then
		selectZone(radio.zoneIndex - 1)
	elseif action == 'scan' then
		startScan()
	elseif action == 'menu' then
		openMenu()
	elseif action == 'closeMenu' then
		closeMenu()
	elseif action == 'back' then
		if menu.open then menuAction('back') else closeMenu() end
	elseif action == 'up' then
		menuNav('up')
	elseif action == 'down' then
		menuNav('down')
	elseif action == 'left' then
		menuNav('left')
	elseif action == 'right' then
		menuNav('right')
	elseif action == 'sel' then
		menuNav('sel')
	elseif action == 'volUp' then
		bumpVolume('voice', 0.05)
	elseif action == 'volDown' then
		bumpVolume('voice', -0.05)
	elseif action == 'sfxUp' then
		bumpVolume('sfx', 0.05)
	elseif action == 'sfxDown' then
		bumpVolume('sfx', -0.05)
	elseif action == 'emerg' then
		toggleEmergency()
	elseif action == 'close' then
		toggleVisible()
	elseif action == 'focus' then
		setFocus(value == true)
	elseif action == 'selectChannel' then
		selectChannel(tonumber(value) or 1)
	elseif action == 'previewSound' then
		push({ type = 'sound', name = tostring(value or 'click') })
	elseif action == '__micFailed' then
		toast('麦克风不可用：' .. tostring(value or ''), 'error')
	end
end

function toggleEmergency()
	if not radio.on then
		toast('电台未开机', 'warn')
		return
	end
	radio.emergency = not radio.emergency
	TriggerServerEvent('t3-radio:voice:emergency', radio.emergency)
	pushState()
	if radio.emergency then
		SetTimeout(Config.Voice.emergencyHoldMs or 9000, function()
			if radio.emergency then toggleEmergency() end
		end)
	end
end

-- ------------------------------------------------------------ 按键

RegisterCommand('+t3radio_ptt', function()
	if Config.Voice.requirePower and not radio.on then
		toast('电台未开机', 'warn')
		return
	end
	if radio.emergency then return end
	if radio.txInhibit and radio.rx then
		toast('频道忙，禁止发射', 'warn')
		push({ type = 'sound', name = 'busy' })
		return
	end
	stopScan()
	radio.tx = true
	TriggerServerEvent('t3-radio:voice:ptt', true)
	push({ type = 'ptt', down = true })
	pushState()
	if StartRadioEmote then StartRadioEmote() end

	-- 发射限时（Time-Out Timer）
	if radio.tot and radio.tot > 0 then
		totTimer = SetTimeout(radio.tot * 1000, function()
			if not radio.tx then return end
			ExecuteCommand('-t3radio_ptt')
			push({ type = 'sound', name = 'deny' })
			toast('发射超时', 'warn')
		end)
	end
end, false)

RegisterCommand('-t3radio_ptt', function()
	if not radio.tx then return end
	if totTimer then ClearTimeout(totTimer) totTimer = nil end
	radio.tx = false
	TriggerServerEvent('t3-radio:voice:ptt', false)
	push({ type = 'ptt', down = false })
	pushState()
	if StopRadioEmote then StopRadioEmote() end
end, false)

RegisterKeyMapping('+t3radio_ptt', 'T3-Radio 按键发射', 'keyboard', Config.controls.talkRadioKey)

RegisterCommand('radiopower', function()
	togglePower()
end, false)
if Config.controls.powerBtnKey ~= '' then
	RegisterKeyMapping('radiopower', 'T3-Radio 开关机', 'keyboard', Config.controls.powerBtnKey)
end

RegisterCommand('radiotoggle', function()
	toggleVisible()
end, false)
RegisterKeyMapping('radiotoggle', 'T3-Radio 显示/隐藏电台', 'keyboard', Config.controls.toggleRadioKey)

RegisterCommand('radiofocus', function()
	setFocus(not radio.focus)
end, false)
if Config.controls.closeRadioKey ~= '' then
	RegisterKeyMapping('radiofocus', 'T3-Radio 鼠标操作电台', 'keyboard', Config.controls.closeRadioKey)
end

RegisterCommand('radioleave', function()
	TriggerServerEvent('t3-radio:voice:leave')
	toast('已退出频道', 'info')
end, false)

RegisterCommand('radiochannel', function(_, args)
	if not args[1] then
		print(('[t3-radio] %s / %s'):format(
			radio.entry and radio.entry.zone or '无区域',
			radio.entry and radio.entry.name or '未加入频道'))
		return
	end

	local input = tostring(args[1])
	local index = tonumber(input)
	if index then
		selectChannel(index)
		return
	end

	local entry = Config.findChannel and Config.findChannel(input)
	if not entry then
		for _, item in ipairs(Config.buildChannels()) do
			if string.lower(item.name) == string.lower(input) then entry = item break end
		end
	end
	if entry then
		radio.zoneIndex = entry.zoneIndex
		selectChannel(entry.chanIndex)
	else
		toast('找不到频道 ' .. input, 'error')
	end
end, false)

RegisterCommand('radiozone', function(_, args)
	local index = tonumber(args[1])
	if index then selectZone(index) end
end, false)

RegisterCommand('radiovolume', function(_, args)
	local kind = args[1] or 'voice'
	local value = tonumber(args[2])
	if value then
		radio.volume[kind] = math.max(0, math.min(1, value))
		applyVolume()
	end
	print(('[t3-radio] 音量：语%.2f 效%.2f 3D%.2f'):format(
		radio.volume.voice, radio.volume.sfx, radio.volume.radio3d))
end, false)

RegisterCommand('radioskin', function(_, args)
	if args[1] then push({ type = 'skin', name = args[1] }) end
end, false)

-- 软键：键盘映射固定，动作由皮肤决定（皮肤通过 skin.json 的 softkeys 声明）
local softDefaults = { 'power', 'channelDown', 'channelUp', 'scan', 'menu' }
for i = 1, 5 do
	RegisterCommand(('t3radio_soft%d'):format(i), function()
		handleAction(softDefaults[i])
		push({ type = 'softPress', index = i })
	end, false)
	local key = Config.controls['softKey' .. i .. 'Key']
	if key and key ~= '' then
		RegisterKeyMapping(('t3radio_soft%d'):format(i), ('T3-Radio 软键 %d'):format(i), 'keyboard', key)
	end
end

if Config.controls.channelUpKey ~= '' then
	RegisterCommand('t3radio_chup', function() stepChannel(1) end, false)
	RegisterKeyMapping('t3radio_chup', 'T3-Radio 频道 +', 'keyboard', Config.controls.channelUpKey)
end
if Config.controls.channelDownKey ~= '' then
	RegisterCommand('t3radio_chdown', function() stepChannel(-1) end, false)
	RegisterKeyMapping('t3radio_chdown', 'T3-Radio 频道 -', 'keyboard', Config.controls.channelDownKey)
end
if Config.controls.emergencyBtnKey ~= '' then
	RegisterCommand('t3radio_emerg', function() toggleEmergency() end, false)
	RegisterKeyMapping('t3radio_emerg', 'T3-Radio 紧急呼叫', 'keyboard', Config.controls.emergencyBtnKey)
end
if Config.controls.voiceVolumeUpKey ~= '' then
	RegisterCommand('t3radio_volup', function() bumpVolume('voice', 0.05) end, false)
	RegisterKeyMapping('t3radio_volup', 'T3-Radio 语音音量 +', 'keyboard', Config.controls.voiceVolumeUpKey)
end
if Config.controls.voiceVolumeDownKey ~= '' then
	RegisterCommand('t3radio_voldown', function() bumpVolume('voice', -0.05) end, false)
	RegisterKeyMapping('t3radio_voldown', 'T3-Radio 语音音量 -', 'keyboard', Config.controls.voiceVolumeDownKey)
end

-- ------------------------------------------------------------ 启动

CreateThread(function()
	radio.zoneIndex = math.min(math.max(1, radio.powerUpZone or radio.zoneIndex), math.max(1, #Config.Zones))
	radio.chanIndex = math.max(1, radio.powerUpChannel or radio.chanIndex)
	radio.entry = currentChannel()
	selectChannel(radio.chanIndex, false)
	applyVolume()
	updateSignal()
	pushState()
	TriggerServerEvent('t3-radio:rid:request')
	TriggerServerEvent('t3-radio:codeplug:load')
end)

AddEventHandler('onResourceStop', function(resource)
	if resource ~= GetCurrentResourceName() then return end
	SetNuiFocus(false, false)
end)
