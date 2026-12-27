import { browserDemoOnly } from './installMode';
import { verifyLocalDatabase } from './localDatabase';

export interface WebBuild {
  version: string;
  entry: string;
  files: string[];
}

// Only download app files from this installation. A static host can return its
// HTML fallback with status 200 for a missing script, so check the type too.
export async function verifyBuild(build: WebBuild, signal: AbortSignal) {
  const options: RequestInit = { signal, cache: 'no-store', redirect: 'error' };
  if (!Array.isArray(build.files) || !build.files.includes(build.entry) ||
      !build.files.every(file => typeof file === 'string' && /^assets\/[\w.-]+\.(js|css)$/.test(file))) {
    throw new Error('Incomplete release');
  }
  const page = await fetch('./index.html', options);
  const html = await page.text();
  if (!page.ok || !html.includes(`src="./${build.entry}"`)) throw new Error('Deployment changed');
  await Promise.all(build.files.map(async file => {
    const response = await fetch('./' + file, options);
    const type = response.headers.get('content-type') || '';
    const expected = file.endsWith('.css') ? 'text/css' : 'javascript';
    if (!response.ok || !type.includes(expected) || !(await response.arrayBuffer()).byteLength) {
      throw new Error('Missing app file');
    }
  }));
}

export async function checkBeforeReload(build: WebBuild, signal: AbortSignal) {
  try {
    await verifyBuild(build, signal);
  } catch {
    return 'Couldn’t verify all update files. Check your connection and try again in a few minutes.';
  }
  if (!browserDemoOnly) {
    try {
      await verifyLocalDatabase();
    } catch {
      return 'Couldn’t match the records on this screen to device storage. Export a copy of this screen’s data before closing BruFin. Check other tabs and available storage.';
    }
  }
  return null;
}
