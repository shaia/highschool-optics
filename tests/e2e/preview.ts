// Keep the server in this process so teardown does not depend on shell process trees.
export default async function serve() {
  const { preview } = await import('astro');
  const port = Number(process.env.E2E_PORT ?? 17551);
  const server = await preview({ server: { host: '127.0.0.1', port }, logLevel: 'error' });
  if (server.port !== port) {
    await server.stop();
    throw new Error('Set E2E_PORT to an available port');
  }
  return () => server.stop();
}
