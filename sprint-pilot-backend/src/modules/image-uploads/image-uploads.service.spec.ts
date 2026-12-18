import { ImageUploadsService } from './image-uploads.service.js';

describe('ImageUploadsService', () => {
  const service = new ImageUploadsService();

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('recognizes ImgBB error 103 without exposing the provider body', async () => {
    vi.stubEnv('IMGBB_API_KEY', 'fixture-key');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: { code: 103, message: 'private provider response' },
          },
          { status: 400 },
        ),
      ),
    );
    await expect(
      service.upload({
        buffer: Buffer.from('89504e470d0a1a0a', 'hex'),
        originalname: 'fixture.png',
      }),
    ).rejects.toMatchObject({
      status: 502,
      message: expect.stringContaining('ImgBB blocked the upload (code 103)'),
    });
  });

  it('rejects an unsupported signature before calling ImgBB', async () => {
    const upload = vi.fn();
    vi.stubGlobal('fetch', upload);
    await expect(
      service.upload({
        buffer: Buffer.from('<svg/>'),
        originalname: 'fake.png',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(upload).not.toHaveBeenCalled();
  });
});
