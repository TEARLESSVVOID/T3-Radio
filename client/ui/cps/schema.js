const VA_SOUNDS = ['<None>', 'F_Scan_On', 'F_Scan_Off', 'F_Monitor_On', 'F_Monitor_Off',
  'F_Direct_Mode_On', 'F_Direct_Mode_Off', 'F_Tx_Inhibit_On', 'F_Tx_Inhibit_Off',
  'F_Emergency_On', 'F_In_Call_Alert_On', 'F_In_Call_Alert_Off', 'F_Secure_On',
  'F_Secure_Off', 'F_Keypad_Lock_On', 'F_Keypad_Lock_Off', 'F_Wrong_Battery',
  'F_Channel_Fallback_On', 'F_Channel_Fallback_Off'];

const BUTTON_FUNCTIONS = ['<None>', 'Emergency', 'Scan On/Off', 'Scan List Program',
  'Nuisance Delete', 'Monitor', 'Repeater / Direct', 'Tx Power Level', 'Secure / Clear',
  'Zone Up', 'Zone Down', 'Channel Up', 'Channel Down', 'Preset Zone / Channel',
  'Volume Set', 'Light / Backlight', 'Call Response', 'Call Alert', 'Private Call',
  'Phone', 'Status', 'Message', 'Contacts', 'Recent Calls', 'Site Lock / Unlock',
  'Site Search', 'Radio Profile', 'Bluetooth On/Off', 'Wi-Fi On/Off', 'Voice Announcement',
  'Keypad Lock', 'Man Down On/Off', 'GPS / Location', 'Rekey Request', 'Home / Menu'];

const NOISE_REDUCTION = ['Off', 'Auto', 'Aggressive', 'Extreme'];
const GAIN_SETTING = ['Normal', 'Noise Optimize', 'Loud'];
const EQUALIZATION = ['Normal', 'Treble Boost', 'Bass Boost'];
const SPEAKER_ROUTING = ['Internal Main Speaker', 'Disable Internal Speaker Audio',
  'Accessory Speaker Only'];
const NVG_BRIGHTNESS = ['Night Vision - Low', 'Night Vision - Medium', 'Night Vision - High',
  'Night Operation - Low', 'Night Operation - High'];

const H = (title, body, notes) => ({ title, body, notes: notes || [] });

