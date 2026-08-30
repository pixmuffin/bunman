export async function startEchoServer(): Promise<{
  baseUrl: string;
  stop: () => void;
}> {
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      const status = Number(url.searchParams.get("status") ?? "200");
      const headers: Record<string, string> = {};
      req.headers.forEach((v, k) => {
        headers[k] = v;
      });
      const body = await req.text();
      return new Response(
        JSON.stringify({
          method: req.method,
          path: url.pathname,
          headers,
          body,
        }),
        {
          status: Number.isFinite(status) ? status : 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    },
  });
  return {
    baseUrl: `http://127.0.0.1:${server.port}`,
    stop: () => server.stop(true),
  };
}
