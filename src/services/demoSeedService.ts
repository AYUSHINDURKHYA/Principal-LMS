import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import { addDaysISO, todayISO } from '../utils/formatters';

export const DEMO_SCHOOL_NAME = 'St. Joseph Senior Secondary School';
export const DEMO_SCHOOL_CODE = 'SJSSS-DEMO';

const DEMO_COLLECTIONS = [
  'classes',
  'sections',
  'subjects',
  'staff',
  'students',
  'attendance',
  'leaveRequests',
  'substituteAssignments',
  'academicTasks',
  'examinations',
  'academicResults',
  'studentFollowUps',
  'complaints',
  'feeStructures',
  'feePayments',
  'notifications',
  'auditLogs',
] as const;

export interface DemoSeedSummary {
  schoolId: string;
  schoolName: string;
  classesCount: number;
  sectionsCount: number;
  staffCount: number;
  studentsCount: number;
  totalRecords: number;
}

export type DemoSeedProgressCallback = (label: string, percent: number) => void;

export function getDemoSchoolId(uid: string): string {
  return `demo_${uid}`;
}

export async function clearDemoSchoolData(
  uid: string,
  onProgress?: DemoSeedProgressCallback
): Promise<void> {
  const demoSchoolId = getDemoSchoolId(uid);
  try {
    for (let cIdx = 0; cIdx < DEMO_COLLECTIONS.length; cIdx++) {
      const colName = DEMO_COLLECTIONS[cIdx];
      onProgress?.(
        `Clearing previous demo ${colName}...`,
        Math.round((cIdx / DEMO_COLLECTIONS.length) * 18)
      );
      const snap = await getDocs(
        query(collection(db, colName), where('schoolId', '==', demoSchoolId))
      );
      if (snap.empty) continue;
      for (let i = 0; i < snap.docs.length; i += 350) {
        const batch = writeBatch(db);
        snap.docs.slice(i, i + 350).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `demo_${uid}`);
  }
}

// Authentic, diverse Indian name pools for realistic student & guardian records
const MALE_FIRST_NAMES = [
  'Aarav', 'Vihaan', 'Vivaan', 'Ansh', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan', 'Shaurya', 'Atharv',
  'Advait', 'Pranav', 'Arjun', 'Kabir', 'Rohan', 'Aditya', 'Devansh', 'Yash', 'Karan', 'Siddharth',
  'Harsh', 'Rudra', 'Dhruv', 'Parth', 'Nikhil', 'Samarth', 'Rishabh', 'Varun', 'Aryan', 'Manav',
  'Tanmay', 'Omkar', 'Darsh', 'Vedant', 'Shlok', 'Arnav', 'Lakshya', 'Kunal', 'Mayank', 'Utkarsh',
  'Gaurav', 'Raghav', 'Yuvraj', 'Kartik', 'Tushar', 'Abhinav', 'Tejas', 'Akshat', 'Soham', 'Neel',
  'Mihir', 'Jayesh', 'Anirudh', 'Chirag', 'Hitesh', 'Piyush', 'Rahul', 'Sarthak', 'Uday', 'Zayan',
];

const FEMALE_FIRST_NAMES = [
  'Aadhya', 'Diya', 'Ananya', 'Saanvi', 'Myra', 'Kiara', 'Navya', 'Pari', 'Ira', 'Anvi',
  'Prisha', 'Riya', 'Kavya', 'Avni', 'Meera', 'Tanvi', 'Shreya', 'Aisha', 'Zoya', 'Nitya',
  'Aditi', 'Neha', 'Pooja', 'Ishita', 'Suhani', 'Rhea', 'Vanya', 'Mahima', 'Sneha', 'Kritika',
  'Bhavya', 'Charvi', 'Damini', 'Esha', 'Gauri', 'Hina', 'Jiya', 'Kriti', 'Lavanya', 'Manya',
  'Nandini', 'Ojal', 'Palak', 'Radha', 'Sanya', 'Trisha', 'Urvi', 'Vidhi', 'Yashika', 'Zara',
  'Anushka', 'Bhumika', 'Devika', 'Garima', 'Himani', 'Jhanvi', 'Khushi', 'Mehak', 'Niharika', 'Siya',
];

const FATHER_FIRST_NAMES = [
  'Rajesh', 'Sanjay', 'Amit', 'Vikram', 'Pradeep', 'Manoj', 'Suresh', 'Dinesh', 'Alok', 'Ashok',
  'Vivek', 'Nitin', 'Harish', 'Rakesh', 'Pankaj', 'Subhash', 'Anil', 'Deepak', 'Sunil', 'Arvind',
  'Mahesh', 'Vijay', 'Naveen', 'Girish', 'Mohan', 'Ramesh', 'Sudhir', 'Prakash', 'Kishore', 'Ajay',
  'Sameer', 'Gautam', 'Hemant', 'Jagdish', 'Kamlesh', 'Lalit', 'Mukesh', 'Naresh', 'Pawan', 'Ravindra',
  'Shailesh', 'Tarun', 'Umesh', 'Vinod', 'Yogesh', 'Imran', 'Farhan', 'Joseph', 'Thomas', 'Philip',
];

const MOTHER_FIRST_NAMES = [
  'Sunita', 'Anita', 'Rekha', 'Meenakshi', 'Kavita', 'Seema', 'Ritu', 'Pooja', 'Anjali', 'Shalini',
  'Neha', 'Priya', 'Swati', 'Vandana', 'Kiran', 'Geeta', 'Smita', 'Archana', 'Bhavna', 'Chitra',
  'Deepa', 'Ekta', 'Gauri', 'Indu', 'Jyoti', 'Kalpana', 'Lata', 'Mamta', 'Nisha', 'Padma',
  'Rachna', 'Sadhna', 'Tanuja', 'Usha', 'Veena', 'Shabnam', 'Farida', 'Maria', 'Grace', 'Teresa',
];

const FAMILY_SURNAMES = [
  'Sharma', 'Verma', 'Gupta', 'Tiwari', 'Mishra', 'Srivastava', 'Pandey', 'Shukla', 'Tripathi', 'Dubey',
  'Singh', 'Rathore', 'Chauhan', 'Rajput', 'Yadav', 'Patel', 'Mehta', 'Desai', 'Joshi', 'Kulkarni',
  'Deshmukh', 'Iyer', 'Nair', 'Menon', 'Reddy', 'Rao', 'Kapoor', 'Malhotra', 'Khanna', 'Bhatia',
  'Saxena', 'Agarwal', 'Bansal', 'Goyal', 'Jain', 'Chatterjee', 'Banerjee', 'Sengupta', 'Das', 'Ghosh',
  'Khan', 'Siddiqui', 'Ansari', 'Qureshi', 'Fernandes', 'DSouza', 'Abraham', 'Joseph', 'Thomas', 'Mathew',
];

const displaySurname = (s: string) => (s === 'DSouza' ? "D'Souza" : s);

export async function seedDemoSchoolWorkspace(params: {
  uid: string;
  actorName: string;
  actorRole: 'school_admin' | 'principal';
  onProgress?: DemoSeedProgressCallback;
}): Promise<DemoSeedSummary> {
  const { uid, actorName, actorRole, onProgress } = params;
  if (!auth.currentUser) throw new Error('Must be signed in to initialize Demo School');

  const schoolId = getDemoSchoolId(uid);
  const today = todayISO();
  const session = '2026-27';

  // Wipe any prior demo records first so re-seeding stays clean
  await clearDemoSchoolData(uid, onProgress);

  onProgress?.(`Configuring ${DEMO_SCHOOL_NAME}...`, 20);

  // 1. Create or reset Demo School document FIRST (required by Firestore rules exists() checks on children)
  try {
    const schoolRef = doc(db, 'schools', schoolId);
    const existingSnap = await getDoc(schoolRef);
    const baseProfile = {
      name: DEMO_SCHOOL_NAME,
      code: DEMO_SCHOOL_CODE,
      board: 'CBSE',
      academicSession: session,
      address: '24 Civil Lines, Cathedral Road, Lucknow, Uttar Pradesh 226001',
      phone: '+91 522 261 4820',
      email: 'principal@stjosephsss.edu.in',
      principalName: actorName || 'Fr. Thomas Abraham',
      minAttendancePct: 75,
      minPassMarksPct: 40,
      consecutiveAbsenceDays: 3,
    };

    if (existingSnap.exists()) {
      await updateDoc(schoolRef, {
        ...baseProfile,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(schoolRef, {
        id: schoolId,
        ...baseProfile,
        isDemo: true,
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolId}`);
  }

  onProgress?.('Preparing classes, staff, students, and ledgers...', 26);

  const pendingWrites: { col: string; id: string; data: Record<string, unknown> }[] = [];
  const pushDoc = (col: string, id: string, data: Record<string, unknown>, includeUpdated = true) => {
    pendingWrites.push({
      col,
      id,
      data: includeUpdated
        ? { ...data, schoolId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
        : { ...data, schoolId, createdAt: serverTimestamp() },
    });
  };
  const cid = (k: string) => `${schoolId}_${k}`;

  // 2. Classes (Nursery, LKG, UKG, Class 1 to Class 12 — 15 classes total)
  interface ClassDef {
    key: string;
    name: string;
    order: number;
    wing: 'pre_primary' | 'primary' | 'middle' | 'secondary' | 'senior';
    studentCount: number;
    hasB: boolean;
    tuition: number;
    transport: number;
    activity: number;
    lab: number;
    roomA: string;
    roomB?: string;
    teacherA: string;
    teacherB?: string;
  }

  const classDefs: ClassDef[] = [
    { key: 'nur', name: 'Nursery', order: 1, wing: 'pre_primary', studentCount: 16, hasB: false, tuition: 28000, transport: 10000, activity: 4500, lab: 0, roomA: 'PP-01', teacherA: 'stf_1' },
    { key: 'lkg', name: 'LKG', order: 2, wing: 'pre_primary', studentCount: 16, hasB: false, tuition: 30000, transport: 10000, activity: 4500, lab: 0, roomA: 'PP-02', teacherA: 'stf_2' },
    { key: 'ukg', name: 'UKG', order: 3, wing: 'pre_primary', studentCount: 16, hasB: false, tuition: 32000, transport: 10000, activity: 5000, lab: 0, roomA: 'PP-03', teacherA: 'stf_3' },
    { key: 'c1', name: 'Class 1', order: 4, wing: 'primary', studentCount: 17, hasB: false, tuition: 34000, transport: 12000, activity: 4500, lab: 1000, roomA: 'P-101', teacherA: 'stf_4' },
    { key: 'c2', name: 'Class 2', order: 5, wing: 'primary', studentCount: 17, hasB: false, tuition: 35000, transport: 12000, activity: 4500, lab: 1000, roomA: 'P-102', teacherA: 'stf_5' },
    { key: 'c3', name: 'Class 3', order: 6, wing: 'primary', studentCount: 17, hasB: false, tuition: 36000, transport: 12000, activity: 4500, lab: 1500, roomA: 'P-103', teacherA: 'stf_6' },
    { key: 'c4', name: 'Class 4', order: 7, wing: 'primary', studentCount: 17, hasB: false, tuition: 37000, transport: 12000, activity: 5000, lab: 1500, roomA: 'P-104', teacherA: 'stf_7' },
    { key: 'c5', name: 'Class 5', order: 8, wing: 'primary', studentCount: 18, hasB: false, tuition: 38000, transport: 12000, activity: 5000, lab: 2000, roomA: 'P-105', teacherA: 'stf_8' },
    { key: 'c6', name: 'Class 6', order: 9, wing: 'middle', studentCount: 18, hasB: false, tuition: 40000, transport: 12000, activity: 5000, lab: 2500, roomA: 'M-201', teacherA: 'stf_9' },
    { key: 'c7', name: 'Class 7', order: 10, wing: 'middle', studentCount: 18, hasB: false, tuition: 42000, transport: 12000, activity: 5000, lab: 2500, roomA: 'M-202', teacherA: 'stf_10' },
    { key: 'c8', name: 'Class 8', order: 11, wing: 'middle', studentCount: 18, hasB: true, tuition: 44000, transport: 12000, activity: 5000, lab: 3000, roomA: 'M-203', roomB: 'M-204', teacherA: 'stf_11', teacherB: 'stf_12' },
    { key: 'c9', name: 'Class 9', order: 12, wing: 'secondary', studentCount: 19, hasB: true, tuition: 48000, transport: 12000, activity: 5500, lab: 4500, roomA: 'S-301', roomB: 'S-302', teacherA: 'stf_13', teacherB: 'stf_14' },
    { key: 'c10', name: 'Class 10', order: 13, wing: 'secondary', studentCount: 20, hasB: true, tuition: 52000, transport: 12000, activity: 5500, lab: 5000, roomA: 'S-303', roomB: 'S-304', teacherA: 'stf_15', teacherB: 'stf_16' },
    { key: 'c11', name: 'Class 11', order: 14, wing: 'senior', studentCount: 18, hasB: true, tuition: 58000, transport: 12000, activity: 6000, lab: 6500, roomA: 'SR-401', roomB: 'SR-402', teacherA: 'stf_19', teacherB: 'stf_20' },
    { key: 'c12', name: 'Class 12', order: 15, wing: 'senior', studentCount: 18, hasB: true, tuition: 62000, transport: 12000, activity: 6000, lab: 7000, roomA: 'SR-403', roomB: 'SR-404', teacherA: 'stf_21', teacherB: 'stf_22' },
  ];

  for (const c of classDefs) {
    pushDoc('classes', cid(c.key), { name: c.name, order: c.order, academicSession: session });
  }

  // 3. Subjects (12 CBSE Subjects)
  const subjectDefs = [
    { key: 'sub_eng', name: 'English', code: 'ENG101', department: 'Languages', maxMarks: 100 },
    { key: 'sub_hin', name: 'Hindi', code: 'HIN102', department: 'Languages', maxMarks: 100 },
    { key: 'sub_math', name: 'Mathematics', code: 'MTH103', department: 'Mathematics', maxMarks: 100 },
    { key: 'sub_evs', name: 'Environmental Studies', code: 'EVS104', department: 'Primary Studies', maxMarks: 100 },
    { key: 'sub_sci', name: 'Science', code: 'SCI105', department: 'Science', maxMarks: 100 },
    { key: 'sub_sst', name: 'Social Studies', code: 'SST106', department: 'Humanities', maxMarks: 100 },
    { key: 'sub_cs', name: 'Computer Science', code: 'CSC107', department: 'Technology', maxMarks: 100 },
    { key: 'sub_phy', name: 'Physics', code: 'PHY108', department: 'Science', maxMarks: 100 },
    { key: 'sub_chem', name: 'Chemistry', code: 'CHM109', department: 'Science', maxMarks: 100 },
    { key: 'sub_bio', name: 'Biology', code: 'BIO110', department: 'Science', maxMarks: 100 },
    { key: 'sub_acc', name: 'Accountancy', code: 'ACC111', department: 'Commerce', maxMarks: 100 },
    { key: 'sub_eco', name: 'Economics', code: 'ECO112', department: 'Commerce', maxMarks: 100 },
  ];
  for (const sub of subjectDefs) {
    pushDoc('subjects', cid(sub.key), {
      name: sub.name,
      code: sub.code,
      department: sub.department,
      maxMarks: sub.maxMarks,
    });
  }

  // 4. Staff Directory (24 Teaching + 8 Non-Teaching = 32 Real-Life Staff)
  const staffDefs: Array<{
    key: string;
    code: string;
    name: string;
    category: 'teaching' | 'non_teaching';
    designation: string;
    department: string;
    email: string;
    phone: string;
    classes: string[];
    subjects: string[];
    joinDate: string;
    status: 'active' | 'on_leave';
  }> = [
    // Pre-Primary Wing
    { key: 'stf_1', code: 'SJ-T-101', name: "Sr. Clara D'Souza", category: 'teaching', designation: 'Pre-Primary Coordinator & NTT', department: 'Pre-Primary', email: 'clara.dsouza@stjosephsss.edu.in', phone: '+91 94150 31001', classes: ['Nursery'], subjects: ['English', 'Environmental Studies'], joinDate: '2018-04-02', status: 'active' },
    { key: 'stf_2', code: 'SJ-T-102', name: 'Meenakshi Nair', category: 'teaching', designation: 'NTT Educator', department: 'Pre-Primary', email: 'meenakshi.nair@stjosephsss.edu.in', phone: '+91 94150 31002', classes: ['LKG'], subjects: ['English', 'Mathematics'], joinDate: '2020-07-01', status: 'active' },
    { key: 'stf_3', code: 'SJ-T-103', name: 'Rekha Verma', category: 'teaching', designation: 'NTT Educator', department: 'Pre-Primary', email: 'rekha.verma@stjosephsss.edu.in', phone: '+91 94150 31003', classes: ['UKG'], subjects: ['Hindi', 'Environmental Studies'], joinDate: '2019-04-10', status: 'active' },
    // Primary Wing
    { key: 'stf_4', code: 'SJ-T-104', name: 'Pooja Sharma', category: 'teaching', designation: 'PRT Class Teacher', department: 'Primary Studies', email: 'pooja.sharma@stjosephsss.edu.in', phone: '+91 94150 31004', classes: ['Class 1', 'Class 2'], subjects: ['English'], joinDate: '2021-04-01', status: 'active' },
    { key: 'stf_5', code: 'SJ-T-105', name: 'Shalini Tiwari', category: 'teaching', designation: 'PRT Mathematics', department: 'Mathematics', email: 'shalini.tiwari@stjosephsss.edu.in', phone: '+91 94150 31005', classes: ['Class 1', 'Class 2', 'Class 3'], subjects: ['Mathematics'], joinDate: '2020-04-15', status: 'active' },
    { key: 'stf_6', code: 'SJ-T-106', name: 'Ritu Srivastava', category: 'teaching', designation: 'PRT Hindi & EVS', department: 'Languages', email: 'ritu.srivastava@stjosephsss.edu.in', phone: '+91 94150 31006', classes: ['Class 2', 'Class 3', 'Class 4'], subjects: ['Hindi', 'Environmental Studies'], joinDate: '2019-07-05', status: 'active' },
    { key: 'stf_7', code: 'SJ-T-107', name: 'Anjali Mishra', category: 'teaching', designation: 'PRT Environmental Studies', department: 'Primary Studies', email: 'anjali.mishra@stjosephsss.edu.in', phone: '+91 94150 31007', classes: ['Class 3', 'Class 4', 'Class 5'], subjects: ['Environmental Studies', 'English'], joinDate: '2017-04-03', status: 'active' },
    { key: 'stf_8', code: 'SJ-T-108', name: 'Sunita Gupta', category: 'teaching', designation: 'Primary Wing Head (PRT)', department: 'Mathematics', email: 'sunita.gupta@stjosephsss.edu.in', phone: '+91 94150 31008', classes: ['Class 4', 'Class 5'], subjects: ['Mathematics', 'Science'], joinDate: '2016-04-01', status: 'active' },
    // Middle & Secondary Wing
    { key: 'stf_9', code: 'SJ-T-109', name: 'Kavita Rao', category: 'teaching', designation: 'TGT Mathematics', department: 'Mathematics', email: 'kavita.rao@stjosephsss.edu.in', phone: '+91 94150 31009', classes: ['Class 6', 'Class 7', 'Class 8'], subjects: ['Mathematics'], joinDate: '2019-04-01', status: 'active' },
    { key: 'stf_10', code: 'SJ-T-110', name: 'Neha Chatterjee', category: 'teaching', designation: 'TGT Science & Counsellor', department: 'Science', email: 'neha.chatterjee@stjosephsss.edu.in', phone: '+91 94150 31010', classes: ['Class 6', 'Class 7'], subjects: ['Science'], joinDate: '2021-06-15', status: 'active' },
    { key: 'stf_11', code: 'SJ-T-111', name: 'Priya Nair', category: 'teaching', designation: 'TGT English', department: 'Languages', email: 'priya.nair@stjosephsss.edu.in', phone: '+91 94150 31011', classes: ['Class 6', 'Class 7', 'Class 8'], subjects: ['English'], joinDate: '2020-04-01', status: 'active' },
    { key: 'stf_12', code: 'SJ-T-112', name: 'Deepak Joshi', category: 'teaching', designation: 'TGT Computer Science', department: 'Technology', email: 'deepak.joshi@stjosephsss.edu.in', phone: '+91 94150 31012', classes: ['Class 6', 'Class 7', 'Class 8', 'Class 9'], subjects: ['Computer Science'], joinDate: '2021-08-01', status: 'active' },
    { key: 'stf_13', code: 'SJ-T-113', name: 'Vikramjit Singh', category: 'teaching', designation: 'TGT Social Studies', department: 'Humanities', email: 'vikramjit.singh@stjosephsss.edu.in', phone: '+91 94150 31013', classes: ['Class 8', 'Class 9', 'Class 10'], subjects: ['Social Studies'], joinDate: '2018-07-02', status: 'on_leave' },
    { key: 'stf_14', code: 'SJ-T-114', name: 'Manoj Tiwari', category: 'teaching', designation: 'TGT English & Humanities', department: 'Humanities', email: 'manoj.tiwari@stjosephsss.edu.in', phone: '+91 94150 31014', classes: ['Class 9', 'Class 10'], subjects: ['English', 'Social Studies'], joinDate: '2019-04-04', status: 'active' },
    { key: 'stf_15', code: 'SJ-T-115', name: 'Anita Sharma', category: 'teaching', designation: 'Senior TGT Mathematics', department: 'Mathematics', email: 'anita.sharma@stjosephsss.edu.in', phone: '+91 94150 31015', classes: ['Class 9', 'Class 10'], subjects: ['Mathematics'], joinDate: '2015-04-01', status: 'active' },
    { key: 'stf_16', code: 'SJ-T-116', name: 'Rajesh Kulkarni', category: 'teaching', designation: 'TGT Physics & Science', department: 'Science', email: 'rajesh.kulkarni@stjosephsss.edu.in', phone: '+91 94150 31016', classes: ['Class 8', 'Class 9', 'Class 10'], subjects: ['Science', 'Physics'], joinDate: '2017-07-01', status: 'active' },
    { key: 'stf_17', code: 'SJ-T-117', name: 'Vandana Pandey', category: 'teaching', designation: 'TGT Hindi', department: 'Languages', email: 'vandana.pandey@stjosephsss.edu.in', phone: '+91 94150 31017', classes: ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'], subjects: ['Hindi'], joinDate: '2020-07-10', status: 'active' },
    { key: 'stf_18', code: 'SJ-T-118', name: 'Harshvardhan Dubey', category: 'teaching', designation: 'Physical Education Instructor', department: 'Sports', email: 'harsh.dubey@stjosephsss.edu.in', phone: '+91 94150 31018', classes: ['Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'], subjects: ['Physical Education'], joinDate: '2022-04-01', status: 'active' },
    // Senior Secondary Wing (Classes 11 & 12)
    { key: 'stf_19', code: 'SJ-T-119', name: 'Dr. Arvind Deshmukh', category: 'teaching', designation: 'PGT Physics (HOD Science)', department: 'Science', email: 'arvind.deshmukh@stjosephsss.edu.in', phone: '+91 94150 31019', classes: ['Class 11', 'Class 12'], subjects: ['Physics'], joinDate: '2014-04-01', status: 'active' },
    { key: 'stf_20', code: 'SJ-T-120', name: 'Dr. Swati Banerjee', category: 'teaching', designation: 'PGT Chemistry', department: 'Science', email: 'swati.banerjee@stjosephsss.edu.in', phone: '+91 94150 31020', classes: ['Class 11', 'Class 12'], subjects: ['Chemistry'], joinDate: '2016-07-01', status: 'active' },
    { key: 'stf_21', code: 'SJ-T-121', name: 'Sanjeev Tripathi', category: 'teaching', designation: 'PGT Mathematics', department: 'Mathematics', email: 'sanjeev.tripathi@stjosephsss.edu.in', phone: '+91 94150 31021', classes: ['Class 11', 'Class 12'], subjects: ['Mathematics'], joinDate: '2017-04-05', status: 'active' },
    { key: 'stf_22', code: 'SJ-T-122', name: 'Grace Mathew', category: 'teaching', designation: 'PGT English & Vice Principal', department: 'Languages', email: 'grace.mathew@stjosephsss.edu.in', phone: '+91 94150 31022', classes: ['Class 11', 'Class 12'], subjects: ['English'], joinDate: '2013-04-01', status: 'active' },
    { key: 'stf_23', code: 'SJ-T-123', name: 'Farhan Siddiqui', category: 'teaching', designation: 'PGT Accountancy & Commerce', department: 'Commerce', email: 'farhan.siddiqui@stjosephsss.edu.in', phone: '+91 94150 31023', classes: ['Class 11', 'Class 12'], subjects: ['Accountancy', 'Economics'], joinDate: '2019-07-01', status: 'active' },
    { key: 'stf_24', code: 'SJ-T-124', name: 'Dr. Nandini Iyer', category: 'teaching', designation: 'PGT Biology', department: 'Science', email: 'nandini.iyer@stjosephsss.edu.in', phone: '+91 94150 31024', classes: ['Class 11', 'Class 12'], subjects: ['Biology'], joinDate: '2020-04-01', status: 'active' },
    // Non-Teaching & Administrative Staff (8)
    { key: 'stf_25', code: 'SJ-NT-201', name: 'Ramesh Agarwal', category: 'non_teaching', designation: 'Senior Accounts Officer', department: 'Accounts', email: 'accounts@stjosephsss.edu.in', phone: '+91 94150 32001', classes: [], subjects: [], joinDate: '2016-04-01', status: 'active' },
    { key: 'stf_26', code: 'SJ-NT-202', name: 'Nidhi Saxena', category: 'non_teaching', designation: 'Fee Counter Executive', department: 'Accounts', email: 'fees@stjosephsss.edu.in', phone: '+91 94150 32002', classes: [], subjects: [], joinDate: '2021-04-01', status: 'active' },
    { key: 'stf_27', code: 'SJ-NT-203', name: 'Suresh Yadav', category: 'non_teaching', designation: 'Transport Coordinator', department: 'Transport', email: 'transport@stjosephsss.edu.in', phone: '+91 94150 32003', classes: [], subjects: [], joinDate: '2018-04-01', status: 'active' },
    { key: 'stf_28', code: 'SJ-NT-204', name: 'Seema Malhotra', category: 'non_teaching', designation: 'Front Office Administrator', department: 'Administration', email: 'office@stjosephsss.edu.in', phone: '+91 94150 32004', classes: [], subjects: [], joinDate: '2017-04-01', status: 'active' },
    { key: 'stf_29', code: 'SJ-NT-205', name: 'Joseph Fernandes', category: 'non_teaching', designation: 'Estate & Campus Manager', department: 'Administration', email: 'estate@stjosephsss.edu.in', phone: '+91 94150 32005', classes: [], subjects: [], joinDate: '2015-04-01', status: 'active' },
    { key: 'stf_30', code: 'SJ-NT-206', name: 'Kalpana Jain', category: 'non_teaching', designation: 'Head Librarian', department: 'Library', email: 'library@stjosephsss.edu.in', phone: '+91 94150 32006', classes: [], subjects: [], joinDate: '2019-04-01', status: 'active' },
    { key: 'stf_31', code: 'SJ-NT-207', name: 'Mahesh Pal', category: 'non_teaching', designation: 'Senior Science Lab Assistant', department: 'Science', email: 'lab@stjosephsss.edu.in', phone: '+91 94150 32007', classes: [], subjects: [], joinDate: '2020-07-01', status: 'active' },
    { key: 'stf_32', code: 'SJ-NT-208', name: 'Tanuja Rawat', category: 'non_teaching', designation: 'School Nurse & Wellness Officer', department: 'Wellness', email: 'nurse@stjosephsss.edu.in', phone: '+91 94150 32008', classes: [], subjects: [], joinDate: '2022-07-01', status: 'active' },
  ];

  for (const s of staffDefs) {
    pushDoc('staff', cid(s.key), {
      employeeCode: s.code,
      name: s.name,
      category: s.category,
      designation: s.designation,
      department: s.department,
      email: s.email,
      phone: s.phone,
      assignedClasses: s.classes,
      subjects: s.subjects,
      joinDate: s.joinDate,
      status: s.status,
    });
  }

  // 5. Sections (A for all 15 classes + B for Classes 8 to 12 = 20 sections)
  let sectionsCount = 0;
  for (const c of classDefs) {
    pushDoc('sections', cid(`sec_${c.key}_a`), {
      classId: cid(c.key),
      name: 'A',
      classTeacherId: cid(c.teacherA),
      roomNumber: c.roomA,
    });
    sectionsCount++;
    if (c.hasB && c.teacherB && c.roomB) {
      pushDoc('sections', cid(`sec_${c.key}_b`), {
        classId: cid(c.key),
        name: 'B',
        classTeacherId: cid(c.teacherB),
        roomNumber: c.roomB,
      });
      sectionsCount++;
    }
  }

  // 6. Generate 263 Unique, Realistic Students (16 to 20 students in EVERY class)
  type StudentProfile = 'strong' | 'average' | 'at_risk_att' | 'drop_marks' | 'at_risk_both';
  interface GeneratedStudent {
    key: string;
    adm: string;
    roll: string;
    name: string;
    classKey: string;
    className: string;
    wing: ClassDef['wing'];
    secKey: string;
    secLabel: string;
    gender: 'Male' | 'Female';
    guardian: string;
    phone: string;
    email: string;
    feeCat: 'Regular' | 'Scholarship' | 'Concession';
    profile: StudentProfile;
  }

  const students: GeneratedStudent[] = [];
  let globalIdx = 0;

  for (let cIdx = 0; cIdx < classDefs.length; cIdx++) {
    const c = classDefs[cIdx];
    const usedNamesInClass = new Set<string>();
    const splitAt = c.hasB ? Math.ceil(c.studentCount / 2) : c.studentCount;

    for (let r = 0; r < c.studentCount; r++) {
      const num = globalIdx + 1;
      const isFemale = (cIdx + r) % 2 === 1;
      const gender: 'Male' | 'Female' = isFemale ? 'Female' : 'Male';
      const firstPool = isFemale ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES;

      // Pick a unique realistic full name inside the class
      let firstIdx = (globalIdx * 7 + cIdx * 3) % firstPool.length;
      let surIdx = (globalIdx * 11 + cIdx * 5) % FAMILY_SURNAMES.length;
      let rawSurname = FAMILY_SURNAMES[surIdx];
      let fullName = `${firstPool[firstIdx]} ${displaySurname(rawSurname)}`;
      let guard = 0;
      while (usedNamesInClass.has(fullName) && guard < 30) {
        firstIdx = (firstIdx + 1) % firstPool.length;
        surIdx = (surIdx + 3) % FAMILY_SURNAMES.length;
        rawSurname = FAMILY_SURNAMES[surIdx];
        fullName = `${firstPool[firstIdx]} ${displaySurname(rawSurname)}`;
        guard++;
      }
      usedNamesInClass.add(fullName);

      // Matched guardian name using the same family surname
      const useMother = r % 5 === 2;
      const gFirst = useMother
        ? MOTHER_FIRST_NAMES[(globalIdx * 3 + cIdx) % MOTHER_FIRST_NAMES.length]
        : FATHER_FIRST_NAMES[(globalIdx * 5 + cIdx) % FATHER_FIRST_NAMES.length];
      const guardian = `${useMother ? 'Mrs.' : 'Mr.'} ${gFirst} ${displaySurname(rawSurname)}`;

      // Believable 10-digit Indian mobile number & email
      const prefix = 9810 + (cIdx % 9) * 11;
      const tail = String(100000 + ((globalIdx * 389 + cIdx * 71) % 899999)).padStart(6, '0');
      const phone = `+91 ${prefix}${tail[0]} ${tail.slice(1)}`;
      const emailSlug = `${gFirst.toLowerCase()}.${rawSurname.toLowerCase()}${num}`.replace(/[^a-z0-9.]/g, '');
      const email = `${emailSlug}@gmail.com`;

      // Fee category mix
      const feeCat: 'Regular' | 'Scholarship' | 'Concession' =
        num % 13 === 0 ? 'Scholarship' : num % 9 === 0 ? 'Concession' : 'Regular';

      // Realistic academic/attendance profile distribution
      let profile: StudentProfile = 'strong';
      if (num === 215 || num === 238 || num === 168 || num === 187 || num === 251 || num === 142) {
        profile = 'at_risk_both';
      } else if (num % 29 === 4) {
        profile = 'drop_marks';
      } else if (num % 19 === 7) {
        profile = 'at_risk_att';
      } else if (num % 5 === 0) {
        profile = 'average';
      }

      const inSecB = c.hasB && r >= splitAt;
      const secKey = inSecB ? `sec_${c.key}_b` : `sec_${c.key}_a`;
      const rollInSec = inSecB ? r - splitAt + 1 : r + 1;

      students.push({
        key: `stu_${num}`,
        adm: `SJ-2026-${String(num).padStart(3, '0')}`,
        roll: String(rollInSec).padStart(2, '0'),
        name: fullName,
        classKey: c.key,
        className: c.name,
        wing: c.wing,
        secKey,
        secLabel: inSecB ? 'B' : 'A',
        gender,
        guardian,
        phone,
        email,
        feeCat,
        profile,
      });

      globalIdx++;
    }
  }

  for (const stu of students) {
    pushDoc('students', cid(stu.key), {
      admissionNo: stu.adm,
      rollNo: stu.roll,
      name: stu.name,
      classId: cid(stu.classKey),
      sectionId: cid(stu.secKey),
      gender: stu.gender,
      guardianName: stu.guardian,
      guardianPhone: stu.phone,
      guardianEmail: stu.email,
      feeCategory: stu.feeCat,
      status: 'active',
    });
  }

  // 7. Attendance for the past 5 school days (including today)
  const dates = [-4, -3, -2, -1, 0].map((offset) => addDaysISO(today, offset));
  for (let sIdx = 0; sIdx < students.length; sIdx++) {
    const stu = students[sIdx];
    dates.forEach((d, dayIdx) => {
      let status: 'present' | 'absent' | 'late' = 'present';
      let arrivalTime = '08:00';
      let remarks = '';
      if (stu.profile === 'at_risk_both' && dayIdx >= 1) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Uninformed absence — guardian contacted';
      } else if (stu.profile === 'at_risk_att' && (dayIdx >= 2 || dayIdx === 0)) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Repeated absence';
      } else if (stu.profile === 'average' && dayIdx === 4 && sIdx % 7 === 0) {
        status = 'late';
        arrivalTime = '08:25';
        remarks = 'Bus Route 4 morning delay';
      } else if (stu.profile === 'strong' && (sIdx + dayIdx) % 37 === 0) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Parent informed via school diary';
      }
      pushDoc('attendance', `${cid(stu.key)}_${d}`, {
        entityType: 'student',
        entityId: cid(stu.key),
        entityName: stu.name,
        classId: cid(stu.classKey),
        sectionId: cid(stu.secKey),
        date: d,
        status,
        arrivalTime,
        remarks,
        recordedBy: uid,
      });
    });
  }

  for (const stf of staffDefs) {
    dates.forEach((d, dayIdx) => {
      let status: 'present' | 'absent' | 'late' = 'present';
      let arrivalTime = '07:45';
      let remarks = '';
      if (stf.key === 'stf_13' && dayIdx >= 2) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Approved medical leave';
      } else if (stf.key === 'stf_12' && dayIdx === 4) {
        status = 'late';
        arrivalTime = '08:18';
        remarks = 'Traffic diversion at Gomti Nagar flyover';
      } else if (stf.key === 'stf_27' && dayIdx === 4) {
        status = 'late';
        arrivalTime = '08:12';
        remarks = 'Route 4 bus fitness inspection';
      } else if (stf.key === 'stf_6' && dayIdx === 3) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Approved casual leave';
      }
      pushDoc('attendance', `${cid(stf.key)}_${d}`, {
        entityType: 'staff',
        entityId: cid(stf.key),
        entityName: stf.name,
        department: stf.department,
        date: d,
        status,
        arrivalTime,
        remarks,
        recordedBy: uid,
      });
    });
  }

  // 8. Leave Requests (4 Pending ready for live demo approvals, 4 Approved, 2 Rejected)
  const leaveDefs = [
    {
      key: 'lv_1', staffKey: 'stf_16', staffName: 'Rajesh Kulkarni', dept: 'Science',
      type: 'Casual', start: 1, end: 2, days: 2, status: 'pending',
      reason: 'Attending sister’s wedding ceremony out of station; lab worksheets handed to Class 10 monitors.',
      info: 'Suggested substitute: Dr. Swati Banerjee for Class 9–10 Physics.',
    },
    {
      key: 'lv_2', staffKey: 'stf_17', staffName: 'Vandana Pandey', dept: 'Languages',
      type: 'Medical', start: 2, end: 3, days: 2, status: 'pending',
      reason: 'Scheduled dental procedure and one-day recovery advised by doctor.',
      info: 'Hospital appointment slip submitted to Front Office.',
    },
    {
      key: 'lv_3', staffKey: 'stf_4', staffName: 'Pooja Sharma', dept: 'Primary Studies',
      type: 'Casual', start: 3, end: 3, days: 1, status: 'pending',
      reason: 'Parent-teacher conference at daughter’s college; afternoon worksheets prepared.',
      info: 'Meenakshi Nair volunteered to cover Period 4 & 5.',
    },
    {
      key: 'lv_4', staffKey: 'stf_23', staffName: 'Farhan Siddiqui', dept: 'Commerce',
      type: 'Official Duty', start: 4, end: 5, days: 2, status: 'pending',
      reason: 'Nominated as CBSE Regional Accountancy Curriculum Workshop resource person.',
      info: 'CBSE invitation letter attached in office file.',
    },
    {
      key: 'lv_5', staffKey: 'stf_13', staffName: 'Vikramjit Singh', dept: 'Humanities',
      type: 'Medical', start: -2, end: 1, days: 4, status: 'approved',
      reason: 'Viral fever; physician recommended four days complete bed rest.',
      info: 'Medical certificate verified.',
      reviewNotes: 'Approved. Substitute periods assigned to Manoj Tiwari & Priya Nair.',
    },
    {
      key: 'lv_6', staffKey: 'stf_6', staffName: 'Ritu Srivastava', dept: 'Languages',
      type: 'Casual', start: -1, end: -1, days: 1, status: 'approved',
      reason: 'Urgent bank documentation work for home registration.',
      info: 'Lesson plan left with Class 3 monitor.',
      reviewNotes: 'Approved by Principal.',
    },
    {
      key: 'lv_7', staffKey: 'stf_18', staffName: 'Harshvardhan Dubey', dept: 'Sports',
      type: 'Official Duty', start: -8, end: -7, days: 2, status: 'approved',
      reason: 'Accompanying Under-17 football team to District Inter-School Tournament.',
      info: 'Sports Council clearance letter submitted.',
      reviewNotes: 'Approved. Team won District Runners-Up.',
    },
    {
      key: 'lv_8', staffKey: 'stf_10', staffName: 'Neha Chatterjee', dept: 'Science',
      type: 'Earned', start: -14, end: -12, days: 3, status: 'approved',
      reason: 'Annual family visit to Kolkata.',
      info: 'Applied two weeks in advance.',
      reviewNotes: 'Approved as per annual leave balance.',
    },
    {
      key: 'lv_9', staffKey: 'stf_12', staffName: 'Deepak Joshi', dept: 'Technology',
      type: 'Casual', start: -6, end: -5, days: 2, status: 'rejected',
      reason: 'Personal travel during mid-term computer practical schedule.',
      info: '',
      reviewNotes: 'Declined due to Class 10 lab assessment dates. Rescheduled post-exams.',
    },
    {
      key: 'lv_10', staffKey: 'stf_26', staffName: 'Nidhi Saxena', dept: 'Accounts',
      type: 'Casual', start: -9, end: -8, days: 2, status: 'rejected',
      reason: 'Short family trip during Q2 fee reconciliation week.',
      info: '',
      reviewNotes: 'Requested rescheduling after monthly audit closing.',
    },
  ];
  for (const lv of leaveDefs) {
    pushDoc('leaveRequests', cid(lv.key), {
      staffId: cid(lv.staffKey),
      staffName: lv.staffName,
      department: lv.dept,
      leaveType: lv.type,
      startDate: addDaysISO(today, lv.start),
      endDate: addDaysISO(today, lv.end),
      daysCount: lv.days,
      reason: lv.reason,
      ...(lv.info ? { supportingInfo: lv.info } : {}),
      status: lv.status,
      ...(lv.status !== 'pending' ? { reviewedBy: uid, reviewNotes: lv.reviewNotes || '' } : {}),
      createdBy: uid,
    });
  }

  // 9. Substitute Assignments (6 realistic coverage entries)
  const subDefs = [
    { key: 'sub_1', dayOffset: 0, absKey: 'stf_13', absName: 'Vikramjit Singh', subKey: 'stf_14', subName: 'Manoj Tiwari', classKey: 'c9', secKey: 'sec_c9_b', period: 'Period 2 (09:10 - 09:55)', subject: 'Social Studies', status: 'assigned', notes: 'Continue Civics Chapter 3 revision sheet.' },
    { key: 'sub_2', dayOffset: 0, absKey: 'stf_13', absName: 'Vikramjit Singh', subKey: 'stf_11', subName: 'Priya Nair', classKey: 'c8', secKey: 'sec_c8_a', period: 'Period 5 (11:45 - 12:30)', subject: 'Social Studies', status: 'assigned', notes: 'Supervised Indian map work exercise.' },
    { key: 'sub_3', dayOffset: 0, absKey: 'stf_13', absName: 'Vikramjit Singh', subKey: 'stf_17', subName: 'Vandana Pandey', classKey: 'c10', secKey: 'sec_c10_a', period: 'Period 6 (12:30 - 01:15)', subject: 'Social Studies', status: 'assigned', notes: 'Board sample paper practice.' },
    { key: 'sub_4', dayOffset: 1, absKey: 'stf_13', absName: 'Vikramjit Singh', subKey: 'stf_14', subName: 'Manoj Tiwari', classKey: 'c10', secKey: 'sec_c10_b', period: 'Period 1 (08:25 - 09:10)', subject: 'Social Studies', status: 'assigned', notes: 'History Nationalism notes review.' },
    { key: 'sub_5', dayOffset: -1, absKey: 'stf_6', absName: 'Ritu Srivastava', subKey: 'stf_7', subName: 'Anjali Mishra', classKey: 'c3', secKey: 'sec_c3_a', period: 'Period 3 (09:55 - 10:40)', subject: 'Environmental Studies', status: 'completed', notes: 'Water conservation chart activity completed.' },
    { key: 'sub_6', dayOffset: -1, absKey: 'stf_6', absName: 'Ritu Srivastava', subKey: 'stf_5', subName: 'Shalini Tiwari', classKey: 'c4', secKey: 'sec_c4_a', period: 'Period 4 (11:00 - 11:45)', subject: 'Hindi', status: 'completed', notes: 'Completed grammar worksheet.' },
  ];
  for (const sa of subDefs) {
    pushDoc('substituteAssignments', cid(sa.key), {
      date: addDaysISO(today, sa.dayOffset),
      absentStaffId: cid(sa.absKey),
      absentStaffName: sa.absName,
      substituteStaffId: cid(sa.subKey),
      substituteStaffName: sa.subName,
      classId: cid(sa.classKey),
      sectionId: cid(sa.secKey),
      period: sa.period,
      subjectName: sa.subject,
      status: sa.status,
      notes: sa.notes,
      assignedBy: uid,
    });
  }

  // 10. Academic Tasks (10 entries across wings)
  const taskDefs = [
    { key: 'tsk_1', staffKey: 'stf_15', staffName: 'Anita Sharma', dept: 'Mathematics', type: 'Lesson Plan', title: 'Class 10 Trigonometry Weekly Lesson Plan', classKey: 'c10', subject: 'Mathematics', due: -1, status: 'verified', remarks: 'Approved by Academic Coordinator.' },
    { key: 'tsk_2', staffKey: 'stf_13', staffName: 'Vikramjit Singh', dept: 'Humanities', type: 'Marks Entry', title: 'Mid-Term Social Studies Marks Entry (Class 9-B)', classKey: 'c9', subject: 'Social Studies', due: -2, status: 'overdue', remarks: 'Pending due to teacher medical leave.' },
    { key: 'tsk_3', staffKey: 'stf_12', staffName: 'Deepak Joshi', dept: 'Technology', type: 'Report Card', title: 'Class 8-B Computer Practical Report Remarks', classKey: 'c8', subject: 'Computer Science', due: -1, status: 'overdue', remarks: 'Reminder sent to complete descriptive remarks.' },
    { key: 'tsk_4', staffKey: 'stf_19', staffName: 'Dr. Arvind Deshmukh', dept: 'Science', type: 'Syllabus Review', title: 'Class 12 Physics Board Practical Readiness', classKey: 'c12', subject: 'Physics', due: 2, status: 'submitted', remarks: 'Submitted for Principal sign-off.' },
    { key: 'tsk_5', staffKey: 'stf_20', staffName: 'Dr. Swati Banerjee', dept: 'Science', type: 'Lesson Plan', title: 'Class 11 Organic Chemistry Lab Schedule', classKey: 'c11', subject: 'Chemistry', due: 4, status: 'submitted', remarks: 'Chemicals inventory verified with lab assistant.' },
    { key: 'tsk_6', staffKey: 'stf_1', staffName: "Sr. Clara D'Souza", dept: 'Pre-Primary', type: 'Report Card', title: 'Nursery–UKG Holistic Progress Cards (Term 1)', classKey: 'nur', subject: 'English', due: 5, status: 'pending', remarks: 'Anecdotal observation sheets in progress.' },
    { key: 'tsk_7', staffKey: 'stf_8', staffName: 'Sunita Gupta', dept: 'Mathematics', type: 'Syllabus Review', title: 'Primary Wing Term 2 Mathematics Pacing Chart', classKey: 'c5', subject: 'Mathematics', due: 3, status: 'verified', remarks: 'Verified and shared with Class 1–5 teachers.' },
    { key: 'tsk_8', staffKey: 'stf_23', staffName: 'Farhan Siddiqui', dept: 'Commerce', type: 'Marks Entry', title: 'Class 12 Accountancy Pre-Board Question Paper', classKey: 'c12', subject: 'Accountancy', due: 1, status: 'pending', remarks: 'Draft under peer moderation.' },
    { key: 'tsk_9', staffKey: 'stf_24', staffName: 'Dr. Nandini Iyer', dept: 'Science', type: 'Lesson Plan', title: 'Class 11–12 Biology Microscopy Module', classKey: 'c11', subject: 'Biology', due: -3, status: 'verified', remarks: 'Slides ready in Bio Lab.' },
    { key: 'tsk_10', staffKey: 'stf_9', staffName: 'Kavita Rao', dept: 'Mathematics', type: 'Marks Entry', title: 'Class 7 Remedial Quiz Score Upload', classKey: 'c7', subject: 'Mathematics', due: 2, status: 'submitted', remarks: 'Ready for verification.' },
  ];
  for (const t of taskDefs) {
    pushDoc('academicTasks', cid(t.key), {
      staffId: cid(t.staffKey),
      staffName: t.staffName,
      department: t.dept,
      taskType: t.type,
      title: t.title,
      classId: cid(t.classKey),
      subjectName: t.subject,
      dueDate: addDaysISO(today, t.due),
      status: t.status,
      remarks: t.remarks,
      createdBy: uid,
    });
  }

  // 11. Examinations & Subject-Wise Academic Results (2 exams × 3 core subjects × 263 students)
  pushDoc('examinations', cid('exam_1'), {
    name: 'Unit Test 1',
    term: 'Term 1',
    academicSession: session,
    startDate: addDaysISO(today, -45),
    endDate: addDaysISO(today, -40),
    maxMarks: 100,
    order: 1,
  });
  pushDoc('examinations', cid('exam_2'), {
    name: 'Mid-Term Examination',
    term: 'Term 1',
    academicSession: session,
    startDate: addDaysISO(today, -12),
    endDate: addDaysISO(today, -6),
    maxMarks: 100,
    order: 2,
  });

  const subjectsByWing = (wing: ClassDef['wing']) => {
    if (wing === 'pre_primary' || wing === 'primary') {
      return [
        { id: cid('sub_eng'), name: 'English' },
        { id: cid('sub_math'), name: 'Mathematics' },
        { id: cid('sub_evs'), name: 'Environmental Studies' },
      ];
    }
    if (wing === 'senior') {
      return [
        { id: cid('sub_eng'), name: 'English' },
        { id: cid('sub_math'), name: 'Mathematics' },
        { id: cid('sub_phy'), name: 'Physics' },
      ];
    }
    return [
      { id: cid('sub_eng'), name: 'English' },
      { id: cid('sub_math'), name: 'Mathematics' },
      { id: cid('sub_sci'), name: 'Science' },
    ];
  };

  students.forEach((stu, idx) => {
    const coreSubs = subjectsByWing(stu.wing);
    coreSubs.forEach((sub, sIdx) => {
      let ut1 = 76 + ((idx + sIdx * 5) % 21);
      let mid = ut1 + ((idx % 3) - 1) * 3;
      if (stu.profile === 'at_risk_both') {
        ut1 = 48 + sIdx * 3;
        mid = 31 + sIdx * 2;
      } else if (stu.profile === 'drop_marks') {
        ut1 = 74 + sIdx * 3;
        mid = 53 + sIdx * 2;
      } else if (stu.profile === 'average') {
        ut1 = 60 + ((idx + sIdx * 2) % 14);
        mid = 62 + ((idx + sIdx * 2) % 14);
      }

      pushDoc('academicResults', `${cid(stu.key)}_e1_${sIdx}`, {
        examId: cid('exam_1'),
        examName: 'Unit Test 1',
        studentId: cid(stu.key),
        studentName: stu.name,
        classId: cid(stu.classKey),
        sectionId: cid(stu.secKey),
        subjectId: sub.id,
        subjectName: sub.name,
        marksObtained: Math.min(99, Math.max(0, ut1)),
        maxMarks: 100,
        recordedBy: uid,
      });

      pushDoc('academicResults', `${cid(stu.key)}_e2_${sIdx}`, {
        examId: cid('exam_2'),
        examName: 'Mid-Term Examination',
        studentId: cid(stu.key),
        studentName: stu.name,
        classId: cid(stu.classKey),
        sectionId: cid(stu.secKey),
        subjectId: sub.id,
        subjectName: sub.name,
        marksObtained: Math.min(99, Math.max(0, mid)),
        maxMarks: 100,
        recordedBy: uid,
      });
    });
  });

  // 12. Student Follow-Ups (tied directly to real flagged students)
  const atRiskStudents = students.filter(
    (s) => s.profile === 'at_risk_both' || s.profile === 'drop_marks' || s.profile === 'at_risk_att'
  );
  atRiskStudents.slice(0, 8).forEach((stu, idx) => {
    const counselor =
      stu.wing === 'senior'
        ? { id: cid('stf_22'), name: 'Grace Mathew' }
        : stu.wing === 'secondary'
        ? { id: cid('stf_15'), name: 'Anita Sharma' }
        : stu.wing === 'middle'
        ? { id: cid('stf_10'), name: 'Neha Chatterjee' }
        : { id: cid('stf_8'), name: 'Sunita Gupta' };
    const triggerRule =
      stu.profile === 'at_risk_both'
        ? 'Low attendance (20–40%) + Mid-Term average below 40% + 4 consecutive absences'
        : stu.profile === 'drop_marks'
        ? 'Score dropped 18–22% between Unit Test 1 and Mid-Term Examination'
        : 'Repeated uninformed absences (below 75% attendance threshold)';
    const notes =
      stu.profile === 'at_risk_both'
        ? `Spoke with ${stu.guardian} (${stu.phone}); arranged remedial Math & Science coaching slots and weekly diary sign-off.`
        : stu.profile === 'drop_marks'
        ? `Scheduled 1-on-1 paper review with student and invited ${stu.guardian} for Friday academic counselling.`
        : `Sent attendance alert to ${stu.guardian}; monitoring morning arrival punctuality over the next 5 days.`;

    pushDoc('studentFollowUps', cid(`fu_${idx + 1}`), {
      studentId: cid(stu.key),
      studentName: stu.name,
      classId: cid(stu.classKey),
      sectionId: cid(stu.secKey),
      triggerRule,
      assignedStaffId: counselor.id,
      assignedStaffName: counselor.name,
      notes,
      supportProvided: idx % 2 === 0,
      status: idx < 3 ? 'in_progress' : idx < 6 ? 'open' : 'support_provided',
      dueDate: addDaysISO(today, 2 + idx),
      createdBy: uid,
    });
  });

  // 13. Parent Complaints & Queries (10 entries across ALL 5 statuses, referencing real students)
  const pickStu = (idx: number) => students[Math.min(idx, students.length - 1)];
  const complaintDefs = [
    {
      key: 'cmp_1', ticket: 'SJ-CMP-101', stu: pickStu(196), category: 'Transport', dept: 'Transport',
      staffKey: 'stf_27', staffName: 'Suresh Yadav', priority: 'Critical', status: 'Escalated',
      received: -3, deadline: -1,
      subject: 'Bus Route 4 morning pickup arriving 20 minutes late',
      desc: 'For four consecutive mornings, Route 4 bus reached Indira Nagar Block C stop past 7:45 AM causing students to miss morning assembly.',
      escReason: 'SLA deadline elapsed without confirmed revised departure schedule sent to parents.',
      history: [
        { date: addDaysISO(today, -3), actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Complaint registered via parent helpdesk call.' },
        { date: addDaysISO(today, -2), actorName: 'Suresh Yadav', actorRole: 'Transport', status: 'In Progress', note: 'Audited driver GPS log; metro diversion detected near Polytechnic Crossing.' },
        { date: today, actorName: actorName || 'Principal', actorRole: 'Principal', status: 'Escalated', note: 'Escalated — send revised 7:15 AM timetable to all Route 4 parents today.' },
      ],
    },
    {
      key: 'cmp_2', ticket: 'SJ-CMP-102', stu: pickStu(246), category: 'Academic', dept: 'Principal Office',
      staffKey: 'stf_19', staffName: 'Dr. Arvind Deshmukh', priority: 'High', status: 'Escalated',
      received: -4, deadline: -1,
      subject: 'Request for extra Physics practical hours ahead of CBSE boards',
      desc: 'Several Class 12 Section A students requested an extra Saturday optics & circuits lab session before the internal practical viva.',
      escReason: 'Requires Principal approval for Saturday laboratory opening & bus clearance.',
      history: [
        { date: addDaysISO(today, -4), actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Logged from senior secondary parent representation.' },
        { date: today, actorName: 'Dr. Arvind Deshmukh', actorRole: 'Science', status: 'Escalated', note: 'Forwarded to Principal Office for Saturday slot approval.' },
      ],
    },
    {
      key: 'cmp_3', ticket: 'SJ-CMP-103', stu: pickStu(204), category: 'Academic', dept: 'Class Teacher',
      staffKey: 'stf_15', staffName: 'Anita Sharma', priority: 'High', status: 'In Progress',
      received: -2, deadline: 1,
      subject: 'Remedial Mathematics revision booklet request',
      desc: 'Student missed four classes due to seasonal flu and needs Trigonometry & Quadratic Equations practice sheets.',
      history: [
        { date: addDaysISO(today, -2), actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Logged via front office desk.' },
        { date: addDaysISO(today, -1), actorName: 'Anita Sharma', actorRole: 'Mathematics', status: 'In Progress', note: 'Workbook prepared; two after-school doubt sessions scheduled.' },
      ],
    },
    {
      key: 'cmp_4', ticket: 'SJ-CMP-104', stu: pickStu(132), category: 'Facilities', dept: 'Administration',
      staffKey: 'stf_29', staffName: 'Joseph Fernandes', priority: 'Medium', status: 'In Progress',
      received: -2, deadline: 2,
      subject: 'Middle Wing drinking water cooler filter service',
      desc: 'Parent reported reduced cooling efficiency on the 2nd floor drinking water unit outside Class 6–7 corridor.',
      history: [
        { date: addDaysISO(today, -2), actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Ticket opened.' },
        { date: addDaysISO(today, -1), actorName: 'Joseph Fernandes', actorRole: 'Administration', status: 'In Progress', note: 'AMC technician booked for filter replacement tomorrow morning.' },
      ],
    },
    {
      key: 'cmp_5', ticket: 'SJ-CMP-105', stu: pickStu(230), category: 'Fees', dept: 'Accounts',
      staffKey: 'stf_25', staffName: 'Ramesh Agarwal', priority: 'Medium', status: 'Waiting for Parent',
      received: -4, deadline: 1,
      subject: 'Sibling concession adjustment clarification on Q2 invoice',
      desc: 'Guardian requested updated fee ledger reflecting younger sibling studying in Class 4.',
      history: [
        { date: addDaysISO(today, -4), actorName: 'Nidhi Saxena', actorRole: 'Accounts', status: 'New', note: 'Received fee clarification request.' },
        { date: addDaysISO(today, -1), actorName: 'Ramesh Agarwal', actorRole: 'Accounts', status: 'Waiting for Parent', note: 'Revised invoice shared; awaiting signed sibling declaration form.' },
      ],
    },
    {
      key: 'cmp_6', ticket: 'SJ-CMP-106', stu: pickStu(18), category: 'General', dept: 'Class Teacher',
      staffKey: 'stf_2', staffName: 'Meenakshi Nair', priority: 'Low', status: 'Waiting for Parent',
      received: -3, deadline: 2,
      subject: 'Allergy-safe mid-morning snack guidelines for LKG',
      desc: 'Parent requested classroom allergy notice so nut-based snacks are avoided during break time.',
      history: [
        { date: addDaysISO(today, -3), actorName: 'Meenakshi Nair', actorRole: 'Pre-Primary', status: 'New', note: 'Noted in class wellness register.' },
        { date: addDaysISO(today, -1), actorName: 'Tanuja Rawat', actorRole: 'Wellness', status: 'Waiting for Parent', note: 'Requested doctor’s allergy care sheet for nurse file.' },
      ],
    },
    {
      key: 'cmp_7', ticket: 'SJ-CMP-107', stu: pickStu(62), category: 'Discipline', dept: 'Class Teacher',
      staffKey: 'stf_5', staffName: 'Shalini Tiwari', priority: 'Medium', status: 'New',
      received: 0, deadline: 2,
      subject: 'Misplaced water bottle & lunchbox during PT period',
      desc: 'Parent requested checking lost-and-found register near Primary playground.',
      history: [{ date: today, actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Assigned to Primary Wing teacher for morning check.' }],
    },
    {
      key: 'cmp_8', ticket: 'SJ-CMP-108', stu: pickStu(158), category: 'Transport', dept: 'Transport',
      staffKey: 'stf_27', staffName: 'Suresh Yadav', priority: 'Medium', status: 'New',
      received: 0, deadline: 3,
      subject: 'Request to switch drop-off stop to Gomti Nagar Gate 2',
      desc: 'Family relocated two streets east and asked to update Route 7 bus stop from next Monday.',
      history: [{ date: today, actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Awaiting seat availability confirmation on Route 7.' }],
    },
    {
      key: 'cmp_9', ticket: 'SJ-CMP-109', stu: pickStu(212), category: 'Academic', dept: 'Administration',
      staffKey: 'stf_16', staffName: 'Rajesh Kulkarni', priority: 'Low', status: 'Resolved',
      received: -7, deadline: -3,
      subject: 'Replacement safety goggles for Class 10 Chemistry lab',
      desc: 'Requested fresh lab kit safety goggles ahead of acid-base titration practicals.',
      history: [
        { date: addDaysISO(today, -7), actorName: 'Rajesh Kulkarni', actorRole: 'Science', status: 'New', note: 'Logged request.' },
        { date: addDaysISO(today, -4), actorName: 'Mahesh Pal', actorRole: 'Science', status: 'Resolved', note: '30 ISI-certified goggles stocked and verified.' },
      ],
    },
    {
      key: 'cmp_10', ticket: 'SJ-CMP-110', stu: pickStu(105), category: 'General', dept: 'Administration',
      staffKey: 'stf_30', staffName: 'Kalpana Jain', priority: 'Low', status: 'Resolved',
      received: -9, deadline: -5,
      subject: 'Re-issue of student library reading card',
      desc: 'Original reading card was damaged in rain; requested replacement.',
      history: [
        { date: addDaysISO(today, -9), actorName: 'Kalpana Jain', actorRole: 'Library', status: 'New', note: 'Replacement request recorded.' },
        { date: addDaysISO(today, -6), actorName: 'Kalpana Jain', actorRole: 'Library', status: 'Resolved', note: 'New laminated card issued to student.' },
      ],
    },
  ];
  for (const cm of complaintDefs) {
    pushDoc('complaints', cid(cm.key), {
      ticketNumber: cm.ticket,
      parentName: cm.stu.guardian,
      parentPhone: cm.stu.phone,
      studentId: cid(cm.stu.key),
      studentName: cm.stu.name,
      classId: cid(cm.stu.classKey),
      category: cm.category,
      subject: cm.subject,
      description: cm.desc,
      dateReceived: addDaysISO(today, cm.received),
      responseDeadline: addDaysISO(today, cm.deadline),
      assignedDepartment: cm.dept,
      assignedStaffId: cid(cm.staffKey),
      assignedStaffName: cm.staffName,
      priority: cm.priority,
      status: cm.status,
      ...(cm.escReason ? { escalationReason: cm.escReason } : {}),
      history: cm.history,
      createdBy: uid,
    });
  }

  // 14. Fee Structures (15 records — one per class from Nursery to Class 12)
  for (const c of classDefs) {
    pushDoc('feeStructures', cid(`fs_${c.key}`), {
      classId: cid(c.key),
      className: c.name,
      academicSession: session,
      tuitionFee: c.tuition,
      transportFee: c.transport,
      activityFee: c.activity,
      labFee: c.lab,
      totalAnnualFee: c.tuition + c.transport + c.activity + c.lab,
      instalmentsCount: 4,
      dueDate: addDaysISO(today, 15),
    });
  }

  // 15. Student Fee Payments (263 complete ledgers — realistic Paid, Partial, Pending, Overdue mix)
  const classTotalMap = new Map(
    classDefs.map((c) => [c.key, c.tuition + c.transport + c.activity + c.lab])
  );
  students.forEach((stu, idx) => {
    const expected = classTotalMap.get(stu.classKey) || 50000;
    const concession = stu.feeCat === 'Scholarship' ? 12000 : stu.feeCat === 'Concession' ? 6000 : 0;
    const concessionReason =
      stu.feeCat === 'Scholarship'
        ? 'Merit Scholarship (Principal Approved)'
        : stu.feeCat === 'Concession'
        ? 'Sibling Concession Policy'
        : '';
    const netPayable = expected - concession;

    let paidAmount = netPayable;
    let status: 'paid' | 'partial' | 'pending' | 'overdue' = 'paid';
    let dueDate = addDaysISO(today, 15);
    let followUpStatus: 'none' | 'reminder_sent' | 'promised_date' | 'escalated' = 'none';
    let followUpNotes = '';
    const transactions: Record<string, unknown>[] = [];

    if (idx % 7 === 1) {
      // Overdue (~14%)
      paidAmount = Math.round(netPayable * 0.25);
      status = 'overdue';
      dueDate = addDaysISO(today, -12 - (idx % 10));
      followUpStatus = idx % 2 === 1 ? 'reminder_sent' : 'promised_date';
      followUpNotes = 'Accounts desk contacted guardian; balance instalment follow-up logged.';
      transactions.push({
        receiptNumber: `SJ-RCP-${1001 + idx}`,
        date: addDaysISO(today, -65),
        amount: paidAmount,
        mode: 'UPI Reference',
        referenceNo: `UPI${884100 + idx}`,
        instalmentLabel: 'Instalment 1 (Q1)',
        recordedByName: 'Nidhi Saxena',
      });
    } else if (idx % 5 === 2) {
      // Partial (~18%)
      paidAmount = Math.round(netPayable * 0.5);
      status = 'partial';
      dueDate = addDaysISO(today, 10);
      transactions.push({
        receiptNumber: `SJ-RCP-${1001 + idx}`,
        date: addDaysISO(today, -45),
        amount: paidAmount,
        mode: idx % 2 === 0 ? 'Bank Transfer' : 'Cheque',
        referenceNo: idx % 2 === 0 ? `NEFT${774200 + idx}` : `CHQ-${41200 + idx}`,
        instalmentLabel: 'Instalments 1 & 2',
        recordedByName: 'Ramesh Agarwal',
      });
    } else if (idx % 11 === 9) {
      // Pending (~9%)
      paidAmount = 0;
      status = 'pending';
      dueDate = addDaysISO(today, 7);
      followUpStatus = 'reminder_sent';
      followUpNotes = 'Fee reminder notice dispatched via school diary and SMS.';
    } else {
      // Fully Paid (~59%)
      const firstHalf = Math.round(netPayable * 0.5);
      transactions.push({
        receiptNumber: `SJ-RCP-${1001 + idx}`,
        date: addDaysISO(today, -58),
        amount: firstHalf,
        mode: 'Bank Transfer',
        referenceNo: `IMPS${552000 + idx}`,
        instalmentLabel: 'Term 1 Instalment',
        recordedByName: 'Ramesh Agarwal',
      });
      transactions.push({
        receiptNumber: `SJ-RCP-${2001 + idx}`,
        date: addDaysISO(today, -15),
        amount: netPayable - firstHalf,
        mode: idx % 3 === 0 ? 'UPI Reference' : idx % 3 === 1 ? 'Cheque' : 'Cash',
        referenceNo:
          idx % 3 === 0 ? `UPI${991200 + idx}` : idx % 3 === 1 ? `CHQ-${30410 + idx}` : `CSH-${8000 + idx}`,
        instalmentLabel: 'Term 2 Full Settlement',
        recordedByName: 'Nidhi Saxena',
      });
    }

    pushDoc('feePayments', cid(`fp_${stu.key}`), {
      studentId: cid(stu.key),
      studentName: stu.name,
      admissionNo: stu.adm,
      classId: cid(stu.classKey),
      sectionId: cid(stu.secKey),
      academicSession: session,
      expectedAmount: expected,
      concessionAmount: concession,
      concessionReason,
      paidAmount,
      dueDate,
      instalmentPlan: 'Quarterly (4 Instalments)',
      status,
      followUpStatus,
      followUpNotes,
      transactions,
      recordedBy: uid,
    });
  });

  // 16. Notifications (8 live action-ready alerts)
  const notifDefs = [
    { key: 'ntf_1', title: 'Escalated Transport Query (SJ-CMP-101)', message: 'Bus Route 4 morning pickup delay exceeded SLA. Principal review needed today.', category: 'complaint', severity: 'critical', roles: ['school_admin', 'principal'], link: '/complaints' },
    { key: 'ntf_2', title: 'Saturday Physics Lab Approval Needed (SJ-CMP-102)', message: 'Class 12 practical request escalated by Dr. Arvind Deshmukh for campus approval.', category: 'complaint', severity: 'critical', roles: ['school_admin', 'principal'], link: '/complaints' },
    { key: 'ntf_3', title: '4 Staff Leave Requests Pending Review', message: 'Rajesh Kulkarni, Vandana Pandey, Pooja Sharma, and Farhan Siddiqui are awaiting your decision.', category: 'leave', severity: 'warning', roles: ['school_admin', 'principal'], link: '/staff?tab=leave' },
    { key: 'ntf_4', title: 'Student Attention Flags Updated', message: `${atRiskStudents.length} students across Nursery–Class 12 need human attendance or academic follow-up.`, category: 'academic', severity: 'warning', roles: ['school_admin', 'principal', 'teacher'], link: '/students?tab=attention' },
    { key: 'ntf_5', title: '2 Overdue Academic Tasks Flagged', message: 'Mid-Term Social Studies marks entry (9-B) and Class 8-B report card remarks are past due.', category: 'academic', severity: 'warning', roles: ['school_admin', 'principal', 'teacher'], link: '/staff?tab=tasks' },
    { key: 'ntf_6', title: 'Q2 Overdue Fee Follow-Up Summary', message: 'Accounts desk logged reminder notices for overdue quarterly instalments across Nursery–Class 12.', category: 'fee', severity: 'warning', roles: ['school_admin', 'principal', 'accounts_staff'], link: '/fees' },
    { key: 'ntf_7', title: 'Substitute Coverage Active Today', message: '3 periods assigned for Vikramjit Singh (on approved medical leave) across Classes 8, 9 & 10.', category: 'attendance', severity: 'info', roles: ['school_admin', 'principal', 'teacher'], link: '/staff?tab=substitutes' },
    { key: 'ntf_8', title: `${DEMO_SCHOOL_NAME} Demo Ready`, message: `Loaded 15 classes (Nursery–Class 12), ${students.length} students, ${staffDefs.length} staff, and full live records.`, category: 'system', severity: 'info', roles: ['school_admin', 'principal'], link: '/dashboard' },
  ];
  for (const n of notifDefs) {
    pushDoc('notifications', cid(n.key), {
      title: n.title,
      message: n.message,
      category: n.category,
      severity: n.severity,
      targetRoles: n.roles,
      linkPath: n.link,
      isRead: n.key === 'ntf_7',
      createdBy: uid,
    });
  }

  // 17. Audit Logs (append-only, no updatedAt)
  const auditDefs = [
    { key: 'log_1', module: 'System', action: 'DEMO_WORKSPACE_SEEDED', summary: `Initialized isolated demo workspace for ${DEMO_SCHOOL_NAME} with 15 classes (Nursery–Class 12), ${students.length} students, and ${staffDefs.length} staff.`, targetId: schoolId },
    { key: 'log_2', module: 'Staff & Leave', action: 'LEAVE_APPROVED', summary: 'Approved 4-day Medical Leave for Vikramjit Singh and scheduled substitute coverage.', targetId: cid('lv_5') },
    { key: 'log_3', module: 'Staff & Leave', action: 'LEAVE_REJECTED', summary: 'Declined casual leave request for Deepak Joshi during Class 10 lab assessments.', targetId: cid('lv_9') },
    { key: 'log_4', module: 'Academics', action: 'EXAM_PUBLISHED', summary: 'Published Unit Test 1 and Mid-Term Examination subject-wise scores for Nursery–Class 12.', targetId: cid('exam_2') },
    { key: 'log_5', module: 'Complaints', action: 'TICKET_ESCALATED', summary: 'Escalated Bus Route 4 morning delay ticket (SJ-CMP-101) for Principal review.', targetId: cid('cmp_1') },
    { key: 'log_6', module: 'Fees & Accounts', action: 'STRUCTURES_SYNCED', summary: 'Configured 2026-27 quarterly fee structures for Nursery through Class 12.', targetId: cid('fs_c12') },
  ];
  for (const lg of auditDefs) {
    pushDoc(
      'auditLogs',
      cid(lg.key),
      {
        actorUid: uid,
        actorName,
        actorRole,
        module: lg.module,
        action: lg.action,
        summary: lg.summary,
        targetId: lg.targetId,
      },
      false
    );
  }

  // Commit all writes in batches <= 350 ops with live progress updates
  const batchSize = 350;
  const totalBatches = Math.ceil(pendingWrites.length / batchSize);
  try {
    for (let b = 0; b < totalBatches; b++) {
      const slice = pendingWrites.slice(b * batchSize, (b + 1) * batchSize);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.set(doc(db, item.col, item.id), item.data);
      }
      await batch.commit();
      const done = Math.min(pendingWrites.length, (b + 1) * batchSize);
      const pct = 28 + Math.round(((b + 1) / totalBatches) * 70);
      onProgress?.(`Saving records (${done} / ${pendingWrites.length})...`, pct);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed_batch');
  }

  onProgress?.('Demo Campus ready!', 100);

  return {
    schoolId,
    schoolName: DEMO_SCHOOL_NAME,
    classesCount: classDefs.length,
    sectionsCount,
    staffCount: staffDefs.length,
    studentsCount: students.length,
    totalRecords: pendingWrites.length,
  };
}
