-- 按键与发射流程
-- 按住 PTT 才请求服务器授权；松开后延迟 120ms 归还，保证尾包先到

local C = T3Radio.Client
local Events = T3Radio.Events

local function beginTx()
  if C.pttHeld then return end

  if not C.state.powered then
    C.Nui.Send('notice', { text = '电台未开机', kind = 'warn' })
    return
  end

  C.pttHeld = true
  TriggerServerEvent(Events.Ptt, true)
end

local function endTx()
  if not C.pttHeld then return end
  C.pttHeld = false

  SetTimeout(120, function()
    if C.pttHeld then return end
    TriggerServerEvent(Events.Ptt, false)
  end)

  if C.state.tx then
    C.state.tx = false
    C.Nui.Send('tx', { active = false })
  end
end

RegisterCommand('+t3radioPtt', beginTx, false)
RegisterCommand('-t3radioPtt', endTx, false)
RegisterKeyMapping('+t3radioPtt', 'T3-Radio：发射 (PTT)', 'keyboard', Config.Keybinds.ptt)

RegisterCommand('t3radioMenu', function()
  C.Nui.SetFocus(true)
  C.Nui.Send('open', C.Snapshot())
end, false)
RegisterKeyMapping('t3radioMenu', 'T3-Radio：打开面板', 'keyboard', Config.Keybinds.menu)
