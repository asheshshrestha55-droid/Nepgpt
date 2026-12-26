export type LatestAppRelease = {
  tag: string;
  name: string;
  build: number;
  downloadUrl: string;
};

type GitHubRelease = {
  tag_name?: string;
  name?: string;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
};

export async function fetchLatestAppRelease(installedBuild: number, request: typeof fetch = fetch): Promise<LatestAppRelease | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await request('https://api.github.com/repos/asheshshrestha55-droid/Nepgpt/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Update check failed (HTTP ${response.status}).`);
    const release = await response.json() as GitHubRelease;
    const tag = typeof release.tag_name === 'string' ? release.tag_name : '';
    const match = tag.match(/^nepgpt-android-(\\d+)$/);
    if (!match) return null;
    const build = Number(match[1]);
    const apk = release.assets?.find((asset) => asset.name === 'app-release.apk');
    if (!Number.isSafeInteger(build) || build <= installedBuild || !apk?.browser_download_url) return null;
    return {
      tag,
      name: typeof release.name === 'string' && release.name ? release.name : tag,
      build,
      downloadUrl: apk.browser_download_url,
    };
  } finally {
    clearTimeout(timeout);
  }
}
