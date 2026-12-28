import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit2,
  Eye,
  FileText,
  MessageSquare,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { ParentMessageModal } from '../components/ParentMessageModal';
import { CsvImportModal, type CsvValidatedRow } from '../components/CsvImportModal';
import { ModernChartTooltip, AnimatedTabs, ModuleSkeleton } from '../components/ui/VisualKit';
import {
  createAuditLog,
  createEntitiesBatch,
  createEntityDoc,
  createSchoolNotification,
  deleteEntityDoc,
  saveAttendanceBatch,
  updateEntityDoc,
} from '../services/firestoreService';
import type {
  AttendanceStatus,
  FollowUpStatus,
  Student,
  StudentAttentionFlag,
  StudentFollowUp,
} from '../types/models';
import { addDaysISO, downloadCSV, formatDisplayDate, todayISO } from '../utils/formatters';
import { findCellValue } from '../utils/csvParser';
import { buildStudentSupportTemplates, type ParentMessageDraft } from '../utils/messageTemplates';
import { downloadExecutiveReportPDF, downloadStudentReportCardPDF } from '../utils/pdfGenerator';

type StudentTab = 'directory' | 'attendance' | 'exams' | 'attention';

export const StudentsPage: React.FC = () => {
  const { appUser, activeSchool } = useAuth();
  const { data, loading, studentFlags, refreshData } = useSchoolData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [studentCsvOpen, setStudentCsvOpen] = useState(false);
  const [marksCsvOpen, setMarksCsvOpen] = useState(false);

  const initialTab = (searchParams.get('tab') as StudentTab) || 'directory';
  const [activeTab, setActiveTab] = useState<StudentTab>(initialTab);
  const focusedStudentId = searchParams.get('student') || '';

  useEffect(() => {
    const t = searchParams.get('tab') as StudentTab | null;
    if (t && ['directory', 'attendance', 'exams', 'attention'].includes(t)) {
      setActiveTab(t);
    }
    const d = searchParams.get('date');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      setAttDate(d);
    }
  }, [searchParams]);

  const switchTab = (tab: StudentTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const clearFocusedStudent = () => {
    setSearchParams({ tab: activeTab });
  };

  const schoolId = activeSchool?.id || '';
  const canManageStudents = appUser?.role === 'school_admin' || appUser?.role === 'principal';
  const canRecordAcademics =
    appUser?.role === 'school_admin' || appUser?.role === 'principal' || appUser?.role === 'teacher';

  const classMap = useMemo(() => new Map(data.classes.map((c) => [c.id, c.name])), [data.classes]);
  const sectionMap = useMemo(() => new Map(data.sections.map((s) => [s.id, s.name])), [data.sections]);

  // Shared filters
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [saving, setSaving] = useState(false);

  // Student CRUD modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [studentForm, setStudentForm] = useState({
    admissionNo: '',
    rollNo: '',
    name: '',
    classId: '',
    sectionId: '',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    guardianName: '',
    guardianPhone: '',
    guardianEmail: '',
    feeCategory: 'Regular' as 'Regular' | 'Scholarship' | 'Concession',
    status: 'active' as 'active' | 'transferred' | 'inactive',
  });

  // Individual Student Profile Modal & Parent Message Modal
  const [profileStudent, setProfileStudent] = useState<Student | null>(null);
  const [messageDraft, setMessageDraft] = useState<ParentMessageDraft | null>(null);

  // Auto-open Student Profile when deep-linked via ?tab=directory&student=<id> (e.g. Global Quick Search)
  useEffect(() => {
    if (focusedStudentId && activeTab === 'directory') {
      const matched = data.students.find((s) => s.id === focusedStudentId);
      if (matched) {
        setProfileStudent(matched);
      }
    }
  }, [focusedStudentId, activeTab, data.students]);

  const closeProfileModal = () => {
    setProfileStudent(null);
    if (searchParams.get('student') && activeTab === 'directory') {
      setSearchParams({ tab: 'directory' }, { replace: true });
    }
  };

  const handleDownloadReportCard = (stu: Student) => {
    const stuAttendance = data.attendance.filter(
      (a) => a.entityType === 'student' && a.entityId === stu.id
    );
    const stuResults = data.academicResults.filter((r) => r.studentId === stu.id);
    const stuFollowUps = data.studentFollowUps.filter((f) => f.studentId === stu.id);
    downloadStudentReportCardPDF({
      school: activeSchool,
      student: stu,
      className: classMap.get(stu.classId) || 'Class',
      sectionName: sectionMap.get(stu.sectionId) || '',
      attendance: stuAttendance,
      results: stuResults,
      followUps: stuFollowUps,
    });
    showToast(`Progress Report Card PDF downloaded for ${stu.name}.`);
  };

  const handleOpenParentMessage = (stu: Student, flag?: StudentAttentionFlag) => {
    const stuAttendance = data.attendance.filter(
      (a) => a.entityType === 'student' && a.entityId === stu.id
    );
    const pres = stuAttendance.filter((a) => a.status !== 'absent').length;
    const attPct = stuAttendance.length > 0 ? Math.round((pres / stuAttendance.length) * 100) : null;
    const stuResults = data.academicResults.filter((r) => r.studentId === stu.id && r.maxMarks > 0);
    const latestAvgPct =
      stuResults.length > 0
        ? Math.round(
            stuResults.reduce((sum, r) => sum + (r.marksObtained / r.maxMarks) * 100, 0) /
              stuResults.length
          )
        : null;
    const matchedFlag = flag || studentFlags.find((f) => f.student.id === stu.id);
    setMessageDraft(
      buildStudentSupportTemplates({
        school: activeSchool,
        student: stu,
        className: classMap.get(stu.classId) || 'Class',
        sectionName: sectionMap.get(stu.sectionId) || '',
        flag: matchedFlag,
        attendancePct: attPct,
        latestAvgPct,
      })
    );
  };

  // Daily Attendance state
  const [attDate, setAttDate] = useState(() => {
    const d = searchParams.get('date');
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayISO();
  });
  const [attDraft, setAttDraft] = useState<Record<string, { status: AttendanceStatus; remarks: string }>>({});

  // Exams & Marks state
  const [selectedExamId, setSelectedExamId] = useState('');
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [examForm, setExamForm] = useState({
    name: '',
    term: 'Term 1',
    startDate: todayISO(),
    maxMarks: 100,
    order: 1,
  });
  const [marksModalOpen, setMarksModalOpen] = useState(false);
  const [marksForm, setMarksForm] = useState({
    examId: '',
    studentId: '',
    subjectName: '',
    marksObtained: 0,
    maxMarks: 100,
    remarks: '',
  });

  // Follow-up Modal state
  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [editingFollowUp, setEditingFollowUp] = useState<StudentFollowUp | null>(null);
  const [followUpForm, setFollowUpForm] = useState({
    studentId: '',
    studentName: '',
    classId: '',
    sectionId: '',
    triggerRule: '',
    assignedStaffId: '',
    assignedStaffName: '',
    notes: '',
    supportProvided: false,
    status: 'open' as FollowUpStatus,
    dueDate: todayISO(),
  });

  useEffect(() => {
    if (!selectedExamId && data.examinations.length > 0) {
      setSelectedExamId(data.examinations[data.examinations.length - 1].id);
    }
  }, [data.examinations, selectedExamId]);

  const filteredSections = useMemo(
    () => (classFilter === 'all' ? data.sections : data.sections.filter((s) => s.classId === classFilter)),
    [data.sections, classFilter]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.students
      .filter((s) => {
        if (classFilter !== 'all' && s.classId !== classFilter) return false;
        if (sectionFilter !== 'all' && s.sectionId !== sectionFilter) return false;
        if (
          q &&
          !s.name.toLowerCase().includes(q) &&
          !s.admissionNo.toLowerCase().includes(q) &&
          !s.guardianName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.students, search, classFilter, sectionFilter]);

  const activeFilteredStudents = useMemo(
    () => filteredStudents.filter((s) => s.status === 'active'),
    [filteredStudents]
  );

  const filteredStudentFlags = useMemo(() => {
    const q = search.trim().toLowerCase();
    return studentFlags.filter((flag) => {
      if (focusedStudentId && flag.student.id !== focusedStudentId) return false;
      if (classFilter !== 'all' && flag.student.classId !== classFilter) return false;
      if (sectionFilter !== 'all' && flag.student.sectionId !== sectionFilter) return false;
      if (
        q &&
        !flag.student.name.toLowerCase().includes(q) &&
        !flag.student.admissionNo.toLowerCase().includes(q) &&
        !flag.student.guardianName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [studentFlags, focusedStudentId, classFilter, sectionFilter, search]);

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    for (const stu of activeFilteredStudents) {
      const existing = data.attendance.find(
        (a) => a.entityType === 'student' && a.entityId === stu.id && a.date === attDate
      );
      next[stu.id] = {
        status: existing?.status || 'present',
        remarks: existing?.remarks || '',
      };
    }
    setAttDraft(next);
  }, [activeFilteredStudents, data.attendance, attDate]);

  // Monthly Attendance Report aggregation (active students only — matches Dashboard)
  const monthlyReport = useMemo(() => {
    const monthPrefix = attDate.slice(0, 7); // YYYY-MM
    const minAtt = activeSchool?.minAttendancePct ?? 75;
    return activeFilteredStudents.map((stu) => {
      const recs = data.attendance
        .filter((a) => a.entityType === 'student' && a.entityId === stu.id && a.date.startsWith(monthPrefix))
        .sort((a, b) => a.date.localeCompare(b.date));
      const marked = recs.length;
      const present = recs.filter((r) => r.status !== 'absent').length;
      const absent = recs.filter((r) => r.status === 'absent').length;
      const pct = marked > 0 ? Math.round((present / marked) * 100) : null;
      let maxConsec = 0;
      let cur = 0;
      for (const r of recs) {
        if (r.status === 'absent') {
          cur++;
          if (cur > maxConsec) maxConsec = cur;
        } else {
          cur = 0;
        }
      }
      return {
        student: stu,
        marked,
        present,
        absent,
        pct,
        maxConsec,
        belowThreshold: pct !== null && pct < minAtt,
      };
    });
  }, [activeFilteredStudents, data.attendance, attDate, activeSchool?.minAttendancePct]);

  // Subject performance chart comparing exams (honors both Class and Section filters)
  const examComparisonChart = useMemo(() => {
    const subjects = Array.from(new Set(data.academicResults.map((r) => r.subjectName))).sort();
    const exams = [...data.examinations].sort((a, b) => a.order - b.order);
    return subjects.map((sub) => {
      const row: Record<string, string | number> = { subject: sub };
      for (const exam of exams) {
        const matching = data.academicResults.filter(
          (r) =>
            r.examId === exam.id &&
            r.subjectName === sub &&
            (classFilter === 'all' || r.classId === classFilter) &&
            (sectionFilter === 'all' || r.sectionId === sectionFilter) &&
            r.maxMarks > 0
        );
        row[exam.name] =
          matching.length > 0
            ? Math.round(matching.reduce((s, r) => s + (r.marksObtained / r.maxMarks) * 100, 0) / matching.length)
            : 0;
      }
      return row;
    });
  }, [data.academicResults, data.examinations, classFilter, sectionFilter]);

  const filteredResults = useMemo(() => {
    return data.academicResults.filter((r) => {
      if (selectedExamId && r.examId !== selectedExamId) return false;
      if (classFilter !== 'all' && r.classId !== classFilter) return false;
      if (sectionFilter !== 'all' && r.sectionId !== sectionFilter) return false;
      return true;
    });
  }, [data.academicResults, selectedExamId, classFilter, sectionFilter]);

  // Handlers: Student CRUD
  const openAddStudent = () => {
    const defaultClassId = data.classes[0]?.id || '';
    const defaultSecId = data.sections.find((s) => s.classId === defaultClassId)?.id || '';
    setEditingStudent(null);
    setStudentForm({
      admissionNo: `ADM-2026-${Math.floor(100 + Math.random() * 899)}`,
      rollNo: String(data.students.length + 1).padStart(2, '0'),
      name: '',
      classId: defaultClassId,
      sectionId: defaultSecId,
      gender: 'Male',
      guardianName: '',
      guardianPhone: '',
      guardianEmail: '',
      feeCategory: 'Regular',
      status: 'active',
    });
    setStudentModalOpen(true);
  };

  const openEditStudent = (stu: Student) => {
    setEditingStudent(stu);
    setStudentForm({
      admissionNo: stu.admissionNo,
      rollNo: stu.rollNo,
      name: stu.name,
      classId: stu.classId,
      sectionId: stu.sectionId,
      gender: stu.gender || 'Male',
      guardianName: stu.guardianName,
      guardianPhone: stu.guardianPhone,
      guardianEmail: stu.guardianEmail || '',
      feeCategory: stu.feeCategory || 'Regular',
      status: stu.status,
    });
    setStudentModalOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    if (!studentForm.classId || !studentForm.sectionId) {
      showToast('Please create/select a Class and Section first in School & Settings.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        admissionNo: studentForm.admissionNo.trim(),
        rollNo: studentForm.rollNo.trim(),
        name: studentForm.name.trim(),
        classId: studentForm.classId,
        sectionId: studentForm.sectionId,
        gender: studentForm.gender,
        guardianName: studentForm.guardianName.trim(),
        guardianPhone: studentForm.guardianPhone.trim(),
        guardianEmail: studentForm.guardianEmail.trim(),
        feeCategory: studentForm.feeCategory,
        status: studentForm.status,
      };
      if (editingStudent) {
        await updateEntityDoc('students', editingStudent.id, payload);
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Student Database',
          action: 'STUDENT_UPDATED',
          summary: `Updated profile for ${payload.name} (${payload.admissionNo}).`,
          targetId: editingStudent.id,
        });
        showToast('Student profile updated.');
      } else {
        const id = await createEntityDoc('students', 'stu', { ...payload, schoolId });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Student Database',
          action: 'STUDENT_ENROLLED',
          summary: `Added student ${payload.name} (${payload.admissionNo}).`,
          targetId: id,
        });
        showToast('Student added to school database.');
      }
      setStudentModalOpen(false);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save student.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (stu: Student) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('students', stu.id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Student Database',
        action: 'STUDENT_DELETED',
        summary: `Removed student ${stu.name} (${stu.admissionNo}).`,
        targetId: stu.id,
      });
      showToast(`Removed student ${stu.name}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove student.', 'error');
    }
  };

  // Daily Attendance Save (active students only)
  const handleSaveAttendance = async () => {
    if (!schoolId || !appUser || activeFilteredStudents.length === 0) return;
    setSaving(true);
    try {
      const entries = activeFilteredStudents.map((stu) => {
        const existing = data.attendance.find(
          (a) => a.entityType === 'student' && a.entityId === stu.id && a.date === attDate
        );
        const draft = attDraft[stu.id] || { status: 'present' as AttendanceStatus, remarks: '' };
        return {
          id: existing ? existing.id : `${stu.id}_${attDate}`,
          exists: Boolean(existing),
          schoolId,
          entityType: 'student' as const,
          entityId: stu.id,
          entityName: stu.name,
          classId: stu.classId,
          sectionId: stu.sectionId,
          date: attDate,
          status: draft.status,
          remarks: draft.remarks,
        };
      });
      await saveAttendanceBatch(entries);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Student Attendance',
        action: 'DAILY_ATTENDANCE_SAVED',
        summary: `Saved daily attendance for ${entries.length} students on ${attDate}.`,
      });
      showToast(`Student attendance saved for ${formatDisplayDate(attDate)}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Exam & Marks handlers
  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    setSaving(true);
    try {
      const id = await createEntityDoc('examinations', 'exam', {
        schoolId,
        name: examForm.name.trim(),
        term: examForm.term.trim(),
        academicSession: activeSchool?.academicSession || '2026-27',
        startDate: examForm.startDate,
        maxMarks: Number(examForm.maxMarks) || 100,
        order: Number(examForm.order) || data.examinations.length + 1,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Examinations',
        action: 'EXAM_CREATED',
        summary: `Created examination "${examForm.name.trim()}" (${examForm.term.trim()}).`,
        targetId: id,
      });
      setExamModalOpen(false);
      setSelectedExamId(id);
      showToast('Examination created.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create examination.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    const exam = data.examinations.find((ex) => ex.id === marksForm.examId);
    const stu = data.students.find((s) => s.id === marksForm.studentId);
    if (!exam || !stu) {
      showToast('Select both an examination and a student.', 'error');
      return;
    }
    if (Number(marksForm.marksObtained) > Number(marksForm.maxMarks)) {
      showToast('Marks obtained cannot exceed maximum marks.', 'error');
      return;
    }
    setSaving(true);
    try {
      const subjectTrimmed = marksForm.subjectName.trim();
      const existing = data.academicResults.find(
        (r) => r.examId === exam.id && r.studentId === stu.id && r.subjectName === subjectTrimmed
      );
      if (existing) {
        await updateEntityDoc('academicResults', existing.id, {
          marksObtained: Number(marksForm.marksObtained),
          maxMarks: Number(marksForm.maxMarks),
          remarks: marksForm.remarks.trim(),
          recordedBy: appUser.uid,
        });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Examinations',
          action: 'MARKS_UPDATED',
          summary: `Updated ${subjectTrimmed} marks for ${stu.name} (${exam.name}): ${marksForm.marksObtained}/${marksForm.maxMarks}.`,
          targetId: existing.id,
        });
        showToast('Subject marks updated.');
      } else {
        const resId = await createEntityDoc('academicResults', 'res', {
          schoolId,
          examId: exam.id,
          examName: exam.name,
          studentId: stu.id,
          studentName: stu.name,
          classId: stu.classId,
          sectionId: stu.sectionId,
          subjectName: subjectTrimmed,
          marksObtained: Number(marksForm.marksObtained),
          maxMarks: Number(marksForm.maxMarks),
          remarks: marksForm.remarks.trim(),
          recordedBy: appUser.uid,
        });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Examinations',
          action: 'MARKS_RECORDED',
          summary: `Recorded ${subjectTrimmed} marks for ${stu.name} (${exam.name}): ${marksForm.marksObtained}/${marksForm.maxMarks}.`,
          targetId: resId,
        });
        showToast('Subject marks recorded.');
      }
      setMarksModalOpen(false);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save marks.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Follow-up Handlers (Human Review of Flagged Students)
  const openFollowUpModal = (flag: StudentAttentionFlag) => {
    if (flag.activeFollowUp) {
      const fu = flag.activeFollowUp;
      setEditingFollowUp(fu);
      setFollowUpForm({
        studentId: fu.studentId,
        studentName: fu.studentName,
        classId: fu.classId,
        sectionId: fu.sectionId || '',
        triggerRule: fu.triggerRule,
        assignedStaffId: fu.assignedStaffId || '',
        assignedStaffName: fu.assignedStaffName,
        notes: fu.notes,
        supportProvided: fu.supportProvided,
        status: fu.status,
        dueDate: fu.dueDate || todayISO(),
      });
    } else {
      const defaultTeacher = data.staff.find((s) => s.category === 'teaching');
      setEditingFollowUp(null);
      setFollowUpForm({
        studentId: flag.student.id,
        studentName: flag.student.name,
        classId: flag.student.classId,
        sectionId: flag.student.sectionId,
        triggerRule: flag.reasons.join(' | ').slice(0, 200),
        assignedStaffId: defaultTeacher?.id || '',
        assignedStaffName: defaultTeacher?.name || 'Class Teacher',
        notes: '',
        supportProvided: false,
        status: 'open',
        dueDate: todayISO(),
      });
    }
    setFollowUpModalOpen(true);
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    setSaving(true);
    try {
      const matchedStaff = data.staff.find((s) => s.id === followUpForm.assignedStaffId);
      const staffName = matchedStaff?.name || followUpForm.assignedStaffName || 'Assigned Teacher';

      if (editingFollowUp) {
        await updateEntityDoc('studentFollowUps', editingFollowUp.id, {
          assignedStaffId: matchedStaff?.id || '',
          assignedStaffName: staffName,
          notes: followUpForm.notes.trim(),
          supportProvided: followUpForm.supportProvided,
          status: followUpForm.status,
          dueDate: followUpForm.dueDate,
        });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Student Support',
          action: 'FOLLOWUP_UPDATED',
          summary: `Updated follow-up for ${followUpForm.studentName} (${followUpForm.status.replace('_', ' ')}, support provided: ${followUpForm.supportProvided ? 'Yes' : 'No'}).`,
          targetId: editingFollowUp.id,
        });
        showToast('Student follow-up updated.');
      } else {
        const id = await createEntityDoc('studentFollowUps', 'fu', {
          schoolId,
          studentId: followUpForm.studentId,
          studentName: followUpForm.studentName,
          classId: followUpForm.classId,
          sectionId: followUpForm.sectionId || undefined,
          triggerRule: followUpForm.triggerRule,
          assignedStaffId: matchedStaff?.id || undefined,
          assignedStaffName: staffName,
          notes: followUpForm.notes.trim(),
          supportProvided: followUpForm.supportProvided,
          status: followUpForm.status,
          dueDate: followUpForm.dueDate,
          createdBy: appUser.uid,
        });
        await createSchoolNotification({
          schoolId,
          title: `Student Follow-Up Assigned: ${followUpForm.studentName}`,
          message: `Assigned to ${staffName} (${followUpForm.triggerRule}).`,
          category: 'academic',
          severity: 'warning',
          targetRoles: ['school_admin', 'principal', 'teacher'],
          linkPath: '/students?tab=attention',
        });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Student Support',
          action: 'FOLLOWUP_ASSIGNED',
          summary: `Assigned follow-up for ${followUpForm.studentName} to ${staffName}.`,
          targetId: id,
        });
        showToast('Student follow-up assigned and recorded.');
      }
      setFollowUpModalOpen(false);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save student follow-up.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMonthlyAttPDF = () => {
    const monthLabel = attDate.slice(0, 7);
    downloadExecutiveReportPDF({
      school: activeSchool,
      reportTitle: `Monthly Student Attendance Report (${monthLabel})`,
      summaryRows: [
        ['Month', monthLabel],
        ['Students Included', String(monthlyReport.length)],
        ['School Threshold', `${activeSchool?.minAttendancePct ?? 75}% minimum attendance`],
        ['Students Below Threshold', String(monthlyReport.filter((r) => r.belowThreshold).length)],
      ],
      tableHead: ['Adm No', 'Student', 'Class', 'Marked', 'Present', 'Absent', 'Attendance %', 'Max Consec Absent'],
      tableRows: monthlyReport.map((r) => [
        r.student.admissionNo,
        r.student.name,
        `${classMap.get(r.student.classId) || ''}-${sectionMap.get(r.student.sectionId) || ''}`,
        r.marked,
        r.present,
        r.absent,
        r.pct !== null ? `${r.pct}%` : '—',
        r.maxConsec,
      ]),
      filename: `Monthly_Attendance_${monthLabel}.pdf`,
    });
    showToast('Monthly Attendance PDF downloaded.');
  };

  const tabs: { key: StudentTab; label: string; count?: number }[] = [
    { key: 'directory', label: 'Student Database', count: data.students.length },
    { key: 'attendance', label: 'Daily & Monthly Attendance' },
    { key: 'exams', label: 'Exams & Subject Marks', count: data.examinations.length },
    { key: 'attention', label: 'Students Requiring Attention', count: studentFlags.length },
  ];

  // Live bulk attendance summary counters
  const attCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let halfDay = 0;
    for (const s of activeFilteredStudents) {
      const st = attDraft[s.id]?.status || 'present';
      if (st === 'present') present += 1;
      else if (st === 'absent') absent += 1;
      else if (st === 'late') late += 1;
      else halfDay += 1;
    }
    return { present, absent, late, halfDay };
  }, [activeFilteredStudents, attDraft]);

  const applyBulkStatus = (status: AttendanceStatus) => {
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    activeFilteredStudents.forEach((s) => {
      next[s.id] = { status, remarks: attDraft[s.id]?.remarks || '' };
    });
    setAttDraft(next);
  };

  if (loading && data.students.length === 0) {
    return <ModuleSkeleton cards={4} rows={6} />;
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="surface-card rounded-2xl p-1.5">
        <AnimatedTabs
          layoutId="students-module-tabs"
          activeKey={activeTab}
          onChange={(key) => switchTab(key)}
          tabs={tabs.map((tab) => ({
            key: tab.key,
            label: tab.label,
            badge: tab.count,
          }))}
        />
      </div>

      {/* Shared Class/Section Filter Bar */}
      <div className="surface-card rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 flex-1">
          <div className="relative col-span-2 sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search student, admission no, parent..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setSectionFilter('all');
            }}
            className="w-full sm:w-auto px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Classes</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="w-full sm:w-auto px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Sections</option>
            {filteredSections.map((s) => (
              <option key={s.id} value={s.id}>
                Section {s.name}
              </option>
            ))}
          </select>
        </div>

        {activeTab === 'directory' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCSV(
                  `Students_${todayISO()}.csv`,
                  ['Admission No', 'Roll No', 'Name', 'Class', 'Section', 'Guardian Name', 'Guardian Phone', 'Status'],
                  filteredStudents.map((s) => [
                    s.admissionNo,
                    s.rollNo,
                    s.name,
                    classMap.get(s.classId) || '',
                    sectionMap.get(s.sectionId) || '',
                    s.guardianName,
                    s.guardianPhone,
                    s.status,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            {canManageStudents && (
              <>
                <button
                  type="button"
                  onClick={() => setStudentCsvOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Import CSV
                </button>
                <button
                  type="button"
                  onClick={openAddStudent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add Student
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: STUDENT DATABASE */}
      {activeTab === 'directory' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          {filteredStudents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No student records found. Add a student or import a CSV file to get started.
            </div>
          ) : (
            <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Admission / Roll</th>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4">Class &amp; Section</th>
                    <th className="py-3 px-4">Guardian Contact</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredStudents.map((stu) => {
                    const isFlagged = studentFlags.some((f) => f.student.id === stu.id);
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-display tabular-nums text-slate-700">
                          <div>{stu.admissionNo}</div>
                          <div className="text-slate-400">Roll {stu.rollNo}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{stu.name}</div>
                          {isFlagged && (
                            <div className="text-[11px] font-medium text-amber-700">
                              Flagged for review
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {classMap.get(stu.classId) || '—'} · Sec {sectionMap.get(stu.sectionId) || '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <div>{stu.guardianName}</div>
                          <div className="text-slate-400 font-display tabular-nums">{stu.guardianPhone}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold capitalize ${
                              stu.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {stu.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setProfileStudent(stu)}
                            className="p-1.5 text-slate-500 hover:text-teal-700"
                            title="View full student profile"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadReportCard(stu)}
                            className="p-1.5 text-slate-500 hover:text-teal-700 ml-1"
                            title="Download Progress Report Card PDF"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          {canManageStudents && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditStudent(stu)}
                                className="p-1.5 text-slate-500 hover:text-teal-700 ml-1"
                                title="Edit student"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteStudent(stu)}
                                className="p-1.5 text-slate-500 hover:text-red-700 ml-1"
                                title="Delete student"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {filteredStudents.map((stu) => {
                const isFlagged = studentFlags.some((f) => f.student.id === stu.id);
                return (
                  <div key={stu.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">{stu.name}</div>
                        <div className="text-[11px] text-slate-500 font-display tabular-nums">
                          {stu.admissionNo} · Roll {stu.rollNo} · {classMap.get(stu.classId) || '—'}-{sectionMap.get(stu.sectionId) || '—'}
                        </div>
                      </div>
                      <span
                        className={`font-semibold capitalize shrink-0 ${
                          stu.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {stu.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600">
                      <span>{stu.guardianName} · <span className="font-display tabular-nums">{stu.guardianPhone}</span></span>
                      {isFlagged && <span className="font-semibold text-amber-700">Flagged</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setProfileStudent(stu)}
                        className="min-h-[36px] inline-flex items-center gap-1 px-3 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" /> Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadReportCard(stu)}
                        className="min-h-[36px] inline-flex items-center gap-1 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                      >
                        <FileText className="w-3.5 h-3.5" /> Report
                      </button>
                      {canManageStudents && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditStudent(stu)}
                            className="min-h-[36px] inline-flex items-center gap-1 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                            aria-label={`Edit ${stu.name}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStudent(stu)}
                            className="min-h-[36px] inline-flex items-center gap-1 px-2.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg ml-auto"
                            aria-label={`Delete ${stu.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: DAILY ATTENDANCE & MONTHLY REPORT */}
      {activeTab === 'attendance' && (
        <div className="space-y-6">
          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200/80 bg-slate-50/40 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Attendance Date</label>
                  <input
                    type="date"
                    value={attDate}
                    onChange={(e) => setAttDate(e.target.value)}
                    className="px-3 py-1.5 text-xs font-display tabular-nums border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={!canRecordAcademics || activeFilteredStudents.length === 0}
                  onClick={() => applyBulkStatus('present')}
                  className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  Mark All Present
                </button>
                <button
                  type="button"
                  disabled={!canRecordAcademics || activeFilteredStudents.length === 0}
                  onClick={() => applyBulkStatus('absent')}
                  className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  Mark All Absent
                </button>
                {activeFilteredStudents.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums pl-1">
                    <span className="text-emerald-700">P: {attCounts.present}</span>
                    <span className="text-red-700">A: {attCounts.absent}</span>
                    <span className="text-amber-700">L: {attCounts.late}</span>
                    <span className="text-slate-600">H: {attCounts.halfDay}</span>
                  </div>
                )}
              </div>
              {canRecordAcademics && (
                <button
                  type="button"
                  disabled={saving || activeFilteredStudents.length === 0}
                  onClick={() => void handleSaveAttendance()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 disabled:opacity-60 rounded-xl shadow-xs cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : `Save Roll (${activeFilteredStudents.length})`}
                </button>
              )}
            </div>

            {activeFilteredStudents.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No active students match the current filters for attendance marking.
              </div>
            ) : (
            <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4">Status ({formatDisplayDate(attDate)})</th>
                    <th className="py-3 px-4">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {activeFilteredStudents.map((stu) => {
                    const row = attDraft[stu.id] || { status: 'present', remarks: '' };
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{stu.name}</div>
                          <div className="text-slate-400 font-display tabular-nums">Roll {stu.rollNo}</div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {classMap.get(stu.classId) || ''} - {sectionMap.get(stu.sectionId) || ''}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="inline-flex gap-1">
                            {(['present', 'absent', 'late', 'half_day'] as AttendanceStatus[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={!canRecordAcademics}
                                onClick={() =>
                                  setAttDraft((prev) => ({
                                    ...prev,
                                    [stu.id]: { ...row, status: st },
                                  }))
                                }
                                title={st === 'half_day' ? 'Half Day' : st.charAt(0).toUpperCase() + st.slice(1)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                  row.status === st
                                    ? st === 'present'
                                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                                      : st === 'absent'
                                      ? 'bg-red-700 text-white border-red-700 shadow-xs'
                                      : 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                <span className="sm:hidden">
                                  {st === 'present' ? 'P' : st === 'absent' ? 'A' : st === 'late' ? 'L' : 'H'}
                                </span>
                                <span className="hidden sm:inline">
                                  {st === 'half_day' ? 'Half Day' : st.charAt(0).toUpperCase() + st.slice(1)}
                                </span>
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            disabled={!canRecordAcademics}
                            placeholder="Optional note..."
                            value={row.remarks}
                            onChange={(e) =>
                              setAttDraft((prev) => ({
                                ...prev,
                                [stu.id]: { ...row, remarks: e.target.value },
                              }))
                            }
                            className="w-full max-w-xs px-2.5 py-1 text-xs border border-slate-300 rounded"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {activeFilteredStudents.map((stu) => {
                const row = attDraft[stu.id] || { status: 'present', remarks: '' };
                return (
                  <div key={stu.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">{stu.name}</div>
                        <div className="text-[11px] text-slate-500 font-display tabular-nums">
                          Roll {stu.rollNo} · {classMap.get(stu.classId) || ''}-{sectionMap.get(stu.sectionId) || ''}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 min-[420px]:grid-cols-4 gap-1.5">
                      {(['present', 'absent', 'late', 'half_day'] as AttendanceStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={!canRecordAcademics}
                          onClick={() =>
                            setAttDraft((prev) => ({
                              ...prev,
                              [stu.id]: { ...row, status: st },
                            }))
                          }
                          className={`min-h-[40px] px-1 rounded-lg text-xs font-semibold border transition-colors ${
                            row.status === st
                              ? st === 'present'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : st === 'absent'
                                ? 'bg-red-700 text-white border-red-700'
                                : 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-slate-600 border-slate-300'
                          }`}
                        >
                          {st === 'present' ? 'Present' : st === 'absent' ? 'Absent' : st === 'late' ? 'Late' : 'Half'}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      disabled={!canRecordAcademics}
                      placeholder="Optional note..."
                      value={row.remarks}
                      onChange={(e) =>
                        setAttDraft((prev) => ({
                          ...prev,
                          [stu.id]: { ...row, remarks: e.target.value },
                        }))
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                );
              })}
            </div>
            </>
            )}
          </section>

          {/* Monthly Attendance Summary */}
          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Monthly Attendance Summary ({attDate.slice(0, 7)})
                </h2>
                <p className="text-xs text-slate-500">
                  Threshold: {activeSchool?.minAttendancePct ?? 75}% minimum attendance ·{' '}
                  {activeSchool?.consecutiveAbsenceDays ?? 3}+ consecutive absences flagged.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadMonthlyAttPDF}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Download Monthly PDF
              </button>
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-4">Student</th>
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4 text-right">Days Marked</th>
                    <th className="py-2.5 px-4 text-right">Present</th>
                    <th className="py-2.5 px-4 text-right">Absent</th>
                    <th className="py-2.5 px-4 text-right">Attendance %</th>
                    <th className="py-2.5 px-4 text-right">Max Consec. Absent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {monthlyReport.map((r) => (
                    <tr key={r.student.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">{r.student.name}</td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {classMap.get(r.student.classId) || ''}-{sectionMap.get(r.student.sectionId) || ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-display tabular-nums">{r.marked}</td>
                      <td className="py-2.5 px-4 text-right font-display tabular-nums text-emerald-700">{r.present}</td>
                      <td className="py-2.5 px-4 text-right font-display tabular-nums text-red-700">{r.absent}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-display tabular-nums font-semibold ${
                          r.belowThreshold ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {r.pct !== null ? `${r.pct}%` : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-display tabular-nums ${
                          r.maxConsec >= (activeSchool?.consecutiveAbsenceDays ?? 3)
                            ? 'text-red-700 font-semibold'
                            : 'text-slate-600'
                        }`}
                      >
                        {r.maxConsec}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {monthlyReport.map((r) => (
                <div key={r.student.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-slate-900">{r.student.name}</span>
                      <span className="ml-1.5 text-[11px] text-slate-500">
                        {classMap.get(r.student.classId) || ''}-{sectionMap.get(r.student.sectionId) || ''}
                      </span>
                    </div>
                    <span
                      className={`font-display font-bold text-sm tabular-nums ${
                        r.belowThreshold ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {r.pct !== null ? `${r.pct}%` : '—'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-display tabular-nums text-slate-600">
                    <span>Marked: {r.marked}</span>
                    <span className="text-emerald-700">P: {r.present}</span>
                    <span className="text-red-700">A: {r.absent}</span>
                    <span className={r.maxConsec >= (activeSchool?.consecutiveAbsenceDays ?? 3) ? 'text-red-700 font-semibold' : ''}>
                      Max streak: {r.maxConsec}d
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: EXAMINATIONS & SUBJECT MARKS */}
      {activeTab === 'exams' && (
        <div className="space-y-6">
          {/* Performance Trends Across Exams Chart */}
          {examComparisonChart.length > 0 && (
            <section className="surface-card rounded-2xl p-5">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Subject-Wise Performance Trends Across Assessments (%)
              </h2>
              <p className="text-xs text-slate-500 mb-4 mt-0.5">
                Compare class average changes across unit tests and term examinations.
              </p>
              <div className="h-56 sm:h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={examComparisonChart} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="subject" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<ModernChartTooltip valueFormatter={(v) => `${v}%`} />} />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                    {data.examinations.map((exam, idx) => (
                      <Bar
                        key={exam.id}
                        dataKey={exam.name}
                        fill={idx % 2 === 0 ? '#64748B' : '#0D9488'}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={36}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Exam Selector + Marks Table */}
          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600">Assessment:</label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Examinations</option>
                  {data.examinations.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name} ({ex.term})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                {canManageStudents && (
                  <button
                    type="button"
                    onClick={() => setExamModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Exam
                  </button>
                )}
                {canRecordAcademics && (
                  <>
                    <button
                      type="button"
                      onClick={() => setMarksCsvOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" /> Import Marks CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMarksForm({
                          examId: selectedExamId || data.examinations[0]?.id || '',
                          studentId: filteredStudents[0]?.id || '',
                          subjectName: data.subjects[0]?.name || 'Mathematics',
                          marksObtained: 0,
                          maxMarks: 100,
                          remarks: '',
                        });
                        setMarksModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Record Marks
                    </button>
                  </>
                )}
              </div>
            </div>

            {filteredResults.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No examination marks recorded for the selected filters yet.
              </div>
            ) : (
              <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Exam</th>
                      <th className="py-3 px-4">Subject</th>
                      <th className="py-3 px-4 text-right">Marks</th>
                      <th className="py-3 px-4 text-right">Percentage</th>
                      <th className="py-3 px-4">Remarks</th>
                      {canRecordAcademics && <th className="py-3 px-4 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filteredResults.slice(0, 120).map((r) => {
                      const pct = r.maxMarks > 0 ? Math.round((r.marksObtained / r.maxMarks) * 100) : 0;
                      const belowPass = pct < (activeSchool?.minPassMarksPct ?? 40);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {r.studentName}{' '}
                            <span className="text-slate-400 font-normal">
                              ({classMap.get(r.classId) || ''}-{sectionMap.get(r.sectionId) || ''})
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{r.examName}</td>
                          <td className="py-2.5 px-4 text-slate-800">{r.subjectName}</td>
                          <td className="py-2.5 px-4 text-right font-display tabular-nums">
                            {r.marksObtained} / {r.maxMarks}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-display tabular-nums font-semibold ${
                              belowPass ? 'text-red-700' : pct >= 75 ? 'text-emerald-700' : 'text-slate-900'
                            }`}
                          >
                            {pct}%
                          </td>
                          <td className="py-2.5 px-4 text-slate-500">{r.remarks || '—'}</td>
                          {canRecordAcademics && (
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setMarksForm({
                                    examId: r.examId,
                                    studentId: r.studentId,
                                    subjectName: r.subjectName,
                                    marksObtained: r.marksObtained,
                                    maxMarks: r.maxMarks,
                                    remarks: r.remarks || '',
                                  });
                                  setMarksModalOpen(true);
                                }}
                                className="p-1 text-slate-500 hover:text-teal-700"
                                title="Edit subject marks"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-slate-200 text-xs">
                {filteredResults.slice(0, 120).map((r) => {
                  const pct = r.maxMarks > 0 ? Math.round((r.marksObtained / r.maxMarks) * 100) : 0;
                  const belowPass = pct < (activeSchool?.minPassMarksPct ?? 40);
                  return (
                    <div key={r.id} className="p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 truncate">
                            {r.studentName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {r.subjectName} · {r.examName}
                          </div>
                        </div>
                        <div className="text-right font-display tabular-nums shrink-0">
                          <div className={`text-sm font-bold ${belowPass ? 'text-red-700' : pct >= 75 ? 'text-emerald-700' : 'text-slate-900'}`}>
                            {pct}%
                          </div>
                          <div className="text-[11px] text-slate-500">{r.marksObtained}/{r.maxMarks}</div>
                        </div>
                      </div>
                      {(r.remarks || canRecordAcademics) && (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] text-slate-500 truncate">{r.remarks || 'No remarks'}</span>
                          {canRecordAcademics && (
                            <button
                              type="button"
                              onClick={() => {
                                setMarksForm({
                                  examId: r.examId,
                                  studentId: r.studentId,
                                  subjectName: r.subjectName,
                                  marksObtained: r.marksObtained,
                                  maxMarks: r.maxMarks,
                                  remarks: r.remarks || '',
                                });
                                setMarksModalOpen(true);
                              }}
                              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg shrink-0"
                            >
                              <Edit2 className="w-3 h-3" /> Edit
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: STUDENTS REQUIRING ATTENTION & HUMAN-REVIEWED FOLLOW-UPS */}
      {activeTab === 'attention' && (
        <div className="space-y-5">
          {/* Transparent Rule Banner */}
          <div className="surface-card rounded-2xl p-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Auto-Flag Rules
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                <strong>&lt; {activeSchool?.minAttendancePct ?? 75}% att.</strong> ·{' '}
                <strong>{activeSchool?.consecutiveAbsenceDays ?? 3}+ missed days</strong> ·{' '}
                <strong>&lt; {activeSchool?.minPassMarksPct ?? 40}% avg</strong> ·{' '}
                <strong>&ge; 10% score drop</strong>
              </p>
            </div>
          </div>

          {focusedStudentId && (
            <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-900">
              <span>
                Focused on student alert from Principal Dashboard (showing {filteredStudentFlags.length} matching flag
                {filteredStudentFlags.length === 1 ? '' : 's'}).
              </span>
              <button
                type="button"
                onClick={clearFocusedStudent}
                className="px-3 py-1 bg-white border border-teal-300 hover:bg-teal-100 rounded-md font-medium text-teal-900"
              >
                Show All Flagged Students ({studentFlags.length})
              </button>
            </div>
          )}

          <section className="surface-card rounded-2xl overflow-hidden">
            {filteredStudentFlags.length === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-800">
                  No students currently trigger early-support thresholds for the active filters.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredStudentFlags.map((flag) => (
                  <div
                    key={flag.student.id}
                    className={`p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 ${
                      focusedStudentId === flag.student.id ? 'bg-teal-50/50' : ''
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 ${
                            flag.severity === 'high' ? 'text-red-600' : 'text-amber-600'
                          }`}
                        />
                        <span className="text-sm font-semibold text-slate-900">{flag.student.name}</span>
                        <span className="text-xs text-slate-500">
                          {flag.className} - Sec {flag.sectionName} · Guardian: {flag.student.guardianName} (
                          <span className="font-display tabular-nums">{flag.student.guardianPhone}</span>)
                        </span>
                      </div>

                      <div className="text-xs text-red-800 font-medium">
                        Triggered rule(s): {flag.reasons.join(' · ')}
                      </div>

                      {flag.activeFollowUp ? (
                        <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 mt-2">
                          <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                            <span>Assigned to: {flag.activeFollowUp.assignedStaffName}</span>
                            <span>·</span>
                            <span className="capitalize text-teal-800">
                              {flag.activeFollowUp.status.replace('_', ' ')}
                            </span>
                            <span>·</span>
                            <span>
                              Support Provided: {flag.activeFollowUp.supportProvided ? 'Yes' : 'Pending'}
                            </span>
                          </div>
                          <p className="text-slate-600 mt-1">{flag.activeFollowUp.notes}</p>
                        </div>
                      ) : (
                        <div className="text-xs text-amber-700 font-medium">
                          Awaiting human review — no teacher or counsellor assigned yet.
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenParentMessage(flag.student, flag)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Parent Message
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadReportCard(flag.student)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Report Card
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfileStudent(flag.student)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                      >
                        View Profile
                      </button>
                      {canRecordAcademics && (
                        <button
                          type="button"
                          onClick={() => openFollowUpModal(flag)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                        >
                          <ClipboardList className="w-3.5 h-3.5" />
                          {flag.activeFollowUp ? 'Update Follow-Up' : 'Review & Assign'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal: Add/Edit Student */}
      <Modal
        open={studentModalOpen}
        title={editingStudent ? 'Edit Student Record' : 'Enroll New Student'}
        onClose={() => setStudentModalOpen(false)}
      >
        <form onSubmit={handleSaveStudent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission No. *</label>
              <input
                required
                minLength={2}
                maxLength={32}
                value={studentForm.admissionNo}
                onChange={(e) => setStudentForm({ ...studentForm, admissionNo: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Roll No. *</label>
              <input
                required
                value={studentForm.rollNo}
                onChange={(e) => setStudentForm({ ...studentForm, rollNo: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Full Name *</label>
              <input
                required
                minLength={2}
                value={studentForm.name}
                onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                required
                value={studentForm.classId}
                onChange={(e) => {
                  const cid = e.target.value;
                  const firstSec = data.sections.find((s) => s.classId === cid)?.id || '';
                  setStudentForm({ ...studentForm, classId: cid, sectionId: firstSec });
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select class...</option>
                {data.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Section *</label>
              <select
                required
                value={studentForm.sectionId}
                onChange={(e) => setStudentForm({ ...studentForm, sectionId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select section...</option>
                {data.sections
                  .filter((s) => s.classId === studentForm.classId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      Section {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name *</label>
              <input
                required
                value={studentForm.guardianName}
                onChange={(e) => setStudentForm({ ...studentForm, guardianName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone *</label>
              <input
                required
                minLength={5}
                maxLength={32}
                value={studentForm.guardianPhone}
                onChange={(e) => setStudentForm({ ...studentForm, guardianPhone: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fee Category</label>
              <select
                value={studentForm.feeCategory}
                onChange={(e) =>
                  setStudentForm({
                    ...studentForm,
                    feeCategory: e.target.value as 'Regular' | 'Scholarship' | 'Concession',
                  })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Regular">Regular</option>
                <option value="Scholarship">Scholarship</option>
                <option value="Concession">Concession</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={studentForm.status}
                onChange={(e) =>
                  setStudentForm({
                    ...studentForm,
                    status: e.target.value as 'active' | 'transferred' | 'inactive',
                  })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="active">Active</option>
                <option value="transferred">Transferred</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStudentModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Individual Student Profile */}
      <Modal
        open={Boolean(profileStudent)}
        title={profileStudent?.name || 'Student Profile'}
        subtitle={
          profileStudent
            ? `${profileStudent.admissionNo} · ${classMap.get(profileStudent.classId) || ''} - Sec ${sectionMap.get(profileStudent.sectionId) || ''}`
            : ''
        }
        onClose={closeProfileModal}
        size="xl"
      >
        {profileStudent && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleOpenParentMessage(profileStudent)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Parent Message Template
              </button>
              <button
                type="button"
                onClick={() => handleDownloadReportCard(profileStudent)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <FileText className="w-3.5 h-3.5" />
                Download Report Card PDF
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div>
                <div className="text-slate-500">Guardian</div>
                <div className="font-semibold text-slate-900 mt-0.5">{profileStudent.guardianName}</div>
                <div className="font-display tabular-nums text-slate-600">{profileStudent.guardianPhone}</div>
              </div>
              <div>
                <div className="text-slate-500">Recorded Attendance</div>
                {(() => {
                  const recs = data.attendance.filter(
                    (a) => a.entityType === 'student' && a.entityId === profileStudent.id
                  );
                  const pres = recs.filter((r) => r.status !== 'absent').length;
                  const pct = recs.length > 0 ? Math.round((pres / recs.length) * 100) : null;
                  return (
                    <div className="font-semibold text-slate-900 font-display tabular-nums mt-0.5">
                      {pct !== null ? `${pct}% (${pres}/${recs.length} days)` : 'No records'}
                    </div>
                  );
                })()}
              </div>
              <div>
                <div className="text-slate-500">Fee Category / Status</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {profileStudent.feeCategory || 'Regular'} · {profileStudent.status}
                </div>
              </div>
            </div>

            {/* 30-Day Attendance Calendar Heatmap */}
            {(() => {
              const today = todayISO();
              const statusByDate = new Map(
                data.attendance
                  .filter((a) => a.entityType === 'student' && a.entityId === profileStudent.id)
                  .map((a) => [a.date, a.status])
              );
              const days = Array.from({ length: 30 }, (_, i) => {
                const date = addDaysISO(today, -(29 - i));
                return { date, status: statusByDate.get(date) || 'none' };
              });
              const toneClass: Record<string, string> = {
                present: 'bg-emerald-500 text-white',
                late: 'bg-amber-400 text-slate-900',
                half_day: 'bg-sky-500 text-white',
                absent: 'bg-red-500 text-white',
                none: 'bg-slate-100 text-slate-400 border border-slate-200',
              };
              const shortLabel: Record<string, string> = {
                present: 'P',
                late: 'L',
                half_day: 'H',
                absent: 'A',
                none: '',
              };
              return (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h3 className="font-semibold text-slate-900">Last 30 Days Attendance Heatmap</h3>
                    <div className="flex items-center gap-2.5 text-[10px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />Present</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />Late</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-500" />Absent</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-slate-200" />Unmarked</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-10 gap-1">
                    {days.map((d) => (
                      <div
                        key={d.date}
                        title={`${formatDisplayDate(d.date)} · ${d.status === 'none' ? 'Not marked' : d.status.replace('_', ' ')}`}
                        className={`h-6 rounded flex items-center justify-center text-[10px] font-bold ${toneClass[d.status]}`}
                      >
                        {shortLabel[d.status] || d.date.slice(8)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Exam-over-Exam Trend Chart */}
            {(() => {
              const stuResults = data.academicResults.filter(
                (r) => r.studentId === profileStudent.id && r.maxMarks > 0
              );
              const byExam = new Map<string, { examName: string; sumPct: number; count: number }>();
              stuResults.forEach((r) => {
                const entry = byExam.get(r.examId) || { examName: r.examName, sumPct: 0, count: 0 };
                entry.sumPct += (r.marksObtained / r.maxMarks) * 100;
                entry.count += 1;
                byExam.set(r.examId, entry);
              });
              const trendData = Array.from(byExam.values()).map((e) => ({
                exam: e.examName.length > 14 ? `${e.examName.slice(0, 13)}…` : e.examName,
                avg: Math.round(e.sumPct / e.count),
              }));
              if (trendData.length === 0) return null;
              return (
                <div>
                  <h3 className="font-semibold text-slate-900 mb-2">Assessment Progress Trend (%)</h3>
                  <div className="h-44 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={trendData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="exam" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                        <Tooltip content={<ModernChartTooltip />} />
                        <Area
                          type="monotone"
                          dataKey="avg"
                          name="Average Score"
                          stroke="#0f766e"
                          fill="#14b8a6"
                          fillOpacity={0.22}
                          strokeWidth={2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            })()}

            <div>
              <h3 className="font-semibold text-slate-900 mb-2">Examination Marks History</h3>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">Assessment</th>
                      <th className="py-2 px-3">Subject</th>
                      <th className="py-2 px-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.academicResults
                      .filter((r) => r.studentId === profileStudent.id)
                      .map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 px-3 text-slate-700">{r.examName}</td>
                          <td className="py-2 px-3 font-medium text-slate-900">{r.subjectName}</td>
                          <td className="py-2 px-3 text-right font-display tabular-nums">
                            {r.marksObtained}/{r.maxMarks} ({Math.round((r.marksObtained / r.maxMarks) * 100)}%)
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-slate-900 mb-2">Follow-Up &amp; Support Notes</h3>
              {data.studentFollowUps.filter((f) => f.studentId === profileStudent.id).length === 0 ? (
                <p className="text-slate-500">No intervention follow-up records logged for this student.</p>
              ) : (
                <div className="space-y-2">
                  {data.studentFollowUps
                    .filter((f) => f.studentId === profileStudent.id)
                    .map((fu) => (
                      <div key={fu.id} className="p-3 rounded-lg border border-slate-200">
                        <div className="font-medium text-slate-900">
                          {fu.assignedStaffName} · {fu.status.replace('_', ' ')} · Support Provided:{' '}
                          {fu.supportProvided ? 'Yes' : 'No'}
                        </div>
                        <div className="text-slate-500 mt-0.5">Trigger: {fu.triggerRule}</div>
                        <p className="text-slate-700 mt-1">{fu.notes}</p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: New Examination */}
      <Modal open={examModalOpen} title="Create Examination / Assessment" onClose={() => setExamModalOpen(false)} size="md">
        <form onSubmit={handleCreateExam} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Exam Name *</label>
            <input
              required
              placeholder="e.g., Term 2 Pre-Board Examination"
              value={examForm.name}
              onChange={(e) => setExamForm({ ...examForm, name: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Term *</label>
              <input
                required
                value={examForm.term}
                onChange={(e) => setExamForm({ ...examForm, term: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date *</label>
              <input
                type="date"
                required
                value={examForm.startDate}
                onChange={(e) => setExamForm({ ...examForm, startDate: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks *</label>
              <input
                type="number"
                min={1}
                max={1000}
                required
                value={examForm.maxMarks}
                onChange={(e) => setExamForm({ ...examForm, maxMarks: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sequence Order *</label>
              <input
                type="number"
                min={1}
                max={50}
                required
                value={examForm.order}
                onChange={(e) => setExamForm({ ...examForm, order: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setExamModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Creating...' : 'Create Exam'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Record Subject Marks */}
      <Modal open={marksModalOpen} title="Record Subject-Wise Marks" onClose={() => setMarksModalOpen(false)} size="md">
        <form onSubmit={handleSaveMarks} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Examination *</label>
            <select
              required
              value={marksForm.examId}
              onChange={(e) => setMarksForm({ ...marksForm, examId: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select exam...</option>
              {data.examinations.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Student *</label>
            <select
              required
              value={marksForm.studentId}
              onChange={(e) => setMarksForm({ ...marksForm, studentId: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select student...</option>
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({classMap.get(s.classId) || ''}-{sectionMap.get(s.sectionId) || ''})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
            <input
              required
              list="subject-suggestions"
              value={marksForm.subjectName}
              onChange={(e) => setMarksForm({ ...marksForm, subjectName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <datalist id="subject-suggestions">
              {data.subjects.map((sub) => (
                <option key={sub.id} value={sub.name} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Marks Obtained *</label>
              <input
                type="number"
                min={0}
                max={marksForm.maxMarks}
                required
                value={marksForm.marksObtained}
                onChange={(e) => setMarksForm({ ...marksForm, marksObtained: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks *</label>
              <input
                type="number"
                min={1}
                max={1000}
                required
                value={marksForm.maxMarks}
                onChange={(e) => setMarksForm({ ...marksForm, maxMarks: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Teacher Remarks</label>
            <input
              value={marksForm.remarks}
              onChange={(e) => setMarksForm({ ...marksForm, remarks: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setMarksModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Marks'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Human-Reviewed Follow-Up Assignment */}
      <Modal
        open={followUpModalOpen}
        title={`Human Review & Follow-Up — ${followUpForm.studentName}`}
        subtitle={followUpForm.triggerRule}
        onClose={() => setFollowUpModalOpen(false)}
      >
        <form onSubmit={handleSaveFollowUp} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assign Teacher / Counsellor *</label>
              <select
                value={followUpForm.assignedStaffId}
                onChange={(e) => {
                  const stf = data.staff.find((s) => s.id === e.target.value);
                  setFollowUpForm({
                    ...followUpForm,
                    assignedStaffId: e.target.value,
                    assignedStaffName: stf?.name || followUpForm.assignedStaffName,
                  });
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select staff member...</option>
                {data.staff.filter((s) => s.category === 'teaching').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.designation})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Follow-Up Status *</label>
              <select
                value={followUpForm.status}
                onChange={(e) => setFollowUpForm({ ...followUpForm, status: e.target.value as FollowUpStatus })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="support_provided">Support Provided</option>
                <option value="reviewed_closed">Reviewed &amp; Closed</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Follow-Up Date</label>
            <input
              type="date"
              value={followUpForm.dueDate}
              onChange={(e) => setFollowUpForm({ ...followUpForm, dueDate: e.target.value })}
              className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Follow-Up Notes &amp; Action Plan *</label>
            <textarea
              required
              minLength={3}
              rows={4}
              placeholder="Document parent conversation, remedial sessions, or counsellor review..."
              value={followUpForm.notes}
              onChange={(e) => setFollowUpForm({ ...followUpForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={followUpForm.supportProvided}
              onChange={(e) => setFollowUpForm({ ...followUpForm, supportProvided: e.target.checked })}
              className="rounded border-slate-300 text-teal-700"
            />
            Record that concrete academic or counselling support has been provided
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setFollowUpModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Follow-Up'}
            </button>
          </div>
        </form>
      </Modal>

      <ParentMessageModal
        draft={messageDraft}
        onClose={() => setMessageDraft(null)}
        onCopied={(msg) => showToast(msg)}
      />

      {/* Validated CSV Import: Students */}
      <CsvImportModal<Record<string, unknown>>
        open={studentCsvOpen}
        onClose={() => setStudentCsvOpen(false)}
        title="Import Students CSV"
        subtitle="Preview and validate student rows before adding them to Firestore."
        templateFilename="Students_Import_Template.csv"
        templateHeaders={['AdmissionNo', 'RollNo', 'Name', 'Class', 'Section', 'GuardianName', 'GuardianPhone', 'GuardianEmail', 'FeeCategory']}
        templateSamples={[
          ['ADM2026-101', '12', 'Aarav Sharma', data.classes[0]?.name || 'Class 10', data.sections[0]?.name || 'A', 'Rajesh Sharma', '9876543210', 'rajesh@example.com', 'Regular'],
        ]}
        previewColumns={[
          { key: 'adm', label: 'Adm No' },
          { key: 'name', label: 'Student' },
          { key: 'cls', label: 'Class' },
          { key: 'guardian', label: 'Guardian' },
        ]}
        validateRow={(row, rowIndex): CsvValidatedRow<Record<string, unknown>> => {
          const admissionNo = findCellValue(row, ['admissionno', 'admission_no', 'admno', 'adm']).slice(0, 32);
          const rollNo = (findCellValue(row, ['rollno', 'roll_no', 'roll']) || '1').slice(0, 24);
          const name = findCellValue(row, ['name', 'studentname', 'student_name', 'fullname']).slice(0, 120);
          const classText = findCellValue(row, ['class', 'classname', 'grade']);
          const sectionText = findCellValue(row, ['section', 'sec']);
          const guardianName = findCellValue(row, ['guardianname', 'guardian_name', 'parentname', 'parent']).slice(0, 120);
          const guardianPhone = findCellValue(row, ['guardianphone', 'guardian_phone', 'phone', 'mobile']).slice(0, 32);
          const guardianEmail = findCellValue(row, ['guardianemail', 'email']).slice(0, 128);
          const rawFeeCat = findCellValue(row, ['feecategory', 'category']);
          const feeCategory =
            rawFeeCat.toLowerCase() === 'scholarship'
              ? 'Scholarship'
              : rawFeeCat.toLowerCase() === 'concession'
              ? 'Concession'
              : 'Regular';

          const cls =
            data.classes.find((c) => c.name.toLowerCase() === classText.toLowerCase()) ||
            (classFilter !== 'all' ? data.classes.find((c) => c.id === classFilter) : undefined) ||
            data.classes[0];
          const sec =
            (cls &&
              data.sections.find(
                (s) => s.classId === cls.id && s.name.toLowerCase() === sectionText.toLowerCase()
              )) ||
            (cls && data.sections.find((s) => s.classId === cls.id)) ||
            data.sections[0];

          const display = {
            adm: admissionNo,
            name,
            cls: cls ? `${cls.name}${sec ? `-${sec.name}` : ''}` : classText,
            guardian: guardianName,
          };

          if (admissionNo.length < 2) return { rowIndex, data: null, display, error: 'Missing Admission No' };
          if (name.length < 2) return { rowIndex, data: null, display, error: 'Missing Name' };
          if (guardianName.length < 2) return { rowIndex, data: null, display, error: 'Missing Guardian' };
          if (guardianPhone.length < 5) return { rowIndex, data: null, display, error: 'Invalid Phone' };
          if (!cls || !sec) return { rowIndex, data: null, display, error: 'No Class/Section found' };

          return {
            rowIndex,
            display,
            data: {
              schoolId,
              admissionNo,
              rollNo,
              name,
              classId: cls.id,
              sectionId: sec.id,
              guardianName,
              guardianPhone,
              guardianEmail: guardianEmail || undefined,
              feeCategory,
              status: 'active',
            },
          };
        }}
        onImport={async (items) => {
          const count = await createEntitiesBatch('students', 'stu', items);
          if (appUser) {
            await createAuditLog({
              schoolId,
              actorName: appUser.displayName,
              actorRole: appUser.role,
              module: 'Students',
              action: 'STUDENTS_CSV_IMPORT',
              summary: `Imported ${count} students via CSV.`,
            });
          }
          await refreshData();
          showToast(`Imported ${count} student${count === 1 ? '' : 's'} successfully.`);
          return count;
        }}
      />

      {/* Validated CSV Import: Assessment Marks */}
      <CsvImportModal<Record<string, unknown>>
        open={marksCsvOpen}
        onClose={() => setMarksCsvOpen(false)}
        title="Import Assessment Marks CSV"
        subtitle="Bulk upload subject marks matched by Admission No or Student Name."
        templateFilename="Marks_Import_Template.csv"
        templateHeaders={['AdmissionNo', 'StudentName', 'ExamName', 'Subject', 'MarksObtained', 'MaxMarks', 'Remarks']}
        templateSamples={[
          [
            data.students[0]?.admissionNo || 'ADM2026-101',
            data.students[0]?.name || 'Aarav Sharma',
            data.examinations[0]?.name || 'Unit Test 1',
            data.subjects[0]?.name || 'Mathematics',
            '82',
            '100',
            'Good progress',
          ],
        ]}
        previewColumns={[
          { key: 'student', label: 'Student' },
          { key: 'exam', label: 'Exam' },
          { key: 'subject', label: 'Subject' },
          { key: 'score', label: 'Marks' },
        ]}
        validateRow={(row, rowIndex): CsvValidatedRow<Record<string, unknown>> => {
          const adm = findCellValue(row, ['admissionno', 'admission_no', 'admno', 'adm']);
          const stuName = findCellValue(row, ['studentname', 'student_name', 'name']);
          const examText = findCellValue(row, ['examname', 'exam', 'assessment']);
          const subjectName = findCellValue(row, ['subject', 'subjectname']).slice(0, 80);
          const marksVal = Number(findCellValue(row, ['marksobtained', 'marks', 'score']));
          const maxVal = Number(findCellValue(row, ['maxmarks', 'max', 'outof']) || 100);
          const remarks = findCellValue(row, ['remarks', 'note']).slice(0, 200);

          const student =
            (adm ? data.students.find((s) => s.admissionNo.toLowerCase() === adm.toLowerCase()) : undefined) ||
            (stuName ? data.students.find((s) => s.name.toLowerCase() === stuName.toLowerCase()) : undefined);
          const exam =
            (examText ? data.examinations.find((ex) => ex.name.toLowerCase() === examText.toLowerCase()) : undefined) ||
            (selectedExamId ? data.examinations.find((ex) => ex.id === selectedExamId) : undefined) ||
            data.examinations[data.examinations.length - 1];

          const display = {
            student: student?.name || stuName || adm,
            exam: exam?.name || examText,
            subject: subjectName,
            score: Number.isFinite(marksVal) ? `${marksVal}/${maxVal}` : '',
          };

          if (!student) return { rowIndex, data: null, display, error: 'Student not found' };
          if (!exam) return { rowIndex, data: null, display, error: 'Exam not found' };
          if (subjectName.length < 2) return { rowIndex, data: null, display, error: 'Missing Subject' };
          if (!Number.isFinite(maxVal) || maxVal < 1 || maxVal > 1000) {
            return { rowIndex, data: null, display, error: 'Invalid Max Marks' };
          }
          if (!Number.isFinite(marksVal) || marksVal < 0 || marksVal > maxVal) {
            return { rowIndex, data: null, display, error: 'Marks out of range' };
          }

          return {
            rowIndex,
            display,
            data: {
              schoolId,
              examId: exam.id,
              examName: exam.name.slice(0, 120),
              studentId: student.id,
              studentName: student.name.slice(0, 120),
              classId: student.classId,
              sectionId: student.sectionId,
              subjectName,
              marksObtained: marksVal,
              maxMarks: maxVal,
              remarks: remarks || undefined,
            },
          };
        }}
        onImport={async (items) => {
          const count = await createEntitiesBatch('academicResults', 'res', items, true);
          if (appUser) {
            await createAuditLog({
              schoolId,
              actorName: appUser.displayName,
              actorRole: appUser.role,
              module: 'Academics',
              action: 'MARKS_CSV_IMPORT',
              summary: `Imported ${count} assessment marks via CSV.`,
            });
          }
          await refreshData();
          showToast(`Imported ${count} mark record${count === 1 ? '' : 's'}.`);
          return count;
        }}
      />
    </div>
  );
};
