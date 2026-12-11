-- 频道表：数组下标即频道号，客户端与服务器共用
-- freq 单位 MHz；tone 为 CTCSS 亚音频率，0 表示无亚音
-- ace 可选：填写 ACE 权限名后，只有拥有该权限的玩家才能加入

Config.Channels = {
  { name = 'CH 01', label = '调度', freq = 154.100, tone = 0 },
  { name = 'CH 02', label = '巡逻', freq = 155.370, tone = 0 },
  { name = 'CH 03', label = '消防', freq = 153.800, tone = 0 },
  { name = 'CH 04', label = '医疗', freq = 155.400, tone = 0 },
}
