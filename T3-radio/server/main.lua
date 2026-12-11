-- 服务器入口：玩家清理

AddEventHandler('playerDropped', function()
  local src = source
  T3Radio.Server.OnPlayerDropped(src)
  T3Radio.Server.ClearAudioBucket(src)
  T3Radio.Log('player', src, 'dropped')
end)
