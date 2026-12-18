import { validateEnvironment } from './environment.js';

describe('validateEnvironment', () => {
  it.each([undefined, '', '   '])('rejects a missing URI (%s)', (uri) => {
    expect(() =>
      validateEnvironment({ MONGODB_URI: uri, JWT_SECRET: 'x'.repeat(32) }),
    ).toThrow('MONGODB_URI is required');
  });

  it.each([
    'https://example.test',
    'mongodb://',
    'mongodb+srv://example.test:27017',
  ])('rejects malformed URI %s', (uri) => {
    expect(() =>
      validateEnvironment({ MONGODB_URI: uri, JWT_SECRET: 'x'.repeat(32) }),
    ).toThrow('MONGODB_URI must be a valid MongoDB connection URI');
  });

  it.each([
    'mongodb://localhost:27017/example',
    'mongodb+srv://cluster.example.test/example',
  ])('accepts %s and preserves other settings', (uri) => {
    expect(
      validateEnvironment({
        MONGODB_URI: ` ${uri} `,
        PORT: '4005',
        JWT_SECRET: 'x'.repeat(32),
      }),
    ).toEqual({
      MONGODB_URI: uri,
      PORT: 4005,
      CORS_ORIGINS: ['http://localhost:3005'],
      JWT_SECRET: 'x'.repeat(32),
    });
  });
  it.each(['0', '65536', '4005.5', '0x1234'])(
    'rejects invalid port %s',
    (PORT) => {
      expect(() =>
        validateEnvironment({
          MONGODB_URI: 'mongodb://localhost:27017/test',
          JWT_SECRET: 'x'.repeat(32),
          PORT,
        }),
      ).toThrow('PORT must be an integer');
    },
  );

  it.each(['*', 'https://example.test/path', 'https://user:pass@example.test'])(
    'rejects invalid origin %s',
    (CORS_ORIGINS) => {
      expect(() =>
        validateEnvironment({
          MONGODB_URI: 'mongodb://localhost:27017/test',
          JWT_SECRET: 'x'.repeat(32),
          CORS_ORIGINS,
        }),
      ).toThrow('CORS_ORIGINS must contain comma-separated HTTP(S) origins.');
    },
  );

  it('accepts an empty CORS allowlist', () => {
    expect(
      validateEnvironment({
        MONGODB_URI: 'mongodb://localhost:27017/test',
        JWT_SECRET: 'x'.repeat(32),
        CORS_ORIGINS: '',
      }).CORS_ORIGINS,
    ).toEqual([]);
  });
});
