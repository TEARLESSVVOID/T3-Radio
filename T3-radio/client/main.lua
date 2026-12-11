-- 客户端状态机：电源、频道、音量、收发状态
-- 所有会改变成员关系或发射权的操作都请求服务器，本地状态只做展示

T3Radio.Client = T3Radio.Client or {}
local C = T3Radio.Client
local Nui = C.Nui
local Events = T3Radio.Events

local REASONS = {
  BAD_CHANNEL = '无效频道',
  NO_PERMISSION = '没有该频道权限',
  NOT_JOINED = '尚未加入频道',
  BUSY = '频道正忙',
  TIMEOUT = '发射超时，已自动结束',
}

C.state = {
  powered = Config.Radio.startPowered,
  channel = Config.Radio.defaultChannel,
  volume = Config.Radio.defaultVolume,
  tx = false,
  talker = nil,
  roster = {},
}

C.pttHeld = false

local function channelInfo(index)
  local def = T3Radio.GetChannel(index)
  if not def then return nil end
  return {
    index = index,
    name = def.name,
    label = def.label,
    freq = T3Radio.FormatFrequency(def.freq),
    tone = def.tone,
  }
end

function C.Snapshot()
  return {
    powered = C.state.powered,
    channel = C.state.channel,
    volume = C.state.volume,
    tx = C.state.tx,
    talker = C.state.talker,
    roster = C.state.roster,
    channelInfo = channelInfo(C.state.channel),
    totalChannels = #Config.Channels,
  }
end

function C.Push()
  Nui.Send('sync', C.Snapshot())
end

function C.SetPower(on)
  on = on == true
  if C.state.powered == on then return end

  C.state.powered = on

  if on then
    TriggerServerEvent(Events.Join, C.state.channel)
    Nui.Send('power', { on = true })
  else
    C.state.tx = false
    C.state.talker = nil
    C.state.roster = {}
    TriggerServerEvent(Events.Leave)
    Nui.Send('power', { on = false })
    Nui.Send('tx', { active = false })
  end

  C.Push()
end

function C.SetChannel(index)
  index = tonumber(index)
  if not T3Radio.IsValidChannel(index) or index == C.state.channel then return end

  C.state.channel = index
  C.state.talker = nil

  if C.state.powered then
    TriggerServerEvent(Events.Join, index)
  end

  C.Push()
end

function C.SetVolume(volume)
  volume = tonumber(volume)
  if not volume then return end

  volume = math.max(0, math.min(10, math.floor(volume + 0.5)))
  if volume == C.state.volume then return end

  C.state.volume = volume
  SetResourceKvp('t3radio:volume', tostring(volume))
  Nui.Send('volume', { volume = volume })
  C.Push()
end

local savedVolume = GetResourceKvpString('t3radio:volume')
if savedVolume then
  local volume = tonumber(savedVolume)
  if volume and volume >= 0 and volume <= 10 then
    C.state.volume = math.floor(volume)
  end
end

RegisterNetEvent(Events.State, function(state)
  if type(state) ~= 'table' then return end

  if state.channel then
    C.state.powered = true
    C.state.channel = state.channel
    C.state.roster = state.roster or {}
    C.state.talker = state.talker
  else
    C.state.roster = {}
    C.state.talker = nil
  end

  C.Push()
end)

RegisterNetEvent(Events.Roster, function(index, list)
  if index ~= C.state.channel then return end
  C.state.roster = list or {}
  Nui.Send('roster', { roster = C.state.roster })
end)

RegisterNetEvent(Events.Talker, function(index, player, active)
  if index ~= C.state.channel then return end

  if active then
    C.state.talker = {
      id = player,
      name = '玩家 ' .. tostring(player),
    }
  elseif C.state.talker and C.state.talker.id == player then
    C.state.talker = nil
  end

  Nui.Send('talker', C.state.talker)
end)

RegisterNetEvent(Events.PttResult, function(granted, reason)
  if granted == true then
    -- 快速点按：授权回来时键已经松开，立即归还发射权
    if not C.pttHeld then
      TriggerServerEvent(Events.Ptt, false)
      return
    end
    C.state.tx = true
    Nui.Send('tx', { active = true })
    return
  end

  C.state.tx = false
  Nui.Send('tx', { active = false })

  if reason and reason ~= 'RELEASED' and reason ~= 'ENDED' then
    Nui.Send('notice', { text = REASONS[reason] or tostring(reason), kind = 'warn' })
  end
end)

RegisterNetEvent(Events.Notice, function(notice)
  local code = notice and notice.code
  Nui.Send('notice', { text = REASONS[code] or tostring(code or '未知错误'), kind = 'warn' })
end)

RegisterNetEvent(Events.AudioDown, function(from, payload)
  if type(payload) ~= 'string' then return end
  Nui.Send('audio', { from = from, data = payload })
end)

CreateThread(function()
  Wait(0)
  Nui.Send('power', { on = C.state.powered })
  C.Push()
  if C.state.powered then
    TriggerServerEvent(Events.Join, C.state.channel)
  end
end)
