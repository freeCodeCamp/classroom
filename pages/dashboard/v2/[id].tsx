import Head from 'next/head';
import Layout from '../../../components/layout';
import Navbar from '../../../components/navbar';
import GlobalDashboardTable from '../../../components/dashtable_v2';
import React, { useState } from 'react';
import { useRouter } from 'next/router';
import { Alert, Callout } from '@freecodecamp/ui';
import ClassroomHeader from '../../../components/ClassroomHeader';
import JoinRequestsPanel from '../../../components/JoinRequestsPanel';
import type { JoinRequest } from '../../../components/JoinRequestsPanel';
import RemoveStudentModal from '../../../components/RemoveStudentModal';
import DisplayNotification from '../../../components/displayNotification';
import { JoinMode } from '../../../util/joinModes';
import { getAllTitlesAndDashedNamesSuperblockJSONArray } from '../../../util/curriculum/getAllTitlesAndDashedNamesSuperblockJSONArray';
import { createSuperblockDashboardObject } from '../../../util/dashboard/createSuperblockDashboardObject';
import { getTotalChallengesForSuperblocks } from '../../../util/student/calculateProgress';
import {
  fetchClassroomStudentData,
  fetchStudentData
} from '../../../util/student/fetchStudentData';
import { checkIfStudentHasProgressDataForSuperblocksSelectedByTeacher } from '../../../util/student/checkIfStudentHasProgressDataForSuperblocksSelectedByTeacher';
import redirectUser from '../../../util/redirectUser';
import { getSessionUser } from '../../../util/pageAuth';
import prisma from '../../../prisma/prisma';
import { getAppBaseUrl } from '../../../util/getAppBaseUrl';

// NOTE: These functions are deprecated for v9 curriculum (no individual REST API JSON files)
import { getDashedNamesURLs } from '../../../util/legacy/getDashedNamesURLs';
import { getSuperBlockJsons } from '../../../util/legacy/getSuperBlockJsons';
import type { GetServerSidePropsContext, GetServerSidePropsResult } from 'next';
import type { Session } from 'next-auth';
import type { DashboardBlock } from '../../../types/curriculum';
import type { StudentDashboardData } from '../../../types/student';

type ClassDashboardProps = {
  userSession: Session;
  classroomId: string;
  totalChallenges: number;
  studentData: StudentDashboardData[];
  studentsAreEnrolledInSuperblocks: boolean[][];
  fetchError: string | null;
  showMockDataHint?: boolean;
  isEmpty: boolean;
  joinLink: string;
  classroomName: string;
  description: string;
  certificationTitles: string[];
  studentCount: number;
  createdDate: string | null;
  joinMode: JoinMode;
  joinRequests: JoinRequest[];
};

// Students waiting for approval (classes in "Ask to join" mode), in the order
// they asked. Loaded from the database only, so this works even when progress
// data fails.
async function loadJoinRequests(
  pendingUserIds: string[] | null
): Promise<JoinRequest[]> {
  if (!pendingUserIds?.length) return [];
  const pendingUsers = await prisma.user.findMany({
    where: { id: { in: pendingUserIds } },
    select: { id: true, email: true }
  });
  return pendingUserIds.flatMap(id => {
    const pendingUser = pendingUsers.find(u => u.id === id);
    return pendingUser
      ? [{ userId: pendingUser.id, email: pendingUser.email ?? '' }]
      : [];
  });
}

type ClassroomStudent = {
  id: string;
  email: string | null;
  fccProperUserId: string | null;
};

async function loadStudentProgress(students: ClassroomStudent[]): Promise<{
  studentData: StudentDashboardData[];
  fetchError: string | null;
  showMockDataHint: boolean;
}> {
  if (process.env.FCC_API_URL) {
    return {
      studentData: await fetchClassroomStudentData(students),
      fetchError: null,
      showMockDataHint: false
    };
  }

  const mock = await fetchStudentData();
  const mockDataFailed = Boolean(mock.error && mock.error !== 'MISSING_URL');
  const isDevelopment = process.env.NODE_ENV === 'development';

  if (mockDataFailed) {
    console.error(
      isDevelopment
        ? `Unable to load mock student progress (${mock.error}). Run "pnpm run mock-fcc-data" to start the mock data server.`
        : `Unable to load mock student progress (${mock.error}).`
    );
  }

  const studentData = mock.data
    ? students.map(
        student =>
          mock.data?.find(record => record.email === student.email) ?? {
            email: student.email ?? '',
            certifications: []
          }
      )
    : [];

  return {
    studentData,
    fetchError: mock.error,
    showMockDataHint: isDevelopment && mockDataFailed
  };
}

