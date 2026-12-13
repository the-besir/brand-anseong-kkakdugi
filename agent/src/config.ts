export const config = {
  serverUrl: (process.env.SERVER_URL ?? 'http://localhost:14080').replace(/\/$/, ''),
  token: process.env.AGENT_TOKEN ?? '',
  name: process.env.AGENT_NAME ?? 'mac-mini',
  concurrency: Number(process.env.AGENT_CONCURRENCY ?? 2),
  version: process.env.npm_package_version ?? '0.1.0',
};
