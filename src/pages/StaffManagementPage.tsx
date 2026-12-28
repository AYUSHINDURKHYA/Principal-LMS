import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Check,
  Download,
  Edit2,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { SlideOverDrawer } from '../components/SlideOverDrawer';
import { CsvImportModal, type CsvValidatedRow } from '../components/CsvImportModal';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatedTabs, ModernChartTooltip, ModuleSkeleton } from '../components/ui/VisualKit';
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
  AcademicTask,
  AcademicTaskStatus,
  AcademicTaskType,
  AttendanceStatus,
  LeaveRequest,
  LeaveType,
  StaffMember,
} from '../types/models';
import { getEffectiveTaskStatus } from '../utils/analytics';
import { daysBetween, downloadCSV, formatDisplayDate, todayISO } from '../utils/formatters';
import { findCellValue } from '../utils/csvParser';

type StaffTab = 'directory' | 'attendance' | 'leave' | 'substitutes' | 'tasks';

export const StaffManagementPage: React.FC = () => {
  const { appUser, activeSchool } = useAuth();
  const { data, loading, refreshData } = useSchoolData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [staffCsvOpen, setStaffCsvOpen] = useState(false);
  const [selectedLeave, setSelectedLeave] = useState<LeaveRequest | null>(null);

  const initialTab = (searchParams.get('tab') as StaffTab) || 'directory';
  const [activeTab, setActiveTab] = useState<StaffTab>(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab') as StaffTab | null;
    if (t && ['directory', 'attendance', 'leave', 'substitutes', 'tasks'].includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  const switchTab = (tab: StaffTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const canManageStaff = appUser?.role === 'school_admin' || appUser?.role === 'principal';
  const schoolId = activeSchool?.id || '';

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'teaching' | 'non_teaching'>('all');
  const [deptFilter, setDeptFilter] = useState('all');

  // Staff Modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [staffForm, setStaffForm] = useState({
    employeeCode: '',
    name: '',
    category: 'teaching' as 'teaching' | 'non_teaching',
    designation: '',
    department: '',
    email: '',
    phone: '',
    assignedClassesText: '',
    subjectsText: '',
    joinDate: todayISO(),
    status: 'active' as 'active' | 'on_leave' | 'inactive',
  });
  const [saving, setSaving] = useState(false);

  // Staff Attendance state (active & on_leave staff only — matches Dashboard)
  const activeStaffForAttendance = useMemo(
    () => data.staff.filter((s) => s.status !== 'inactive'),
    [data.staff]
  );
  const [attDate, setAttDate] = useState(todayISO());
  const [attDraft, setAttDraft] = useState<
    Record<string, { status: AttendanceStatus; arrivalTime: string; remarks: string }>
  >({});

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; arrivalTime: string; remarks: string }> = {};
    for (const stf of activeStaffForAttendance) {
      const existing = data.attendance.find(
        (a) => a.entityType === 'staff' && a.entityId === stf.id && a.date === attDate
      );
      next[stf.id] = {
        status: existing?.status || 'present',
        arrivalTime: existing?.arrivalTime || '08:00',
        remarks: existing?.remarks || '',
      };
    }
    setAttDraft(next);
  }, [activeStaffForAttendance, data.attendance, attDate]);

  // Leave Modal & Review state
  const [leaveFilter, setLeaveFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    staffId: '',
    leaveType: 'Casual' as LeaveType,
    startDate: todayISO(),
    endDate: todayISO(),
    reason: '',
    supportingInfo: '',
  });
  const [reviewingLeave, setReviewingLeave] = useState<LeaveRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approved' | 'rejected'>('approved');
  const [reviewNotes, setReviewNotes] = useState('');

  // Substitute Modal state
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subForm, setSubForm] = useState({
    date: todayISO(),
    absentStaffId: '',
    substituteStaffId: '',
    classId: '',
    sectionId: '',
    period: 'Period 1 (08:20 - 09:05)',
    subjectName: '',
    notes: '',
  });

  // Academic Task Modal state
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'all' | AcademicTaskStatus>('all');
  const [taskForm, setTaskForm] = useState({
    staffId: '',
    taskType: 'Lesson Plan' as AcademicTaskType,
    title: '',
    classId: '',
    subjectName: '',
    dueDate: todayISO(),
    remarks: '',
  });

  const departments = useMemo(
    () => Array.from(new Set(data.staff.map((s) => s.department).filter(Boolean))).sort(),
    [data.staff]
  );

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.staff.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (deptFilter !== 'all' && s.department !== deptFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.employeeCode.toLowerCase().includes(q) &&
        !s.designation.toLowerCase().includes(q) &&
        !s.department.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.staff, search, categoryFilter, deptFilter]);

  const classMap = useMemo(() => new Map(data.classes.map((c) => [c.id, c.name])), [data.classes]);
  const sectionMap = useMemo(() => new Map(data.sections.map((s) => [s.id, s.name])), [data.sections]);

  // Handlers: Staff CRUD
  const openAddStaff = () => {
    setEditingStaff(null);
    setStaffForm({
      employeeCode: `EMP-${Math.floor(100 + Math.random() * 899)}`,
      name: '',
      category: 'teaching',
      designation: '',
      department: 'Mathematics',
      email: '',
      phone: '',
      assignedClassesText: '',
      subjectsText: '',
      joinDate: todayISO(),
      status: 'active',
    });
    setStaffModalOpen(true);
  };

  const openEditStaff = (s: StaffMember) => {
    setEditingStaff(s);
    setStaffForm({
      employeeCode: s.employeeCode,
      name: s.name,
      category: s.category,
      designation: s.designation,
      department: s.department,
      email: s.email || '',
      phone: s.phone || '',
      assignedClassesText: (s.assignedClasses || []).join(', '),
      subjectsText: (s.subjects || []).join(', '),
      joinDate: s.joinDate || todayISO(),
      status: s.status,
    });
    setStaffModalOpen(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    setSaving(true);
    try {
      const assignedClasses = staffForm.assignedClassesText
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
        .slice(0, 25);
      const subjects = staffForm.subjectsText
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
        .slice(0, 20);

      const payload = {
        employeeCode: staffForm.employeeCode.trim(),
        name: staffForm.name.trim(),
        category: staffForm.category,
        designation: staffForm.designation.trim(),
        department: staffForm.department.trim(),
        email: staffForm.email.trim(),
        phone: staffForm.phone.trim(),
        assignedClasses,
        subjects,
        joinDate: staffForm.joinDate,
        status: staffForm.status,
      };

      if (editingStaff) {
        await updateEntityDoc('staff', editingStaff.id, payload);
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Staff Management',
          action: 'STAFF_UPDATED',
          summary: `Updated profile for ${payload.name} (${payload.employeeCode}).`,
          targetId: editingStaff.id,
        });
        showToast('Staff profile updated.');
      } else {
        const newId = await createEntityDoc('staff', 'stf', { ...payload, schoolId });
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Staff Management',
          action: 'STAFF_CREATED',
          summary: `Added staff member ${payload.name} (${payload.designation}).`,
          targetId: newId,
        });
        showToast('Staff member added to directory.');
      }
      setStaffModalOpen(false);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save staff member.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStaff = async (s: StaffMember) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('staff', s.id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Staff Management',
        action: 'STAFF_DELETED',
        summary: `Removed staff record for ${s.name} (${s.employeeCode}).`,
        targetId: s.id,
      });
      showToast(`Removed ${s.name} from staff directory.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete staff member.', 'error');
    }
  };

  // Handlers: Staff Attendance
  const handleSaveStaffAttendance = async () => {
    if (!schoolId || !appUser || activeStaffForAttendance.length === 0) return;
    setSaving(true);
    try {
      const entries = activeStaffForAttendance.map((stf) => {
        const existing = data.attendance.find(
          (a) => a.entityType === 'staff' && a.entityId === stf.id && a.date === attDate
        );
        const draft = attDraft[stf.id] || { status: 'present' as AttendanceStatus, arrivalTime: '08:00', remarks: '' };
        return {
          id: existing ? existing.id : `${stf.id}_${attDate}`,
          exists: Boolean(existing),
          schoolId,
          entityType: 'staff' as const,
          entityId: stf.id,
          entityName: stf.name,
          department: stf.department,
          date: attDate,
          status: draft.status,
          arrivalTime: draft.status === 'absent' ? '' : draft.arrivalTime,
          remarks: draft.remarks,
        };
      });
      await saveAttendanceBatch(entries);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Staff Attendance',
        action: 'ATTENDANCE_SAVED',
        summary: `Recorded staff attendance for ${attDate} (${entries.length} staff members).`,
      });
      showToast(`Staff attendance saved for ${formatDisplayDate(attDate)}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save staff attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Handlers: Leave Application & Approval
  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    const stf = data.staff.find((s) => s.id === leaveForm.staffId);
    if (!stf) {
      showToast('Please select a staff member.', 'error');
      return;
    }
    const diff = daysBetween(leaveForm.startDate, leaveForm.endDate);
    if (diff < 0) {
      showToast('End date cannot be earlier than start date.', 'error');
      return;
    }
    setSaving(true);
    try {
      const daysCount = diff + 1;
      const newId = await createEntityDoc('leaveRequests', 'lv', {
        schoolId,
        staffId: stf.id,
        staffName: stf.name,
        department: stf.department,
        leaveType: leaveForm.leaveType,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        daysCount,
        reason: leaveForm.reason.trim(),
        supportingInfo: leaveForm.supportingInfo.trim(),
        status: 'pending',
        createdBy: appUser.uid,
      });
      await createSchoolNotification({
        schoolId,
        title: `New Leave Application: ${stf.name}`,
        message: `${daysCount} day(s) ${leaveForm.leaveType} leave starting ${leaveForm.startDate}.`,
        category: 'leave',
        severity: 'warning',
        targetRoles: ['school_admin', 'principal'],
        linkPath: '/staff?tab=leave',
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Leave Management',
        action: 'LEAVE_APPLIED',
        summary: `Submitted ${daysCount}d ${leaveForm.leaveType} leave request for ${stf.name}.`,
        targetId: newId,
      });
      setLeaveModalOpen(false);
      showToast('Leave application submitted for Principal approval.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit leave request.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLeaveReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingLeave || !schoolId || !appUser) return;
    setSaving(true);
    try {
      await updateEntityDoc('leaveRequests', reviewingLeave.id, {
        status: reviewDecision,
        reviewedBy: appUser.uid,
        reviewNotes: reviewNotes.trim() || (reviewDecision === 'approved' ? 'Approved by Principal.' : 'Declined by Principal.'),
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Leave Management',
        action: reviewDecision === 'approved' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
        summary: `${reviewDecision === 'approved' ? 'Approved' : 'Rejected'} ${reviewingLeave.staffName}'s leave (${reviewingLeave.startDate} to ${reviewingLeave.endDate}).`,
        targetId: reviewingLeave.id,
      });
      const approvedStaffId = reviewingLeave.staffId;
      const startDate = reviewingLeave.startDate;
      setReviewingLeave(null);
      setReviewNotes('');
      showToast(`Leave request ${reviewDecision}.`);
      await refreshData();
      if (reviewDecision === 'approved') {
        setSubForm((prev) => ({ ...prev, absentStaffId: approvedStaffId, date: startDate }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update leave status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Handlers: Substitute Allocation
  const handleCreateSubstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    const absent = data.staff.find((s) => s.id === subForm.absentStaffId);
    const sub = data.staff.find((s) => s.id === subForm.substituteStaffId);
    if (!absent || !sub || !subForm.classId) {
      showToast('Please select absent teacher, substitute teacher, and class.', 'error');
      return;
    }
    if (absent.id === sub.id) {
      showToast('Substitute teacher must be different from the absent teacher.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = await createEntityDoc('substituteAssignments', 'subasg', {
        schoolId,
        date: subForm.date,
        absentStaffId: absent.id,
        absentStaffName: absent.name,
        substituteStaffId: sub.id,
        substituteStaffName: sub.name,
        classId: subForm.classId,
        sectionId: subForm.sectionId || undefined,
        period: subForm.period.trim(),
        subjectName: subForm.subjectName.trim(),
        status: 'assigned',
        notes: subForm.notes.trim(),
        assignedBy: appUser.uid,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Substitute Allocation',
        action: 'SUBSTITUTE_ASSIGNED',
        summary: `Assigned ${sub.name} to cover ${absent.name} (${classMap.get(subForm.classId) || 'Class'}, ${subForm.period}).`,
        targetId: id,
      });
      setSubModalOpen(false);
      showToast('Substitute teacher assigned.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to assign substitute.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSubstituteStatus = async (
    id: string,
    status: 'completed' | 'cancelled',
    summaryLabel: string
  ) => {
    if (!schoolId || !appUser) return;
    try {
      await updateEntityDoc('substituteAssignments', id, { status });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Substitute Allocation',
        action: status === 'completed' ? 'SUBSTITUTE_COMPLETED' : 'SUBSTITUTE_CANCELLED',
        summary: `Marked substitute assignment (${summaryLabel}) as ${status}.`,
        targetId: id,
      });
      showToast(`Substitute slot marked ${status}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update substitute assignment.', 'error');
    }
  };

  const handleDeleteSubstitute = async (id: string, summaryLabel: string) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('substituteAssignments', id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Substitute Allocation',
        action: 'SUBSTITUTE_DELETED',
        summary: `Deleted substitute assignment (${summaryLabel}).`,
        targetId: id,
      });
      showToast('Substitute assignment deleted.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete substitute assignment.', 'error');
    }
  };

  // Handlers: Academic Tasks
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    const stf = data.staff.find((s) => s.id === taskForm.staffId);
    if (!stf) {
      showToast('Select a teacher for this academic task.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = await createEntityDoc('academicTasks', 'tsk', {
        schoolId,
        staffId: stf.id,
        staffName: stf.name,
        department: stf.department,
        taskType: taskForm.taskType,
        title: taskForm.title.trim(),
        classId: taskForm.classId || undefined,
        subjectName: taskForm.subjectName.trim(),
        dueDate: taskForm.dueDate,
        status: 'pending',
        remarks: taskForm.remarks.trim(),
        createdBy: appUser.uid,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Academic Tasks',
        action: 'TASK_ASSIGNED',
        summary: `Assigned ${taskForm.taskType} "${taskForm.title.trim()}" to ${stf.name} (due ${taskForm.dueDate}).`,
        targetId: id,
      });
      setTaskModalOpen(false);
      showToast('Academic responsibility assigned.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create task.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateTaskStatus = async (task: AcademicTask, status: AcademicTaskStatus) => {
    if (!schoolId || !appUser) return;
    try {
      await updateEntityDoc('academicTasks', task.id, { status });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Academic Tasks',
        action: 'TASK_STATUS_UPDATED',
        summary: `Updated "${task.title}" (${task.staffName}) to ${status}.`,
        targetId: task.id,
      });
      showToast(`Task marked as ${status}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update task status.', 'error');
    }
  };

  const handleDeleteTask = async (task: AcademicTask) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('academicTasks', task.id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Academic Tasks',
        action: 'TASK_DELETED',
        summary: `Deleted academic task "${task.title}" (${task.staffName}).`,
        targetId: task.id,
      });
      showToast('Academic task deleted.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete task.', 'error');
    }
  };

  const filteredLeaves = useMemo(() => {
    return data.leaveRequests
      .filter((l) => (leaveFilter === 'all' ? true : l.status === leaveFilter))
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, [data.leaveRequests, leaveFilter]);

  const today = todayISO();
  const filteredTasks = useMemo(() => {
    return data.academicTasks
      .filter((t) => (taskFilter === 'all' ? true : getEffectiveTaskStatus(t, today) === taskFilter))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [data.academicTasks, taskFilter, today]);

  const exportStaffCSV = () => {
    downloadCSV(
      `Staff_Directory_${todayISO()}.csv`,
      ['Employee Code', 'Name', 'Category', 'Designation', 'Department', 'Email', 'Phone', 'Status'],
      filteredStaff.map((s) => [
        s.employeeCode,
        s.name,
        s.category,
        s.designation,
        s.department,
        s.email || '',
        s.phone || '',
        s.status,
      ])
    );
    showToast('Staff directory exported as CSV.');
  };

  const tabs: { key: StaffTab; label: string; count?: number }[] = [
    { key: 'directory', label: 'Staff Directory', count: data.staff.length },
    { key: 'attendance', label: 'Daily Attendance & Late' },
    {
      key: 'leave',
      label: 'Leave & Approvals',
      count: data.leaveRequests.filter((l) => l.status === 'pending').length,
    },
    { key: 'substitutes', label: 'Substitute Allocation', count: data.substituteAssignments.length },
    { key: 'tasks', label: 'Lesson Plans & Tasks', count: data.academicTasks.length },
  ];

  return (
    <div className="space-y-5">
      {/* Segmented Navigation Bar */}
      <div className="surface-card rounded-2xl p-1.5">
        <AnimatedTabs
          layoutId="staff-module-tabs"
          activeKey={activeTab}
          onChange={(key) => switchTab(key)}
          tabs={tabs.map((tab) => ({
            key: tab.key,
            label: tab.label,
            badge: tab.count,
          }))}
        />
      </div>

      {/* TAB 1: STAFF DIRECTORY */}
      {loading && data.staff.length === 0 ? (
        <ModuleSkeleton cards={4} rows={5} />
      ) : null}
      {activeTab === 'directory' && !(loading && data.staff.length === 0) && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-3">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 flex-1">
              <div className="relative col-span-2 sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search staff name, code, role..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | 'teaching' | 'non_teaching')}
                className="w-full sm:w-auto px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Categories</option>
                <option value="teaching">Teaching Staff</option>
                <option value="non_teaching">Non-Teaching Staff</option>
              </select>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="w-full sm:w-auto px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={exportStaffCSV}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              {canManageStaff && (
                <>
                  <button
                    type="button"
                    onClick={() => setStaffCsvOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import CSV
                  </button>
                  <button
                    type="button"
                    onClick={openAddStaff}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add Staff Member
                  </button>
                </>
              )}
            </div>
          </div>

          {filteredStaff.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No staff records match your current filters.
            </div>
          ) : (
            <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Code &amp; Name</th>
                    <th className="py-3 px-4">Designation / Dept</th>
                    <th className="py-3 px-4">Classes &amp; Subjects</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Status</th>
                    {canManageStaff && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredStaff.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        <div className="text-slate-500 font-display tabular-nums">
                          {s.employeeCode} · {s.category === 'teaching' ? 'Teaching' : 'Non-Teaching'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{s.designation}</div>
                        <div className="text-slate-500">{s.department}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {s.assignedClasses && s.assignedClasses.length > 0
                          ? `${s.assignedClasses.join(', ')}${s.subjects?.length ? ` · ${s.subjects.join(', ')}` : ''}`
                          : 'Administrative / Support'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{s.phone || '—'}</div>
                        <div className="text-slate-400">{s.email || ''}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            s.status === 'active'
                              ? 'text-emerald-700'
                              : s.status === 'on_leave'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {s.status === 'active' ? 'Active' : s.status === 'on_leave' ? 'On Leave' : 'Inactive'}
                        </span>
                      </td>
                      {canManageStaff && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditStaff(s)}
                            className="p-1.5 text-slate-500 hover:text-teal-700"
                            title="Edit staff profile"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStaff(s)}
                            className="p-1.5 text-slate-500 hover:text-red-700 ml-1"
                            title="Delete staff profile"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {filteredStaff.map((s) => (
                <div key={s.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">{s.name}</div>
                      <div className="text-[11px] text-slate-500 font-display tabular-nums">
                        {s.employeeCode} · {s.category === 'teaching' ? 'Teaching' : 'Non-Teaching'}
                      </div>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        s.status === 'active'
                          ? 'text-emerald-700'
                          : s.status === 'on_leave'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {s.status === 'active' ? 'Active' : s.status === 'on_leave' ? 'On Leave' : 'Inactive'}
                    </span>
                  </div>
                  <div className="text-slate-700">
                    {s.designation} · <span className="text-slate-500">{s.department}</span>
                  </div>
                  {(s.phone || s.email) && (
                    <div className="text-[11px] text-slate-500">
                      {[s.phone, s.email].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  {canManageStaff && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditStaff(s)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStaff(s)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: DAILY STAFF ATTENDANCE & LATE ARRIVALS */}
      {activeTab === 'attendance' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Attendance Date</label>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="px-3 py-1.5 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div className="text-xs text-slate-600 pt-4 tabular-nums">
                Present: <strong>{Object.values(attDraft).filter((d) => d.status === 'present').length}</strong> · Late:{' '}
                <strong className="text-amber-700">
                  {Object.values(attDraft).filter((d) => d.status === 'late').length}
                </strong>{' '}
                · Absent:{' '}
                <strong className="text-red-700">
                  {Object.values(attDraft).filter((d) => d.status === 'absent').length}
                </strong>
              </div>
            </div>

            {canManageStaff && (
              <button
                type="button"
                disabled={saving || activeStaffForAttendance.length === 0}
                onClick={() => void handleSaveStaffAttendance()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Staff Attendance'}
              </button>
            )}
          </div>

          {activeStaffForAttendance.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No active staff members found. Add staff in the directory to mark daily attendance.
            </div>
          ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Arrival Time</th>
                  <th className="py-3 px-4">Remarks / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {activeStaffForAttendance.map((stf) => {
                  const row = attDraft[stf.id] || { status: 'present', arrivalTime: '08:00', remarks: '' };
                  return (
                    <tr key={stf.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{stf.name}</div>
                        <div className="text-slate-500">{stf.designation}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{stf.department}</td>
                      <td className="py-2.5 px-4">
                        <div className="inline-flex gap-1">
                          {(['present', 'late', 'absent', 'half_day'] as AttendanceStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={!canManageStaff}
                              onClick={() =>
                                setAttDraft((prev) => ({
                                  ...prev,
                                  [stf.id]: { ...row, status: st },
                                }))
                              }
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                                row.status === st
                                  ? st === 'present'
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : st === 'absent'
                                    ? 'bg-red-700 text-white border-red-700'
                                    : 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {st === 'half_day' ? 'Half Day' : st.charAt(0).toUpperCase() + st.slice(1)}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="time"
                          disabled={!canManageStaff || row.status === 'absent'}
                          value={row.status === 'absent' ? '' : row.arrivalTime}
                          onChange={(e) =>
                            setAttDraft((prev) => ({
                              ...prev,
                              [stf.id]: { ...row, arrivalTime: e.target.value },
                            }))
                          }
                          className="px-2 py-1 text-xs font-display tabular-nums border border-slate-300 rounded bg-white disabled:bg-slate-100"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            disabled={!canManageStaff}
                            placeholder="Late arrival note or absence reason..."
                            value={row.remarks}
                            onChange={(e) =>
                              setAttDraft((prev) => ({
                                ...prev,
                                [stf.id]: { ...row, remarks: e.target.value },
                              }))
                            }
                            className="flex-1 min-w-[160px] px-2.5 py-1 text-xs border border-slate-300 rounded"
                          />
                          {canManageStaff && row.status === 'absent' && stf.category === 'teaching' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSubForm((p) => ({ ...p, date: attDate, absentStaffId: stf.id }));
                                setSubModalOpen(true);
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded whitespace-nowrap"
                            >
                              Assign Substitute
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-slate-200 text-xs">
            {activeStaffForAttendance.map((stf) => {
              const row = attDraft[stf.id] || { status: 'present', arrivalTime: '08:00', remarks: '' };
              return (
                <div key={stf.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">{stf.name}</div>
                      <div className="text-[11px] text-slate-500">{stf.designation} · {stf.department}</div>
                    </div>
                    {row.status !== 'absent' && (
                      <input
                        type="time"
                        disabled={!canManageStaff}
                        value={row.arrivalTime}
                        onChange={(e) =>
                          setAttDraft((prev) => ({
                            ...prev,
                            [stf.id]: { ...row, arrivalTime: e.target.value },
                          }))
                        }
                        className="px-2 py-1 text-[11px] font-display tabular-nums border border-slate-300 rounded-lg bg-white shrink-0"
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['present', 'late', 'absent', 'half_day'] as AttendanceStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={!canManageStaff}
                        onClick={() =>
                          setAttDraft((prev) => ({
                            ...prev,
                            [stf.id]: { ...row, status: st },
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
                        {st === 'present' ? 'Present' : st === 'late' ? 'Late' : st === 'absent' ? 'Absent' : 'Half'}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      disabled={!canManageStaff}
                      placeholder="Remarks / note..."
                      value={row.remarks}
                      onChange={(e) =>
                        setAttDraft((prev) => ({
                          ...prev,
                          [stf.id]: { ...row, remarks: e.target.value },
                        }))
                      }
                      className="flex-1 px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    {canManageStaff && row.status === 'absent' && stf.category === 'teaching' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSubForm((p) => ({ ...p, date: attDate, absentStaffId: stf.id }));
                          setSubModalOpen(true);
                        }}
                        className="min-h-[38px] px-3 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg whitespace-nowrap"
                      >
                        Substitute
                      </button>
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

      {/* TAB 3: LEAVE APPLICATIONS, APPROVALS & HISTORY */}
      {activeTab === 'leave' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto no-scrollbar max-w-full">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setLeaveFilter(st)}
                  className={`shrink-0 min-h-[36px] sm:min-h-0 px-3 py-1 text-xs font-medium rounded-md capitalize ${
                    leaveFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setLeaveForm({
                  staffId: data.staff[0]?.id || '',
                  leaveType: 'Casual',
                  startDate: todayISO(),
                  endDate: todayISO(),
                  reason: '',
                  supportingInfo: '',
                });
                setLeaveModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              New Leave Application
            </button>
          </div>

          {filteredLeaves.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No leave applications found.</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredLeaves.map((lr) => (
                <div
                  key={lr.id}
                  onClick={() => setSelectedLeave(lr)}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-teal-50/45 transition-colors cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-sm text-slate-900">{lr.staffName}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">{lr.department || 'Staff'}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-slate-800">{lr.leaveType} Leave</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-display tabular-nums text-slate-700">
                        {formatDisplayDate(lr.startDate)} to {formatDisplayDate(lr.endDate)} ({lr.daysCount}d)
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{lr.reason}</p>
                    {lr.supportingInfo && (
                      <p className="text-xs text-slate-500">Supporting note: {lr.supportingInfo}</p>
                    )}
                    {lr.reviewNotes && (
                      <p className="text-xs text-slate-600 font-medium">Review decision: {lr.reviewNotes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <span
                      className={`text-xs font-semibold uppercase tracking-wide ${
                        lr.status === 'approved'
                          ? 'text-emerald-700'
                          : lr.status === 'rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {lr.status}
                    </span>

                    {canManageStaff && lr.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingLeave(lr);
                            setReviewDecision('approved');
                            setReviewNotes('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingLeave(lr);
                            setReviewDecision('rejected');
                            setReviewNotes('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}

                    {canManageStaff && lr.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSubForm((p) => ({ ...p, absentStaffId: lr.staffId, date: lr.startDate }));
                          setSubModalOpen(true);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
                      >
                        Allocate Substitute
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: SUBSTITUTE TEACHER ALLOCATION */}
      {activeTab === 'substitutes' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Class &amp; Period Coverage Schedule</h2>
              <p className="text-xs text-slate-500">Cover absent teachers&apos; periods.</p>
            </div>
            {canManageStaff && (
              <button
                type="button"
                onClick={() => {
                  setSubForm({
                    date: todayISO(),
                    absentStaffId: '',
                    substituteStaffId: '',
                    classId: data.classes[0]?.id || '',
                    sectionId: '',
                    period: 'Period 1 (08:20 - 09:05)',
                    subjectName: '',
                    notes: '',
                  });
                  setSubModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Assign Substitute
              </button>
            )}
          </div>

          {/* Teacher Workload & Substitution Fairness Panel */}
          {(() => {
            const teachers = data.staff.filter((s) => s.category === 'teaching' && s.status !== 'inactive');
            if (teachers.length === 0) return null;
            const loadData = teachers
              .map((t) => {
                const covers = data.substituteAssignments.filter(
                  (a) => a.substituteStaffId === t.id && a.status !== 'cancelled'
                ).length;
                const leaves = data.leaveRequests.filter(
                  (l) => l.staffId === t.id && l.status === 'approved'
                ).length;
                return {
                  name: t.name.split(' ')[0],
                  fullName: t.name,
                  covers,
                  leaves,
                };
              })
              .sort((a, b) => b.covers - a.covers);
            const totalCovers = loadData.reduce((s, r) => s + r.covers, 0);
            const avgCovers = loadData.length > 0 ? totalCovers / loadData.length : 0;
            const maxCovers = loadData[0]?.covers || 0;
            const minCovers = loadData[loadData.length - 1]?.covers || 0;
            const spread = maxCovers - minCovers;
            const fairLabel =
              totalCovers === 0
                ? 'No assignments yet'
                : spread <= 1
                ? 'Well Balanced'
                : spread === 2
                ? 'Slight Imbalance'
                : 'Needs Rebalancing';
            const fairClass =
              totalCovers === 0
                ? 'bg-slate-100 text-slate-600 border-slate-200'
                : spread <= 1
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : spread === 2
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-red-50 text-red-700 border-red-200';
            return (
              <div className="p-4 border-b border-slate-200 bg-slate-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Teacher Workload &amp; Substitution Fairness
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Avg {avgCovers.toFixed(1)} covers/teacher · Range {minCovers}–{maxCovers}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${fairClass}`}>
                    {fairLabel}
                  </span>
                </div>
                {totalCovers > 0 && (
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={loadData.slice(0, 10)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                        <Tooltip content={<ModernChartTooltip />} />
                        <Bar dataKey="covers" name="Sub Covers" fill="#0f766e" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="leaves" name="Approved Leaves" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            );
          })()}

          {data.substituteAssignments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No substitute assignments recorded yet.
            </div>
          ) : (
            <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Date &amp; Period</th>
                    <th className="py-3 px-4">Class / Subject</th>
                    <th className="py-3 px-4">Absent Teacher</th>
                    <th className="py-3 px-4">Substitute Assigned</th>
                    <th className="py-3 px-4">Status</th>
                    {canManageStaff && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {[...data.substituteAssignments]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-display tabular-nums text-slate-900">{formatDisplayDate(sub.date)}</div>
                          <div className="text-slate-500">{sub.period}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {classMap.get(sub.classId) || 'Class'}
                            {sub.sectionId ? ` - ${sectionMap.get(sub.sectionId) || ''}` : ''}
                          </div>
                          <div className="text-slate-500">{sub.subjectName}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{sub.absentStaffName}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-teal-800">{sub.substituteStaffName}</div>
                          {sub.notes && <div className="text-slate-500">{sub.notes}</div>}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold capitalize ${
                              sub.status === 'completed'
                                ? 'text-emerald-700'
                                : sub.status === 'cancelled'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        {canManageStaff && (
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            {sub.status === 'assigned' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateSubstituteStatus(
                                      sub.id,
                                      'completed',
                                      `${sub.substituteStaffName} for ${sub.absentStaffName}`
                                    )
                                  }
                                  className="text-emerald-700 hover:underline font-medium"
                                >
                                  Complete
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateSubstituteStatus(
                                      sub.id,
                                      'cancelled',
                                      `${sub.substituteStaffName} for ${sub.absentStaffName}`
                                    )
                                  }
                                  className="text-slate-600 hover:underline font-medium"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteSubstitute(
                                  sub.id,
                                  `${sub.substituteStaffName} for ${sub.absentStaffName}`
                                )
                              }
                              className="text-red-700 hover:underline font-medium"
                            >
                              Delete
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {[...data.substituteAssignments]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((sub) => (
                  <div key={sub.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display tabular-nums text-[11px] text-slate-500">
                          {formatDisplayDate(sub.date)} · {sub.period}
                        </div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {classMap.get(sub.classId) || 'Class'}
                          {sub.sectionId ? ` - ${sectionMap.get(sub.sectionId) || ''}` : ''} · {sub.subjectName}
                        </div>
                      </div>
                      <span
                        className={`font-semibold capitalize shrink-0 ${
                          sub.status === 'completed'
                            ? 'text-emerald-700'
                            : sub.status === 'cancelled'
                            ? 'text-slate-500'
                            : 'text-amber-700'
                        }`}
                      >
                        {sub.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      <span className="font-semibold text-teal-800">{sub.substituteStaffName}</span> covering for {sub.absentStaffName}
                    </div>
                    {canManageStaff && (
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {sub.status === 'assigned' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateSubstituteStatus(
                                  sub.id,
                                  'completed',
                                  `${sub.substituteStaffName} for ${sub.absentStaffName}`
                                )
                              }
                              className="min-h-[36px] px-3 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateSubstituteStatus(
                                  sub.id,
                                  'cancelled',
                                  `${sub.substituteStaffName} for ${sub.absentStaffName}`
                                )
                              }
                              className="min-h-[36px] px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteSubstitute(
                              sub.id,
                              `${sub.substituteStaffName} for ${sub.absentStaffName}`
                            )
                          }
                          className="min-h-[36px] px-3 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
            </>
          )}
        </section>
      )}

      {/* TAB 5: LESSON PLANS & ACADEMIC TASK TRACKING */}
      {activeTab === 'tasks' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto no-scrollbar max-w-full">
              {(['all', 'pending', 'overdue', 'submitted', 'verified'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTaskFilter(st)}
                  className={`shrink-0 min-h-[36px] sm:min-h-0 px-3 py-1 text-xs font-medium rounded-md capitalize ${
                    taskFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setTaskForm({
                  staffId: data.staff.find((s) => s.category === 'teaching')?.id || '',
                  taskType: 'Lesson Plan',
                  title: '',
                  classId: data.classes[0]?.id || '',
                  subjectName: data.subjects[0]?.name || '',
                  dueDate: todayISO(),
                  remarks: '',
                });
                setTaskModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Assign Academic Task
            </button>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No academic tasks match this filter.</div>
          ) : (
            <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Type &amp; Title</th>
                    <th className="py-3 px-4">Assigned Teacher</th>
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Workflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredTasks.map((t) => {
                    const effectiveStatus = getEffectiveTaskStatus(t, today);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{t.title}</div>
                          <div className="text-slate-500">
                            {t.taskType}
                            {t.classId ? ` · ${classMap.get(t.classId) || ''}` : ''}
                            {t.subjectName ? ` · ${t.subjectName}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{t.staffName}</td>
                        <td className="py-3 px-4 font-display tabular-nums text-slate-700">
                          {formatDisplayDate(t.dueDate)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold capitalize ${
                              effectiveStatus === 'verified'
                                ? 'text-emerald-700'
                                : effectiveStatus === 'overdue'
                                ? 'text-red-700'
                                : effectiveStatus === 'submitted'
                                ? 'text-teal-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {effectiveStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          {(effectiveStatus === 'pending' || effectiveStatus === 'overdue') && (
                            <button
                              type="button"
                              onClick={() => void handleUpdateTaskStatus(t, 'submitted')}
                              className="text-teal-700 hover:underline font-medium"
                            >
                              Mark Submitted
                            </button>
                          )}
                          {canManageStaff && effectiveStatus === 'submitted' && (
                            <button
                              type="button"
                              onClick={() => void handleUpdateTaskStatus(t, 'verified')}
                              className="text-emerald-700 hover:underline font-medium"
                            >
                              Verify
                            </button>
                          )}
                          {canManageStaff && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteTask(t)}
                              className="text-red-700 hover:underline font-medium"
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {filteredTasks.map((t) => {
                const effectiveStatus = getEffectiveTaskStatus(t, today);
                return (
                  <div key={t.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900">{t.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.taskType}
                          {t.classId ? ` · ${classMap.get(t.classId) || ''}` : ''}
                          {t.subjectName ? ` · ${t.subjectName}` : ''}
                        </div>
                      </div>
                      <span
                        className={`font-semibold capitalize shrink-0 ${
                          effectiveStatus === 'verified'
                            ? 'text-emerald-700'
                            : effectiveStatus === 'overdue'
                            ? 'text-red-700'
                            : effectiveStatus === 'submitted'
                            ? 'text-teal-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {effectiveStatus}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>{t.staffName}</span>
                      <span className="font-display tabular-nums">{formatDisplayDate(t.dueDate)}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {(effectiveStatus === 'pending' || effectiveStatus === 'overdue') && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateTaskStatus(t, 'submitted')}
                          className="min-h-[36px] px-3 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg"
                        >
                          Mark Submitted
                        </button>
                      )}
                      {canManageStaff && effectiveStatus === 'submitted' && (
                        <button
                          type="button"
                          onClick={() => void handleUpdateTaskStatus(t, 'verified')}
                          className="min-h-[36px] px-3 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                        >
                          Verify
                        </button>
                      )}
                      {canManageStaff && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteTask(t)}
                          className="min-h-[36px] px-3 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg"
                        >
                          Delete
                        </button>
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

      {/* Modal: Add / Edit Staff */}
      <Modal
        open={staffModalOpen}
        title={editingStaff ? 'Edit Staff Profile' : 'Add Staff Member'}
        onClose={() => setStaffModalOpen(false)}
      >
        <form onSubmit={handleSaveStaff} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Employee Code *</label>
              <input
                required
                value={staffForm.employeeCode}
                onChange={(e) => setStaffForm({ ...staffForm, employeeCode: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                required
                minLength={2}
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Category *</label>
              <select
                value={staffForm.category}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, category: e.target.value as 'teaching' | 'non_teaching' })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="teaching">Teaching Staff</option>
                <option value="non_teaching">Non-Teaching Staff</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department *</label>
              <input
                required
                value={staffForm.department}
                onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Designation *</label>
              <input
                required
                value={staffForm.designation}
                onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={staffForm.status}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, status: e.target.value as 'active' | 'on_leave' | 'inactive' })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                value={staffForm.phone}
                onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Classes (comma separated)</label>
              <input
                placeholder="Class 9, Class 10"
                value={staffForm.assignedClassesText}
                onChange={(e) => setStaffForm({ ...staffForm, assignedClassesText: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subjects (comma separated)</label>
              <input
                placeholder="Mathematics, Physics"
                value={staffForm.subjectsText}
                onChange={(e) => setStaffForm({ ...staffForm, subjectsText: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Staff Profile'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: New Leave Application */}
      <Modal open={leaveModalOpen} title="Submit Staff Leave Application" onClose={() => setLeaveModalOpen(false)}>
        <form onSubmit={handleSubmitLeave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Member *</label>
              <select
                required
                value={leaveForm.staffId}
                onChange={(e) => setLeaveForm({ ...leaveForm, staffId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select staff...</option>
                {data.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.department})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Leave Type *</label>
              <select
                value={leaveForm.leaveType}
                onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value as LeaveType })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(['Casual', 'Medical', 'Earned', 'Emergency', 'Official Duty'] as LeaveType[]).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date *</label>
              <input
                type="date"
                required
                value={leaveForm.startDate}
                onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Date *</label>
              <input
                type="date"
                required
                value={leaveForm.endDate}
                onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason *</label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Supporting Details / Handover Note</label>
            <input
              value={leaveForm.supportingInfo}
              onChange={(e) => setLeaveForm({ ...leaveForm, supportingInfo: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Approve / Reject Leave */}
      <Modal
        open={Boolean(reviewingLeave)}
        title={reviewDecision === 'approved' ? 'Approve Leave Request' : 'Reject Leave Request'}
        subtitle={reviewingLeave ? `${reviewingLeave.staffName} · ${reviewingLeave.startDate} to ${reviewingLeave.endDate}` : ''}
        onClose={() => setReviewingLeave(null)}
        size="md"
      >
        <form onSubmit={handleLeaveReviewSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Principal Review Notes</label>
            <textarea
              rows={3}
              placeholder="Add approval instructions or reason for decline..."
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewingLeave(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`px-4 py-2 text-xs font-medium text-white rounded-lg ${
                reviewDecision === 'approved' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              {saving ? 'Updating...' : reviewDecision === 'approved' ? 'Confirm Approval' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Assign Substitute Teacher */}
      <Modal open={subModalOpen} title="Assign Substitute Teacher" onClose={() => setSubModalOpen(false)}>
        <form onSubmit={handleCreateSubstitute} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
              <input
                type="date"
                required
                value={subForm.date}
                onChange={(e) => setSubForm({ ...subForm, date: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Period *</label>
              <input
                required
                value={subForm.period}
                onChange={(e) => setSubForm({ ...subForm, period: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Absent Teacher *</label>
              <select
                required
                value={subForm.absentStaffId}
                onChange={(e) => setSubForm({ ...subForm, absentStaffId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select absent teacher...</option>
                {data.staff.filter((s) => s.category === 'teaching').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.department})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Substitute Teacher *</label>
              <select
                required
                value={subForm.substituteStaffId}
                onChange={(e) => setSubForm({ ...subForm, substituteStaffId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select covering teacher...</option>
                {data.staff.filter((s) => s.category === 'teaching').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.department})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                required
                value={subForm.classId}
                onChange={(e) => setSubForm({ ...subForm, classId: e.target.value, sectionId: '' })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
              <select
                value={subForm.sectionId}
                onChange={(e) => setSubForm({ ...subForm, sectionId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All / Optional</option>
                {data.sections
                  .filter((s) => !subForm.classId || s.classId === subForm.classId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      Section {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
              <input
                required
                minLength={2}
                maxLength={100}
                placeholder="e.g., Mathematics"
                value={subForm.subjectName}
                onChange={(e) => setSubForm({ ...subForm, subjectName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Classroom Instructions</label>
              <input
                value={subForm.notes}
                onChange={(e) => setSubForm({ ...subForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setSubModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Assigning...' : 'Save Substitute Assignment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Assign Academic Task */}
      <Modal open={taskModalOpen} title="Assign Lesson Plan / Academic Task" onClose={() => setTaskModalOpen(false)}>
        <form onSubmit={handleCreateTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teacher *</label>
              <select
                required
                value={taskForm.staffId}
                onChange={(e) => setTaskForm({ ...taskForm, staffId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select teacher...</option>
                {data.staff.filter((s) => s.category === 'teaching').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Task Type *</label>
              <select
                value={taskForm.taskType}
                onChange={(e) => setTaskForm({ ...taskForm, taskType: e.target.value as AcademicTaskType })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(['Lesson Plan', 'Marks Entry', 'Report Card', 'Syllabus Review'] as AcademicTaskType[]).map((tt) => (
                  <option key={tt} value={tt}>
                    {tt}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Task Title *</label>
              <input
                required
                minLength={2}
                placeholder="e.g., Term 2 Science Lesson Plan Submission"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                value={taskForm.classId}
                onChange={(e) => setTaskForm({ ...taskForm, classId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Optional</option>
                {data.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date *</label>
              <input
                type="date"
                required
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Creating...' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Slide-Over Detail Drawer: Leave Request */}
      <SlideOverDrawer
        open={Boolean(selectedLeave)}
        onClose={() => setSelectedLeave(null)}
        title={selectedLeave?.staffName || 'Leave Request'}
        subtitle={
          selectedLeave
            ? `${selectedLeave.department || 'Staff'} · ${selectedLeave.leaveType} Leave`
            : undefined
        }
        badge={
          selectedLeave ? (
            <span
              className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                selectedLeave.status === 'approved'
                  ? 'bg-emerald-100 text-emerald-800'
                  : selectedLeave.status === 'rejected'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {selectedLeave.status}
            </span>
          ) : null
        }
        footer={
          selectedLeave ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {canManageStaff && selectedLeave.status === 'pending' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const lr = selectedLeave;
                      setSelectedLeave(null);
                      setReviewingLeave(lr);
                      setReviewDecision('rejected');
                      setReviewNotes('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-xl cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lr = selectedLeave;
                      setSelectedLeave(null);
                      setReviewingLeave(lr);
                      setReviewDecision('approved');
                      setReviewNotes('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve
                  </button>
                </>
              )}
              {canManageStaff && selectedLeave.status === 'approved' && (
                <button
                  type="button"
                  onClick={() => {
                    const lr = selectedLeave;
                    setSelectedLeave(null);
                    setSubForm((p) => ({ ...p, absentStaffId: lr.staffId, date: lr.startDate }));
                    setSubModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
                >
                  Allocate Substitute
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {selectedLeave && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                <div className="text-[11px] text-slate-400">From</div>
                <div className="font-display tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatDisplayDate(selectedLeave.startDate)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                <div className="text-[11px] text-slate-400">To</div>
                <div className="font-display tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatDisplayDate(selectedLeave.endDate)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                <div className="text-[11px] text-slate-400">Duration</div>
                <div className="font-display tabular-nums font-semibold text-teal-700 mt-0.5">
                  {selectedLeave.daysCount} day{selectedLeave.daysCount === 1 ? '' : 's'}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/70 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Reason
              </div>
              <p className="text-sm text-slate-900 leading-relaxed">{selectedLeave.reason}</p>
            </div>

            {selectedLeave.supportingInfo && (
              <div className="p-3.5 rounded-xl bg-white border border-slate-200/80 space-y-1">
                <div className="text-[11px] font-semibold text-slate-500">Supporting Info</div>
                <p className="text-slate-700 leading-relaxed">{selectedLeave.supportingInfo}</p>
              </div>
            )}

            {selectedLeave.reviewNotes && (
              <div className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200/70 space-y-1">
                <div className="text-[11px] font-semibold text-teal-800">Principal Review Note</div>
                <p className="text-slate-800 leading-relaxed">{selectedLeave.reviewNotes}</p>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-white border border-slate-200/80 space-y-2">
              <div className="text-[11px] font-semibold text-slate-500">
                Substitute Coverage on Leave Dates
              </div>
              {data.substituteAssignments.filter(
                (sub) =>
                  sub.absentStaffId === selectedLeave.staffId &&
                  sub.date >= selectedLeave.startDate &&
                  sub.date <= selectedLeave.endDate
              ).length === 0 ? (
                <p className="text-slate-500">No substitute assigned yet.</p>
              ) : (
                data.substituteAssignments
                  .filter(
                    (sub) =>
                      sub.absentStaffId === selectedLeave.staffId &&
                      sub.date >= selectedLeave.startDate &&
                      sub.date <= selectedLeave.endDate
                  )
                  .map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{sub.substituteStaffName}</div>
                        <div className="text-[11px] text-slate-500">
                          {sub.date} · {sub.period} · {sub.subjectName}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-teal-700 capitalize">
                        {sub.status}
                      </span>
                    </div>
                  ))
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Validated CSV Import: Staff Directory */}
      <CsvImportModal<Record<string, unknown>>
        open={staffCsvOpen}
        onClose={() => setStaffCsvOpen(false)}
        title="Import Staff CSV"
        subtitle="Preview and validate staff profiles before adding them to Firestore."
        templateFilename="Staff_Import_Template.csv"
        templateHeaders={['EmployeeCode', 'Name', 'Category', 'Designation', 'Department', 'Email', 'Phone', 'JoinDate']}
        templateSamples={[
          ['EMP-104', 'Priya Menon', 'teaching', 'Senior Teacher', 'Science', 'priya@school.edu', '9876543210', todayISO()],
        ]}
        previewColumns={[
          { key: 'code', label: 'Code' },
          { key: 'name', label: 'Name' },
          { key: 'role', label: 'Designation' },
          { key: 'dept', label: 'Department' },
        ]}
        validateRow={(row, rowIndex): CsvValidatedRow<Record<string, unknown>> => {
          const employeeCode = findCellValue(row, ['employeecode', 'empcode', 'code']).slice(0, 32);
          const name = findCellValue(row, ['name', 'staffname', 'fullname']).slice(0, 120);
          const rawCat = findCellValue(row, ['category', 'type']).toLowerCase();
          const category = rawCat.includes('non') ? 'non_teaching' : 'teaching';
          const designation = findCellValue(row, ['designation', 'role', 'title']).slice(0, 80);
          const department = findCellValue(row, ['department', 'dept']).slice(0, 64);
          const email = findCellValue(row, ['email']).slice(0, 128);
          const phone = findCellValue(row, ['phone', 'mobile']).slice(0, 32);
          const joinDate = findCellValue(row, ['joindate', 'joiningdate']) || todayISO();

          const display = { code: employeeCode, name, role: designation, dept: department };

          if (employeeCode.length < 2) return { rowIndex, data: null, display, error: 'Missing Code' };
          if (name.length < 2) return { rowIndex, data: null, display, error: 'Missing Name' };
          if (designation.length < 2) return { rowIndex, data: null, display, error: 'Missing Designation' };
          if (department.length < 2) return { rowIndex, data: null, display, error: 'Missing Department' };

          return {
            rowIndex,
            display,
            data: {
              schoolId,
              employeeCode,
              name,
              category,
              designation,
              department,
              email: email || undefined,
              phone: phone || undefined,
              joinDate: joinDate.slice(0, 32),
              status: 'active',
            },
          };
        }}
        onImport={async (items) => {
          const count = await createEntitiesBatch('staff', 'stf', items);
          if (appUser) {
            await createAuditLog({
              schoolId,
              actorName: appUser.displayName,
              actorRole: appUser.role,
              module: 'Staff',
              action: 'STAFF_CSV_IMPORT',
              summary: `Imported ${count} staff members via CSV.`,
            });
          }
          await refreshData();
          showToast(`Imported ${count} staff member${count === 1 ? '' : 's'}.`);
          return count;
        }}
      />
    </div>
  );
};
