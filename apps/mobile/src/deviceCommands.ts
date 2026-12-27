export type DeviceCommand =
  | { type: 'settings'; action: string; label: string; note?: string }
  | { type: 'app'; packageName: string; url: string; label: string }
  | { type: 'alarm'; hour: number; minute: number; label: string }
  | { type: 'timer'; seconds: number; label: string }
  | { type: 'call'; number: string; label: string }
  | { type: 'sms'; number: string; body: string; label: string }
  | { type: 'navigate'; destination: string; label: string }
  | { type: 'search'; query: string; label: string }
  | { type: 'pc'; action: string; app?: string; label: string };

const APP_ALIASES: Record<string, { packageName: string; url: string; label: string }> = {
  youtube: { packageName: 'com.google.android.youtube', url: 'https://www.youtube.com', label: 'YouTube' },
  'you tube': { packageName: 'com.google.android.youtube', url: 'https://www.youtube.com', label: 'YouTube' },
  maps: { packageName: 'com.google.android.apps.maps', url: 'https://maps.google.com', label: 'Google Maps' },
  'google maps': { packageName: 'com.google.android.apps.maps', url: 'https://maps.google.com', label: 'Google Maps' },
  gmail: { packageName: 'com.google.android.gm', url: 'https://mail.google.com', label: 'Gmail' },
  chrome: { packageName: 'com.android.chrome', url: 'https://www.google.com/chrome', label: 'Chrome' },
};

function normalize(input: string): string {
  return input.toLowerCase().trim().replace(/[०-९]/g, (digit) => String('०१२३४५६७८९'.indexOf(digit))).replace(/[。！？،,!?]/g, ' ').replace(/\s+/g, ' ');
}

