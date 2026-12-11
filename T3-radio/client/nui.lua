-- NUI 桥：页面消息、回调、焦点
-- 音频与 UI 全部走本资源的 NUI，不使用 FiveM 语音系统

T3Radio.Client = T3Radio.Client or {}
local Nui = {}
T3Radio.Client.Nui = Nui

local focused = false

function Nui.Send(kind, data)
  SendNUIMessage({ type = kind, data = data })
end

function Nui.SetFocus(on)
  focused = on == true
  SetNuiFocus(focused, focused)
end

function Nui.IsFocused()
  return focused
end

RegisterNUICallback('ready', function(_, cb)
  cb({ ok = true, state = T3Radio.Client.Snapshot() })
end)

RegisterNUICallback('control', function(data, cb)
  local client = T3Radio.Client
  local action = data and data.action
  local value = data and data.value

  if action == 'power' then
    client.SetPower(value == true)
  elseif action == 'channel' then
    client.SetChannel(tonumber(value))
  elseif action == 'volume' then
    client.SetVolume(tonumber(value))
  elseif action == 'close' then
    Nui.SetFocus(false)
  end

  cb({ ok = true, state = client.Snapshot() })
end)

RegisterNUICallback('audioPacket', function(data, cb)
  local client = T3Radio.Client
  local payload = data and data.payload

  if not client.state.tx then
    cb({ ok = false })
    return
  end
  if type(payload) ~= 'string' or #payload == 0 or #payload > Config.Audio.maxPacketBytes then
    cb({ ok = false })
    return
  end

  TriggerServerEvent(T3Radio.Events.Audio, payload)
  cb({ ok = true })
end)