export async function getServerSideProps(
  context: GetServerSidePropsContext
): Promise<GetServerSidePropsResult<ClassDashboardProps>> {
  //making sure User is the teacher of this classsroom's dashboard
  const sessionUser = await getSessionUser(context);
  if (!sessionUser) return redirectUser('/error');
  const { session: userSession, user } = sessionUser;

  const classroom = await prisma.classroom.findUnique({
    where: {
      classroomId: String(context.params?.id)
    },
    select: {
      classroomTeacherId: true,
      classroomName: true,
      description: true,
      createdAt: true,
      fccCertifications: true,
      fccUserIds: true,
      pendingUserIds: true,
      joinMode: true
    }
  });

  if (classroom === null || user.id !== classroom.classroomTeacherId) {
    return redirectUser('/classes');
  }

  // Readable certification names for the header, using the same curriculum
  // lookup as /classes. Falls back to dashed names if it's unavailable.
  let certificationTitles = classroom.fccCertifications;
  try {
    const superblocks = await getAllTitlesAndDashedNamesSuperblockJSONArray();
    const titlesByDashedName = Object.fromEntries(
      superblocks.map(superblock => [superblock.dashedName, superblock.title])
    );
    certificationTitles = classroom.fccCertifications.map(
      dashedName => titlesByDashedName[dashedName] ?? dashedName
    );
  } catch (error) {
    console.error(
      'Unable to load certification titles for the class page',
      error
    );
  }

  // Curriculum (GraphQL) and student progress (fCC API or mock data) both
  // come from outside services. A failure in either becomes fetchError
  // instead of crashing the page.
  let fetchError: string | null = null;
  let showMockDataHint = false;
  let dashboardObjs: DashboardBlock[][] = [];
  let totalChallenges = 0;
  let safeStudentData: StudentDashboardData[] = [];
  try {
    const superblockURLS = await getDashedNamesURLs(
      classroom.fccCertifications
    );

    const superBlockJsons = await getSuperBlockJsons(superblockURLS); // this is an array of urls
    dashboardObjs = await createSuperblockDashboardObject(superBlockJsons);

    totalChallenges = getTotalChallengesForSuperblocks(dashboardObjs);

    // Student completion data comes from the fCC API, or from mock data when
    // FCC_API_URL isn't configured (local development).
    const students = await prisma.user.findMany({
      where: { id: { in: classroom.fccUserIds } },
      select: { id: true, email: true, fccProperUserId: true }
    });
    const progress = await loadStudentProgress(students);
    safeStudentData = progress.studentData;
    fetchError = progress.fetchError;
    showMockDataHint = progress.showMockDataHint;
  } catch (error) {
    console.error('Unable to load student progress for the class page', error);
    fetchError = 'FETCH_FAILED';
  }

  // Temporary check to map/accomodate hard-coded mock student data progress in unselected superblocks by teacher
  const studentsAreEnrolledInSuperblocks =
    checkIfStudentHasProgressDataForSuperblocksSelectedByTeacher(
      safeStudentData,
      dashboardObjs
    );
  if (Array.isArray(safeStudentData)) {
    safeStudentData.forEach((studentJSON, indexToCheckProgress) => {
      const enrollStatus =
        studentsAreEnrolledInSuperblocks[indexToCheckProgress] || [];
      const isStudentEnrolledInAtLeastOneSuperblock = enrollStatus.some(
        val => val === true
      );

      if (!isStudentEnrolledInAtLeastOneSuperblock) {
        studentJSON.certifications = [];
      } else if (Array.isArray(studentJSON.certifications)) {
        // Filter out certifications that are not selected by the teacher
        studentJSON.certifications = studentJSON.certifications.filter(
          (certification, certIndex) => {
            return enrollStatus[certIndex];
          }
        );
      } else {
        studentJSON.certifications = [];
      }
    });
  }

  const joinRequests = await loadJoinRequests(classroom.pendingUserIds);

  const joinLink = `${getAppBaseUrl(context.req)}/join/${String(context.params?.id)}`;

  const studentCount = classroom.fccUserIds.length;

  return {
    props: {
      userSession,
      classroomId: String(context.params?.id),
      studentData: safeStudentData,
      totalChallenges: totalChallenges,
      studentsAreEnrolledInSuperblocks,
      fetchError: fetchError ?? null,
      showMockDataHint,
      isEmpty: !fetchError && studentCount === 0,
      joinLink,
      classroomName: classroom.classroomName,
      description: classroom.description ?? '',
      certificationTitles: [...new Set(certificationTitles)],
      studentCount,
      joinMode: classroom.joinMode,
      joinRequests,
      createdDate: classroom.createdAt
        ? classroom.createdAt.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            timeZone: 'UTC'
          })
        : null
    }
  };
}

