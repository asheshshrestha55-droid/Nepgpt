import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeviceCommand } from './deviceCommands.ts';

test('recognizes Android system settings in English and Nepali', () => {
  assert.deepEqual(parseDeviceCommand('open settings'), { type: 'settings', action: 'android.settings.SETTINGS', label: 'phone settings' });
  assert.equal(parseDeviceCommand('open wifi settings')?.type, 'settings');
  assert.equal(parseDeviceCommand('ब्लुटुथ सेटिङ')?.type, 'settings');
});

test('parses alarms and timers with bounds', () => {
  assert.deepEqual(parseDeviceCommand('set an alarm for 6:30 am'), { type: 'alarm', hour: 6, minute: 30, label: 'alarm' });
  assert.deepEqual(parseDeviceCommand('set timer for 5 minutes'), { type: 'timer', seconds: 300, label: 'timer' });
  assert.equal(parseDeviceCommand('set timer for 99999 hours'), null);
});

test('opens only allowlisted apps', () => {
  assert.equal(parseDeviceCommand('open youtube')?.type, 'app');
  assert.equal(parseDeviceCommand('open unknown secret app'), null);
});

test('opens dialer and SMS composer without sending or calling', () => {
  assert.equal(parseDeviceCommand('call +977 9812345678')?.type, 'call');
  const sms = parseDeviceCommand('text 9812345678 saying hello');
  assert.equal(sms?.type, 'sms');
  if (sms?.type === 'sms') assert.equal(sms.body, 'hello');
});

test('supports maps and web search and rejects unrelated text', () => {
  assert.equal(parseDeviceCommand('navigate to Kathmandu Durbar Square')?.type, 'navigate');
  assert.equal(parseDeviceCommand('search web for weather in Nepal')?.type, 'search');
  assert.equal(parseDeviceCommand('explain photosynthesis') , null);
  assert.equal(parseDeviceCommand('x'.repeat(501)), null);
});

test('recognizes explicit Windows PC app and media commands', () => {
  assert.deepEqual(parseDeviceCommand('open Chrome on my PC'), { type: 'pc', action: 'open-app', app: 'chrome', label: 'open chrome on your PC' });
  assert.equal(parseDeviceCommand('open calculator on my computer')?.type, 'pc');
  assert.equal(parseDeviceCommand('volume up on my PC')?.type, 'pc');
  assert.equal(parseDeviceCommand('pause music on my PC')?.type, 'pc');
  assert.equal(parseDeviceCommand('lock my PC')?.type, 'pc');
  assert.equal(parseDeviceCommand('मेरे कंप्यूटर में क्रोम खोलो')?.type, 'pc');
  assert.equal(parseDeviceCommand('PCでChromeを開いて')?.type, 'pc');
  assert.equal(parseDeviceCommand('PCの音量を上げて')?.type, 'pc');
  assert.equal(parseDeviceCommand('音量を上げて on my PC')?.type, 'pc');
  assert.equal(parseDeviceCommand('open secret app on my PC'), null);
});
