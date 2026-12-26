import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchLatestAppUpdate } from './updateChecker.ts';

function response(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

test('detects a newer stable APK release', async () => {
  const result = await fetchLatestAppUpdate(181, async () => response({
    tag_name: 'nepgpt-android-182',
    html_url: 'https://github.com/asheshshrestha55-droid/Nepgpt/releases/tag/nepgpt-android-182',
    body: 'Bug fixes',
    assets: [{ name: 'app-release.apk', browser_download_url: 'https://github.com/asheshshrestha55-droid/Nepgpt/releases/download/nepgpt-android-182/app-release.apk' }],
  }));
  assert.equal(result.available, true);
  assert.equal(result.latestBuild, 182);
});

test('reports current build when no newer release exists', async () => {
  const result = await fetchLatestAppUpdate(182, async () => response({
    tag_name: 'nepgpt-android-182',
    assets: [{ name: 'app-release.apk', browser_download_url: 'https://github.com/asheshshrestha55-droid/Nepgpt/releases/download/nepgpt-android-182/app-release.apk' }],
  }));
  assert.equal(result.available, false);
});

test('rejects a release without a trusted APK download', async () => {
  await assert.rejects(() => fetchLatestAppUpdate(1, async () => response({
    tag_name: 'nepgpt-android-183',
    assets: [{ name: 'app-release.apk', browser_download_url: 'https://example.com/app.apk' }],
  })), /valid APK download/);
});

test('rejects prereleases', async () => {
  await assert.rejects(() => fetchLatestAppUpdate(1, async () => response({ prerelease: true })), /not a public stable release/);
});
