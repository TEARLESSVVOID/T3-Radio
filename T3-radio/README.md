# T3-Radio

> 完全自研的 FiveM 无线电台：不依赖 Mumble、pma-voice 或 FiveM 内置语音。
> 麦克风采集、语音编码、网络传输、解码、电台音效全部由本资源自己完成。

- 当前版本：`0.1.0`（骨架阶段：频道与 PTT 信令、NUI 面板已可用，音频链路待接入）
- 运行平台：FiveM Legacy / FiveM for GTAV Enhanced（`cerulean` 清单）
- 第三方依赖：无

## 1. 目标与边界

- **自研通信**：不使用 `sv_voiceChat`、Mumble 原生函数、新服务器 Voice API，也不依赖 pma-voice / mumble-voip。
- **服务器权威**：谁在哪个频道、谁持有发射权、静音与限流，全部由服务器决定；客户端只负责采集、播放和界面。
- **窄带电台质感**：8 kHz 单声道语音、ADPCM 编码、带通/压缩/静噪/尾音/CTCSS 等音效由 NUI 内的 Web Audio 链完成。
- **干净目录**：按职责分层，配置只放运行参数，事件名只来自 `shared/protocol.lua`。

## 2. FiveM 近期变更与设计结论

| 变更 | 影响 | 本项目的处理 |
| --- | --- | --- |
| **Mumble 在 Enhanced 中弃用**，新增服务器端 Voice API（`CreateVoiceChannel` / `AddPlayerToVoiceChannel` / `RemovePlayerFromVoiceChannel` / `DeleteVoiceChannel` / `SetPlayerMutedInVoiceChannel` / `SetPlayerDeafInVoiceChannel`） | 旧 Mumble 原生函数仅为兼容保留，未来移除 | 两套语音 API 都不使用，避免被语音实现绑定；频道与音频完全自研 |
| **NUI 回调严格模式**在 Enhanced 默认开启 | 其他资源的 NUI 不能调用本资源回调 | 只在本资源页面与 Lua 之间使用回调；未来跨资源通信用 export，不互相调 NUI |
| **CEF 升级到 v144** | 麦克风/摄像头权限只允许父资源申请，iframe 被禁止；`alert()` / `confirm()` 不可用；WASM 恢复可用；要求 `cerulean` 清单 | 麦克风采集放在 `web/index.html` 本体，不用 iframe；不使用 `alert/confirm`；清单使用 `cerulean`；后续 IMBE/AMBE 可用 WASM |
| **OneSync big 模式成为唯一模式，P2P 同步移除** | 玩家事件受范围作用域影响 | 频道与发射权放在服务器表中，不依赖客户端互相同步 |
| **玩家服务器 ID 会复用** | 不能长期缓存某个 server id 的身份 | 只把 server id 当作临时句柄，权限与成员关系每次由服务器校验 |
| **State Bag 只在实体存在时回调，复制值需显式设置** | 关键状态用 State Bag 容易漏事件 | 电台状态走明确的服务器事件，不用 State Bag 承载通信状态 |
| **新增 `stream_enhanced` 目录** | Enhanced 可加载独立资源 | 后续道具/动画资源可拆分 Gen8/Gen9 资产，核心逻辑保持共用 |

### 为什么不用新的服务器 Voice API

新 Voice API 解决的是“语音聊天传输”，但本项目的核心是**电台行为**：发射权抢占、频道忙锁、扫描、亚音、信号质量、语音带通与静噪音色。这些必须由自己的音频链和信令控制。因此采用：

- NUI（CEF）内 `getUserMedia` + AudioWorklet 采集与播放；
- 自研 ADPCM 编码与包协议；
- FXServer 网络事件做中继，服务器只鉴权、限流、选组，不解码音频。

这样 Legacy 与 Enhanced 都能运行，且与 `sv_voiceChat` 是否开启无关。

## 3. 总体架构

```text
麦克风
  │  getUserMedia + AudioWorklet
  ▼
NUI 采集 → ADPCM 编码 → base64
  │  NUI fetch (audioPacket)
  ▼
client Lua → TriggerServerEvent(t3radio:sv:audio)
  │
  ▼
server 校验：成员？当前发射者？包大小？限流？
  │  TriggerClientEvent(t3radio:cl:audio) 仅发给同频道其他成员
  ▼
client Lua → SendNUIMessage(audio)
  │
  ▼
NUI 解码 → 抖动缓冲 → 电台 DSP → 扬声器
```

服务器**不接触音频内容**，只做信令与转发；因此服务器负载与音频编解码无关。

## 4. 音频链路

| 项目 | 设计值 |
| --- | --- |
| 采样率 | 8000 Hz，单声道 |
| 帧长 | 20 ms（160 样本） |
| 编码 | IMA ADPCM，4 bit/样本，80 字节/帧 |
| 打包 | 4 帧/包（80 ms），约 12.5 包/秒 |
| 带宽 | 约 3.2 KB/s/听众（base64 后约 5.4 KB/s 过网络事件） |
| 抖动缓冲 | 120 ms，迟到包丢弃 |
| 静音检测 | -38 dBFS，240 ms 挂起（里程碑 2 接入） |
| 音效链 | 300 Hz 高通 → 3.4 kHz 低通 → 压缩/限幅 → 静噪尾音 → CTCSS（可选） |

### 包格式

```text
base64( [version:1][format:1][seq:2 大端][payload...] )
version = 1
format  = 1  ADPCM / 2 IMBE（预留）
```