export default function Home({
  userSession,
  classroomId,
  totalChallenges,
  studentData,
  fetchError,
  showMockDataHint = false,
  isEmpty,
  joinLink,
  classroomName,
  description,
  certificationTitles,
  studentCount,
  createdDate,
  joinMode,
  joinRequests
}: ClassDashboardProps): React.JSX.Element {
  const router = useRouter();
  const [studentToRemove, setStudentToRemove] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const removeStudent = async (): Promise<void> => {
    if (!studentToRemove) return;
    setIsRemoving(true);
    try {
      const res = await fetch('/api/remove_student', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classroomId, studentEmail: studentToRemove })
      });
      if (res.ok) {
        DisplayNotification('Success', `Removed ${studentToRemove}`);
      } else if (res.status === 401) {
        DisplayNotification(
          'Error',
          'Your session has expired. Please sign in again.'
        );
        return;
      } else if (res.status === 403) {
        DisplayNotification(
          'Error',
          'You do not have permission to remove students from this class.'
        );
        return;
      } else if (res.status === 404) {
        DisplayNotification('Info', 'That student is no longer in the class.');
      } else {
        DisplayNotification(
          'Error',
          'Sorry, there was an error on our end. Please try again later.'
        );
        return;
      }
      setStudentToRemove(null);
      await router.replace(router.asPath, undefined, { scroll: false });
    } catch (error) {
      DisplayNotification(
        'Error',
        'Sorry, there was an error on our end. Please try again later.'
      );
      console.log(error);
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <Layout>
      <Head>
        <title>{`${classroomName} | freeCodeCamp Classroom`}</title>
        <link rel='icon' href='/favicon.ico' />
      </Head>
      {userSession && (
        <>
          <Navbar />
          <main className='max-w-5xl mx-auto px-4 py-10'>
            <ClassroomHeader
              classroomName={classroomName}
              description={description}
              certificationTitles={certificationTitles}
              studentCount={studentCount}
              createdDate={createdDate}
              joinLink={joinLink}
              classroomId={classroomId}
              joinMode={joinMode}
            />

            {(joinMode === JoinMode.ASK_TO_JOIN || joinRequests.length > 0) && (
              <JoinRequestsPanel
                classroomId={classroomId}
                requests={joinRequests}
              />
            )}

            <h2>Students</h2>
            {isEmpty ? (
              <Callout variant='note' label='No students yet'>
                <p className='mb-0'>
                  Share the invite link above. Students appear here after they
                  open it, sign in, and select Connect to Classroom.
                </p>
              </Callout>
            ) : fetchError && fetchError !== 'MISSING_URL' ? (
              <Alert variant='danger'>
                {showMockDataHint ? (
                  <p className='mb-0'>
                    Unable to load mock student data. Start the mock data server
                    by running <code>pnpm run mock-fcc-data</code>, then refresh
                    this page.
                  </p>
                ) : (
                  <p className='mb-0'>
                    We couldn&apos;t load your students. Please try refreshing,
                    or contact support at{' '}
                    <a href='mailto:support@freecodecamp.org'>
                      support@freecodecamp.org
                    </a>{' '}
                    if the problem persists.
                  </p>
                )}
              </Alert>
            ) : (
              <GlobalDashboardTable
                classroomId={classroomId}
                totalChallenges={totalChallenges}
                studentData={studentData}
                onRemoveStudent={setStudentToRemove}
              ></GlobalDashboardTable>
            )}
            <RemoveStudentModal
              studentEmail={studentToRemove}
              classroomName={classroomName}
              isRemoving={isRemoving}
              onConfirm={() => void removeStudent()}
              onClose={() => setStudentToRemove(null)}
            />
          </main>
        </>
      )}
    </Layout>
  );
}
