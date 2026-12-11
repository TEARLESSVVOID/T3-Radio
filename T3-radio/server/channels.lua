-- 服务器权威的频道与发射权管理
-- 客户端只发“请求”，成员关系、忙锁、超时全部由服务器决定

T3Radio.Server = T3Radio.Server or {}
local S = T3Radio.Server
local Events = T3Radio.Events

local channels = {}   -- [index] = { members = { [src] = true } }
local membership = {} -- [src] = index
local talker = nil    -- { src, channel, startedAt }
local timeoutThread = false

local function rosterOf(index)
  local list = {}
  local channel = channels[index]
  if not channel then return list end
  for member in pairs(channel.members) do
    list[#list + 1] = {
      id = member,
      name = GetPlayerName(member) or ('玩家 ' .. member),
    }
  end
  table.sort(list, function(a, b) return a.id < b.id end)
  return list
end

local function talkerOf(index)
  if not talker or talker.channel ~= index then return nil end
  return {
    id = talker.src,
    name = GetPlayerName(talker.src) or ('玩家 ' .. talker.src),
    since = talker.startedAt,
  }
end

local function broadcast(index, eventName, ...)
  local channel = channels[index]
  if not channel then return end
  for member in pairs(channel.members) do
    TriggerClientEvent(eventName, member, ...)
  end
end

local function stateOf(src)
  local index = membership[src]
  if not index then return { channel = nil } end
  return {
    channel = index,
    talker = talkerOf(index),
    roster = rosterOf(index),
  }
end

function S.Init()
  channels = {}
  membership = {}
  talker = nil

  for index = 1, #Config.Channels do
    channels[index] = { members = {} }
  end

  if timeoutThread then return end
  timeoutThread = true
  CreateThread(function()
    while true do
      Wait(1000)
      if talker and GetGameTimer() - talker.startedAt > Config.Radio.txTimeoutMs then
        S.EndTx(talker.src, 'TIMEOUT')
      end
    end
  end)
end

function S.ChannelOf(src)
  return membership[src]
end

function S.IsMember(src, index)
  local channel = channels[index]
  return channel ~= nil and channel.members[src] == true
end

function S.IsTalker(src)
  return talker ~= nil and talker.src == src
end

function S.ForEachMember(index, fn)
  local channel = channels[index]
  if not channel then return end
  for member in pairs(channel.members) do
    fn(member)
  end
end

function S.Join(src, index)
  index = tonumber(index)
  local def = T3Radio.GetChannel(index)
  if not def then
    TriggerClientEvent(Events.Notice, src, { code = 'BAD_CHANNEL' })
    return false
  end

  if def.ace and not IsPlayerAceAllowed(src, def.ace) then
    TriggerClientEvent(Events.Notice, src, { code = 'NO_PERMISSION' })
    return false
  end

  if membership[src] == index then
    TriggerClientEvent(Events.State, src, stateOf(src))
    return true
  end

  S.Leave(src)

  channels[index].members[src] = true
  membership[src] = index

  broadcast(index, Events.Roster, index, rosterOf(index))
  TriggerClientEvent(Events.State, src, stateOf(src))
  T3Radio.Log('player', src, 'joined channel', index)
  return true
end

function S.Leave(src)
  local index = membership[src]
  if not index then return end

  if talker and talker.src == src then
    S.EndTx(src, 'LEFT')
  end

  local channel = channels[index]
  if channel then
    channel.members[src] = nil
  end
  membership[src] = nil

  if channel then
    broadcast(index, Events.Roster, index, rosterOf(index))
  end
  TriggerClientEvent(Events.State, src, { channel = nil })
end

function S.RequestPtt(src, pressed)
  if pressed ~= true then
    if talker and talker.src == src then
      S.EndTx(src, 'RELEASED')
    end
    return
  end

  local index = membership[src]
  if not index then
    TriggerClientEvent(Events.PttResult, src, false, 'NOT_JOINED')
    return
  end

  if talker then
    if talker.src == src then return end
    if GetGameTimer() - talker.startedAt <= Config.Radio.txTimeoutMs then
      TriggerClientEvent(Events.PttResult, src, false, 'BUSY')
      return
    end
    talker = nil
  end

  talker = {
    src = src,
    channel = index,
    startedAt = GetGameTimer(),
  }

  broadcast(index, Events.Talker, index, src, true)
  TriggerClientEvent(Events.PttResult, src, true, 'GRANTED')
end

function S.EndTx(src, reason)
  if not talker or talker.src ~= src then return end

  local index = talker.channel
  talker = nil

  broadcast(index, Events.Talker, index, src, false)
  TriggerClientEvent(Events.PttResult, src, false, reason or 'ENDED')
end

function S.OnPlayerDropped(src)
  if talker and talker.src == src then
    local index = talker.channel
    talker = nil
    broadcast(index, Events.Talker, index, src, false)
  end
  S.Leave(src)
end

RegisterNetEvent(Events.Join, function(index)
  S.Join(source, index)
end)

RegisterNetEvent(Events.Leave, function()
  S.Leave(source)
end)

RegisterNetEvent(Events.Ptt, function(pressed)
  S.RequestPtt(source, pressed)
end)

-- 脚本加载时立即初始化，避免资源启动事件与玩家请求之间出现空表窗口
S.Init()
