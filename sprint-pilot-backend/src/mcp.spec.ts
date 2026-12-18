import { createInterface } from 'node:readline';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

it('serves MCP over stdio with fixed credentials and workspace', async () => {
  const workspace = 'a'.repeat(24);
  const projectId = 'b'.repeat(24);
  const requests: unknown[] = [];
  const api = createServer((req, res) => {
    requests.push([
      req.method,
      req.url,
      req.headers.authorization,
      req.headers['x-workspace-id'],
    ]);
    if (req.url === '/projects') res.end('[]');
    else {
      res.statusCode = 403;
      res.end('private details');
    }
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  try {
    const address = api.address();
    if (!address || typeof address === 'string') throw new Error();
    const child = spawn(
      process.execPath,
      [
        '--experimental-strip-types',
        fileURLToPath(new URL('./mcp.ts', import.meta.url)),
      ],
      {
        env: {
          ...process.env,
          SPRINTPILOT_API_URL: 'http://127.0.0.1:' + address.port,
          SPRINTPILOT_TOKEN: 'fixture',
          SPRINTPILOT_WORKSPACE_ID: workspace,
        },
      },
    );
    let output = '';
    child.stdout.on('data', (data: Buffer) => {
      output += data.toString();
    });
    const closed = once(child, 'close');
    const messages = [
      [
        'initialize',
        {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'test', version: '1' },
        },
      ],
      ['notifications/initialized', {}],
      ['tools/list', {}],
      ['tools/call', { name: 'list_projects' }],
      ['tools/call', { name: 'list_tasks', arguments: { projectId } }],
      [
        'tools/call',
        { name: 'list_tasks', arguments: { projectId, workspace } },
      ],
      [
        'tools/call',
        { name: 'list_tasks', arguments: { projectId: '../admin' } },
      ],
    ];
    child.stdin.end(
      messages
        .map(([method, params], i) =>
          JSON.stringify({
            jsonrpc: '2.0',
            id: i === 1 ? undefined : i,
            method,
            params,
          }),
        )
        .join('\n') + '\n',
    );
    expect((await closed)[0]).toBe(0);
    const replies = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as unknown);
    expect(replies).toMatchObject([
      { result: { protocolVersion: '2025-06-18' } },
      { result: { tools: expect.any(Array) } },
      { result: { content: [{ text: '[]' }] } },
      { result: { isError: true } },
      { error: { code: -32602 } },
      { error: { code: -32602 } },
    ]);
    expect(output).not.toMatch(/private details|fixture/);
    expect(requests).toEqual(
      ['/projects', '/projects/' + projectId + '/tasks'].map((path) => [
        'GET',
        path,
        'Bearer fixture',
        workspace,
      ]),
    );
  } finally {
    api.close();
  }
});

it('requires a one-time user approval before forwarding a scoped task patch', async () => {
  const projectId = 'a'.repeat(24),
    taskId = 'b'.repeat(24),
    workspace = 'c'.repeat(24);
  const requests: unknown[] = [];
  const api = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += String(chunk);
    requests.push([req.method, req.url, req.headers['x-workspace-id'], body]);
    res.end('{}');
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const address = api.address();
  if (!address || typeof address === 'string') throw new Error();
  const child = spawn(
    process.execPath,
    [
      '--experimental-strip-types',
      fileURLToPath(new URL('./mcp.ts', import.meta.url)),
    ],
    {
      env: {
        ...process.env,
        SPRINTPILOT_API_URL: 'http://127.0.0.1:' + address.port,
        SPRINTPILOT_TOKEN: 'fixture',
        SPRINTPILOT_ALLOW_WRITES: 'true',
        SPRINTPILOT_WORKSPACE_ID: workspace,
      },
    },
  );
  try {
    const lines = createInterface({ input: child.stdout })[
      Symbol.asyncIterator
    ]();
    const exchange = async (message: object) => {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
      return JSON.parse(String((await lines.next()).value)) as Record<
        string,
        unknown
      >;
    };
    await exchange({
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: { elicitation: { form: {} } },
        clientInfo: { name: 'test', version: '1' },
      },
    });
    const call = (id: number, extra: object = {}) =>
      exchange({
        id,
        method: 'tools/call',
        params: {
          name: 'update_task',
          arguments: { projectId, taskId, status: 'done', ...extra },
        },
      });
    expect(await call(2, { workspace })).toMatchObject({
      error: { code: -32602 },
    });
    expect(await call(3, { status: 'invalid' })).toMatchObject({
      error: { code: -32602 },
    });
    const review = await call(4);
    expect(review).toMatchObject({
      method: 'elicitation/create',
      params: { message: expect.stringContaining('"status":"done"') },
    });
    expect(
      await exchange({ id: review.id, result: { action: 'decline' } }),
    ).toMatchObject({ id: 4, result: { isError: true } });
    const second = await call(5);
    expect(requests).toEqual([]);
    const accept = {
      id: second.id,
      result: {
        action: 'accept',
        content: { approve: true, status: 'blocked' },
      },
    };
    expect(await exchange(accept)).toMatchObject({
      id: 5,
      result: { content: [{ text: '{}' }] },
    });
    await exchange(accept);
    expect(requests).toEqual([
      [
        'PATCH',
        '/projects/' + projectId + '/tasks/' + taskId,
        workspace,
        '{"status":"done"}',
      ],
    ]);
  } finally {
    child.stdin.end();
    child.kill();
    api.close();
  }
});