function profilePage(id, name) {
  return {
    id,
    label: name,
    tabs: ['General', 'Audio Settings'],
    sections: [
      { tab: 'General', title: 'General', fields: [
        { key: 'name', label: 'Radio Profile Name', type: 'text', def: name, max: 20,
          help: H('Radio Profile Name',
            'The alias shown in the radio menu when the operator selects this profile. '
            + 'Up to 20 characters.') },
        { key: 'nvgEnable', label: 'Night Vision Goggles Enable', type: 'check', def: false,
          help: H('Night Vision Goggles Enable',
            'Restricts display and keypad backlight to levels safe for use with night '
            + 'vision goggles. When enabled, the brightness level field becomes active.') },
        { key: 'nvgLevel', label: 'Night Vision Goggles Backlight Brightness Level',
          type: 'select', options: NVG_BRIGHTNESS, def: 'Night Operation - High',
          dependsOn: 'nvgEnable',
          help: H('Night Vision Goggles Backlight Brightness Level',
            'Selects how bright the display may go while the night vision profile is '
            + 'active. Night Vision levels are the dimmest and are intended for use '
            + 'through goggles; Night Operation levels are brighter, for unaided use in '
            + 'darkness.') },
        { key: 'permanentBacklight', label: 'Permanent Front Display Backlight',
          type: 'check', def: true,
          help: H('Permanent Front Display Backlight',
            'Keeps the front display backlight on continuously instead of extinguishing '
            + 'it after the backlight timer expires. Increases current draw and shortens '
            + 'battery life.') },
        { key: 'disableLeds', label: 'Permanent Disable Tx / Rx LED', type: 'check',
          def: false,
          help: H('Permanent Disable Tx / Rx LED',
            'Suppresses the transmit and receive indicator LED at all times. Used where '
            + 'any visible light would compromise the operator.') },
      ] },
      { tab: 'General', title: 'Surveillance Mode', fields: [
        { key: 'speakerRouting', label: 'Speaker Audio Routing', type: 'select',
          options: SPEAKER_ROUTING, def: 'Internal Main Speaker',
          help: H('Speaker Audio Routing',
            'Chooses where received audio is played. Disable Internal Speaker Audio '
            + 'routes all audio to an attached accessory so nothing is audible from the '
            + 'radio itself.') },
        { key: 'disableLights', label: 'Disable Lights', type: 'check', def: false,
          help: H('Disable Lights',
            'Turns off the display backlight, keypad backlight and all indicator LEDs '
            + 'while this profile is selected.') },
        { key: 'disableTones', label: 'Disable Tones', type: 'check', def: false,
          help: H('Disable Tones',
            'Silences every alert tone, including Talk Permit, Talk Prohibit and the '
            + 'low-battery chirp. Voice audio is unaffected.') },
      ] },
      { tab: 'General', title: 'Intelligent Lighting', fields: [
        { key: 'noEmergencyLight', label: 'Disable Emergency Notification', type: 'check',
          def: false,
          help: H('Disable Emergency Notification',
            'Suppresses the orange Intelligent Lighting bar shown when the radio '
            + 'initiates or receives an emergency alarm or call.') },
        { key: 'noCriticalLight', label: 'Disable Critical Notification', type: 'check',
          def: false,
          help: H('Disable Critical Notification',
            'Suppresses the red Intelligent Lighting bar shown for low battery, out of '
            + 'range, Failsoft, and registration or authentication failures.') },
        { key: 'noCallLight', label: 'Disable Call Notification', type: 'check', def: false,
          help: H('Disable Call Notification',
            'Suppresses the green Intelligent Lighting bar shown when the radio receives '
            + 'a private call, phone call, call alert or selective call.') },
      ] },
      { tab: 'Audio Settings', title: 'Microphone / TX Settings',
        columns: ['Radio', 'Accessory', 'Intelligent Accessory'], fields: [
        { key: 'nrRadio', label: 'Noise Reduction', col: 0, type: 'select',
          options: NOISE_REDUCTION, def: 'Auto', group: 'Group Setting',
          help: H('Noise Reduction — Radio',
            'Amount of background-noise suppression applied to the radio\'s own '
            + 'microphone before the vocoder. Aggressive and Extreme remove more noise '
            + 'at the cost of some voice naturalness.') },
        { key: 'nrAcc', label: 'Noise Reduction', col: 1, type: 'select',
          options: NOISE_REDUCTION, def: 'Auto', group: 'Group Setting',
          help: H('Noise Reduction — Accessory',
            'Noise suppression applied to a wired accessory microphone.') },
        { key: 'nrIntel', label: 'Noise Reduction', col: 2, type: 'select',
          options: ['Default', 'Off', 'Auto', 'Aggressive', 'Extreme'], def: 'Default',
          group: 'Group Setting',
          help: H('Noise Reduction — Intelligent Accessory',
            'Noise suppression for accessories that report their own capability. '
            + 'Default defers to the value the accessory advertises.') },
        { key: 'gainRadio', label: 'Gain / Sensitivity', col: 0, type: 'select',
          options: GAIN_SETTING, def: 'Normal', group: 'Group Setting',
          help: H('Gain / Sensitivity — Radio',
            'Microphone gain profile. Noise Optimize lowers sensitivity so a shouting '
            + 'operator in a loud environment does not overdrive the vocoder.') },
        { key: 'gainAcc', label: 'Gain / Sensitivity', col: 1, type: 'select',
          options: GAIN_SETTING, def: 'Normal', group: 'Group Setting', span: 2,
          help: H('Gain / Sensitivity — Accessory & Intelligent Accessory',
            'Microphone gain profile applied to attached accessories.') },
        { key: 'btMicGain', label: 'Bluetooth Mic Gain Level (dB)', type: 'number',
          def: 0, min: -12, max: 12,
          help: H('Bluetooth Mic Gain Level (dB)',
            'Fixed gain trim applied to a paired Bluetooth microphone, in decibels.') },
        { key: 'eqRadio', label: 'Audio Equalization', col: 0, type: 'select',
          options: EQUALIZATION, def: 'Normal', group: 'Group Setting',
          help: H('Audio Equalization — Radio',
            'Transmit equalization curve. Treble Boost lifts intelligibility through '
            + 'high ambient noise.') },
        { key: 'eqAcc', label: 'Audio Equalization', col: 1, type: 'select',
          options: EQUALIZATION, def: 'Normal', group: 'Group Setting', span: 2,
          help: H('Audio Equalization — Accessory & Intelligent Accessory',
            'Transmit equalization curve applied to accessory microphones.') },
      ] },
      { tab: 'Audio Settings', title: 'Speaker / RX Settings',
        columns: ['Radio & Accessory'], fields: [
        { key: 'volMax', label: 'Maximum Audio Volume', type: 'number', def: 255,
          min: 0, max: 255, group: 'Volume Control',
          help: H('Maximum Audio Volume',
            'Upper limit of the volume control, 0-255. Lowering this caps how loud the '
            + 'operator can make received audio.') },
        { key: 'volMin', label: 'Minimum Audio Volume', type: 'number', def: 0,
          min: 0, max: 255, group: 'Volume Control',
          help: H('Minimum Audio Volume',
            'Floor of the volume control, 0-255. Raising this above zero guarantees the '
            + 'operator can never fully mute received audio.') },
        { key: 'voiceAmp', label: 'Voice Amplifier Volume', type: 'number', def: 175,
          min: 0, max: 255, group: 'Volume Control',
          help: H('Voice Amplifier Volume',
            'Output level of the voice amplifier stage, 0-255.') },
        { key: 'toneOffset', label: 'Volume Offset (dB)', type: 'select',
          options: ['-12', '-9', '-6', '-3', '0', '3', '6'], def: '0', group: 'Alert Tones',
          help: H('Alert Tones — Volume Offset (dB)',
            'Shifts alert tone level relative to voice audio, so tones can be made '
            + 'quieter or louder than speech.') },
        { key: 'toneMin', label: 'Minimum Volume', type: 'number', def: 23,
          min: 0, max: 255, group: 'Alert Tones',
          help: H('Alert Tones — Minimum Volume',
            'Floor for alert tone level, 0-255. Keeps critical tones audible even with '
            + 'the volume knob turned down.') },
        { key: 'toneMax', label: 'Maximum Volume', type: 'number', def: 255,
          min: 0, max: 255, group: 'Alert Tones',
          help: H('Alert Tones — Maximum Volume',
            'Ceiling for alert tone level, 0-255.') },
        { key: 'rxEqRadio', label: 'Audio Equalization', col: 0, type: 'select',
          options: EQUALIZATION, def: 'Normal', group: 'Audio Equalization',
          help: H('Receive Audio Equalization — Radio',
            'Equalization curve applied to received audio played through the radio '
            + 'speaker.') },
      ] },
    ],
  };
}

