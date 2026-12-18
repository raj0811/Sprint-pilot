import { Test } from '@nestjs/testing';
import { Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service.js';
import { configureHttp } from '../src/config/configure-http.js';
import { DatabaseModule } from '../src/database/database.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { ProjectsService } from '../src/modules/projects/projects.service.js';
import { SprintsService } from '../src/modules/sprints/sprints.service.js';
import { TasksService } from '../src/modules/tasks/tasks.service.js';
import { CanvasesService } from '../src/modules/canvases/canvases.service.js';
import { ImageUploadsUnavailableException } from '../src/common/http/image-uploads-unavailable.exception.js';
import { ImageUploadProviderException } from '../src/common/http/image-upload-provider.exception.js';

const workspaceMembership = vi.fn();

@Module({
  providers: [{ provide: DatabaseService, useValue: { WorkspaceMemberSchema: { findOne: () => ({ lean: () => ({ exec: workspaceMembership }) }) } } }],
  exports: [DatabaseService],
})
class TestDatabaseModule {}

describe('HTTP foundation (e2e)', () => {
  let app: NestExpressApplication;
  const login = vi.fn();
  const verifyToken = vi.fn();
  const addImage = vi.fn();
  const reorder = vi.fn();
  const updateTask = vi.fn();
  const updateMemberStatus = vi.fn();
  const listProjects = vi.fn();
  const createCanvas = vi.fn();
  const saveCanvas = vi.fn();
  const remove = vi.fn();
  const uploadLogo = vi.fn();
  const addLink = vi.fn();
  const updateLink = vi.fn();
  const removeLink = vi.fn();

  beforeAll(async () => {
    vi.stubEnv('MONGODB_URI', 'mongodb://localhost:27017/test');
    vi.stubEnv('JWT_SECRET', 'x'.repeat(32));
    vi.stubEnv('CORS_ORIGINS', 'https://app.example.test');
    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideModule(DatabaseModule)
      .useModule(TestDatabaseModule)
      .overrideProvider(AuthService)
      .useValue({ login, verifyToken })
      .overrideProvider(ProjectsService)
      .useValue({ remove, uploadLogo, list: listProjects, addLink, updateLink, removeLink })
      .overrideProvider(SprintsService)
      .useValue({ addImage, reorder })
      .overrideProvider(TasksService)
      .useValue({ update: updateTask, updateMemberStatus })
      .overrideProvider(CanvasesService)
      .useValue({ create: createCanvas, save: saveCanvas })
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    configureHttp(app);
    await app.init();
  });

  it('preserves the legacy root', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it.each(['/health', '/api/v1/health'])(
    'serves liveness at %s',
    async (path) => {
      await request(app.getHttpServer())
        .get(path)
        .expect(200)
        .expect('Content-Type', /application\/json/)
        .expect('Cache-Control', 'no-store')
        .expect('X-Content-Type-Options', 'nosniff')
        .expect('X-Frame-Options', 'DENY')
        .expect('X-Request-Id', /^[\da-f-]{36}$/)
        .expect({ status: 'ok' })
        .expect(({ headers }) =>
          expect(headers['x-powered-by']).toBeUndefined(),
        );
    },
  );

  it('allows a configured origin to send an Authorization header', () => {
    return request(app.getHttpServer())
      .options('/api/v1/health')
      .set('Origin', 'https://app.example.test')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'Authorization')
      .expect(204)
      .expect('Access-Control-Allow-Origin', 'https://app.example.test')
      .expect('Access-Control-Allow-Headers', /Authorization/i);
  });

  it('omits CORS permission for other origins', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://other.example.test')
      .expect(200)
      .expect(({ headers }) =>
        expect(headers['access-control-allow-origin']).toBeUndefined(),
      );
  });

  it('validates a DTO body before invoking the service', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send([])
      .expect(400)
      .expect({
        statusCode: 400,
        message: 'Request body must be a JSON object.',
        error: 'Bad Request',
      });
    expect(login).not.toHaveBeenCalled();
  });

  it('redacts malformed request bodies from client errors', () => {
    return request(app.getHttpServer())
      .post('/auth/login')
      .type('json')
      .send('sensitive-payload')
      .expect(400)
      .expect({
        statusCode: 400,
        message: 'Bad Request',
        error: 'Bad Request',
      });
  });

  it('returns 401 when the legacy account route has no bearer token', () => {
    return request(app.getHttpServer()).get('/auth/me').expect(401).expect({
      statusCode: 401,
      message: 'A bearer access token is required.',
      error: 'Unauthorized',
    });
  });

  it('requires a bearer token on the projects route', () => {
    return request(app.getHttpServer()).get('/projects').expect(401);
  });

  it('requires authentication and rejects a foreign workspace before running sprint actions', async () => {
    const project = '507f1f77bcf86cd799439011';
    const sprint = '507f1f77bcf86cd799439012';
    const path = `/projects/${project}/sprints/${sprint}/plan`;
    await request(app.getHttpServer()).get(path).expect(401);
    verifyToken.mockReturnValueOnce({ sub: '507f1f77bcf86cd799439001' });
    workspaceMembership.mockResolvedValueOnce(null);
    await request(app.getHttpServer()).post(path)
      .set('Authorization', 'Bearer test-token')
      .set('X-Workspace-Id', '507f1f77bcf86cd799439099')
      .send({ action: 'close' }).expect(403);
  });

  it.each(['order', '507f1f77bcf86cd799439012'])(
    'requires a bearer token for sprint PATCH %s',
    async (target) => {
      await request(app.getHttpServer())
        .patch(`/projects/507f1f77bcf86cd799439011/sprints/${target}`)
        .send({})
        .expect(401);
    },
  );

  it('passes an authenticated multipart image to the scoped upload service', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const project = '507f1f77bcf86cd799439011';
    const sprint = '507f1f77bcf86cd799439012';
    const image = Buffer.from('89504e470d0a1a0a', 'hex');
    verifyToken.mockReturnValueOnce({ sub: owner });
    addImage.mockResolvedValueOnce({
      name: 'sample.png',
      url: 'https://i.ibb.co/a/sample.png',
    });
    await request(app.getHttpServer())
      .post(`/projects/${project}/sprints/${sprint}/images`)
      .set('Authorization', 'Bearer test-token')
      .attach('image', image, 'sample.png')
      .expect(201);
    expect(addImage).toHaveBeenCalledWith(
      owner,
      project,
      sprint,
      expect.objectContaining({ buffer: image, originalname: 'sample.png' }),
    );
  });

  it('routes authenticated sprint order and task updates to their feature services', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const project = '507f1f77bcf86cd799439011';
    const item = '507f1f77bcf86cd799439012';
    verifyToken
      .mockReturnValueOnce({ sub: owner })
      .mockReturnValueOnce({ sub: owner });
    reorder.mockResolvedValueOnce([]);
    updateTask.mockResolvedValueOnce({ _id: item, status: 'done' });

    await request(app.getHttpServer())
      .patch(`/projects/${project}/sprints/order`)
      .set('Authorization', 'Bearer fixture-token')
      .send({ sprintIds: [item] })
      .expect(200, []);
    await request(app.getHttpServer())
      .patch(`/projects/${project}/tasks/${item}`)
      .set('Authorization', 'Bearer fixture-token')
      .send({ status: 'done' })
      .expect(200, { _id: item, status: 'done' });
    expect(reorder).toHaveBeenCalledWith(owner, project, { sprintIds: [item] });
    expect(updateTask).toHaveBeenCalledWith(owner, project, item, {
      status: 'done',
    });
  });

  it('requires authentication before parsing a task attachment', async () => {
    await request(app.getHttpServer())
      .post(
        '/projects/507f1f77bcf86cd799439011/tasks/507f1f77bcf86cd799439012/images',
      )
      .attach('image', Buffer.from('test'), 'sample.png')
      .expect(401);
  });

  it('guards project deletion and returns 204 for an owned project', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const project = '507f1f77bcf86cd799439011';
    await request(app.getHttpServer())
      .delete(`/projects/${project}`)
      .expect(401);
    expect(remove).not.toHaveBeenCalled();
    verifyToken.mockReturnValueOnce({ sub: owner });
    await request(app.getHttpServer())
      .delete(`/projects/${project}`)
      .set('Authorization', 'Bearer fixture-token')
      .expect(204);
    expect(remove).toHaveBeenCalledWith(owner, project);
  });

  it('passes a multipart logo to the service with verified ownership', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const project = '507f1f77bcf86cd799439011';
    const image = Buffer.from('89504e470d0a1a0a', 'hex');
    verifyToken.mockReturnValueOnce({ sub: owner });
    uploadLogo.mockResolvedValueOnce({
      name: 'logo.png',
      url: 'https://i.ibb.co/a/logo.png',
    });
    await request(app.getHttpServer())
      .post(`/projects/${project}/logo`)
      .set('Authorization', 'Bearer fixture-token')
      .attach('image', image, 'logo.png')
      .expect(201);
    expect(uploadLogo).toHaveBeenCalledWith(
      owner,
      project,
      expect.objectContaining({ buffer: image }),
    );
  });

  it('returns actionable setup guidance when image uploads are unavailable', async () => {
    verifyToken.mockReturnValueOnce({ sub: '507f1f77bcf86cd799439001' });
    uploadLogo.mockRejectedValueOnce(new ImageUploadsUnavailableException());
    await request(app.getHttpServer())
      .post('/projects/507f1f77bcf86cd799439011/logo')
      .set('Authorization', 'Bearer fixture-token')
      .attach('image', Buffer.from('89504e470d0a1a0a', 'hex'), 'logo.png')
      .expect(503)
      .expect({
        statusCode: 503,
        message:
          'Image uploads are unavailable. Set IMGBB_API_KEY in the backend environment and restart the backend.',
        error: 'Service Unavailable',
      });
  });

  it('reports a blocked ImgBB upload while preserving the 502 contract', async () => {
    verifyToken.mockReturnValueOnce({ sub: '507f1f77bcf86cd799439001' });
    uploadLogo.mockRejectedValueOnce(
      new ImageUploadProviderException('forbidden'),
    );
    await request(app.getHttpServer())
      .post('/projects/507f1f77bcf86cd799439011/logo')
      .set('Authorization', 'Bearer fixture-token')
      .attach('image', Buffer.from('89504e470d0a1a0a', 'hex'), 'logo.png')
      .expect(502)
      .expect({
        statusCode: 502,
        message:
          'ImgBB blocked the upload (code 103). Check your ImgBB account or contact ImgBB support.',
        error: 'Bad Gateway',
      });
  });

  it.each(['project', 'sprint', 'task'])(
    'creates an authenticated %s canvas and saves a revision',
    async (scope) => {
      const owner = '507f1f77bcf86cd799439001';
      const project = '507f1f77bcf86cd799439011';
      const parent = scope === 'project' ? project : '507f1f77bcf86cd799439012';
      const id = '507f1f77bcf86cd799439013';
      const path = `/projects/${project}/canvases/${scope}/${parent}`;
      const payload = { title: 'Flow', revision: 0, elements: [] };
      await request(app.getHttpServer())
        .post(path)
        .send({ title: 'Flow' })
        .expect(401);
      verifyToken
        .mockReturnValueOnce({ sub: owner })
        .mockReturnValueOnce({ sub: owner });
      createCanvas.mockResolvedValueOnce({ _id: id, ...payload });
      saveCanvas.mockResolvedValueOnce({ _id: id, ...payload, revision: 1 });
      await request(app.getHttpServer())
        .post(path)
        .set('Authorization', 'Bearer fixture-token')
        .send({ title: 'Flow' })
        .expect(201, { _id: id, ...payload });
      await request(app.getHttpServer())
        .patch(`${path}/${id}`)
        .set('Authorization', 'Bearer fixture-token')
        .send(payload)
        .expect(200, { _id: id, ...payload, revision: 1 });
      expect(createCanvas).toHaveBeenLastCalledWith(
        owner,
        project,
        scope,
        parent,
        { title: 'Flow' },
      );
      expect(saveCanvas).toHaveBeenLastCalledWith(
        owner,
        project,
        scope,
        parent,
        id,
        payload,
      );
    },
  );

  it('accepts a canvas image scene above the default JSON size limit', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const project = '507f1f77bcf86cd799439011';
    const id = '507f1f77bcf86cd799439013';
    const scene = {
      elements: [],
      files: {
        fixture: { dataURL: 'data:image/png;base64,' + 'a'.repeat(140_000) },
      },
    };
    verifyToken.mockReturnValueOnce({ sub: owner });
    saveCanvas.mockResolvedValueOnce({ _id: id, revision: 1 });
    const payload = { title: 'Flow', revision: 0, scene };
    await request(app.getHttpServer())
      .patch(`/projects/${project}/canvases/project/${project}/${id}`)
      .set('Authorization', 'Bearer fixture-token')
      .send(payload)
      .expect(200);
    expect(saveCanvas).toHaveBeenLastCalledWith(
      owner,
      project,
      'project',
      project,
      id,
      payload,
    );
  });

  it('guards AI planning and validates the parent target before drafting', async () => {
    const target = { level: 'task' };
    await request(app.getHttpServer()).post('/planning/apply').send({ target }).expect(401);
    verifyToken.mockReturnValueOnce({ sub: '507f1f77bcf86cd799439001' });
    await request(app.getHttpServer()).post('/planning/draft')
      .set('Authorization', 'Bearer fixture-token')
      .send({ target, prompt: 'Plan this task' })
      .expect(400);
  });

  it('rejects an unverified workspace switch and allows a verified member to list projects', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const actor = '507f1f77bcf86cd799439002';
    const read = () => request(app.getHttpServer()).get('/projects').set('X-Workspace-Id', owner).set('Authorization', 'Bearer fixture-token');
    verifyToken.mockReturnValueOnce({ sub: actor }).mockReturnValueOnce({ sub: actor });
    workspaceMembership.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: actor });
    listProjects.mockResolvedValueOnce([]);
    await read().expect(403);
    await read().expect(200, []);
    expect(listProjects).toHaveBeenLastCalledWith(owner);
  });

  it('routes member status updates with the actor and blocks owner-only workspace changes', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const actor = '507f1f77bcf86cd799439002';
    const project = '507f1f77bcf86cd799439011';
    const task = '507f1f77bcf86cd799439012';
    verifyToken.mockReturnValueOnce({ sub: actor }).mockReturnValueOnce({ sub: actor });
    workspaceMembership.mockResolvedValueOnce({ _id: actor }).mockResolvedValueOnce({ _id: actor });
    updateMemberStatus.mockResolvedValueOnce({ status: 'done' });
    await request(app.getHttpServer()).patch(`/projects/${project}/tasks/${task}`)
      .set('X-Workspace-Id', owner).set('Authorization', 'Bearer fixture-token').send({ status: 'done' }).expect(200);
    expect(updateMemberStatus).toHaveBeenCalledWith(owner, actor, project, task, { status: 'done' });
    await request(app.getHttpServer()).post('/workspaces/teams')
      .set('X-Workspace-Id', owner).set('Authorization', 'Bearer fixture-token').send({ name: 'New team' }).expect(403);
  });

  it('lists multiple selected projects and denies direct reads of unselected projects', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const actor = '507f1f77bcf86cd799439002';
    const first = '507f1f77bcf86cd799439011';
    const second = '507f1f77bcf86cd799439021';
    const hidden = '507f1f77bcf86cd799439031';
    const auth = { 'X-Workspace-Id': owner, Authorization: 'Bearer fixture-token' };
    for (let index = 0; index < 2; index++) {
      verifyToken.mockReturnValueOnce({ sub: actor });
      workspaceMembership.mockResolvedValueOnce({ access: 'project', projectAccess: { [first]: 'viewer', [second]: 'editor' } });
    }
    listProjects.mockResolvedValueOnce([{ _id: first }, { _id: second }]);
    await request(app.getHttpServer()).get('/projects').set(auth).expect(200, [{ _id: first }, { _id: second }]);
    expect(listProjects).toHaveBeenLastCalledWith(owner, [first, second]);
    await request(app.getHttpServer()).get(`/projects/${hidden}/tasks`).set(auth).expect(403);
  });

  it('limits project-only members to their shared project and denies viewer writes', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const actor = '507f1f77bcf86cd799439002';
    const project = '507f1f77bcf86cd799439011';
    const other = '507f1f77bcf86cd799439021';
    const task = '507f1f77bcf86cd799439012';
    const auth = { 'X-Workspace-Id': owner, Authorization: 'Bearer fixture-token' };
    for (let count = 0; count < 4; count++) {
      verifyToken.mockReturnValueOnce({ sub: actor });
      workspaceMembership.mockResolvedValueOnce({ access: 'project', projectAccess: { [project]: 'viewer' } });
    }
    listProjects.mockResolvedValueOnce([]);
    await request(app.getHttpServer()).get('/projects').set(auth).expect(200);
    expect(listProjects).toHaveBeenLastCalledWith(owner, [project]);
    await request(app.getHttpServer()).get(`/projects/${other}/tasks`).set(auth).expect(403);
    await request(app.getHttpServer()).patch(`/projects/${project}/tasks/${task}`).set(auth).send({ status: 'done' }).expect(403);
    await request(app.getHttpServer()).get('/workspaces/current').set(auth).expect(200, { members: [], teams: [] });
  });

  it('allows scoped editor updates and denies cross-project moves and access changes', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const actor = '507f1f77bcf86cd799439002';
    const project = '507f1f77bcf86cd799439011';
    const other = '507f1f77bcf86cd799439021';
    const task = '507f1f77bcf86cd799439012';
    const auth = { 'X-Workspace-Id': owner, Authorization: 'Bearer fixture-token' };
    for (let count = 0; count < 4; count++) {
      verifyToken.mockReturnValueOnce({ sub: actor });
      workspaceMembership.mockResolvedValueOnce({ access: 'project', projectAccess: { [project]: 'editor' } });
    }
    updateTask.mockResolvedValueOnce({ description: 'Updated' });
    await request(app.getHttpServer()).patch(`/projects/${project}/tasks/${task}`).set(auth).send({ description: 'Updated' }).expect(200);
    expect(updateTask).toHaveBeenLastCalledWith(owner, project, task, { description: 'Updated' });
    await request(app.getHttpServer()).patch(`/projects/${project}/tasks/${task}`).set(auth).send({ projectId: other }).expect(403);
    await request(app.getHttpServer()).patch(`/projects/${other}/tasks/${task}`).set(auth).send({ description: 'Updated' }).expect(403);
    await request(app.getHttpServer()).post('/workspaces/members').set(auth).send({ action: 'access', access: 'editor' }).expect(403);
  });

  it('allows project editors to manage links and denies viewer and unrelated writes', async () => {
    const owner = '507f1f77bcf86cd799439001';
    const actor = '507f1f77bcf86cd799439002';
    const project = '507f1f77bcf86cd799439011';
    const other = '507f1f77bcf86cd799439021';
    const link = '507f1f77bcf86cd799439012';
    const auth = { 'X-Workspace-Id': owner, Authorization: 'Bearer fixture-token' };
    const payload = { label: 'Live site', url: 'https://example.test/' };
    const grant = (role: 'editor' | 'viewer') => {
      verifyToken.mockReturnValueOnce({ sub: actor });
      workspaceMembership.mockResolvedValueOnce({ access: 'project', projectAccess: { [project]: role } });
    };

    grant('editor');
    addLink.mockResolvedValueOnce({ _id: link, ...payload });
    await request(app.getHttpServer()).post(`/projects/${project}/links`).set(auth).send(payload).expect(201);
    expect(addLink).toHaveBeenCalledWith(owner, project, payload);

    const edited = { ...payload, iconColor: '#7c3aed' };
    grant('editor');
    updateLink.mockResolvedValueOnce({ _id: link, ...edited });
    await request(app.getHttpServer()).patch(`/projects/${project}/links/${link}`).set(auth).send(edited).expect(200);
    expect(updateLink).toHaveBeenCalledWith(owner, project, link, edited);

    grant('viewer');
    await request(app.getHttpServer()).patch(`/projects/${project}/links/${link}`).set(auth).send(edited).expect(403);
    expect(updateLink).toHaveBeenCalledTimes(1);

    grant('viewer');
    await request(app.getHttpServer()).post(`/projects/${project}/links`).set(auth).send(payload).expect(403);
    grant('editor');
    await request(app.getHttpServer()).delete(`/projects/${other}/links/${link}`).set(auth).expect(403);
    expect(removeLink).not.toHaveBeenCalled();
    grant('editor');
    await request(app.getHttpServer()).delete(`/projects/${project}/links/${link}`).set(auth).expect(204);
    expect(removeLink).toHaveBeenCalledWith(owner, project, link);
  });

  it('requires authentication for Slack OAuth and owner rights to manage project Slack', async () => {
    await request(app.getHttpServer()).post('/slack/callback').send({}).expect(401);
    await request(app.getHttpServer()).post('/projects/507f1f77bcf86cd799439011/slack/test').expect(401);
    const owner = '507f1f77bcf86cd799439001';
    const actor = '507f1f77bcf86cd799439002';
    const project = '507f1f77bcf86cd799439011';
    const auth = { 'X-Workspace-Id': owner, Authorization: 'Bearer fixture-token' };
    for (const method of ['get', 'patch', 'delete'] as const) {
      verifyToken.mockReturnValueOnce({ sub: actor });
      workspaceMembership.mockResolvedValueOnce({ access: 'project', projectAccess: { [project]: 'editor' } });
      await request(app.getHttpServer())[method](`/projects/${project}/slack`).set(auth).expect(403);
    }
    verifyToken.mockReturnValueOnce({ sub: actor });
    workspaceMembership.mockResolvedValueOnce({ access: 'project', projectAccess: { [project]: 'editor' } });
    await request(app.getHttpServer()).post(`/projects/${project}/slack/test`).set(auth).expect(403);
  });

  it('returns a safe planning error message instead of the raw provider error', async () => {
    const previousKey = process.env.OPENAI_API_KEY;
    vi.stubEnv('OPENAI_API_KEY', 'fixture-key');
    const provider = vi.fn().mockResolvedValue(Response.json({
      error: { code: 'insufficient_quota', message: 'sensitive-provider-body' },
    }, { status: 429 }));
    vi.stubGlobal('fetch', provider);
    verifyToken.mockReturnValueOnce({ sub: '507f1f77bcf86cd799439001' });
    try {
      const response = await request(app.getHttpServer()).post('/planning/draft')
        .set('Authorization', 'Bearer fixture-token')
        .send({ target: { level: 'project' }, prompt: 'Draft a project plan' })
        .expect(502)
        .expect({ statusCode: 502, message: 'The OpenAI account has reached its quota or billing limit.', error: 'Bad Gateway' });
      expect(provider).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
        headers: expect.objectContaining({ 'X-Client-Request-Id': response.headers['x-request-id'] }),
      }));
    } finally {
      vi.unstubAllGlobals();
      vi.stubEnv('OPENAI_API_KEY', previousKey);
    }
  });

  it('redacts internal failures', () => {
    login.mockRejectedValueOnce(new Error('sensitive-internal-detail'));
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'user@example.test', password: 'test-password' })
      .expect(500)
      .expect({
        statusCode: 500,
        message: 'Internal Server Error',
        error: 'Internal Server Error',
      });
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });
});
