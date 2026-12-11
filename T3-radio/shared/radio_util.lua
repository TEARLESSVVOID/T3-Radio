-- 客户端 / 服务器共用的纯函数

function T3Radio.GetChannel(index)
  index = tonumber(index)
  if not index or index % 1 ~= 0 or index < 1 then return nil end
  return Config.Channels[index]
end

function T3Radio.IsValidChannel(index)
  return T3Radio.GetChannel(index) ~= nil
end

function T3Radio.FormatFrequency(mhz)
  return string.format('%.3f', tonumber(mhz) or 0)
end

function T3Radio.Log(...)
  if not Config.Debug then return end
  local parts = {}
  for i = 1, select('#', ...) do
    parts[i] = tostring(select(i, ...))
  end
  print('[T3-Radio] ' .. table.concat(parts, ' '))
end
