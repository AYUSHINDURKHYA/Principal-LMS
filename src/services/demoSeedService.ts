import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import { addDaysISO, todayISO } from '../utils/formatters';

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

export function getDemoSchoolId(uid: string): string {
  return `demo_${uid}`;
}

export async function clearDemoSchoolData(uid: string): Promise<void> {
  const demoSchoolId = getDemoSchoolId(uid);
  try {
    for (const colName of DEMO_COLLECTIONS) {
      const snap = await getDocs(query(collection(db, colName), where('schoolId', '==', demoSchoolId)));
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

export async function seedDemoSchoolWorkspace(params: {
  uid: string;
  actorName: string;
  actorRole: 'school_admin' | 'principal';
}): Promise<string> {
  const { uid, actorName, actorRole } = params;
  if (!auth.currentUser) throw new Error('Must be signed in to initialize Demo School');

  const schoolId = getDemoSchoolId(uid);
  const today = todayISO();
  const session = '2026-27';

  // Wipe any prior demo records first so re-seeding stays clean
  await clearDemoSchoolData(uid);

  // 1. Create or reset Demo School document FIRST (required by Firestore rules exists() checks on children)
  try {
    const schoolRef = doc(db, 'schools', schoolId);
    const existingSnap = await getDoc(schoolRef);
    const baseProfile = {
      name: 'Vidya Bhavan Public School (Demo Campus)',
      code: 'VBPS-DEMO',
      board: 'CBSE',
      academicSession: session,
      address: 'Sector 14, Institutional Area, Gurugram, Haryana',
      phone: '+91 124 401 8820',
      email: 'principal.demo@vidyabhavan.edu.in',
      principalName: actorName || 'Dr. Meera Deshmukh',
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

  // 2. Classes (Classes 6 to 10)
  const classDefs = [
    { key: 'c6', name: 'Class 6', order: 6, tuition: 38000, transport: 12000, activity: 4000, lab: 2000 },
    { key: 'c7', name: 'Class 7', order: 7, tuition: 40000, transport: 12000, activity: 4000, lab: 2500 },
    { key: 'c8', name: 'Class 8', order: 8, tuition: 42000, transport: 12000, activity: 4500, lab: 3000 },
    { key: 'c9', name: 'Class 9', order: 9, tuition: 48000, transport: 12000, activity: 5000, lab: 4500 },
    { key: 'c10', name: 'Class 10', order: 10, tuition: 52000, transport: 12000, activity: 5000, lab: 5500 },
  ];
  const cid = (k: string) => `${schoolId}_${k}`;

  for (const c of classDefs) {
    pushDoc('classes', cid(c.key), { name: c.name, order: c.order, academicSession: session });
  }

  // 3. Subjects
  const subjectDefs = [
    { key: 'sub_math', name: 'Mathematics', code: 'MTH101', department: 'Mathematics', maxMarks: 100 },
    { key: 'sub_sci', name: 'Science', code: 'SCI102', department: 'Science', maxMarks: 100 },
    { key: 'sub_eng', name: 'English', code: 'ENG103', department: 'Languages', maxMarks: 100 },
    { key: 'sub_sst', name: 'Social Studies', code: 'SST104', department: 'Humanities', maxMarks: 100 },
    { key: 'sub_hin', name: 'Hindi', code: 'HIN105', department: 'Languages', maxMarks: 100 },
    { key: 'sub_cs', name: 'Computer Science', code: 'CSC106', department: 'Technology', maxMarks: 100 },
  ];
  for (const sub of subjectDefs) {
    pushDoc('subjects', cid(sub.key), {
      name: sub.name,
      code: sub.code,
      department: sub.department,
      maxMarks: sub.maxMarks,
    });
  }

  // 4. Staff (9 Teaching + 3 Non-Teaching = 12 Staff)
  const staffDefs = [
    { key: 'stf_1', code: 'EMP-101', name: 'Anita Sharma', category: 'teaching', designation: 'Senior PGT Mathematics', department: 'Mathematics', email: 'anita.sharma@vbps.edu.in', phone: '+91 98110 44101', classes: ['Class 9', 'Class 10'], subjects: ['Mathematics'], status: 'active' },
    { key: 'stf_2', code: 'EMP-102', name: 'Rajesh Kulkarni', category: 'teaching', designation: 'PGT Physics & Science', department: 'Science', email: 'rajesh.k@vbps.edu.in', phone: '+91 98110 44102', classes: ['Class 8', 'Class 9', 'Class 10'], subjects: ['Science'], status: 'active' },
    { key: 'stf_3', code: 'EMP-103', name: 'Priya Nair', category: 'teaching', designation: 'TGT English', department: 'Languages', email: 'priya.nair@vbps.edu.in', phone: '+91 98110 44103', classes: ['Class 6', 'Class 7', 'Class 8'], subjects: ['English'], status: 'active' },
    { key: 'stf_4', code: 'EMP-104', name: 'Vikramjit Singh', category: 'teaching', designation: 'TGT Social Studies', department: 'Humanities', email: 'vikram.s@vbps.edu.in', phone: '+91 98110 44104', classes: ['Class 7', 'Class 8', 'Class 9'], subjects: ['Social Studies'], status: 'on_leave' },
    { key: 'stf_5', code: 'EMP-105', name: 'Sunita Verma', category: 'teaching', designation: 'TGT Hindi', department: 'Languages', email: 'sunita.v@vbps.edu.in', phone: '+91 98110 44105', classes: ['Class 6', 'Class 7', 'Class 10'], subjects: ['Hindi'], status: 'active' },
    { key: 'stf_6', code: 'EMP-106', name: 'Deepak Joshi', category: 'teaching', designation: 'Computer Science Lead', department: 'Technology', email: 'deepak.j@vbps.edu.in', phone: '+91 98110 44106', classes: ['Class 6', 'Class 8', 'Class 9', 'Class 10'], subjects: ['Computer Science'], status: 'active' },
    { key: 'stf_7', code: 'EMP-107', name: 'Kavita Rao', category: 'teaching', designation: 'TGT Mathematics', department: 'Mathematics', email: 'kavita.r@vbps.edu.in', phone: '+91 98110 44107', classes: ['Class 6', 'Class 7', 'Class 8'], subjects: ['Mathematics'], status: 'active' },
    { key: 'stf_8', code: 'EMP-108', name: 'Neha Chatterjee', category: 'teaching', designation: 'Student Counsellor & Science', department: 'Science', email: 'neha.c@vbps.edu.in', phone: '+91 98110 44108', classes: ['Class 6', 'Class 7'], subjects: ['Science'], status: 'active' },
    { key: 'stf_9', code: 'EMP-109', name: 'Manoj Tiwari', category: 'teaching', designation: 'TGT English & Humanities', department: 'Humanities', email: 'manoj.t@vbps.edu.in', phone: '+91 98110 44109', classes: ['Class 9', 'Class 10'], subjects: ['English', 'Social Studies'], status: 'active' },
    { key: 'stf_10', code: 'EMP-201', name: 'Ramesh Agarwal', category: 'non_teaching', designation: 'Senior Accounts Officer', department: 'Accounts', email: 'accounts@vbps.edu.in', phone: '+91 98110 44201', classes: [], subjects: [], status: 'active' },
    { key: 'stf_11', code: 'EMP-202', name: 'Suresh Yadav', category: 'non_teaching', designation: 'Transport Coordinator', department: 'Transport', email: 'transport@vbps.edu.in', phone: '+91 98110 44202', classes: [], subjects: [], status: 'active' },
    { key: 'stf_12', code: 'EMP-203', name: 'Seema Malhotra', category: 'non_teaching', designation: 'Front Office Administrator', department: 'Administration', email: 'office@vbps.edu.in', phone: '+91 98110 44203', classes: [], subjects: [], status: 'active' },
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
      joinDate: '2022-04-01',
      status: s.status,
    });
  }

  // 5. Sections (A & B for each class)
  const sectionDefs = [
    { key: 'sec_6a', classKey: 'c6', name: 'A', teacher: 'stf_7', room: '101' },
    { key: 'sec_6b', classKey: 'c6', name: 'B', teacher: 'stf_8', room: '102' },
    { key: 'sec_7a', classKey: 'c7', name: 'A', teacher: 'stf_3', room: '105' },
    { key: 'sec_7b', classKey: 'c7', name: 'B', teacher: 'stf_5', room: '106' },
    { key: 'sec_8a', classKey: 'c8', name: 'A', teacher: 'stf_2', room: '201' },
    { key: 'sec_8b', classKey: 'c8', name: 'B', teacher: 'stf_6', room: '202' },
    { key: 'sec_9a', classKey: 'c9', name: 'A', teacher: 'stf_1', room: '205' },
    { key: 'sec_9b', classKey: 'c9', name: 'B', teacher: 'stf_4', room: '206' },
    { key: 'sec_10a', classKey: 'c10', name: 'A', teacher: 'stf_9', room: '301' },
    { key: 'sec_10b', classKey: 'c10', name: 'B', teacher: 'stf_1', room: '302' },
  ];
  for (const sec of sectionDefs) {
    pushDoc('sections', cid(sec.key), {
      classId: cid(sec.classKey),
      name: sec.name,
      classTeacherId: cid(sec.teacher),
      roomNumber: sec.room,
    });
  }

  // 6. Students (24 realistic students across Classes 6-10)
  const studentDefs = [
    { key: 'stu_1', adm: 'ADM-2026-001', roll: '01', name: 'Aarav Mehta', classKey: 'c10', secKey: 'sec_10a', gender: 'Male', guardian: 'Sanjay Mehta', phone: '+91 98201 11001', feeCat: 'Regular', profile: 'strong' },
    { key: 'stu_2', adm: 'ADM-2026-002', roll: '02', name: 'Diya Kapoor', classKey: 'c10', secKey: 'sec_10a', gender: 'Female', guardian: 'Ritu Kapoor', phone: '+91 98201 11002', feeCat: 'Regular', profile: 'at_risk_both' },
    { key: 'stu_3', adm: 'ADM-2026-003', roll: '03', name: 'Rohan Deshpande', classKey: 'c10', secKey: 'sec_10a', gender: 'Male', guardian: 'Milind Deshpande', phone: '+91 98201 11003', feeCat: 'Scholarship', profile: 'strong' },
    { key: 'stu_4', adm: 'ADM-2026-004', roll: '04', name: 'Ananya Iyer', classKey: 'c10', secKey: 'sec_10b', gender: 'Female', guardian: 'Krishnan Iyer', phone: '+91 98201 11004', feeCat: 'Regular', profile: 'average' },
    { key: 'stu_5', adm: 'ADM-2026-005', roll: '05', name: 'Kabir Malhotra', classKey: 'c10', secKey: 'sec_10b', gender: 'Male', guardian: 'Vivek Malhotra', phone: '+91 98201 11005', feeCat: 'Regular', profile: 'drop_marks' },
    { key: 'stu_6', adm: 'ADM-2026-006', roll: '01', name: 'Ishaan Gupta', classKey: 'c9', secKey: 'sec_9a', gender: 'Male', guardian: 'Pradeep Gupta', phone: '+91 98201 11006', feeCat: 'Regular', profile: 'strong' },
    { key: 'stu_7', adm: 'ADM-2026-007', roll: '02', name: 'Meera Krishnan', classKey: 'c9', secKey: 'sec_9a', gender: 'Female', guardian: 'Lakshmi Krishnan', phone: '+91 98201 11007', feeCat: 'Concession', profile: 'strong' },
    { key: 'stu_8', adm: 'ADM-2026-008', roll: '03', name: 'Arjun Choudhary', classKey: 'c9', secKey: 'sec_9a', gender: 'Male', guardian: 'Harish Choudhary', phone: '+91 98201 11008', feeCat: 'Regular', profile: 'at_risk_att' },
    { key: 'stu_9', adm: 'ADM-2026-009', roll: '04', name: 'Saanvi Joshi', classKey: 'c9', secKey: 'sec_9b', gender: 'Female', guardian: 'Nitin Joshi', phone: '+91 98201 11009', feeCat: 'Regular', profile: 'average' },
    { key: 'stu_10', adm: 'ADM-2026-010', roll: '05', name: 'Devansh Saxena', classKey: 'c9', secKey: 'sec_9b', gender: 'Male', guardian: 'Alok Saxena', phone: '+91 98201 11010', feeCat: 'Regular', profile: 'at_risk_both' },
    { key: 'stu_11', adm: 'ADM-2026-011', roll: '01', name: 'Navya Bansal', classKey: 'c8', secKey: 'sec_8a', gender: 'Female', guardian: 'Rajiv Bansal', phone: '+91 98201 11011', feeCat: 'Regular', profile: 'strong' },
    { key: 'stu_12', adm: 'ADM-2026-012', roll: '02', name: 'Vihaan Reddy', classKey: 'c8', secKey: 'sec_8a', gender: 'Male', guardian: 'Srinivas Reddy', phone: '+91 98201 11012', feeCat: 'Regular', profile: 'average' },
    { key: 'stu_13', adm: 'ADM-2026-013', roll: '03', name: 'Tanvi Kulkarni', classKey: 'c8', secKey: 'sec_8b', gender: 'Female', guardian: 'Ashok Kulkarni', phone: '+91 98201 11013', feeCat: 'Scholarship', profile: 'strong' },
    { key: 'stu_14', adm: 'ADM-2026-014', roll: '04', name: 'Reyansh Patel', classKey: 'c8', secKey: 'sec_8b', gender: 'Male', guardian: 'Mahesh Patel', phone: '+91 98201 11014', feeCat: 'Regular', profile: 'drop_marks' },
    { key: 'stu_15', adm: 'ADM-2026-015', roll: '01', name: 'Aadhya Nair', classKey: 'c7', secKey: 'sec_7a', gender: 'Female', guardian: 'Suresh Nair', phone: '+91 98201 11015', feeCat: 'Regular', profile: 'strong' },
    { key: 'stu_16', adm: 'ADM-2026-016', roll: '02', name: 'Pranav Mishra', classKey: 'c7', secKey: 'sec_7a', gender: 'Male', guardian: 'Dinesh Mishra', phone: '+91 98201 11016', feeCat: 'Concession', profile: 'average' },
    { key: 'stu_17', adm: 'ADM-2026-017', roll: '03', name: 'Kiara Bhatia', classKey: 'c7', secKey: 'sec_7b', gender: 'Female', guardian: 'Gaurav Bhatia', phone: '+91 98201 11017', feeCat: 'Regular', profile: 'at_risk_att' },
    { key: 'stu_18', adm: 'ADM-2026-018', roll: '04', name: 'Shaurya Tiwari', classKey: 'c7', secKey: 'sec_7b', gender: 'Male', guardian: 'Rakesh Tiwari', phone: '+91 98201 11018', feeCat: 'Regular', profile: 'strong' },
    { key: 'stu_19', adm: 'ADM-2026-019', roll: '01', name: 'Myra Sengupta', classKey: 'c6', secKey: 'sec_6a', gender: 'Female', guardian: 'Subhash Sengupta', phone: '+91 98201 11019', feeCat: 'Regular', profile: 'strong' },
    { key: 'stu_20', adm: 'ADM-2026-020', roll: '02', name: 'Aditya Sinha', classKey: 'c6', secKey: 'sec_6a', gender: 'Male', guardian: 'Pankaj Sinha', phone: '+91 98201 11020', feeCat: 'Regular', profile: 'average' },
    { key: 'stu_21', adm: 'ADM-2026-021', roll: '03', name: 'Zoya Khan', classKey: 'c6', secKey: 'sec_6b', gender: 'Female', guardian: 'Imran Khan', phone: '+91 98201 11021', feeCat: 'Scholarship', profile: 'strong' },
    { key: 'stu_22', adm: 'ADM-2026-022', roll: '04', name: 'Yashvardhan Singh', classKey: 'c6', secKey: 'sec_6b', gender: 'Male', guardian: 'Bhupendra Singh', phone: '+91 98201 11022', feeCat: 'Regular', profile: 'average' },
  ];

  for (const stu of studentDefs) {
    pushDoc('students', cid(stu.key), {
      admissionNo: stu.adm,
      rollNo: stu.roll,
      name: stu.name,
      classId: cid(stu.classKey),
      sectionId: cid(stu.secKey),
      gender: stu.gender,
      guardianName: stu.guardian,
      guardianPhone: stu.phone,
      guardianEmail: `${stu.key}.parent@example.in`,
      feeCategory: stu.feeCat,
      status: 'active',
    });
  }

  // 7. Attendance for past 6 days (including today) for students and staff
  const dates = [-5, -4, -3, -2, -1, 0].map((offset) => addDaysISO(today, offset));
  for (const stu of studentDefs) {
    dates.forEach((d, dayIdx) => {
      let status: 'present' | 'absent' | 'late' = 'present';
      let arrivalTime = '08:00';
      let remarks = '';
      if (stu.profile === 'at_risk_both' && dayIdx >= 2) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Uninformed absence';
      } else if (stu.profile === 'at_risk_att' && (dayIdx >= 3 || dayIdx === 0)) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Repeated absence';
      } else if (stu.profile === 'average' && dayIdx === 1 && stu.roll === '04') {
        status = 'late';
        arrivalTime = '08:25';
        remarks = 'School bus delay';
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
      let arrivalTime = '07:50';
      let remarks = '';
      if (stf.key === 'stf_4' && dayIdx >= 4) {
        status = 'absent';
        arrivalTime = '';
        remarks = 'Approved medical leave';
      } else if (stf.key === 'stf_6' && dayIdx === 5) {
        status = 'late';
        arrivalTime = '08:22';
        remarks = 'Traffic congestion on NH-48';
      } else if (stf.key === 'stf_11' && dayIdx === 5) {
        status = 'late';
        arrivalTime = '08:15';
        remarks = 'Route 4 bus inspection';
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

  // 8. Leave Requests
  pushDoc('leaveRequests', cid('lv_1'), {
    staffId: cid('stf_2'),
    staffName: 'Rajesh Kulkarni',
    department: 'Science',
    leaveType: 'Casual',
    startDate: addDaysISO(today, 1),
    endDate: addDaysISO(today, 2),
    daysCount: 2,
    reason: 'Family wedding ceremony out of station; lab worksheets handed over to Class 9 & 10 monitors.',
    supportingInfo: 'Suggested substitute: Neha Chatterjee for Class 8 Science.',
    status: 'pending',
    createdBy: uid,
  });
  pushDoc('leaveRequests', cid('lv_2'), {
    staffId: cid('stf_5'),
    staffName: 'Sunita Verma',
    department: 'Languages',
    leaveType: 'Medical',
    startDate: addDaysISO(today, 2),
    endDate: addDaysISO(today, 3),
    daysCount: 2,
    reason: 'Scheduled dental procedure and one day recovery.',
    supportingInfo: 'Clinic appointment letter available in staff office.',
    status: 'pending',
    createdBy: uid,
  });
  pushDoc('leaveRequests', cid('lv_3'), {
    staffId: cid('stf_4'),
    staffName: 'Vikramjit Singh',
    department: 'Humanities',
    leaveType: 'Medical',
    startDate: addDaysISO(today, -1),
    endDate: addDaysISO(today, 1),
    daysCount: 3,
    reason: 'Viral fever; doctor advised three days bed rest.',
    supportingInfo: 'Medical certificate submitted.',
    status: 'approved',
    reviewedBy: uid,
    reviewNotes: 'Approved. Substitute periods assigned to Manoj Tiwari.',
    createdBy: uid,
  });
  pushDoc('leaveRequests', cid('lv_4'), {
    staffId: cid('stf_6'),
    staffName: 'Deepak Joshi',
    department: 'Technology',
    leaveType: 'Casual',
    startDate: addDaysISO(today, -6),
    endDate: addDaysISO(today, -5),
    daysCount: 2,
    reason: 'Personal travel during mid-term computer practical schedule.',
    status: 'rejected',
    reviewedBy: uid,
    reviewNotes: 'Declined due to Class 10 lab assessment dates. Rescheduled post-exams.',
    createdBy: uid,
  });

  // 9. Substitute Assignments
  pushDoc('substituteAssignments', cid('subasg_1'), {
    date: today,
    absentStaffId: cid('stf_4'),
    absentStaffName: 'Vikramjit Singh',
    substituteStaffId: cid('stf_9'),
    substituteStaffName: 'Manoj Tiwari',
    classId: cid('c9'),
    sectionId: cid('sec_9b'),
    period: 'Period 2 (09:10 - 09:55)',
    subjectName: 'Social Studies',
    status: 'assigned',
    notes: 'Continue Civics Chapter 3 revision sheet.',
    assignedBy: uid,
  });
  pushDoc('substituteAssignments', cid('subasg_2'), {
    date: today,
    absentStaffId: cid('stf_4'),
    absentStaffName: 'Vikramjit Singh',
    substituteStaffId: cid('stf_3'),
    substituteStaffName: 'Priya Nair',
    classId: cid('c8'),
    sectionId: cid('sec_8a'),
    period: 'Period 5 (11:45 - 12:30)',
    subjectName: 'Social Studies',
    status: 'assigned',
    notes: 'Supervised map work exercise.',
    assignedBy: uid,
  });

  // 10. Academic Tasks (Lesson Plans, Marks Entry, Report Cards)
  pushDoc('academicTasks', cid('tsk_1'), {
    staffId: cid('stf_1'),
    staffName: 'Anita Sharma',
    department: 'Mathematics',
    taskType: 'Lesson Plan',
    title: 'Class 10 Trigonometry Weekly Lesson Plan',
    classId: cid('c10'),
    subjectName: 'Mathematics',
    dueDate: addDaysISO(today, -1),
    status: 'verified',
    remarks: 'Reviewed and approved by Academic Coordinator.',
    createdBy: uid,
  });
  pushDoc('academicTasks', cid('tsk_2'), {
    staffId: cid('stf_4'),
    staffName: 'Vikramjit Singh',
    department: 'Humanities',
    taskType: 'Marks Entry',
    title: 'Mid-Term Social Studies Marks Entry (Class 9-B)',
    classId: cid('c9'),
    subjectName: 'Social Studies',
    dueDate: addDaysISO(today, -2),
    status: 'overdue',
    remarks: 'Pending due to teacher medical leave; reassigning verification.',
    createdBy: uid,
  });
  pushDoc('academicTasks', cid('tsk_3'), {
    staffId: cid('stf_6'),
    staffName: 'Deepak Joshi',
    department: 'Technology',
    taskType: 'Report Card',
    title: 'Class 8-B Mid-Term Report Card Remarks',
    classId: cid('c8'),
    subjectName: 'Computer Science',
    dueDate: addDaysISO(today, -1),
    status: 'overdue',
    remarks: 'Reminder sent to complete descriptive remarks.',
    createdBy: uid,
  });
  pushDoc('academicTasks', cid('tsk_4'), {
    staffId: cid('stf_2'),
    staffName: 'Rajesh Kulkarni',
    department: 'Science',
    taskType: 'Lesson Plan',
    title: 'Class 9 Chemistry Practical Schedule',
    classId: cid('c9'),
    subjectName: 'Science',
    dueDate: addDaysISO(today, 3),
    status: 'submitted',
    remarks: 'Submitted for Principal sign-off.',
    createdBy: uid,
  });

  // 11. Examinations & Subject-Wise Academic Results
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

  const coreSubjects = [
    { id: cid('sub_math'), name: 'Mathematics' },
    { id: cid('sub_sci'), name: 'Science' },
    { id: cid('sub_eng'), name: 'English' },
  ];

  studentDefs.forEach((stu, idx) => {
    coreSubjects.forEach((sub, sIdx) => {
      let ut1 = 78 + ((idx + sIdx * 3) % 16);
      let mid = ut1 + ((idx % 3) - 1) * 3;
      if (stu.profile === 'at_risk_both') {
        ut1 = 48 + sIdx * 2;
        mid = 32 + sIdx * 2; // Below 40% AND >10% drop!
      } else if (stu.profile === 'drop_marks') {
        ut1 = 72 + sIdx * 3;
        mid = 54 + sIdx * 2; // 18% drop!
      } else if (stu.profile === 'average') {
        ut1 = 62 + ((idx + sIdx) % 10);
        mid = 64 + ((idx + sIdx) % 10);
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
        marksObtained: Math.min(100, Math.max(0, ut1)),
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
        marksObtained: Math.min(100, Math.max(0, mid)),
        maxMarks: 100,
        recordedBy: uid,
      });
    });
  });

  // 12. Student Follow-Ups (Human-reviewed interventions)
  pushDoc('studentFollowUps', cid('fu_1'), {
    studentId: cid('stu_2'),
    studentName: 'Diya Kapoor',
    classId: cid('c10'),
    sectionId: cid('sec_10a'),
    triggerRule: 'Attendance 33% (<75%) + Mid-Term avg 34% (<40%) + 4 consecutive absences',
    assignedStaffId: cid('stf_8'),
    assignedStaffName: 'Neha Chatterjee',
    notes: 'Spoke with mother Ritu Kapoor; student had health recovery gap. Arranged 3 remedial Math & Science sessions this week.',
    supportProvided: true,
    status: 'in_progress',
    dueDate: addDaysISO(today, 4),
    createdBy: uid,
  });
  pushDoc('studentFollowUps', cid('fu_2'), {
    studentId: cid('stu_5'),
    studentName: 'Kabir Malhotra',
    classId: cid('c10'),
    sectionId: cid('sec_10b'),
    triggerRule: 'Marks dropped 19% between Unit Test 1 and Mid-Term Examination',
    assignedStaffId: cid('stf_1'),
    assignedStaffName: 'Anita Sharma',
    notes: 'Scheduled one-on-one exam paper review with student and parent meeting on Friday.',
    supportProvided: false,
    status: 'open',
    dueDate: addDaysISO(today, 3),
    createdBy: uid,
  });

  // 13. Parent Complaints & Queries (All 5 statuses represented)
  pushDoc('complaints', cid('cmp_1'), {
    ticketNumber: 'CMP-2026-101',
    parentName: 'Harish Choudhary',
    parentPhone: '+91 98201 11008',
    studentId: cid('stu_8'),
    studentName: 'Arjun Choudhary',
    classId: cid('c9'),
    category: 'Transport',
    subject: 'Route 4 school bus arriving 20 minutes late at pickup point',
    description: 'For the past four mornings, Bus Route 4 has reached Sector 21 gate past 7:45 AM causing students to miss morning assembly.',
    dateReceived: addDaysISO(today, -3),
    responseDeadline: addDaysISO(today, -1),
    assignedDepartment: 'Transport',
    assignedStaffId: cid('stf_11'),
    assignedStaffName: 'Suresh Yadav',
    priority: 'Critical',
    status: 'Escalated',
    escalationReason: 'Response deadline passed without parent confirmation of revised timetable.',
    history: [
      { date: addDaysISO(today, -3), actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Complaint registered via parent phone call.' },
      { date: addDaysISO(today, -2), actorName: 'Suresh Yadav', actorRole: 'Transport', status: 'In Progress', note: 'Driver route timing audited; traffic diversion noted near metro pillar 14.' },
      { date: today, actorName: actorName, actorRole: 'Principal', status: 'Escalated', note: 'Escalated by Principal — revised 7:15 AM departure must be communicated to parents today.' },
    ],
    createdBy: uid,
  });

  pushDoc('complaints', cid('cmp_2'), {
    ticketNumber: 'CMP-2026-102',
    parentName: 'Ritu Kapoor',
    parentPhone: '+91 98201 11002',
    studentId: cid('stu_2'),
    studentName: 'Diya Kapoor',
    classId: cid('c10'),
    category: 'Academic',
    subject: 'Request for extra Mathematics revision sheets before pre-boards',
    description: 'Diya missed four days due to illness and needs chapter summaries and practice sets for Quadratic Equations.',
    dateReceived: addDaysISO(today, -2),
    responseDeadline: addDaysISO(today, 1),
    assignedDepartment: 'Class Teacher',
    assignedStaffId: cid('stf_1'),
    assignedStaffName: 'Anita Sharma',
    priority: 'High',
    status: 'In Progress',
    history: [
      { date: addDaysISO(today, -2), actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Logged from parent portal desk.' },
      { date: addDaysISO(today, -1), actorName: 'Anita Sharma', actorRole: 'Class Teacher', status: 'In Progress', note: 'Prepared chapter workbook; scheduling 2 remedial slots.' },
    ],
    createdBy: uid,
  });

  pushDoc('complaints', cid('cmp_3'), {
    ticketNumber: 'CMP-2026-103',
    parentName: 'Alok Saxena',
    parentPhone: '+91 98201 11010',
    studentId: cid('stu_10'),
    studentName: 'Devansh Saxena',
    classId: cid('c9'),
    category: 'Fees',
    subject: 'Clarification on Q2 instalment concession adjustment',
    description: 'Requested split instalment schedule and confirmation of sibling waiver on Q2 fee invoice.',
    dateReceived: addDaysISO(today, -4),
    responseDeadline: addDaysISO(today, 1),
    assignedDepartment: 'Accounts',
    assignedStaffId: cid('stf_10'),
    assignedStaffName: 'Ramesh Agarwal',
    priority: 'Medium',
    status: 'Waiting for Parent',
    history: [
      { date: addDaysISO(today, -4), actorName: 'Ramesh Agarwal', actorRole: 'Accounts', status: 'New', note: 'Received fee clarification query.' },
      { date: addDaysISO(today, -1), actorName: 'Ramesh Agarwal', actorRole: 'Accounts', status: 'Waiting for Parent', note: 'Sent revised ledger breakdown; awaiting signed concession form from parent.' },
    ],
    createdBy: uid,
  });

  pushDoc('complaints', cid('cmp_4'), {
    ticketNumber: 'CMP-2026-104',
    parentName: 'Gaurav Bhatia',
    parentPhone: '+91 98201 11017',
    studentId: cid('stu_17'),
    studentName: 'Kiara Bhatia',
    classId: cid('c7'),
    category: 'Facilities',
    subject: 'Classroom 106 water cooler filter maintenance request',
    description: 'Parent reported warm water output from drinking water station near Class 7 corridor.',
    dateReceived: today,
    responseDeadline: addDaysISO(today, 2),
    assignedDepartment: 'Administration',
    assignedStaffId: cid('stf_12'),
    assignedStaffName: 'Seema Malhotra',
    priority: 'Medium',
    status: 'New',
    history: [
      { date: today, actorName: 'Seema Malhotra', actorRole: 'Administration', status: 'New', note: 'Ticket opened and assigned to campus maintenance vendor.' },
    ],
    createdBy: uid,
  });

  pushDoc('complaints', cid('cmp_5'), {
    ticketNumber: 'CMP-2026-105',
    parentName: 'Sanjay Mehta',
    parentPhone: '+91 98201 11001',
    studentId: cid('stu_1'),
    studentName: 'Aarav Mehta',
    classId: cid('c10'),
    category: 'Academic',
    subject: 'Science lab safety goggles replacement for Section A',
    description: 'Requested fresh lab kit goggles ahead of Chemistry titration practicals.',
    dateReceived: addDaysISO(today, -7),
    responseDeadline: addDaysISO(today, -3),
    assignedDepartment: 'Administration',
    assignedStaffId: cid('stf_2'),
    assignedStaffName: 'Rajesh Kulkarni',
    priority: 'Low',
    status: 'Resolved',
    history: [
      { date: addDaysISO(today, -7), actorName: 'Rajesh Kulkarni', actorRole: 'Science', status: 'New', note: 'Query recorded.' },
      { date: addDaysISO(today, -4), actorName: 'Rajesh Kulkarni', actorRole: 'Science', status: 'Resolved', note: '30 new safety goggles procured and verified with parent.' },
    ],
    createdBy: uid,
  });

  // 14. Fee Structures (INR)
  for (const c of classDefs) {
    const total = c.tuition + c.transport + c.activity + c.lab;
    pushDoc('feeStructures', cid(`fs_${c.key}`), {
      classId: cid(c.key),
      className: c.name,
      academicSession: session,
      tuitionFee: c.tuition,
      transportFee: c.transport,
      activityFee: c.activity,
      labFee: c.lab,
      totalAnnualFee: total,
      instalmentsCount: 4,
      dueDate: addDaysISO(today, 15),
    });
  }

  // 15. Student Fee Payments (realistic mix of Paid, Partial, Pending, Overdue + Concessions + INR Receipts)
  const classTotalMap = new Map(classDefs.map((c) => [c.key, c.tuition + c.transport + c.activity + c.lab]));
  studentDefs.forEach((stu, idx) => {
    const expected = classTotalMap.get(stu.classKey) || 56000;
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

    if (idx % 5 === 1) {
      // Overdue
      paidAmount = Math.round(netPayable * 0.25);
      status = 'overdue';
      dueDate = addDaysISO(today, -12);
      followUpStatus = idx % 2 === 1 ? 'reminder_sent' : 'promised_date';
      followUpNotes = 'Accounts desk called guardian; balance instalment follow-up scheduled.';
      transactions.push({
        receiptNumber: `RCP-26-${1001 + idx}`,
        date: addDaysISO(today, -60),
        amount: paidAmount,
        mode: 'UPI Reference',
        referenceNo: `UPI${884100 + idx}`,
        instalmentLabel: 'Instalment 1 (Q1)',
        recordedByName: 'Ramesh Agarwal',
      });
    } else if (idx % 5 === 2) {
      // Partial
      paidAmount = Math.round(netPayable * 0.5);
      status = 'partial';
      dueDate = addDaysISO(today, 10);
      followUpStatus = 'none';
      transactions.push({
        receiptNumber: `RCP-26-${1001 + idx}`,
        date: addDaysISO(today, -45),
        amount: paidAmount,
        mode: 'Bank Transfer',
        referenceNo: `NEFT${774200 + idx}`,
        instalmentLabel: 'Instalment 1 & 2',
        recordedByName: 'Ramesh Agarwal',
      });
    } else if (idx % 7 === 6) {
      // Pending
      paidAmount = 0;
      status = 'pending';
      dueDate = addDaysISO(today, 7);
      followUpStatus = 'reminder_sent';
      followUpNotes = 'Fee reminder notice dispatched via school diary.';
    } else {
      // Fully Paid
      transactions.push({
        receiptNumber: `RCP-26-${1001 + idx}`,
        date: addDaysISO(today, -50),
        amount: Math.round(netPayable * 0.5),
        mode: 'Bank Transfer',
        referenceNo: `IMPS${552000 + idx}`,
        instalmentLabel: 'Term 1 Instalment',
        recordedByName: 'Ramesh Agarwal',
      });
      transactions.push({
        receiptNumber: `RCP-26-${2001 + idx}`,
        date: addDaysISO(today, -14),
        amount: netPayable - Math.round(netPayable * 0.5),
        mode: idx % 2 === 0 ? 'UPI Reference' : 'Cheque',
        referenceNo: idx % 2 === 0 ? `UPI${991200 + idx}` : `CHQ-${30410 + idx}`,
        instalmentLabel: 'Term 2 Full Settlement',
        recordedByName: 'Ramesh Agarwal',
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

  // 16. Notifications
  pushDoc('notifications', cid('ntf_1'), {
    title: 'Escalated Transport Complaint (CMP-2026-101)',
    message: 'Route 4 bus delay ticket exceeded its SLA deadline and requires Principal review.',
    category: 'complaint',
    severity: 'critical',
    targetRoles: ['school_admin', 'principal'],
    linkPath: '/complaints',
    isRead: false,
    createdBy: uid,
  });
  pushDoc('notifications', cid('ntf_2'), {
    title: '2 Staff Leave Requests Awaiting Decision',
    message: 'Rajesh Kulkarni (Science) and Sunita Verma (Hindi) submitted leave applications.',
    category: 'leave',
    severity: 'warning',
    targetRoles: ['school_admin', 'principal'],
    linkPath: '/staff?tab=leave',
    isRead: false,
    createdBy: uid,
  });
  pushDoc('notifications', cid('ntf_3'), {
    title: 'Student Attention Flags Updated',
    message: 'Mid-Term marks and 6-day attendance flagged students needing human follow-up review.',
    category: 'academic',
    severity: 'warning',
    targetRoles: ['school_admin', 'principal', 'teacher'],
    linkPath: '/students?tab=attention',
    isRead: false,
    createdBy: uid,
  });

  // 17. Audit Logs (append-only, no updatedAt)
  pushDoc(
    'auditLogs',
    cid('log_1'),
    {
      actorUid: uid,
      actorName,
      actorRole,
      module: 'System',
      action: 'DEMO_WORKSPACE_SEEDED',
      summary: 'Initialized isolated Demo School workspace (Vidya Bhavan Public School) with sample school records.',
      targetId: schoolId,
    },
    false
  );
  pushDoc(
    'auditLogs',
    cid('log_2'),
    {
      actorUid: uid,
      actorName,
      actorRole,
      module: 'Staff & Leave',
      action: 'LEAVE_APPROVED',
      summary: 'Approved 3-day Medical Leave for Vikramjit Singh and assigned substitute coverage.',
      targetId: cid('lv_3'),
    },
    false
  );

  // Commit all writes in batches <= 350 ops
  try {
    for (let i = 0; i < pendingWrites.length; i += 350) {
      const batch = writeBatch(db);
      for (const item of pendingWrites.slice(i, i + 350)) {
        batch.set(doc(db, item.col, item.id), item.data);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demo_seed_batch');
  }

  return schoolId;
}
