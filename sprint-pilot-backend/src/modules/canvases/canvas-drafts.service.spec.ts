import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CanvasDraftsService } from './canvas-drafts.service.js';
import { CanvasesService } from './canvases.service.js';

describe('CanvasDraftsService', () => {
  const get = vi.fn();
  let service: CanvasDraftsService;

  beforeEach(async () => {
    get.mockReset();
    const module = await Test.createTestingModule({
      providers: [
        CanvasDraftsService,
        { provide: CanvasesService, useValue: { get } },
      ],
    }).compile();
    service = module.get(CanvasDraftsService);
    vi.stubEnv('OPENAI_API_KEY', 'fixture');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('checks ownership before requesting a diagram', async () => {
    const provider = vi.fn();
    vi.stubGlobal('fetch', provider);
    get.mockRejectedValue(new NotFoundException());
    await expect(
      service.draft('owner', 'project', 'task', 'task', 'canvas', {
        prompt: 'Draw a flow',
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(provider).not.toHaveBeenCalled();
  });

  it('returns a validated skeleton for the editor to review', async () => {
    get.mockResolvedValue({ title: 'Flow' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  direction: 'right',
                  nodes: [
                    { id: 'a', label: 'Start', shape: 'ellipse' },
                    { id: 'b', label: 'Finish', shape: 'rectangle' },
                  ],
                  edges: [{ from: 'a', to: 'b', label: '' }],
                }),
              },
            },
          ],
        }),
      ),
    );
    await expect(
      service.draft('owner', 'project', 'task', 'task', 'canvas', {
        prompt: 'Draw a flow',
      }),
    ).resolves.toMatchObject({
      shapes: 2,
      arrows: 1,
      skeleton: [
        expect.objectContaining({ type: 'ellipse' }),
        expect.objectContaining({ type: 'rectangle' }),
        expect.objectContaining({ type: 'arrow' }),
      ],
    });
  });
});