export const PROFILE_NAMES = ['Default', 'Surveillance', 'Loud Audio', 'Xtreme 1_Sided',
  'Night Vision', 'NO TONES', 'FDS OFF'];

export const TREE = [
  { id: 'radioInfo', label: 'Radio Information' },
  { id: 'radioWide', label: 'Radio Wide' },
  { id: 'ergoWide', label: 'Radio Ergonomics Configuration', children: [
    { id: 'controls', label: 'Controls' },
    { id: 'display', label: 'Display' },
    { id: 'profiles', label: 'Radio Profiles',
      children: PROFILE_NAMES.map((n, i) => ({ id: `profile${i}`, label: n })) },
    { id: 'voiceWide', label: 'Voice Announcements', children: [
      { id: 'vaWide', label: 'Voice Announcement Wide' },
    ] },
  ] },
  { id: 'secure', label: 'Secure Configuration' },
  { id: 'emergency', label: 'Emergency Configuration' },
  { id: 'trunking', label: 'Trunking Configuration' },
  { id: 'zones', label: 'Zone Channel Assignment' },
];

export const PAGES = {
  radioInfo: {
    id: 'radioInfo', label: 'Radio Information', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'Radio Identity', fields: [
        { key: 'model', label: 'Model Number', type: 'readonly', def: 'H91TGD9PW9AN',
          help: H('Model Number',
            'Factory model string of the radio. Read from the radio and not editable '
            + 'in the codeplug.') },
        { key: 'serial', label: 'Serial Number', type: 'readonly', def: '673CWK9295',
          help: H('Serial Number', 'Factory serial number of the radio.') },
        { key: 'host', label: 'Host Version', type: 'readonly', def: 'R37.00.00',
          help: H('Host Version', 'Firmware version running on the radio.') },
        { key: 'alias', label: 'Radio Alias', type: 'text', def: '', max: 14,
          help: H('Radio Alias',
            'Name shown on the third line of the home screen and sent with calls so '
            + 'other units and dispatch see who is talking. On LAPD radios this is the '
            + 'officer name, not the unit number.') },
        { key: 'rid', label: 'Radio ID (RID)', type: 'number', def: 10000,
          min: 1, max: 16777215,
          help: H('Radio ID (RID)',
            'Numeric identity this radio presents to the trunking system on every '
            + 'registration, affiliation and call. Must be unique across the system.',
            ['Changing the RID forces the radio to re-register on the next power cycle.']) },
      ] },
    ],
  },

  radioWide: {
    id: 'radioWide', label: 'Radio Wide', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'Power Up', fields: [
        { key: 'powerUpZone', label: 'Power-Up Zone', type: 'number', def: 1, min: 1, max: 99,
          help: H('Power-Up Zone', 'Zone the radio selects each time it is switched on.') },
        { key: 'powerUpChannel', label: 'Power-Up Channel', type: 'number', def: 1,
          min: 1, max: 99,
          help: H('Power-Up Channel',
            'Channel within the power-up zone selected at switch-on.') },
        { key: 'powerUpTest', label: 'Power-Up Self Test', type: 'check', def: true,
          help: H('Power-Up Self Test',
            'Runs the internal self test at switch-on. A pass sounds a short '
            + 'medium-pitched tone; a failure sounds a short low-pitched tone and the '
            + 'LED blinks red rapidly.') },
      ] },
      { tab: 'General', title: 'Transmit', fields: [
        { key: 'timeOutTimer', label: 'Time-Out Timer (s)', type: 'number', def: 60,
          min: 0, max: 465,
          help: H('Time-Out Timer',
            'Maximum length of a single transmission in seconds. A warning tone sounds '
            + 'four seconds before the limit; at the limit the transmitter is cut and a '
            + 'long low-pitched tone sounds. Zero disables the timer.') },
        { key: 'txInhibit', label: 'Tx Inhibit on Busy Channel', type: 'check', def: false,
          help: H('Tx Inhibit on Busy Channel',
            'Prevents transmission while carrier is detected on the selected channel. '
            + 'Pressing PTT produces the Talk Prohibit tone instead of keying.') },
        { key: 'lowPowerDefault', label: 'Default to Low Power', type: 'check', def: false,
          help: H('Default to Low Power',
            'Selects low transmit power at power-up. Low power reduces range but extends '
            + 'battery life and reduces the chance of desense at close quarters.') },
      ] },
    ],
  },

  controls: {
    id: 'controls', label: 'Controls', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'Button Assignment', fields: [
        { key: 'btnOrange', label: 'Top (Orange) Button', type: 'select',
          options: BUTTON_FUNCTIONS, def: 'Emergency',
          help: H('Top (Orange) Button',
            'Function of the orange button on top of the radio. Conventionally left as '
            + 'Emergency so it behaves the same across the fleet.') },
        { key: 'btnTopSelect', label: 'Top Side (Select) Button', type: 'select',
          options: BUTTON_FUNCTIONS, def: 'Monitor',
          help: H('Top Side (Select) Button',
            'Function of the small select button on the top face beside the PTT side.') },
        { key: 'btnSide1', label: 'Side Button 1', type: 'select',
          options: BUTTON_FUNCTIONS, def: 'Scan On/Off',
          help: H('Side Button 1',
            'Function of the upper side button, directly below the PTT.') },
        { key: 'btnSide2', label: 'Side Button 2', type: 'select',
          options: BUTTON_FUNCTIONS, def: 'Light / Backlight',
          help: H('Side Button 2', 'Function of the lower side button.') },
        { key: 'btnData', label: 'Data Feature Button', type: 'select',
          options: BUTTON_FUNCTIONS, def: 'Message',
          help: H('Data Feature Button',
            'Function of the button to the right of the 4-way navigation pad.') },
      ] },
      { tab: 'General', title: 'Keypad', fields: [
        { key: 'keypadLock', label: 'Keypad Lock Enable', type: 'check', def: true,
          help: H('Keypad Lock Enable',
            'Allows the operator to lock the keypad so accidental presses in a pocket or '
            + 'holster do not change the channel.') },
        { key: 'lockPtt', label: 'Lock Includes PTT', type: 'check', def: false,
          help: H('Lock Includes PTT',
            'When set, the keypad lock also disables the PTT button.',
            ['Leaving this unset is strongly recommended so a locked radio can still '
             + 'transmit in an emergency.']) },
      ] },
    ],
  },

  display: {
    id: 'display', label: 'Display', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'Front Display', fields: [
        { key: 'backlightTimer', label: 'Backlight Timer (s)', type: 'select',
          options: ['Off', '5', '10', '15', '30', '60', 'Infinite'], def: '10',
          help: H('Backlight Timer',
            'How long the display backlight stays on after the last key press. Infinite '
            + 'keeps it lit permanently.') },
        { key: 'clock', label: 'Clock Display', type: 'check', def: true,
          help: H('Clock Display',
            'Shows the time on the second row of the status area.') },
        { key: 'clock24', label: '24 Hour Clock', type: 'check', def: false,
          help: H('24 Hour Clock',
            'Displays time as 00:00-23:59 instead of 12-hour with an AM/PM suffix.') },
        { key: 'showRid', label: 'Display Radio ID', type: 'check', def: false,
          help: H('Display Radio ID',
            'Shows the numeric RID on the third line instead of the radio alias.') },
        { key: 'intelligentLighting', label: 'Intelligent Lighting Enable', type: 'check',
          def: true,
          help: H('Intelligent Lighting Enable',
            'Master switch for the coloured notification bar on the main display. '
            + 'Individual categories are suppressed per radio profile.') },
      ] },
    ],
  },

  vaWide: {
    id: 'vaWide', label: 'Voice Announcement Wide', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'General', fields: [
        { key: 'priority', label: 'Voice Announcement Priority', type: 'select',
          options: ['Low', 'High'], def: 'Low',
          help: H('Voice Announcement Priority',
            'High allows an announcement to interrupt received voice audio. Low holds '
            + 'the announcement until the channel is idle.') },
        { key: 'suppressReplay', label: 'Suppress Replay', type: 'check', def: true,
          help: H('Suppress Replay',
            'Prevents the same announcement being repeated if the triggering condition '
            + 'recurs while it is still playing.') },
      ] },
      { tab: 'General', title: 'Voice Announcement', centered: true, fields: [
        { key: 'scanOn', label: 'Scan On', type: 'select', options: VA_SOUNDS,
          def: 'F_Scan_On', help: H('Scan On', 'Announcement played when scan is enabled.') },
        { key: 'scanOff', label: 'Scan Off', type: 'select', options: VA_SOUNDS,
          def: 'F_Scan_Off', help: H('Scan Off', 'Announcement played when scan is disabled.') },
        { key: 'monitorOn', label: 'Monitor On', type: 'select', options: VA_SOUNDS,
          def: '<None>', help: H('Monitor On',
            'Announcement played when carrier squelch monitoring is opened.') },
        { key: 'monitorOff', label: 'Monitor Off', type: 'select', options: VA_SOUNDS,
          def: '<None>', help: H('Monitor Off', 'Announcement played when monitoring ends.') },
        { key: 'directOn', label: 'Direct Mode On', type: 'select', options: VA_SOUNDS,
          def: 'F_Direct_Mode_On', help: H('Direct Mode On',
            'Announcement played when the radio switches to direct radio-to-radio '
            + 'operation, bypassing the repeater.') },
        { key: 'directOff', label: 'Direct Mode Off', type: 'select', options: VA_SOUNDS,
          def: 'F_Direct_Mode_Off', help: H('Direct Mode Off',
            'Announcement played when the radio returns to repeater operation.') },
        { key: 'txInhibitOn', label: 'Tx Inhibit On', type: 'select', options: VA_SOUNDS,
          def: 'F_Tx_Inhibit_On', help: H('Tx Inhibit On',
            'Announcement played when transmit inhibit is engaged.') },
        { key: 'txInhibitOff', label: 'Tx Inhibit Off', type: 'select', options: VA_SOUNDS,
          def: 'F_Tx_Inhibit_Off', help: H('Tx Inhibit Off',
            'Announcement played when transmit inhibit is released.') },
        { key: 'emergencyOn', label: 'Emergency On', type: 'select', options: VA_SOUNDS,
          def: '<None>', help: H('Emergency On',
            'Announcement played when the radio enters the emergency state.',
            ['Many agencies leave this unassigned so the emergency is not announced '
             + 'audibly to anyone standing near the operator.']) },
        { key: 'inCallOn', label: 'In-Call User Alert On', type: 'select', options: VA_SOUNDS,
          def: '<None>', help: H('In-Call User Alert On',
            'Announcement played when in-call user alert is enabled, which mutes voice '
            + 'on the affiliated talkgroup.') },
        { key: 'inCallOff', label: 'In-Call User Alert Off', type: 'select',
          options: VA_SOUNDS, def: '<None>',
          help: H('In-Call User Alert Off',
            'Announcement played when in-call user alert is disabled.') },
        { key: 'secureOn', label: 'Secure Tx Select On', type: 'select', options: VA_SOUNDS,
          def: '<None>', help: H('Secure Tx Select On',
            'Announcement played when the radio is set to transmit encrypted.') },
        { key: 'secureOff', label: 'Secure Tx Select Off', type: 'select', options: VA_SOUNDS,
          def: '<None>', help: H('Secure Tx Select Off',
            'Announcement played when the radio is set to transmit in the clear.') },
        { key: 'lockOn', label: 'Keypad / Controls Lock On', type: 'select',
          options: VA_SOUNDS, def: 'F_Keypad_Lock_On',
          help: H('Keypad / Controls Lock On',
            'Announcement played when the keypad or controls are locked.') },
        { key: 'lockOff', label: 'Keypad / Controls Lock Off', type: 'select',
          options: VA_SOUNDS, def: 'F_Keypad_Lock_Off',
          help: H('Keypad / Controls Lock Off',
            'Announcement played when the keypad or controls are unlocked.') },
        { key: 'ssaOutOfRange', label: 'Site Selectable Alert Allowed in Out of Range',
          type: 'check', def: false,
          help: H('Site Selectable Alert Allowed in Out of Range',
            'This field enables the radio to continue providing ergonomic feedback '
            + 'associated with the last received Site Selectable Alert (SSA), in the '
            + 'event that, during the Alert, the radio has roamed outside the Site\'s '
            + 'coverage range.\n\nErgonomic feedback of the decoded SSA includes '
            + 'sounding the recurring Voice Announcement associated with the SSA, and '
            + 'displaying its Alert Alias with Intelligent lighting, if enabled. This '
            + 'selection applies for Trunking communications.\n\nWhen disabled, the '
            + 'radio stops providing ergonomic feedback for the last Site Selectable '
            + 'Alert once the radio has roamed outside the Site\'s coverage range.',
            ['A Site Selectable Alert List is assigned to an ASTRO 25 Trunking System '
             + 'through its Site Selectable Alert List Selection field.',
             'You can activate and deactivate Site Selectable Alerts which have their '
             + 'Subscriber Encodable field enabled with a Site Selectable Alert '
             + 'menu-selection. Either a single site or all available sites in the Zone '
             + 'Care can be selected for.']) },
        { key: 'wrongBattery', label: 'Wrong Battery', type: 'select', options: VA_SOUNDS,
          def: 'F_Wrong_Battery',
          help: H('Wrong Battery',
            'Announcement played when a battery that is not approved for this model is '
            + 'attached.') },
        { key: 'fallbackOn', label: 'Channel Fallback On', type: 'select', options: VA_SOUNDS,
          def: '<None>', help: H('Channel Fallback On',
            'Announcement played when the site drops to channel fallback operation.') },
        { key: 'fallbackOff', label: 'Channel Fallback Off', type: 'select',
          options: VA_SOUNDS, def: '<None>',
          help: H('Channel Fallback Off',
            'Announcement played when the site recovers from channel fallback.') },
      ] },
    ],
  },

  secure: {
    id: 'secure', label: 'Secure Configuration', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'Encryption', fields: [
        { key: 'enabled', label: 'Secure Operation Enable', type: 'check', def: false,
          help: H('Secure Operation Enable',
            'Allows this radio to transmit and receive encrypted voice. Without a '
            + 'loaded key the radio can still receive clear traffic only.') },
        { key: 'algorithm', label: 'Encryption Algorithm', type: 'select',
          options: ['AES-256', 'DES-OFB', 'ADP / RC4'], def: 'AES-256',
          dependsOn: 'enabled',
          help: H('Encryption Algorithm',
            'Cipher used for secure voice. AES-256 is the current standard for public '
            + 'safety; ADP is a software-only option with weaker protection.') },
        { key: 'keyId', label: 'Key ID', type: 'number', def: 1, min: 1, max: 65535,
          dependsOn: 'enabled',
          help: H('Key ID',
            'Identifier of the traffic key this radio uses. Radios must share a Key ID '
            + 'to hear one another in secure mode.') },
        { key: 'strapping', label: 'Secure / Clear Strapping', type: 'select',
          options: ['Selectable', 'Secure Only', 'Clear Only'], def: 'Selectable',
          help: H('Secure / Clear Strapping',
            'Selectable lets the operator choose per transmission. Secure Only forces '
            + 'every transmission to be encrypted and blocks clear transmit entirely.') },
      ] },
    ],
  },

  emergency: {
    id: 'emergency', label: 'Emergency Configuration', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'Emergency', fields: [
        { key: 'type', label: 'Emergency Type', type: 'select',
          options: ['Alarm Only', 'Call Only', 'Alarm with Call', 'Silent Alarm'],
          def: 'Alarm with Call',
          help: H('Emergency Type',
            'Alarm sends a data alert to dispatch. Call opens a priority voice channel. '
            + 'Silent Alarm sends the alert with no tone, display change or LED so the '
            + 'operator does not give themselves away.') },
        { key: 'revert', label: 'Emergency Revert', type: 'select',
          options: ['Selected Channel', 'Preset Channel'], def: 'Selected Channel',
          help: H('Emergency Revert',
            'Selected Channel keeps the emergency on whatever channel is in use. Preset '
            + 'Channel moves it to a dedicated emergency talkgroup.') },
        { key: 'revertZone', label: 'Revert Zone', type: 'number', def: 1, min: 1, max: 99,
          help: H('Revert Zone', 'Zone containing the preset emergency channel.') },
        { key: 'revertChannel', label: 'Revert Channel', type: 'number', def: 1,
          min: 1, max: 99,
          help: H('Revert Channel', 'Channel used when Emergency Revert is set to Preset.') },
        { key: 'holdTime', label: 'Emergency Button Hold (ms)', type: 'number', def: 50,
          min: 0, max: 5000,
          help: H('Emergency Button Hold',
            'How long the orange button must be held before the emergency activates. '
            + 'The factory default is 50 milliseconds; raising it reduces accidental '
            + 'activations.') },
        { key: 'keepAlive', label: 'Emergency Keep-Alive', type: 'check', def: true,
          help: H('Emergency Keep-Alive',
            'Keeps the radio in the emergency state until dispatch clears it, even if '
            + 'the operator changes channel or power-cycles the radio.') },
      ] },
    ],
  },

  trunking: {
    id: 'trunking', label: 'Trunking Configuration', tabs: ['General'],
    sections: [
      { tab: 'General', title: 'System', fields: [
        { key: 'systemName', label: 'System Name', type: 'text', def: 'LARICS', max: 14,
          help: H('System Name',
            'Alias of the trunking system, shown briefly when the radio registers.') },
        { key: 'wacn', label: 'WACN', type: 'text', def: 'BEE00', max: 5,
          help: H('WACN',
            'Wide Area Communications Network identifier, a five-digit hexadecimal value '
            + 'that uniquely identifies the system nationally.') },
        { key: 'systemId', label: 'System ID', type: 'text', def: '1AC', max: 3,
          help: H('System ID',
            'Three-digit hexadecimal identifier of this system within the WACN.') },
        { key: 'siteLock', label: 'Site Lock Enable', type: 'check', def: true,
          help: H('Site Lock Enable',
            'Allows the operator to lock the radio to the current site and stop it '
            + 'roaming. Useful when a distant site is marginally stronger but congested.') },
        { key: 'affiliation', label: 'Talkgroup Affiliation', type: 'check', def: true,
          help: H('Talkgroup Affiliation',
            'Registers the selected talkgroup with the system so the site knows to '
            + 'assign this radio a channel when that talkgroup is active.') },
        { key: 'failsoft', label: 'Failsoft Enable', type: 'check', def: true,
          help: H('Failsoft Enable',
            'Allows the radio to fall back to a fixed conventional repeater pair if the '
            + 'trunking controller fails. A group of medium-pitched tones sounds on '
            + 'entry.') },
      ] },
    ],
  },

  zones: {
    id: 'zones', label: 'Zone Channel Assignment', tabs: ['General'], kind: 'zones',
  },
};

PROFILE_NAMES.forEach((name, i) => {
  PAGES[`profile${i}`] = profilePage(`profile${i}`, name);
});

export function defaults() {
  const cp = {};
  for (const [id, page] of Object.entries(PAGES)) {
    if (!page.sections) continue;
    cp[id] = {};
    for (const sec of page.sections) {
      for (const f of sec.fields) cp[id][f.key] = f.def;
    }
  }
  return cp;
}
