import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Download,
  MessageSquare,
  MessageSquarePlus,
  MessageSquareWarning,
  Search,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { SlideOverDrawer } from '../components/SlideOverDrawer';
import { ParentMessageModal } from '../components/ParentMessageModal';
import { AnimatedNumber, AnimatedTabs, ModuleSkeleton, StaggerGrid, StaggerItem } from '../components/ui/VisualKit';
import {
  createAuditLog,
  createEntityDoc,
  createSchoolNotification,
  updateEntityDoc,
} from '../services/firestoreService';
import type {
  Complaint,
  ComplaintCategory,
  ComplaintDepartment,
  ComplaintPriority,
  ComplaintStatus,
} from '../types/models';
import {
  addDaysISO,
  daysBetween,
  downloadCSV,
  formatDisplayDate,
  roleLabel,
  todayISO,
} from '../utils/formatters';
import { buildComplaintUpdateTemplates, type ParentMessageDraft } from '../utils/messageTemplates';

const STATUSES: ComplaintStatus[] = ['New', 'In Progress', 'Waiting for Parent', 'Resolved', 'Escalated'];
const CATEGORIES: ComplaintCategory[] = ['Academic', 'Transport', 'Fees', 'Discipline', 'Facilities', 'General'];
const DEPARTMENTS: ComplaintDepartment[] = [
  'Class Teacher',
  'Accounts',
  'Transport',
  'Administration',
  'Principal Office',
];

