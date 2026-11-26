import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
// "sylo-whisper/headers" is the light entry: it loads without React or Next.
import { whisperHeaders } from 'sylo-whisper/headers';

const nextConfig: NextConfig = {
  trailingSlash: true,
  // This demo sits inside the package's repo, which has its own lockfile: say which folder is the project.
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
  async headers() {
    return [...whisperHeaders()];
  },
};

export default nextConfig;
