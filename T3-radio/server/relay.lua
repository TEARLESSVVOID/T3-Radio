-- 音频包转发：只转发当前持有发射权的成员，并做按人限流
-- 服务器不解码音频，只负责鉴权、限流与选组

T3Radio.Server = T3Radio.Server or {}
local S = T3Radio.Server
local buckets = {} -- [src] = { second, packets, bytes }

local function withinBudget(src, bytes)
  local now = GetGameTimer()
  local bucket = buckets[src]
  if not bucket or now - bucket.second >= 1000 then
    bucket = { second = now, packets = 0, bytes = 0 }
    buckets[src] = bucket
  end

  bucket.packets = bucket.packets + 1
  bucket.bytes = bucket.bytes + bytes

  return bucket.packets <= Config.Net.maxPacketsPerSecond
    and bucket.bytes <= Config.Net.maxBytesPerSecond
end

function S.ClearAudioBucket(src)
  buckets[src] = nil
end

RegisterNetEvent(T3Radio.Events.Audio, function(payload)
  local src = source
  local index = S.ChannelOf(src)

  if not index or not S.IsMember(src, index) or not S.IsTalker(src) then return end
  if type(payload) ~= 'string' then return end

  local bytes = #payload
  if bytes == 0 or bytes > Config.Audio.maxPacketBytes then return end
  if not withinBudget(src, bytes) then return end

  S.ForEachMember(index, function(member)
    if member ~= src then
      TriggerClientEvent(T3Radio.Events.AudioDown, member, src, payload)
    end
  end)
end)