发送端把 `Uint8Array` 转 base64 后 POST 给 `audioPacket` 回调；接收端在 NUI 内还原字节并解码。

### 发射时序

```text
按下 PTT → 请求服务器 → 授权 → NUI 开采集 → 周期发包
松开 PTT → 本地停采集 → 延迟 120 ms 归还发射权 → 服务器广播 TX 结束
```

- 服务器持有 `talker = { src, channel, startedAt }`，单次发射超过 60 秒强制结束。
- 同一频道已有发射者时返回 `BUSY`。
- 快速点按（授权回来时键已松开）由客户端立即归还发射权。

## 5. 事件与状态

所有事件名定义在 `shared/protocol.lua`。

| 事件 | 方向 | 用途 |
| --- | --- | --- |
| `t3radio:sv:join` | C → S | 请求加入频道 |
| `t3radio:sv:leave` | C → S | 离开频道 |
| `t3radio:sv:ptt` | C → S | 按下/松开发射 |
| `t3radio:sv:audio` | C → S | 上行音频包（base64） |
| `t3radio:cl:state` | S → C | 当前频道、发射者、成员列表 |
| `t3radio:cl:roster` | S → C | 频道成员变化 |
| `t3radio:cl:pttResult` | S → C | 发射授权/拒绝（`GRANTED` / `BUSY` / `NOT_JOINED` / `TIMEOUT`） |
| `t3radio:cl:talker` | S → C | 频道内发射者开始/结束 |
| `t3radio:cl:audio` | S → C | 下行音频包 |
| `t3radio:cl:notice` | S → C | 错误与提示（无权、无效频道等） |

## 6. 目录结构

```text
T3-radio/
├─ fxmanifest.lua          # cerulean 清单，无第三方依赖
├─ config/
│  ├─ config.lua           # 运行参数：按键、音频、限流
│  └─ channels.lua         # 频道表（名称/频点/亚音/权限）
├─ shared/
│  ├─ protocol.lua         # 事件名、包格式常量
│  └─ radio_util.lua       # 频道查询、频点格式化、日志
├─ server/
│  ├─ main.lua             # 生命周期、玩家退出清理
│  ├─ channels.lua         # 服务器权威：成员关系、发射权、超时
│  └─ relay.lua            # 音频包鉴权、限流、按频道转发
├─ client/
│  ├─ nui.lua              # NUI 消息、回调、焦点
│  ├─ main.lua             # 客户端状态机与服务器事件
│  └─ ptt.lua              # PTT 按键、菜单键、发射流程
└─ web/
   ├─ index.html           # NUI 根页面（麦克风必须在本页面申请）
   ├─ css/radio.css        # 电台面板样式
   └─ js/
      ├─ main.js           # UI 状态渲染与交互
      ├─ nui.js            # fetch 封装
      └─ audio/engine.js   # 音频引擎骨架（里程碑 2）
```

里程碑 2 将新增：

```text
web/js/audio/
├─ capture.worklet.js      # 麦克风采集、重采样、帧切分
├─ playback.worklet.js     # 抖动缓冲、欠载处理
├─ adpcm.js                # IMA ADPCM 编解码
└─ dsp.js                  # 带通、压缩、静噪、CTCSS
```

## 7. 里程碑

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| M0 | 目录骨架、manifest、配置、协议、服务器频道表、PTT 信令、NUI 面板 | 已完成 |
| M1 | 加入/离开的严格同步、权限反馈、频道成员 UI、面板交互打磨 | 待办 |
| M2 | 采集/播放 worklet、ADPCM 编解码、抖动缓冲、VAD | 待办 |
| M3 | 电台音效：带通、压缩、静噪尾音、CTCSS、按键音 | 待办 |
| M4 | 游戏集成：手持/肩挂动作与道具、电量、信号强度、车载电台 | 待办 |
| M5 | 扫描、紧急报警、调度台、私有呼叫 | 待办 |

## 8. 开发约定

- 不引入任何语音/电台第三方依赖；核心逻辑自行实现。
- 所有 `RegisterNetEvent` 处理函数必须校验来源、类型、长度与状态；客户端数据一律不可信。
- 事件名只能从 `shared/protocol.lua` 引用，不在业务文件里硬编码。
- 音频包只允许服务器认定的当前发射者发送；转发只发给同频道成员。
- 麦克风采集放在父级 NUI 页面，禁止用 iframe 承载采集。
- 不使用 `alert()` / `confirm()`，提示统一走面板的 `notice`。
- 目录只保留运行必需文件；临时脚本、测试输出放在仓库外。

## 9. 安装

1. 将 `T3-radio` 放入服务器的 `resources` 目录。
2. 在 `server.cfg` 中加入 `ensure T3-radio`。
3. 不需要开启 `sv_voiceChat`，也不需要 `sv_mumble`。

## 10. 参考文档

- [Voice - Cfx Documentation](https://docs.fivem.net/docs/scripting-manual/voice/)
- [What's Changed in FiveM for GTAV Enhanced](https://docs.fivem.net/docs/developers/legacy-vs-enhanced/)
- [NUI Callbacks](https://docs.fivem.net/docs/scripting-manual/nui-development/nui-callbacks/)
- [Fullscreen NUI](https://docs.fivem.net/docs/scripting-manual/nui-development/full-screen-nui/)
- [FiveM CEF v144 升级与 NUI 破坏性变更（第三方整理）](https://nolimit.host/blog/fivem/fivem-cef-v144-upgrade-and-gtav-enhanced-hotfix-october-14)
