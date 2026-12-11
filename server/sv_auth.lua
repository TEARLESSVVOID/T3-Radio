-- T3-Radio 服务端频道权限
-- 客户端只能“申请”加入频道，真正的放行在这里；通过后再由本脚本把结果
-- 桥接给 Node 后端（TriggerEvent('t3-radio:bridge:join', ...)），
-- 客户端无法伪造 Node 的内部事件。

local lastJoin = {}

local function log(level, fmt, ...)
	if (Config.logLevel or 3) < (level or 3) then return end
	print(('[t3-radio] ' .. fmt):format(...))
end

local function channels()
	return Config.buildChannels and Config.buildChannels() or {}
end

-- 把白名单和展示信息推给 Node，Node 只接受白名单内的频道
local function syncChannels()
	local ids, metaMap = {}, {}
	for _, entry in ipairs(channels()) do
		ids[#ids + 1] = entry.id
		metaMap[entry.id] = {
			zone = entry.zone,
			alias = entry.name,
			frequency = entry.frequency,
			type = entry.type,
			coverage = entry.coverage or 0,
		}
	end
	TriggerEvent('t3-radio:bridge:config', { channels = ids, meta = metaMap })
	log(3, '频道白名单已同步到 Node：%d 个频道', #ids)
end

local function perms()
	return Config.permissions or {}
end

-- 取玩家可用的 NAC：先看自定义函数，再看职业表，最后落回默认值
local function nacsOf(src)
	local p = perms()
	local list = {}

	if type(p.getNacs) == 'function' then
		local ok, value = pcall(p.getNacs, src)
		if ok and type(value) == 'table' and #value > 0 then
			for _, nac in ipairs(value) do list[#list + 1] = tostring(nac) end
			return list
		end
	end

	local job = nil
	if type(p.getJob) == 'function' then
		local ok, value = pcall(p.getJob, src)
		if ok then job = value end
	end

	local source = job and p.jobNacs and p.jobNacs[job] or p.defaultNacs or {}
	for _, nac in ipairs(source) do list[#list + 1] = tostring(nac) end
	return list
end

local function isAllowed(src, entry, nacs)
	if not perms().enabled then return true end

	local ace = perms().bypassAce
	if ace and ace ~= '' and IsPlayerAceAllowed(src, ace) then return true end

	local allowed = entry.allowedNacs or entry.nacIds or {}
	for _, want in ipairs(allowed) do
		for _, have in ipairs(nacs) do
			if tostring(want) == tostring(have) then return true end
		end
	end
	return false
end

RegisterNetEvent('t3-radio:voice:request', function(token, channelId)
	local src = tonumber(source)
	if not src or src <= 0 then return end

	local p = perms()
	if p.enabled and p.requireToken then
		if tostring(token or '') ~= tostring(Config.authToken or '') then
			TriggerClientEvent('t3-radio:voice:denied', src, 'token')
			log(1, '玩家 %d 令牌不匹配，拒绝入网', src)
			return
		end
	end

	local nowMs = GetGameTimer()
	local wait = p.joinCooldownMs or 500
	if lastJoin[src] and nowMs - lastJoin[src] < wait then return end
	lastJoin[src] = nowMs

	local id = tostring(channelId or '')
	local entry = Config.findChannel and Config.findChannel(id) or nil
	if not entry then
		TriggerClientEvent('t3-radio:voice:denied', src, 'nochannel')
		return
	end

	local nacs = nacsOf(src)
	if not isAllowed(src, entry, nacs) then
		TriggerClientEvent('t3-radio:voice:denied', src, 'nac')
		log(2, '玩家 %d 缺少 NAC，无法进入 %s', src, entry.id)
		return
	end

	TriggerEvent('t3-radio:bridge:join', src, entry.id, {
		zone = entry.zone,
		alias = entry.name,
		frequency = entry.frequency,
		type = entry.type,
	})
	log(4, '玩家 %d 加入 %s（%s）', src, entry.id, entry.name)
end)

-- 编程软件需要知道“这台电台能不能看到某个频道”，这里把放行结果一次性下发
RegisterNetEvent('t3-radio:auth:profile', function()
	local src = tonumber(source)
	if not src or src <= 0 then return end

	local nacs = nacsOf(src)
	local allowed = {}
	for _, entry in ipairs(channels()) do
		allowed[entry.id] = isAllowed(src, entry, nacs)
	end
	TriggerClientEvent('t3-radio:auth:profile', src, { nacs = nacs, channels = allowed })
end)

RegisterNetEvent('t3-radio:voice:leave', function()
	local src = tonumber(source)
	if not src or src <= 0 then return end
	TriggerEvent('t3-radio:bridge:leave', src)
end)

AddEventHandler('playerDropped', function()
	local src = tonumber(source)
	if src then lastJoin[src] = nil end
end)

AddEventHandler('onResourceStart', function(resource)
	if resource ~= GetCurrentResourceName() then return end
	syncChannels()
	log(3, '服务端权限模块已加载：%d 个频道，权限%s',
		#channels(), perms().enabled and '开启' or '关闭')
end)