export const ComplaintsPage: React.FC = () => {
  const { appUser, activeSchool } = useAuth();
  const { data, loading, refreshData } = useSchoolData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const schoolId = activeSchool?.id || '';
  const isPrincipalOrAdmin = appUser?.role === 'school_admin' || appUser?.role === 'principal';

  const [statusFilter, setStatusFilter] = useState<'all' | ComplaintStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ComplaintCategory>('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    studentId: '',
    parentName: '',
    parentPhone: '',
    studentName: '',
    classId: '',
    category: 'Academic' as ComplaintCategory,
    subject: '',
    description: '',
    dateReceived: todayISO(),
    responseDeadline: addDaysISO(todayISO(), 3),
    assignedDepartment: 'Class Teacher' as ComplaintDepartment,
    assignedStaffId: '',
    priority: 'Medium' as ComplaintPriority,
  });

  // Active Ticket Detail Modal
  const [activeTicket, setActiveTicket] = useState<Complaint | null>(null);
  const [updateNote, setUpdateNote] = useState('');
  const [nextStatus, setNextStatus] = useState<ComplaintStatus>('In Progress');
  const [reassignDept, setReassignDept] = useState<ComplaintDepartment>('Class Teacher');
  const [reassignStaffId, setReassignStaffId] = useState('');
  const [reassignDeadline, setReassignDeadline] = useState(todayISO());
  const [escalationReason, setEscalationReason] = useState('');
  const [messageDraft, setMessageDraft] = useState<ParentMessageDraft | null>(null);

  // Auto-open ticket if linked via ?ticket=
  useEffect(() => {
    const ticketId = searchParams.get('ticket');
    if (ticketId) {
      const found = data.complaints.find((c) => c.id === ticketId);
      if (found) openTicketDetail(found);
    }
  }, [searchParams, data.complaints]);

  const openTicketDetail = (c: Complaint) => {
    setActiveTicket(c);
    setNextStatus(c.status);
    setReassignDept(c.assignedDepartment);
    setReassignStaffId(c.assignedStaffId || '');
    setReassignDeadline(c.responseDeadline);
    setEscalationReason(c.escalationReason || '');
    setUpdateNote('');
  };

  const closeTicketDetail = () => {
    setActiveTicket(null);
    if (searchParams.has('ticket')) {
      const next = new URLSearchParams(searchParams);
      next.delete('ticket');
      setSearchParams(next, { replace: true });
    }
  };

  const classMap = useMemo(() => new Map(data.classes.map((c) => [c.id, c.name])), [data.classes]);
  const today = todayISO();

  const [slaFilter, setSlaFilter] = useState<'all' | 'ok' | 'aging' | 'breach'>('all');

  const getTicketSla = (c: Complaint): { level: 'resolved' | 'ok' | 'aging' | 'breach'; label: string } => {
    if (c.status === 'Resolved') return { level: 'resolved', label: 'Closed' };
    const ageDays = Math.max(0, daysBetween(c.dateReceived, today));
    const daysLeft = daysBetween(today, c.responseDeadline);
    if (daysLeft < 0 || ageDays >= 3) {
      return { level: 'breach', label: `${ageDays}d old · SLA Breach` };
    }
    if (ageDays === 2 || daysLeft === 0) {
      return { level: 'aging', label: `${ageDays}d old · Aging` };
    }
    return { level: 'ok', label: `${ageDays}d old · On Track` };
  };

  const filteredComplaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.complaints
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
        if (slaFilter !== 'all') {
          const sla = getTicketSla(c);
          if (sla.level !== slaFilter) return false;
        }
        if (
          q &&
          !c.ticketNumber.toLowerCase().includes(q) &&
          !c.subject.toLowerCase().includes(q) &&
          !c.parentName.toLowerCase().includes(q) &&
          !c.studentName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'Escalated' && b.status !== 'Escalated') return -1;
        if (b.status === 'Escalated' && a.status !== 'Escalated') return 1;
        return a.responseDeadline.localeCompare(b.responseDeadline);
      });
  }, [data.complaints, statusFilter, categoryFilter, slaFilter, search, today]);

  const stats = useMemo(() => {
    const open = data.complaints.filter((c) => c.status !== 'Resolved').length;
    const escalated = data.complaints.filter((c) => c.status === 'Escalated').length;
    const overdue = data.complaints.filter(
      (c) => c.status !== 'Resolved' && daysBetween(today, c.responseDeadline) < 0
    ).length;
    const slaBreaches = data.complaints.filter((c) => getTicketSla(c).level === 'breach').length;
    const resolved = data.complaints.filter((c) => c.status === 'Resolved').length;
    return { open, escalated, overdue, slaBreaches, resolved };
  }, [data.complaints, today]);

  const handleStudentPick = (studentId: string) => {
    const stu = data.students.find((s) => s.id === studentId);
    if (!stu) {
      setCreateForm((p) => ({ ...p, studentId: '' }));
      return;
    }
    setCreateForm((p) => ({
      ...p,
      studentId: stu.id,
      studentName: stu.name,
      parentName: stu.guardianName,
      parentPhone: stu.guardianPhone,
      classId: stu.classId,
    }));
  };

  const handleRegisterComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    if (daysBetween(createForm.dateReceived, createForm.responseDeadline) < 0) {
      showToast('Response deadline cannot be earlier than date received.', 'error');
      return;
    }
    setSaving(true);
    try {
      const assignedStaff = data.staff.find((s) => s.id === createForm.assignedStaffId);
      const ticketNumber = `CMP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      const id = await createEntityDoc('complaints', 'cmp', {
        schoolId,
        ticketNumber,
        parentName: createForm.parentName.trim(),
        parentPhone: createForm.parentPhone.trim(),
        studentId: createForm.studentId || undefined,
        studentName: createForm.studentName.trim(),
        classId: createForm.classId || undefined,
        category: createForm.category,
        subject: createForm.subject.trim(),
        description: createForm.description.trim(),
        dateReceived: createForm.dateReceived,
        responseDeadline: createForm.responseDeadline,
        assignedDepartment: createForm.assignedDepartment,
        assignedStaffId: assignedStaff?.id || undefined,
        assignedStaffName: assignedStaff?.name || createForm.assignedDepartment,
        priority: createForm.priority,
        status: 'New',
        history: [
          {
            date: todayISO(),
            actorName: appUser.displayName,
            actorRole: roleLabel(appUser.role),
            status: 'New',
            note: `Complaint registered and routed to ${createForm.assignedDepartment}.`,
          },
        ],
        createdBy: appUser.uid,
      });

      await createSchoolNotification({
        schoolId,
        title: `New Parent Query (${ticketNumber})`,
        message: `${createForm.category}: ${createForm.subject} — assigned to ${createForm.assignedDepartment}.`,
        category: 'complaint',
        severity: createForm.priority === 'Critical' || createForm.priority === 'High' ? 'critical' : 'warning',
        targetRoles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
        linkPath: `/complaints?ticket=${id}`,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Parent Complaints',
        action: 'COMPLAINT_REGISTERED',
        summary: `Registered ${ticketNumber} (${createForm.category}) for ${createForm.studentName}.`,
        targetId: id,
      });

      setCreateOpen(false);
      showToast(`Complaint ${ticketNumber} registered.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to register complaint.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateTicket = async (e: React.FormEvent, forceEscalate = false) => {
    e.preventDefault();
    if (!activeTicket || !schoolId || !appUser) return;
    const finalStatus: ComplaintStatus = forceEscalate ? 'Escalated' : nextStatus;

    if (finalStatus === 'Escalated' && !isPrincipalOrAdmin) {
      showToast('Only the Principal or School Administrator can escalate complaints.', 'error');
      return;
    }
    if (isPrincipalOrAdmin && daysBetween(activeTicket.dateReceived, reassignDeadline) < 0) {
      showToast('Response deadline cannot be earlier than the date the complaint was received.', 'error');
      return;
    }

    const noteText =
      updateNote.trim() ||
      (forceEscalate
        ? `Escalated by Principal: ${escalationReason.trim() || 'Requires immediate resolution.'}`
        : `Status updated to ${finalStatus}.`);

    setSaving(true);
    try {
      const nextHistory = [
        ...(activeTicket.history || []),
        {
          date: todayISO(),
          actorName: appUser.displayName,
          actorRole: roleLabel(appUser.role),
          status: finalStatus,
          note: noteText.slice(0, 300),
        },
      ].slice(-30);

      if (isPrincipalOrAdmin) {
        const assignedStaff = data.staff.find((s) => s.id === reassignStaffId);
        await updateEntityDoc('complaints', activeTicket.id, {
          assignedDepartment: reassignDept,
          assignedStaffId: assignedStaff?.id || '',
          assignedStaffName: assignedStaff ? assignedStaff.name : reassignDept,
          responseDeadline: reassignDeadline,
          priority: finalStatus === 'Escalated' ? 'Critical' : activeTicket.priority || 'Medium',
          status: finalStatus,
          escalationReason:
            finalStatus === 'Escalated'
              ? escalationReason.trim() || noteText
              : activeTicket.escalationReason || '',
          history: nextHistory,
        });
      } else {
        await updateEntityDoc('complaints', activeTicket.id, {
          status: finalStatus,
          history: nextHistory,
        });
      }

      if (finalStatus === 'Escalated' && activeTicket.status !== 'Escalated') {
        await createSchoolNotification({
          schoolId,
          title: `Complaint Escalated (${activeTicket.ticketNumber})`,
          message: `${activeTicket.subject} escalated to Principal Office: ${escalationReason.trim() || noteText}`,
          category: 'complaint',
          severity: 'critical',
          targetRoles: ['school_admin', 'principal', 'teacher', 'accounts_staff'],
          linkPath: `/complaints?ticket=${activeTicket.id}`,
        });
      }

      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Parent Complaints',
        action: finalStatus === 'Escalated' ? 'COMPLAINT_ESCALATED' : 'COMPLAINT_UPDATED',
        summary: `Updated ${activeTicket.ticketNumber} to ${finalStatus}.`,
        targetId: activeTicket.id,
      });

      closeTicketDetail();
      showToast(`Ticket ${activeTicket.ticketNumber} updated to ${finalStatus}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update ticket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && data.complaints.length === 0) {
    return <ModuleSkeleton cards={4} rows={5} />;
  }

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <StaggerGrid className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StaggerItem>
          <div className="surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                <MessageSquareWarning className="w-4 h-4" />
              </div>
              <div className="text-xs font-semibold text-slate-600">Open</div>
            </div>
            <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-bold font-display tabular-nums text-slate-900">
              <AnimatedNumber value={stats.open} />
            </div>
          </div>
        </StaggerItem>
        <StaggerItem>
          <div className="surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <AlertOctagon className="w-4 h-4" />
              </div>
              <div className="text-xs font-semibold text-slate-600">Escalated</div>
            </div>
            <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-bold font-display tabular-nums text-red-700">
              <AnimatedNumber value={stats.escalated} />
            </div>
          </div>
        </StaggerItem>
        <StaggerItem>
          <div className="surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="text-xs font-semibold text-slate-600">Overdue</div>
            </div>
            <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-bold font-display tabular-nums text-amber-700">
              <AnimatedNumber value={stats.overdue} />
            </div>
          </div>
        </StaggerItem>
        <StaggerItem>
          <div className="surface-card-interactive rounded-2xl p-3.5 sm:p-5 h-full">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="text-xs font-semibold text-slate-600">Resolved</div>
            </div>
            <div className="mt-2.5 sm:mt-3 text-2xl sm:text-3xl font-bold font-display tabular-nums text-emerald-700">
              <AnimatedNumber value={stats.resolved} />
            </div>
          </div>
        </StaggerItem>
      </StaggerGrid>

      {stats.slaBreaches > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
          <div className="flex items-center gap-2 font-medium">
            <AlertOctagon className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>{stats.slaBreaches}</strong> unresolved ticket{stats.slaBreaches === 1 ? ' has' : 's have'} breached the 48h SLA or response deadline.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSlaFilter((prev) => (prev === 'breach' ? 'all' : 'breach'))}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer"
          >
            {slaFilter === 'breach' ? 'Show All Tickets' : 'Filter SLA Breaches'}
          </button>
        </div>
      )}

      {/* Filters & Register Action */}
      <div className="surface-card rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 max-w-full">
            <AnimatedTabs
              layoutId="complaints-status-tab"
              variant="white"
              activeKey={statusFilter}
              onChange={(key) => setStatusFilter(key)}
              tabs={(['all', ...STATUSES] as const).map((st) => ({
                key: st,
                label: st === 'all' ? 'All Tickets' : st,
              }))}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCSV(
                  `Parent_Complaints_${todayISO()}.csv`,
                  ['Ticket', 'Date Received', 'Parent', 'Student', 'Category', 'Department', 'Deadline', 'Status'],
                  filteredComplaints.map((c) => [
                    c.ticketNumber,
                    c.dateReceived,
                    c.parentName,
                    c.studentName,
                    c.category,
                    c.assignedDepartment,
                    c.responseDeadline,
                    c.status,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateForm({
                  studentId: '',
                  parentName: '',
                  parentPhone: '',
                  studentName: '',
                  classId: '',
                  category: 'Academic',
                  subject: '',
                  description: '',
                  dateReceived: todayISO(),
                  responseDeadline: addDaysISO(todayISO(), 3),
                  assignedDepartment: 'Class Teacher',
                  assignedStaffId: '',
                  priority: 'Medium',
                });
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Register Complaint
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <div className="relative col-span-2 sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search ticket no, parent, student, subject..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ComplaintCategory)}
            className="w-full sm:w-auto px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            value={slaFilter}
            onChange={(e) => setSlaFilter(e.target.value as 'all' | 'ok' | 'aging' | 'breach')}
            className="w-full sm:w-auto px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">All SLA Status</option>
            <option value="ok">On Track (&lt;48h)</option>
            <option value="aging">Aging (48h)</option>
            <option value="breach">SLA Breach</option>
          </select>
        </div>
      </div>

      {/* Tickets Table */}
      <section className="surface-card rounded-2xl overflow-hidden">
        {filteredComplaints.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No parent complaints match your current filter.
          </div>
        ) : (
          <>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Ticket &amp; Issue</th>
                  <th className="py-3 px-4">Parent / Student</th>
                  <th className="py-3 px-4">Assigned To</th>
                  <th className="py-3 px-4">Deadline</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredComplaints.map((c) => {
                  const daysLeft = daysBetween(today, c.responseDeadline);
                  const isOverdue = c.status !== 'Resolved' && daysLeft < 0;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 max-w-md">
                        <div className="font-display tabular-nums text-[11px] text-slate-500">
                          {c.ticketNumber} · {c.category} · Received {formatDisplayDate(c.dateReceived)}
                        </div>
                        <div className="font-semibold text-slate-900 mt-0.5">{c.subject}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{c.parentName}</div>
                        <div className="text-slate-500">
                          {c.studentName}
                          {c.classId ? ` (${classMap.get(c.classId) || ''})` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{c.assignedDepartment}</div>
                        <div className="text-slate-500">{c.assignedStaffName || 'Department Desk'}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-display tabular-nums text-slate-800">
                          {formatDisplayDate(c.responseDeadline)}
                        </div>
                        {c.status !== 'Resolved' && (
                          <div
                            className={`text-[11px] font-medium flex items-center gap-1 mt-0.5 ${
                              isOverdue
                                ? 'text-red-700'
                                : daysLeft <= 2
                                ? 'text-amber-700'
                                : 'text-slate-500'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {isOverdue
                              ? `Overdue ${Math.abs(daysLeft)}d`
                              : daysLeft === 0
                              ? 'Due today'
                              : `${daysLeft}d left`}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            c.status === 'Escalated'
                              ? 'text-red-700'
                              : c.status === 'Resolved'
                              ? 'text-emerald-700'
                              : c.status === 'Waiting for Parent'
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {c.status}
                        </span>
                        {(() => {
                          const sla = getTicketSla(c);
                          if (sla.level === 'resolved') return null;
                          return (
                            <div
                              className={`mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                sla.level === 'breach'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : sla.level === 'aging'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {sla.label}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openTicketDetail(c)}
                          className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-slate-200 text-xs">
            {filteredComplaints.map((c) => {
              const daysLeft = daysBetween(today, c.responseDeadline);
              const isOverdue = c.status !== 'Resolved' && daysLeft < 0;
              const sla = getTicketSla(c);
              return (
                <div key={c.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display tabular-nums text-[11px] text-slate-500">
                        {c.ticketNumber} · {c.category}
                      </div>
                      <div className="font-semibold text-sm text-slate-900 mt-0.5 leading-snug">
                        {c.subject}
                      </div>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        c.status === 'Escalated'
                          ? 'text-red-700'
                          : c.status === 'Resolved'
                          ? 'text-emerald-700'
                          : c.status === 'Waiting for Parent'
                          ? 'text-amber-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    <span className="font-medium text-slate-800">{c.parentName}</span> · {c.studentName}
                    {c.classId ? ` (${classMap.get(c.classId) || ''})` : ''}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="text-slate-500">
                      Due <span className="font-display tabular-nums text-slate-800">{formatDisplayDate(c.responseDeadline)}</span>
                      {c.status !== 'Resolved' && (
                        <span
                          className={`ml-1.5 font-medium ${
                            isOverdue
                              ? 'text-red-700'
                              : daysLeft <= 2
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          ({isOverdue ? `Overdue ${Math.abs(daysLeft)}d` : daysLeft === 0 ? 'Today' : `${daysLeft}d left`})
                        </span>
                      )}
                    </div>
                    {sla.level !== 'resolved' && (
                      <span className={`font-semibold ${sla.level === 'breach' ? 'text-red-700' : sla.level === 'aging' ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {sla.label}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 truncate">
                      {c.assignedDepartment}
                      {c.assignedStaffName ? ` · ${c.assignedStaffName}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => openTicketDetail(c)}
                      className="min-h-[38px] px-4 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg shrink-0"
                    >
                      Manage
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          </>
        )}
      </section>

      {/* Modal: Register New Complaint */}
      <Modal open={createOpen} title="Register Parent Complaint or Query" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleRegisterComplaint} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Link Student (Optional Auto-Fill)</label>
              <select
                value={createForm.studentId}
                onChange={(e) => handleStudentPick(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select enrolled student to auto-fill guardian info...</option>
                {data.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admissionNo}) — {s.guardianName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Parent / Guardian Name *</label>
              <input
                required
                minLength={2}
                maxLength={120}
                value={createForm.parentName}
                onChange={(e) => setCreateForm({ ...createForm, parentName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Parent Phone</label>
              <input
                maxLength={32}
                value={createForm.parentPhone}
                onChange={(e) => setCreateForm({ ...createForm, parentPhone: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Name *</label>
              <input
                required
                minLength={2}
                maxLength={120}
                value={createForm.studentName}
                onChange={(e) => setCreateForm({ ...createForm, studentName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category *</label>
              <select
                value={createForm.category}
                onChange={(e) => setCreateForm({ ...createForm, category: e.target.value as ComplaintCategory })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject / Summary *</label>
              <input
                required
                minLength={3}
                maxLength={180}
                value={createForm.subject}
                onChange={(e) => setCreateForm({ ...createForm, subject: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Detailed Description *</label>
              <textarea
                required
                minLength={5}
                maxLength={2000}
                rows={3}
                value={createForm.description}
                onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assign Department *</label>
              <select
                value={createForm.assignedDepartment}
                onChange={(e) =>
                  setCreateForm({ ...createForm, assignedDepartment: e.target.value as ComplaintDepartment })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assign Staff Owner</label>
              <select
                value={createForm.assignedStaffId}
                onChange={(e) => setCreateForm({ ...createForm, assignedStaffId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Department queue</option>
                {data.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.department})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date Received *</label>
              <input
                type="date"
                required
                value={createForm.dateReceived}
                onChange={(e) => setCreateForm({ ...createForm, dateReceived: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Response Deadline *</label>
              <input
                type="date"
                required
                value={createForm.responseDeadline}
                onChange={(e) => setCreateForm({ ...createForm, responseDeadline: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Registering...' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Slide-Over Detail Drawer: Ticket Resolution, History & Principal Escalation */}
      <SlideOverDrawer
        open={Boolean(activeTicket)}
        title={activeTicket ? `${activeTicket.ticketNumber} — ${activeTicket.subject}` : ''}
        subtitle={
          activeTicket
            ? `Parent: ${activeTicket.parentName} (${activeTicket.parentPhone || '—'}) · Student: ${activeTicket.studentName}`
            : ''
        }
        badge={
          activeTicket ? (
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                activeTicket.status === 'Resolved'
                  ? 'bg-emerald-100 text-emerald-800'
                  : activeTicket.status === 'Escalated'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {activeTicket.status}
            </span>
          ) : null
        }
        maxWidthClass="max-w-xl"
        onClose={closeTicketDetail}
      >
        {activeTicket && (
          <div className="space-y-5 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                <span>
                  Category: <strong className="text-slate-900">{activeTicket.category}</strong> · Received{' '}
                  {formatDisplayDate(activeTicket.dateReceived)}
                </span>
                <span className="font-display tabular-nums">
                  Deadline: <strong>{formatDisplayDate(activeTicket.responseDeadline)}</strong>
                </span>
              </div>
              <p className="text-slate-800 leading-relaxed">{activeTicket.description}</p>
              {activeTicket.escalationReason && (
                <div className="pt-2 border-t border-slate-200 text-red-700 font-medium">
                  Escalation Note: {activeTicket.escalationReason}
                </div>
              )}
            </div>

            {/* Chronological Resolution History */}
            <div>
              <h3 className="font-semibold text-slate-900 mb-2">Response &amp; Resolution History</h3>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {(activeTicket.history || []).map((h, i) => (
                  <div key={i} className="p-3 rounded-lg border border-slate-200 bg-white">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        <strong className="text-slate-800">{h.actorName}</strong> ({h.actorRole}) · Status:{' '}
                        <strong className="text-teal-800">{h.status}</strong>
                      </span>
                      <span className="font-display tabular-nums">{formatDisplayDate(h.date)}</span>
                    </div>
                    <p className="text-slate-700 mt-1">{h.note}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Update / Escalate Form */}
            <form onSubmit={(e) => void handleUpdateTicket(e, false)} className="space-y-3 pt-4 border-t border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Update Status</label>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as ComplaintStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {STATUSES.filter((st) => isPrincipalOrAdmin || st !== 'Escalated').map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                {isPrincipalOrAdmin && (
                  <>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Assigned Department</label>
                      <select
                        value={reassignDept}
                        onChange={(e) => setReassignDept(e.target.value as ComplaintDepartment)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        {DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Response Deadline</label>
                      <input
                        type="date"
                        value={reassignDeadline}
                        onChange={(e) => setReassignDeadline(e.target.value)}
                        className="w-full px-3 py-2 font-display tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                  </>
                )}
              </div>

              {isPrincipalOrAdmin && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Assigned Staff Member</label>
                  <select
                    value={reassignStaffId}
                    onChange={(e) => setReassignStaffId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Department queue (unassigned)</option>
                    {data.staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.department})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">Response / Action Note *</label>
                <textarea
                  rows={3}
                  placeholder="Record parent call summary, department action taken, or resolution confirmation..."
                  value={updateNote}
                  onChange={(e) => setUpdateNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              {isPrincipalOrAdmin && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Principal Escalation Reason (if escalating)
                  </label>
                  <input
                    placeholder="Reason for Principal Office escalation..."
                    value={escalationReason}
                    onChange={(e) => setEscalationReason(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setMessageDraft(
                        buildComplaintUpdateTemplates({
                          school: activeSchool,
                          complaint: activeTicket,
                        })
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Parent Update Template
                  </button>

                  {isPrincipalOrAdmin &&
                    activeTicket.status !== 'Escalated' &&
                    activeTicket.status !== 'Resolved' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={(e) => void handleUpdateTicket(e as unknown as React.FormEvent, true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg"
                      >
                        <AlertOctagon className="w-3.5 h-3.5" />
                        Escalate to Principal Office
                      </button>
                    )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeTicketDetail}
                    className="px-4 py-2 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={saving || (!isPrincipalOrAdmin && activeTicket.status === 'Resolved')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Update'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </SlideOverDrawer>

      <ParentMessageModal
        draft={messageDraft}
        onClose={() => setMessageDraft(null)}
        onCopied={(msg) => showToast(msg)}
      />
    </div>
  );
};