function parseClockTime(input: string): { hour: number; minute: number } | null {
  const match = input.match(/(?:set|create|make)?\s*(?:an?\s*)?alarm\s*(?:for|at)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)
    || input.match(/(?:अलार्म|alarm)\s*(?:लाई|को|for|at)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)
    || input.match(/(\d{1,2})時(?:(\d{1,2})分)?に?アラーム/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const meridiem = (match[3] || '').toLowerCase();
  if (hour > 23 || minute > 59) return null;
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  return { hour, minute };
}

function parseDuration(input: string): number | null {
  const match = input.match(/(?:set\s*)?(?:a\s*)?timer\s*(?:for)?\s*(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)/i)
    || input.match(/(\d+)\s*(秒|分|時間)\s*(?:の)?タイマー/)
    || input.match(/(\d+)\s*(सेकंड|सेकेन्ड|मिनट|मिनेट|घंटे|घण्टा)\s*(?:का|को)?\s*टाइमर/);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier = ['second', 'seconds', 'sec', 'secs', 'सेकंड', 'सेकेन्ड', '秒'].includes(unit) ? 1
    : ['hour', 'hours', 'hr', 'hrs', '時間', 'घंटे', 'घण्टा'].includes(unit) ? 3600 : 60;
  const seconds = amount * multiplier;
  return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 86400 ? seconds : null;
}

export function parseDeviceCommand(raw: string): DeviceCommand | null {
  const input = normalize(raw);
  if (!input || input.length > 500) return null;

  const pcContext = /(?:\b(?:on|in)\s+(?:my\s+)?(?:pc|computer|windows|desktop)\b|\bmy\s+(?:pc|computer|windows|desktop)\b|\bpc\s+(?:मा|में)|(?:मेरो|मेरा|मेरे)\s+(?:कम्प्युटर|कम्प्युटरमा|कंप्यूटर|कंप्यूटर में|कंप्यूटर पर)|\bpc(?:で|の))/i.test(input);
  if (pcContext) {
    const openPc = input.match(/^(?:please\s+)?(?:open|launch|start)\s+(?:my\s+)?(calculator|notepad|file explorer|explorer|paint|chrome|google chrome|edge|microsoft edge|browser|settings|vscode|vs code|terminal)\s+(?:on|in)\s+(?:my\s+)?(?:pc|computer|windows|desktop)$/i)
      || input.match(/^(?:मेरो|मेरा|मेरे)\s+(?:कम्प्युटरमा|कंप्यूटर में|कंप्यूटर पर)\s+(क्रोम|कैलकुलेटर|नोटपैड|एज|chrome|calculator|notepad|edge)\s+(?:खोल|खोलो|खोल्नुहोस्)$/)
      || input.match(/^pcで(chrome|calculator|notepad|edge)を開いて$/);
    if (openPc) {
      const aliases: Record<string, string> = { 'file explorer': 'explorer', explorer: 'explorer', 'google chrome': 'chrome', 'microsoft edge': 'edge', 'vs code': 'vscode', 'क्रोम': 'chrome', 'कैलकुलेटर': 'calculator', 'नोटपैड': 'notepad', 'एज': 'edge' };
      const app = aliases[openPc[1].toLowerCase()] || openPc[1].toLowerCase();
      return { type: 'pc', action: 'open-app', app, label: `open ${app} on your PC` };
    }
    if (/\b(?:volume up|increase (?:the )?volume|louder)\b|(?:आवाज|ध्वनि)\s*(?:बढाऊ|बढ़ाओ|तेज करो)|音量を上げて/i.test(input)) return { type: 'pc', action: 'volume-up', label: 'increase PC volume' };
    if (/\b(?:volume down|decrease (?:the )?volume|quieter)\b|(?:आवाज|ध्वनि)\s*(?:घटाऊ|कम करो)|音量を下げて/i.test(input)) return { type: 'pc', action: 'volume-down', label: 'decrease PC volume' };
    if (/\b(?:mute|silence)\b|(?:आवाज|ध्वनि)\s*(?:बन्द|बंद|मौन)|ミュート/i.test(input)) return { type: 'pc', action: 'mute', label: 'mute PC' };
    if (/\b(?:pause|play|play or pause)\b|(?:गीत|संगीत)\s*(?:रोक|चलाऊ)|(?:गाना|संगीत)\s*(?:रोक|चलाओ)|再生.*(?:停止|して)|一時停止/i.test(input)) return { type: 'pc', action: 'play-pause', label: 'toggle PC media playback' };
    if (/\b(?:next track|next song)\b|अर्को गीत|अगला गाना|次の曲/i.test(input)) return { type: 'pc', action: 'next-track', label: 'next PC track' };
    if (/\b(?:previous track|previous song)\b|अघिल्लो गीत|पिछला गाना|前の曲/i.test(input)) return { type: 'pc', action: 'previous-track', label: 'previous PC track' };
    if (/\b(?:lock|lock down)\s+(?:my\s+)?(?:pc|computer|windows|desktop)\b|(?:मेरो|मेरे)\s+(?:कम्प्युटर|कंप्यूटर)\s*(?:लक|लकडाउन)|PCをロック/i.test(input)) return { type: 'pc', action: 'lock', label: 'lock your PC' };
  }

  if (/^(?:open|show)\s+(?:the\s+)?(?:settings|setting)$|^(?:सेटिङ|सेटिंग)\s*(?:खोल|खोलो|खोल्नुहोस्)$|^設定を開いて$/.test(input)) {
    return { type: 'settings', action: 'android.settings.SETTINGS', label: 'phone settings' };
  }
  const settings: Array<[RegExp, string, string]> = [
    [/(?:open|show|turn on|turn off)\s+(?:the\s+)?(?:wi-?fi|wireless)(?:\s+settings)?|^(?:वाई ?फाई|वाइफाइ)\s*(?:सेटिङ|सेटिंग)?$|^wi-?fi設定$/, 'android.settings.WIFI_SETTINGS', 'Wi-Fi settings'],
    [/(?:open|show|turn on|turn off)\s+(?:the\s+)?bluetooth(?:\s+settings)?|^ब्लुटुथ\s*(?:सेटिङ|सेटिंग)?$|^bluetooth設定$/, 'android.settings.BLUETOOTH_SETTINGS', 'Bluetooth settings'],
    [/(?:open|show)\s+(?:the\s+)?display settings|^display settings$/, 'android.settings.DISPLAY_SETTINGS', 'display settings'],
    [/(?:open|show)\s+(?:the\s+)?sound settings|^sound settings$/, 'android.settings.SOUND_SETTINGS', 'sound settings'],
    [/^(?:open|show)\s+(?:the\s+)?location settings$/, 'android.settings.LOCATION_SOURCE_SETTINGS', 'location settings'],
    [/^(?:open|show)\s+(?:the\s+)?airplane mode settings$/, 'android.settings.AIRPLANE_MODE_SETTINGS', 'airplane-mode settings'],
  ];
  for (const [pattern, action, label] of settings) {
    if (pattern.test(input)) return { type: 'settings', action, label, note: /turn on|turn off/.test(input) ? 'Android will show the system controls; confirm the change there.' : undefined };
  }

  const alarm = parseClockTime(input);
  if (alarm) return { type: 'alarm', ...alarm, label: 'alarm' };
  const duration = parseDuration(input);
  if (duration) return { type: 'timer', seconds: duration, label: 'timer' };

  const appMatch = input.match(/^(?:open|launch|start)\s+(.+)$/)
    || input.match(/^(?:खोल|खोलो)\s+(.+)$/)
    || input.match(/^(.+)を開いて$/);
  if (appMatch) {
    const key = appMatch[1].trim();
    const app = APP_ALIASES[key];
    if (app) return { type: 'app', ...app };
  }

  const callMatch = input.match(/^(?:call|phone|dial)\s+([+\d][\d\s().-]{5,20})$/)
    || input.match(/^(?:कल गर|फोन गर|कॉल करो)\s*([+\d][\d\s().-]{5,20})$/)
    || input.match(/^([+\d][\d\s().-]{5,20})に電話して$/);
  if (callMatch) {
    const number = callMatch[1].replace(/[^+\d]/g, '');
    if (number.replace(/\D/g, '').length >= 6 && number.replace(/\D/g, '').length <= 15) return { type: 'call', number, label: 'phone dialer' };
  }

  const smsMatch = input.match(/^(?:text|sms|message)\s+([+\d][\d\s().-]{5,20})\s+(?:saying|that|:)?\s*(.+)$/i);
  if (smsMatch) {
    const number = smsMatch[1].replace(/[^+\d]/g, '');
    if (number.replace(/\D/g, '').length >= 6 && number.replace(/\D/g, '').length <= 15) return { type: 'sms', number, body: smsMatch[2].trim(), label: 'message composer' };
  }

  const navMatch = input.match(/^(?:navigate to|directions to|take me to|find route to)\s+(.+)$/)
    || input.match(/^(?:नक्सामा|नक्शे में)\s*(.+)$/)
    || input.match(/^(.+)まで案内して$/);
  if (navMatch?.[1]?.trim()) return { type: 'navigate', destination: navMatch[1].trim(), label: 'navigation' };

  const searchMatch = input.match(/^(?:search (?:the )?web for|google|look up)\s+(.+)$/)
    || input.match(/^(.+)を検索して$/)
    || input.match(/^(.+) खोजो$/);
  if (searchMatch?.[1]?.trim()) return { type: 'search', query: searchMatch[1].trim(), label: 'web search' };

  return null;
}
