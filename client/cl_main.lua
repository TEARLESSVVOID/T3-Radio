local channel = nil
local myRid = nil
local radioOn = false
local scanOn = false
local radioVisible = true

local function push(message)
\tSendNUIMessage(message)
end

local function joinChannel(value)
	local nextChannel = tostring(value or ''):gsub('%s+', '')
	if nextChannel == '' then return end
	channel = nextChannel
	TriggerServerEvent('t3-radio:voice:join', channel)
end

local function pushState()
	push({
		type = 'state',
		on = radioOn,
		channel = channel or '',
		rid = myRid or '',
		scan = scanOn,
	})
end

local function radioAction(action)
	if action == 'power' then
		radioOn = not radioOn
		push({ type = 'power', value = radioOn })
		pushState()
	elseif action == 'channelUp' or action == 'channelDown' then
		local list = (Config.Voice and Config.Voice.channels) or {}
		if #list == 0 then return end
		local index = 0
		for i, value in ipairs(list) do
			if value == channel then index = i end
		end
		if index == 0 then
			index = 1
		elseif action == 'channelUp' then
			index = index % #list + 1
		else
			index = (index - 2) % #list + 1
		end
		joinChannel(list[index])
	elseif action == 'scan' then
		scanOn = not scanOn
		pushState()
	elseif action == 'menu' then
		push({ type = 'menu' })
	end
end

RegisterNetEvent('t3-radio:voice:joined', function(channelId)
	channel = tostring(channelId)
	push({ type = 'joined', channel = channel })
	pushState()
end)

RegisterNetEvent('t3-radio:rid:assigned', function(rid)
	myRid = tostring(rid)
	push({ type = 'rid', rid = myRid })
	pushState()
	print(('[t3-radio] 本机 RID: %s'):format(myRid))
end)

RegisterNetEvent('t3-radio:voice:rx', function(payload, from, seq)
\tif type(payload) ~= 'string' then return end
\tpush({ type = 'rx', payload = payload, from = from, seq = seq })
end)

RegisterNetEvent('t3-radio:voice:talker', function(from, active)
\tpush({ type = 'talker', from = from, active = active == true })
end)

RegisterNetEvent('t3-radio:voice:config', function(config)
\tpush({ type = 'config', ambe = config and config.ambe == true })
end)

RegisterNetEvent('t3-radio:voice:denied', function(reason)
\tpush({ type = 'txDenied', reason = reason })
end)

RegisterNUICallback('codecCap', function(data, cb)
\tTriggerServerEvent('t3-radio:voice:cap', data and data.ambe == true)
\tcb({ ok = true })
end)

-- NUI 编码后的语音包：首字节 0=AMBE、1=ADPCM，后面是帧数据
RegisterNUICallback('voicePacket', function(data, cb)
\tlocal payload = data and data.payload
\tif type(payload) ~= 'string' or #payload == 0 or #payload > 512 then
\tcb({ ok = false })
\treturn
\tend
\tTriggerServerEvent('t3-radio:voice:tx', payload, tonumber(data.seq) or 0)
\tcb({ ok = true })
end)

RegisterNUICallback('uiLog', function(data, cb)
\tprint(('[t3-radio] %s'):format(tostring(data and data.text or '')))
\tcb({ ok = true })
end)

RegisterNUICallback('uiReady', function(_, cb)
	if channel then
		TriggerServerEvent('t3-radio:voice:join', channel)
	end
	pushState()
	push({ type = 'visible', value = radioVisible })
	cb({ ok = true })
end)

RegisterNUICallback('radioAction', function(data, cb)
	radioAction(data and data.action)
	cb({ ok = true })
end)

RegisterCommand('+t3radio_ptt', function()
	if Config.Voice and Config.Voice.requirePower and not radioOn then
		print('[t3-radio] 电台未开机，按 Z 或 /radiopower 开机')
		return
	end
	TriggerServerEvent('t3-radio:voice:ptt', true)
	push({ type = 'ptt', down = true })
	if StartRadioEmote then StartRadioEmote() end
end, false)

RegisterCommand('-t3radio_ptt', function()
	TriggerServerEvent('t3-radio:voice:ptt', false)
	push({ type = 'ptt', down = false })
	if StopRadioEmote then StopRadioEmote() end
end, false)

RegisterKeyMapping('+t3radio_ptt', 'T3-Radio 按键发射', 'keyboard', Config.controls.talkRadioKey)

RegisterCommand('radiopower', function()
	radioOn = not radioOn
	push({ type = 'power', value = radioOn })
	pushState()
end, false)

if Config.controls.powerBtnKey ~= '' then
\tRegisterKeyMapping('radiopower', 'T3-Radio 开关机', 'keyboard', Config.controls.powerBtnKey)
end

RegisterCommand('radiochannel', function(_, args)
	if not args[1] then
		print(('[t3-radio] %s'):format(channel and ('当前频道: ' .. channel) or '尚未加入频道'))
		return
	end
	joinChannel(args[1])
end, false)

RegisterCommand('radiotoggle', function()
	radioVisible = not radioVisible
	push({ type = 'visible', value = radioVisible })
	SetNuiFocus(radioVisible, radioVisible)
end, false)
RegisterKeyMapping('radiotoggle', 'T3-Radio 显示/隐藏电台', 'keyboard', Config.controls.toggleRadioKey)

local softActions = { 'power', 'channelDown', 'channelUp', 'scan', 'menu' }
for i = 1, #softActions do
	local action = softActions[i]
	RegisterCommand(('t3radio_soft%d'):format(i), function()
		radioAction(action)
		push({ type = 'softPress', index = i })
	end, false)
	local key = Config.controls['softKey' .. i .. 'Key']
	if key and key ~= '' then
		RegisterKeyMapping(('t3radio_soft%d'):format(i), ('T3-Radio 软键 %d'):format(i), 'keyboard', key)
	end
end

RegisterCommand('radioskin', function(_, args)
	if args[1] then
		push({ type = 'skin', name = args[1] })
	end
end, false)

TriggerServerEvent('t3-radio:rid:request')

