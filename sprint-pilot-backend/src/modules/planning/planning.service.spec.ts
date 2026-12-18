import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { DatabaseService } from '../../database/database.service.js';
import { PlanningService } from './planning.service.js';
import { readPlan } from './plan.js';

import { SlackNotificationsService } from '../slack/slack-notifications.service.js';

describe('AI planning', () => {
  const owner = new Types.ObjectId();
  const project = new Types.ObjectId();
  const sprint = new Types.ObjectId();
  const task = new Types.ObjectId();
  const request = new Types.ObjectId();
  const session = {};
  const query = (value: unknown) => ({
    lean: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    session: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(value),
  });
  const transaction = vi.fn();
  const projectCreate = vi.fn();
  const sprintCreate = vi.fn();
  const updateSprint = vi.fn();
  const updateTask = vi.fn();
  const taskCreate = vi.fn();
  const subtasks = vi.fn();
  const canvas = vi.fn();
  const findRun = vi.fn();
  const saveRun = vi.fn();
  const plan = {
    name: 'Delivery',
    description: 'Release an app',
    steps: ['Plan', 'Release'],
    sprints: [
      {
        name: 'First sprint',
        goal: 'Ship the prototype',
        startDate: '2027-01-01',
        endDate: '2027-01-14',
        steps: ['Build'],
        tasks: [
          {
            title: 'Prototype',
            description: '',
            dueDate: '2027-01-12',
            steps: ['Design', 'Build'],
            subtasks: [
              { title: 'Wireframe', description: '', dueDate: '2027-01-08' },
            ],
          },
        ],
      },
    ],
  };
  let service: PlanningService;

  beforeEach(async () => {
    vi.resetAllMocks();
    subtasks.mockResolvedValue([]);
    const module = await Test.createTestingModule({
      providers: [
        PlanningService,
        { provide: SlackNotificationsService, useValue: { enqueue: vi.fn() } },
        {
          provide: DatabaseService,
          useValue: {
            ProjectSchema: {
              db: { transaction },
              create: projectCreate,
              findOne: () => query({}),
              updateOne: () => query({ matchedCount: 1 }),
            },
            SprintSchema: {
              create: sprintCreate,
              findOne: () => query({}),
              updateOne: updateSprint,
            },
            TaskSchema: {
              findOne: vi.fn(() => query(null)),
              create: taskCreate,
              updateOne: updateTask,
              insertMany: subtasks,
            },
            CanvasSchema: { create: canvas },
            PlanningRunSchema: { findOne: findRun, create: saveRun },
          },
        },
      ],
    }).compile();
    service = module.get(PlanningService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('creates a validated draft without writing project data', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-only');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          choices: [
            {
              finish_reason: 'stop',
              message: { content: JSON.stringify(plan) },
            },
          ],
        }),
      ),
    );
    await expect(
      service.draft(String(owner), {
        target: { level: 'project' },
        prompt: 'Build an app',
      }),
    ).resolves.toMatchObject({ plan, requestId: expect.any(String) });
    expect(projectCreate).not.toHaveBeenCalled();
  });

  it.each([
    {
      status: 401,
      code: 'invalid_api_key',
      reason: 'configuration',
      message: 'OpenAI rejected the planner configuration',
    },
    {
      status: 429,
      code: 'insufficient_quota',
      reason: 'quota',
      message: 'OpenAI account has reached its quota',
    },
    {
      status: 429,
      code: 'rate_limit_exceeded',
      reason: 'rate_limit',
      message: 'OpenAI is rate-limiting',
    },
    {
      status: 503,
      code: 'server_is_overloaded',
      reason: 'provider_unavailable',
      message: 'OpenAI is temporarily unavailable',
    },
  ])(
    'logs a safe classification for OpenAI $status $code',
    async ({ status, code, reason, message }) => {
      vi.stubEnv('OPENAI_API_KEY', 'secret-fixture-key');
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const fetch = vi.fn().mockResolvedValue(
        Response.json(
          {
            error: {
              code,
              type: 'sensitive-upstream-type',
              message: 'sensitive-provider-message',
            },
          },
          { status, headers: { 'x-request-id': 'req_fixture123456' } },
        ),
      );
      vi.stubGlobal('fetch', fetch);

      await expect(
        service.draft(
          String(owner),
          { target: { level: 'project' }, prompt: 'sensitive-fixture-prompt' },
          'fixture-http-id',
        ),
      ).rejects.toMatchObject({
        status: 502,
        message: expect.stringContaining(message),
      });
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'ai_planning_draft_failed',
          requestId: 'fixture-http-id',
          level: 'project',
          reason,
          providerStatus: status,
          providerCode: code,
          providerRequestId: 'req_fixture123456',
          elapsedMs: expect.any(Number),
        }),
      );
      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            'X-Client-Request-Id': 'fixture-http-id',
          }),
        }),
      );
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(
        /sensitive-|secret-fixture-key/,
      );
    },
  );

  it('regenerates a sprint draft with inverted dates and uses only the validated replacement', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'fixture-key');
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const corrected = plan.sprints[0];
    const invalid = { ...corrected, startDate: '2027-01-20' };
    const completion = (draft: typeof corrected) =>
      Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: JSON.stringify(draft) },
          },
        ],
      });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(completion(invalid))
      .mockResolvedValueOnce(completion(corrected));
    vi.stubGlobal('fetch', fetch);
    await expect(
      service.draft(String(owner), {
        target: { level: 'sprint', projectId: String(project) },
        prompt: 'Plan a sprint for January 1?14',
      }),
    ).resolves.toMatchObject({
      plan: corrected,
      requestId: expect.any(String),
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    const first = fetch.mock.calls[0][1] as RequestInit;
    const second = fetch.mock.calls[1][1] as RequestInit;
    expect(first.signal).toBe(second.signal);
    expect(second.body).toContain('previous draft failed date validation');
    expect(second.body).not.toContain('2027-01-20');
    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'ai_planning_date_retry',
        level: 'sprint',
        validationRule: 'invalid_date_order',
      }),
    );
    expect(sprintCreate).not.toHaveBeenCalled();
  });

  it('distinguishes output truncation, invalid dates, and transport timeouts', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'fixture-key');
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const invalid = structuredClone(plan);
    invalid.sprints[0].tasks[0].dueDate = '2027-01-15';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            choices: [
              {
                finish_reason: 'length',
                message: { content: 'truncated-private-text' },
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          Response.json({
            choices: [
              {
                finish_reason: 'stop',
                message: { content: JSON.stringify(invalid) },
              },
            ],
          }),
        )
        .mockResolvedValueOnce(
          Response.json({
            choices: [
              {
                finish_reason: 'stop',
                message: { content: JSON.stringify(invalid) },
              },
            ],
          }),
        )
        .mockRejectedValueOnce(
          new TypeError('sensitive-network-details', {
            cause: { code: 'UND_ERR_CONNECT_TIMEOUT' },
          }),
        ),
    );
    const body = { target: { level: 'project' }, prompt: 'Draft an app plan' };
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await expect(service.draft(String(owner), body)).rejects.toThrow(
        'exceeded the output limit',
      );
      vi.advanceTimersByTime(51_000);
      await expect(service.draft(String(owner), body)).rejects.toThrow(
        'invalid fields or dates',
      );
      vi.advanceTimersByTime(51_000);
      await expect(service.draft(String(owner), body)).rejects.toThrow(
        'timed out',
      );
    } finally {
      vi.useRealTimers();
    }
    expect(warn).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        reason: 'output_limit',
        finishReason: 'length',
      }),
    );
    expect(warn).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        event: 'ai_planning_date_retry',
        validationRule: 'date_outside_parent_window',
      }),
    );
    expect(warn).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        event: 'ai_planning_draft_failed',
        reason: 'plan_validation',
        attempt: 2,
      }),
    );
    expect(warn).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({
        reason: 'timeout',
        networkCode: 'UND_ERR_CONNECT_TIMEOUT',
      }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(
      /truncated-private-text|sensitive-network-details|2027-01-15/,
    );
  });

  it('uses the same transaction for work, diagrams, and the retry receipt', async () => {
    transaction.mockImplementation((run: (value: object) => Promise<unknown>) =>
      run(session),
    );
    findRun.mockReturnValue(query(null));
    projectCreate.mockResolvedValue([{ _id: project }]);
    sprintCreate.mockResolvedValue([{ _id: sprint }]);
    taskCreate.mockResolvedValue([{ _id: task }]);
    const result = { projectId: String(project), sprintId: String(sprint) };
    const body = {
      requestId: String(request),
      target: { level: 'project' },
      plan,
    };

    await expect(service.apply(String(owner), body)).resolves.toEqual(result);
    expect(subtasks).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          ownerId: owner,
          projectId: project,
          sprintId: sprint,
          parentTaskId: task,
        }),
      ],
      { session },
    );
    expect(canvas.mock.calls.map(([docs]) => docs[0].scope)).toEqual([
      'project',
      'sprint',
      'task',
    ]);
    expect(saveRun).toHaveBeenCalledWith(
      [{ _id: request, ownerId: owner, result }],
      { session },
    );
    findRun.mockReturnValue(query({ result }));
    await expect(service.apply(String(owner), body)).resolves.toEqual(result);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it.each([0, 1])(
    'scopes existing schedule updates to the approved sprint (matches: %i)',
    async (matchedCount) => {
      findRun.mockReturnValue(query(null));
      transaction.mockImplementation(
        (run: (value: object) => Promise<unknown>) => run(session),
      );
      updateSprint.mockReturnValue(query({ matchedCount: 1 }));
      updateTask.mockReturnValue(query({ matchedCount }));
      const apply = service.apply(String(owner), {
        requestId: String(request),
        target: {
          level: 'sprint',
          projectId: String(project),
          sprintId: String(sprint),
        },
        plan: {
          ...plan.sprints[0],
          steps: [],
          tasks: [],
          scheduleUpdates: [
            {
              taskId: String(task),
              startDate: '2027-01-05',
              endDate: '2027-01-07',
            },
          ],
        },
      });
      if (matchedCount)
        await expect(apply).resolves.toMatchObject({
          sprintId: String(sprint),
        });
      else
        await expect(apply).rejects.toThrow(
          'Each schedule update must target a task in this sprint',
        );
      expect(updateTask).toHaveBeenCalledWith(
        { _id: task, ownerId: owner, projectId: project, sprintId: sprint },
        expect.objectContaining({
          $set: {
            startDate: new Date('2027-01-05'),
            endDate: new Date('2027-01-07'),
            dueDate: new Date('2027-01-07'),
          },
        }),
        { session, runValidators: true },
      );
      expect(saveRun).toHaveBeenCalledTimes(matchedCount);
    },
  );

  it('rejects a deadline outside the sprint', () => {
    const invalid = structuredClone(plan);
    invalid.sprints[0].tasks[0].dueDate = '2027-01-15';
    expect(() => readPlan({ level: 'project' }, invalid)).toThrow(
      'Task deadlines must fall within the sprint dates',
    );
  });
});
