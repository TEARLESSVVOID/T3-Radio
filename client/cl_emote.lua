-- T3-Radio 手持台动作与模型
-- 按住 PTT 播放当前姿态；mic / shoulder 姿态不带模型，手持姿态会挂载 prop_police_radio_handset。

local selected = Config.Emote.default or 'Handheld A'
local active = false
local wantActive = false
local poseEnabled = true
local currentPose = nil
local prop = nil

local function findPose(name)
	if not name then return nil end
	local needle = string.lower(tostring(name))
	for _, pose in ipairs(Config.Emote.anims) do
		if string.lower(pose.label) == needle then return pose end
	end
	for _, pose in ipairs(Config.Emote.anims) do
		if string.find(string.lower(pose.label), needle, 1, true) then return pose end
	end
	return nil
end

local function loadDict(dict)
	if HasAnimDictLoaded(dict) then return true end
	RequestAnimDict(dict)
	local deadline = GetGameTimer() + 3000
	while not HasAnimDictLoaded(dict) and GetGameTimer() < deadline do Wait(0) end
	return HasAnimDictLoaded(dict)
end

local function loadModel(model)
	local hash = joaat(model)
	if not IsModelValid(hash) then return nil end
	if not HasModelLoaded(hash) then
		RequestModel(hash)
		local deadline = GetGameTimer() + 3000
		while not HasModelLoaded(hash) and GetGameTimer() < deadline do Wait(0) end
	end
	if not HasModelLoaded(hash) then return nil end
	return hash
end

local function destroyProp()
	if prop and DoesEntityExist(prop) then DeleteEntity(prop) end
	prop = nil
end

local function attachProp(pose)
	destroyProp()
	if pose.noProp then return end

	local hash = loadModel(Config.Emote.model)
	if not hash then return end

	local ped = PlayerPedId()
	local coords = GetEntityCoords(ped)
	local object = CreateObject(hash, coords.x, coords.y, coords.z, true, true, false)
	SetModelAsNoLongerNeeded(hash)
	if not DoesEntityExist(object) then return end

	local p = pose.placement or { 0, 0, 0, 0, 0, 0 }
	AttachEntityToEntity(object, ped, GetPedBoneIndex(ped, pose.bone or Config.Emote.bone),
		p[1], p[2], p[3], p[4], p[5], p[6], true, true, false, true, 1, true)
	prop = object
end

function StartRadioEmote()
	if Config.Emote.enabled == false or poseEnabled == false or active then return active end
	local pose = findPose(selected) or Config.Emote.anims[1]
	if not pose then return false end

	wantActive = true
	if not loadDict(pose.dict) then return false end
	if not wantActive then return false end

	active = true
	currentPose = pose
	TaskPlayAnim(PlayerPedId(), pose.dict, pose.clip,
		Config.Emote.blendIn, Config.Emote.blendOut, -1, 49, 0, false, false, false)
	attachProp(pose)
	return true
end

function StopRadioEmote()
	wantActive = false
	if not active then
		destroyProp()
		return
	end

	active = false
	if currentPose then
		StopAnimTask(PlayerPedId(), currentPose.dict, currentPose.clip, Config.Emote.blendOut or -4.0)
		currentPose = nil
	else
		ClearPedTasks(PlayerPedId())
	end
	destroyProp()
end

RegisterCommand(Config.Emote.command or 'radioanim', function(_, args)
	local name = args[1]
	if not name then
		print(('[t3-radio] 当前姿态: %s'):format(selected))
		for _, pose in ipairs(Config.Emote.anims) do
			print(('  %s'):format(pose.label))
		end
		return
	end

	if name == 'off' then
		poseEnabled = false
		StopRadioEmote()
		print('[t3-radio] 已关闭 PTT 动作')
		return
	end

	local pose = findPose(name)
	if not pose then
		print(('[t3-radio] 找不到姿态: %s'):format(name))
		return
	end

	selected = pose.label
	poseEnabled = true
	if active then
		StopRadioEmote()
		StartRadioEmote()
	end
	print(('[t3-radio] 已切换姿态: %s'):format(selected))
end, false)

AddEventHandler('onResourceStop', function(resource)
	if resource == GetCurrentResourceName() then
		destroyProp()
	end
end)
