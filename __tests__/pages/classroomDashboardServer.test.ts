import { getServerSideProps } from '../../pages/dashboard/v2/[id]';
import type ClassroomDashboard from '../../pages/dashboard/v2/[id]';
import type { ComponentProps } from 'react';
import type { GetServerSidePropsContext } from 'next';
import type { Session } from 'next-auth';
import { getSessionUser } from '../../util/pageAuth';
import prisma from '../../prisma/prisma';
import { getSuperBlockJsons } from '../../util/legacy/getSuperBlockJsons';
import {
  fetchClassroomStudentData,
  fetchStudentData
} from '../../util/student/fetchStudentData';

vi.mock('../../util/pageAuth', () => ({ getSessionUser: vi.fn() }));
vi.mock('../../prisma/prisma', () => ({
  __esModule: true,
  default: {
    user: { findMany: vi.fn() },
    classroom: { findUnique: vi.fn() }
  }
}));
vi.mock(
  '../../util/curriculum/getAllTitlesAndDashedNamesSuperblockJSONArray',
  () => ({
    getAllTitlesAndDashedNamesSuperblockJSONArray: vi.fn(async () => [])
  })
);
vi.mock('../../util/legacy/getDashedNamesURLs', () => ({
  getDashedNamesURLs: vi.fn(async names => names)
}));
vi.mock('../../util/legacy/getSuperBlockJsons', () => ({
  getSuperBlockJsons: vi.fn(async () => [])
}));
vi.mock('../../util/dashboard/createSuperblockDashboardObject', () => ({
  createSuperblockDashboardObject: vi.fn(async () => [])
}));
vi.mock('../../util/student/fetchStudentData', () => ({
  fetchStudentData: vi.fn(),
  fetchClassroomStudentData: vi.fn()
}));

type DashboardResult = { props: ComponentProps<typeof ClassroomDashboard> };

const context = {
  params: { id: 'class-1' },
  req: { headers: { host: 'localhost:3001' } }
} as unknown as GetServerSidePropsContext;

const mockStudents = [
  { email: 'student@classroom.local', certifications: [] },
  { email: 'not-enrolled@classroom.local', certifications: [] }
];

