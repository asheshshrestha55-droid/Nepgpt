export type AppUpdateInfo = {
  available: boolean;
  installedBuild: number;
  latestBuild: number;
  versionName: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string;
};

const RELEASE_API = 'https://api.github.com/repos/asheshshrestha55-droid/Nepgpt/releases/latest';

export async function fetchLatestAppUpdate(
  installedBuildNumber: number,
  fetchImpl: typeof fetch = fetch,
): Promise<AppUpdateInfo> {
  const response = await fetchImpl(RELEASE_API, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) throw new Error(response.status === 404
    ? 'No NepGPT APK release has been published yet.'
    : 'Could not check for NepGPT updates. Please try again later.');

  const release = await response.json() as {
    tag_name?: unknown;
    html_url?: unknown;
    body?: unknown;
    assets?: Array<{ name?: unknown; browser_download_url?: unknown }>;
    draft?: unknown;
    prerelease?: unknown;
  };
  if (release.draft || release.prerelease) throw new Error('The latest NepGPT release is not a public stable release.');
  const tag = typeof release.tag_name === 'string' ? release.tag_name : '';
  const match = tag.match(/^nepgpt-android-(\d+)$/);
  if (!match) throw new Error('The latest NepGPT release has an unrecognized version tag.');
  const latestBuild = Number(match[1]);
  const asset = release.assets?.find(item => item.name === 'app-release.apk');
  const downloadUrl = typeof asset?.browser_download_url === 'string' ? asset.browser_download_url : '';
  if (!downloadUrl.startsWith('https://github.com/asheshshrestha55-droid/Nepgpt/releases/download/')) {
    throw new Error('The latest NepGPT release does not contain a valid APK download.');
  }
  return {
    available: latestBuild > (Number.isFinite(installedBuildNumber) ? installedBuildNumber : 0),
    installedBuild: Number.isFinite(installedBuildNumber) ? installedBuildNumber : 0,
    latestBuild,
    versionName: tag,
    releaseNotes: typeof release.body === 'string' ? release.body : '',
    releaseUrl: typeof release.html_url === 'string' ? release.html_url : 'https://github.com/asheshshrestha55-droid/Nepgpt/releases/latest',
    downloadUrl,
  };
}
