-- Most radio settings are now managed via the in-game admin panel
-- (requires tlib.admin ACE permission). Settings are stored in data.json.
-- This file only contains items that require Lua code or a server restart.

Config = {

    -- ================================================================
    --  NETWORK & AUTHENTICATION
    -- ================================================================

    -- Final connection string sent to clients. Include protocol and/or port
    -- if using a proxy (e.g., "https://proxy.example.com"). When empty, the
    -- server's auto-detected IP address and serverPort are used instead.
    serverAddress          = "",

    -- Port for the radio voice server and dispatch panel.
    serverPort             = 7777,

    -- Secure token for radio authentication. Change this to a long, random
    -- string -- it protects the voice server and dispatch panel API.
    authToken              = "changeme",

    -- NAC ID / password for the dispatch channel.
    dispatchNacId          = "141",

    -- ================================================================
    --  GENERAL
    -- ================================================================

    checkForUpdates        = true,
    healthCheck            = true,
    logLevel               = 3, -- 0 = Error, 1 = Warnings, 2 = Minimal, 3 = Normal, 4 = Debug, 5 = Verbose
    useDiscordAuth         = false,

    -- ================================================================
    --  KEYBINDS
    -- ================================================================

    controls               = {
        talkRadioKey       = "N",
        toggleRadioKey     = "F6",
        closeRadioKey      = "",
        powerBtnKey        = "",
        channelUpKey       = "",
        channelDownKey     = "",
        zoneUpKey          = "",
        zoneDownKey        = "",
        menuUpKey          = "",
        menuDownKey        = "",
        menuRightKey       = "",
        menuLeftKey        = "",
        menuHomeKey        = "",
        menuBtn1Key        = "",
        menuBtn2Key        = "",
        menuBtn3Key        = "",
        emergencyBtnKey    = "",
        styleUpKey         = "",
        styleDownKey       = "",
        voiceVolumeUpKey   = "",
        voiceVolumeDownKey = "",
        sfxVolumeUpKey     = "",
        sfxVolumeDownKey   = "",
        volume3DUpKey      = "",
        volume3DDownKey    = "",
    },

    -- ================================================================
    --  GPS & SIGNAL
    -- ================================================================

    signalTowerCoordinates = {
        { x = 1860.0,  y = 3677.0,  z = 33.0 },
        { x = 449.0,   y = -992.0,  z = 30.0 },
        { x = -979.0,  y = -2632.0, z = 23.0 },
        { x = -2364.0, y = 3229.0,  z = 45.0 },
        { x = -449.0,  y = 6025.0,  z = 35.0 },
        { x = 1529.0,  y = 820.0,   z = 79.0 },
        { x = -573.0,  y = -146.0,  z = 38.0 },
        { x = -3123.0, y = 1334.0,  z = 25.0 },
        { x = 5266.79, y = -5427.7, z = 139.7 },
    },