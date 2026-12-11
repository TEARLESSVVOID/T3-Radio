-- T3-Radio 电台动作 / 模型配置
-- 动作与手持台模型来自 stream/animations 与 stream/models。
Config = Config or {}

Config.Emote = {
	enabled = true,
	command = 'radioanim',
	default = 'Handheld A',
	model = 'prop_police_radio_handset',
	blendIn = 4.0,
	blendOut = -4.0,
	bone = 60309,

	anims = {
		{ label = 'Shoulder Mic', dict = 'shouldermica@cartoon', clip = 'shouldermica_clip', noProp = true },
		{ label = 'Chest Mic A', dict = 'chestmica@cartoon', clip = 'chestmica_clip', noProp = true },
		{ label = 'Chest Mic B', dict = 'chestmicb@cartoon', clip = 'chestmicb_clip', noProp = true },
		{ label = 'Chest Mic C', dict = 'chestmicc@cartoon', clip = 'chestmicc_clip', noProp = true },
		{ label = 'Chest Mic D', dict = 'chestmicd@cartoon', clip = 'chestmicd_clip', noProp = true },

		{ label = 'Left Radio', dict = 'leftsradio@rice', clip = 'leftsradio_clip', noProp = true },
		{ label = 'Left Radio 2', dict = 'leftsradio2@rice', clip = 'leftsradio2_clip', noProp = true },

		{ label = 'Handheld A', dict = 'handhelda@cartoon', clip = 'handhelda_clip', bone = 36029, placement = { 0.05503, 0.02960, 0.02540, 99.9885, 3.6960, 135.0761 } },
		{ label = 'Handheld B', dict = 'handheldb@cartoon', clip = 'handheldb_clip', bone = 6286, placement = { 0.05495, 0.00438, -0.02589, 82.6160, -3.2822, 143.3880 } },
		{ label = 'Handheld C', dict = 'handheldc@cartoon', clip = 'handheldc_clip', bone = 36029, placement = { 0.05137, 0.00384, 0.03357, -81.2807, 28.9113, -57.9985 } },
		{ label = 'Handheld H', dict = 'handheldh@cartoon', clip = 'handheldh_clip', bone = 6286, placement = { 0.09726, 0.03920, -0.02023, -73.9239, 14.7427, -54.4280 } },

		{ label = 'Radio Pose A', dict = 'radioposea@cartoon', clip = 'radioposea_clip', bone = 36029, placement = { 0.07360, 0.03777, 0.01393, -133.8561, -27.1715, -18.7217 } },
		{ label = 'Radio Pose B', dict = 'radioposeb@cartoon', clip = 'radioposeb_clip', bone = 28422, placement = { 0.0750, 0.0230, -0.0230, -90.0, 0.0, -60.0 } },
		{ label = 'Radio Pose C', dict = 'radioposec@cartoon', clip = 'radioposec_clip', bone = 28422, placement = { 0.0750, 0.0230, -0.0230, -90.0, 0.0, -60.0 } },
		{ label = 'Radio Pose D', dict = 'radioposed@cartoon', clip = 'radioposed_clip', bone = 28422, placement = { 0.0750, 0.0230, -0.0230, -90.0, 0.0, -60.0 } },
		{ label = 'Radio Pose E', dict = 'radioposee@cartoon', clip = 'radioposee_clip', bone = 36029, placement = { 0.04854, 0.0, 0.02917, 92.9499, 8.3679, 126.9386 } },
		{ label = 'Radio Rest', dict = 'radioposerest@cartoon', clip = 'radioposerest_clip', bone = 28422, placement = { 0.0750, 0.0230, -0.0230, -90.0, 0.0, -60.0 } },
	},
}
