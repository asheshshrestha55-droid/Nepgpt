import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const easConfig = JSON.parse(await readFile(new URL('../eas.json', import.meta.url), 'utf8'));
const appConfig = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
const appSource = await readFile(new URL('../app/index.tsx', import.meta.url), 'utf8');
const mobilePackage = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
await readFile(new URL('../../../package-lock.json', import.meta.url), 'utf8');

assert.equal(easConfig.cli.appVersionSource, 'remote');
assert.equal(mobilePackage.dependencies['react-native-safe-area-context'], '~5.3.0');
assert.equal(easConfig.build.preview.distribution, 'internal');
assert.equal(easConfig.build.preview.android.buildType, 'apk');
assert.equal(easConfig.build.preview.env.EXPO_PUBLIC_API_URL, 'https://nepgpt.onrender.com');
assert.equal(easConfig.build['ios-simulator'].distribution, 'internal');
assert.equal(easConfig.build['ios-simulator'].ios.simulator, true);
assert.equal(easConfig.build.production.android.buildType, 'app-bundle');
assert.equal(easConfig.build.production.env.EXPO_PUBLIC_API_URL, 'https://nepgpt.onrender.com');
assert.equal(appConfig.expo.android.package, 'com.nepgpt.app');
assert.equal(appConfig.expo.ios.config.usesNonExemptEncryption, false);
assert.match(appSource, /EXPO_PUBLIC_API_URL\s*\|\|\s*'https:\/\/nepgpt\.onrender\.com'/);
assert.doesNotMatch(appSource, /GROQ_API_KEY/);

console.log('PASS Android APK profile, production App Bundle profile, backend URL, and mobile secret isolation');