describe('class page getServerSideProps', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.FCC_API_URL;
    delete process.env.CLASSROOM_APP_BASE_URL;
    delete process.env.NEXTAUTH_URL;
    vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.mocked(getSessionUser).mockResolvedValue({
      session: { user: { email: 'teacher@example.org' } } as unknown as Session,
      user: { id: 'teacher-1', email: 'teacher@example.org', role: 'TEACHER' }
    });
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);
    vi.mocked(prisma.classroom.findUnique).mockResolvedValue({
      classroomTeacherId: 'teacher-1',
      classroomName: 'Period 3',
      description: '',
      createdAt: new Date('2026-09-02'),
      fccCertifications: ['responsive-web-design'],
      fccUserIds: []
    } as unknown as Awaited<ReturnType<typeof prisma.classroom.findUnique>>);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('redirects to /error when there is no session user', async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);

    const result = await getServerSideProps(context);

    expect(result).toEqual({
      redirect: { destination: '/error', permanent: false }
    });
  });

  it('redirects a non-owner to /classes', async () => {
    vi.mocked(getSessionUser).mockResolvedValue({
      session: { user: { email: 'other@example.org' } } as unknown as Session,
      user: { id: 'teacher-2', email: 'other@example.org', role: 'TEACHER' }
    });

    const result = await getServerSideProps(context);

    expect(result).toEqual({
      redirect: { destination: '/classes', permanent: false }
    });
  });

  it('redirects to /classes when the classroom does not exist', async () => {
    vi.mocked(prisma.classroom.findUnique).mockResolvedValue(null);

    const result = await getServerSideProps(context);

    expect(result).toEqual({
      redirect: { destination: '/classes', permanent: false }
    });
  });

  // Regression test: mock mode used to hide the mock students behind
  // "No students yet" whenever nobody had joined the class.
  it('shows only the enrolled students in mock mode', async () => {
    vi.mocked(fetchStudentData).mockResolvedValue({
      error: null,
      data: mockStudents
    });
    vi.mocked(prisma.classroom.findUnique).mockResolvedValue({
      classroomTeacherId: 'teacher-1',
      classroomName: 'Period 3',
      description: '',
      createdAt: new Date('2026-09-02'),
      fccCertifications: ['responsive-web-design'],
      fccUserIds: ['student-1', 'teacher-2']
    } as unknown as Awaited<ReturnType<typeof prisma.classroom.findUnique>>);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: 'student-1', email: 'student@classroom.local' },
      { id: 'teacher-2', email: 'joined-teacher@classroom.local' }
    ] as unknown as Awaited<ReturnType<typeof prisma.user.findMany>>);

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.studentCount).toBe(2);
    expect(props.studentData?.map(student => student.email)).toEqual([
      'student@classroom.local',
      'joined-teacher@classroom.local'
    ]);
  });

  it('shows an empty class in mock mode when no one is enrolled', async () => {
    vi.mocked(fetchStudentData).mockResolvedValue({
      error: null,
      data: mockStudents
    });

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.isEmpty).toBe(true);
    expect(props.studentCount).toBe(0);
    expect(props.studentData).toEqual([]);
  });

  it('counts enrolled students when using the fCC API', async () => {
    process.env.FCC_API_URL = 'http://localhost:3000';
    vi.mocked(prisma.user.findMany).mockResolvedValueOnce([]);
    vi.mocked(fetchClassroomStudentData).mockResolvedValue([]);

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.isEmpty).toBe(true);
    expect(props.studentCount).toBe(0);
    expect(fetchStudentData).not.toHaveBeenCalled();
  });

  it('reports a fetch error instead of crashing when the curriculum fails', async () => {
    vi.mocked(fetchStudentData).mockResolvedValue({
      error: null,
      data: mockStudents
    });
    vi.mocked(getSuperBlockJsons).mockRejectedValueOnce(
      new Error('GraphQL down')
    );

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.fetchError).toBe('FETCH_FAILED');
    expect(props.isEmpty).toBe(false);
  });

  it('reports a fetch error when the fCC API fails', async () => {
    process.env.FCC_API_URL = 'http://localhost:3000';
    vi.stubEnv('NODE_ENV', 'development');
    vi.mocked(prisma.user.findMany).mockResolvedValueOnce([]);
    vi.mocked(fetchClassroomStudentData).mockRejectedValue(new Error('503'));

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.fetchError).toBe('FETCH_FAILED');
    expect(props.showMockDataHint).toBe(false);
  });

  it('logs the failure and enables mock server guidance in development when mock data fails', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.mocked(fetchStudentData).mockResolvedValue({
      error: 'NETWORK_ERROR',
      data: null
    });

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.fetchError).toBe('NETWORK_ERROR');
    expect(props.showMockDataHint).toBe(true);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('pnpm run mock-fcc-data')
    );
  });

  it('does not expose mock server guidance outside development', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.mocked(fetchStudentData).mockResolvedValue({
      error: 'NETWORK_ERROR',
      data: null
    });

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.fetchError).toBe('NETWORK_ERROR');
    expect(props.showMockDataHint).toBe(false);
    expect(console.error).toHaveBeenCalledWith(
      'Unable to load mock student progress (NETWORK_ERROR).'
    );
  });

  it('does not show mock server guidance when curriculum loading fails in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.mocked(getSuperBlockJsons).mockRejectedValueOnce(
      new Error('GraphQL down')
    );

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.fetchError).toBe('FETCH_FAILED');
    expect(props.showMockDataHint).toBe(false);
  });

  it('builds the invite link from the configured app URL', async () => {
    process.env.CLASSROOM_APP_BASE_URL = 'https://classroom.freecodecamp.org';
    vi.mocked(fetchStudentData).mockResolvedValue({ error: null, data: [] });

    const { props } = (await getServerSideProps(
      context
    )) as unknown as DashboardResult;

    expect(props.joinLink).toBe(
      'https://classroom.freecodecamp.org/join/class-1'
    );
  });
});
