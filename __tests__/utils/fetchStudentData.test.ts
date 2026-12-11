import { fetchStudentData } from '../../util/student/fetchStudentData';

describe('fetchStudentData', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.MOCK_USER_DATA_URL;
  });

  afterAll(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('warns and returns MISSING_URL when MOCK_USER_DATA_URL is unset', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await fetchStudentData();

    expect(result).toEqual({ error: 'MISSING_URL', data: null });
    expect(warnSpy).toHaveBeenCalledWith('MOCK_USER_DATA_URL is not defined.');
  });

  it('logs an error and returns FETCH_FAILED on non-ok responses', async () => {
    process.env.MOCK_USER_DATA_URL = 'http://localhost:3002/data';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error'
    });

    const result = await fetchStudentData();

    expect(result).toEqual({ error: 'FETCH_FAILED', status: 500, data: null });
    expect(errorSpy).toHaveBeenCalledWith(
      'Unable to load mock student data:',
      500,
      'Internal Server Error'
    );
  });

  it('logs an error and returns NETWORK_ERROR when fetch rejects', async () => {
    process.env.MOCK_USER_DATA_URL = 'http://localhost:3002/data';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cause = new Error('connect ECONNREFUSED');
    global.fetch = vi.fn().mockRejectedValue(cause);

    const result = await fetchStudentData();

    expect(result).toEqual({ error: 'NETWORK_ERROR', data: null });
    expect(errorSpy).toHaveBeenCalledWith(
      'Unable to load mock student data:',
      cause
    );
  });

  it('returns parsed student data on success', async () => {
    process.env.MOCK_USER_DATA_URL = 'http://localhost:3002/data';
    const payload = [{ email: 'student@classroom.local', certifications: [] }];
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue(payload)
    });

    const result = await fetchStudentData();

    expect(result).toEqual({ error: null, data: payload });
  });
});
