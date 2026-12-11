local channel = nil
local myRid = nil
local radioOn = false

local function push(message)
  SendNUIMessage(message)
end

local function joinChannel(value)
  local nextChannel = tostring(value or ''):gsub('%s+', '')
  if nextChannel == '' then return end
  channel = nextChannel
  TriggerServerEvent('t3-radio:voice:join', channel)
end

RegisterNetEvent('t3-radio:voice:joined', function(channelId)
  channel = tostring(channelId)
  push({ type = 'joined', channel = channel })
end)

RegisterNetEvent('t3-radio:rid:assigned', function(rid)
  myRid = tostring(rid)
  push({ type = 'rid', rid = myRid })
  print(('[t3-radio] 本机 RID: %s'):format(myRid))
end)

RegisterNetEvent('t3-radio:voice:rx', function(payload, from, seq)
  if type(payload) ~= 'string' then return end
  push({ type = 'rx', payload = payload, from = from, seq = seq })
end)

RegisterNetEvent('t3-radio:voice:talker', function(from, active)
  push({ type = 'talker', from = from, active = active == true })
end)

RegisterNetEvent('t3-radio:voice:config', function(config)
  push({ type = 'config', ambe = config and config.ambe == true })
end)

RegisterNetEvent('t3-radio:voice:denied', function(reason)
  push({ type = 'txDenied', reason = reason })
end)

RegisterNUICallback('codecCap', function(data, cb)
  TriggerServerEvent('t3-radio:voice:cap', data and data.ambe == true)
  cb({ ok = true })
end)

-- NUI 编码后的语音包：首字节 0=AMBE、1=ADPCM，后面是帧数据
RegisterNUICallback('voicePacket', function(data, cb)
  local payload = data and data.payload
  if type(payload) ~= 'string' or #payload == 0 or #payload > 512 then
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
  if channel then
    TriggerServerEvent('t3-radio:voice:join', channel)
  end
  cb({ ok = true })
end)

RegisterCommand('+t3radio_ptt', function()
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
end, false)

if Config.controls.powerBtnKey ~= '' then
  RegisterKeyMapping('radiopower', 'T3-Radio 开关机', 'keyboard', Config.controls.powerBtnKey)
end

RegisterCommand('radiochannel', function(_, args)
  if not args[1] then
    print(('[t3-radio] %s'):format(channel and ('当前频道: ' .. channel) or '尚未加入频道'))
    return
  end
  joinChannel(args[1])
end, false)

TriggerServerEvent('t3-radio:rid:request')

