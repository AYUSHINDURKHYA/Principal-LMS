import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BellRing,
  Check,
  Copy,
  Download,
  FileText,
  IndianRupee,
  Layers,
  MessageSquare,
  Percent,
  PhoneCall,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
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
import { SlideOverDrawer } from '../components/SlideOverDrawer';
import { ParentMessageModal } from '../components/ParentMessageModal';
import { AnimatedNumber, AnimatedTabs, ModernChartTooltip, ModuleSkeleton, ProgressMeter, StaggerGrid, StaggerItem } from '../components/ui/VisualKit';
import {
  createAuditLog,
  createEntityDoc,
  createFeeLedgersBatch,
  deleteEntityDoc,
  markFeeRemindersBatch,
  updateEntityDoc,
} from '../services/firestoreService';
import type {
  FeeFollowUpStatus,
  FeePayment,
  FeePaymentStatus,
  FeeTransaction,
} from '../types/models';
import { getEffectiveFeeStatus, getFeeBalance } from '../utils/analytics';
import { planBulkFeeLedgers } from '../utils/feeLedgerPlanner';
import {
  addDaysISO,
  daysBetween,
  downloadCSV,
  formatDisplayDate,
  formatINR,
  formatINRPlain,
  todayISO,
} from '../utils/formatters';
import { buildFeeReminderTemplates, type ParentMessageDraft } from '../utils/messageTemplates';
import {
  downloadCompleteFeeLedgerPDF,
  downloadExecutiveReportPDF,
  downloadFeeDefaulterNoticePDF,
  downloadFeeReceiptPDF,
} from '../utils/pdfGenerator';

type FeeTab = 'ledgers' | 'summary' | 'structures';

export const FeesPage: React.FC = () => {
  const { appUser, activeSchool, isDemoMode } = useAuth();
  const { data, loading, refreshData } = useSchoolData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedStudentId = searchParams.get('student') || '';

  const schoolId = activeSchool?.id || '';
  const canWriteFinance =
    appUser?.role === 'accounts_staff' ||
    appUser?.role === 'school_admin' ||
    (appUser?.role === 'principal' && isDemoMode);

  const [activeTab, setActiveTab] = useState<FeeTab>('ledgers');
  const [statusFilter, setStatusFilter] = useState<'all' | FeePaymentStatus>(
    (searchParams.get('status') as FeePaymentStatus) || 'all'
  );
  const [classFilter, setClassFilter] = useState(() => searchParams.get('classId') || 'all');
  const [agingFilter, setAgingFilter] = useState<'all' | 'current' | '1-15' | '16-30' | '30+'>('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // Batch Fee Reminder Queue state
  const [reminderQueueOpen, setReminderQueueOpen] = useState(false);
  const [selectedReminderIds, setSelectedReminderIds] = useState<Set<string>>(new Set());
  const [reminderNote, setReminderNote] = useState(`Batch fee reminder sent on ${todayISO()}.`);
  const [sendingBatchReminders, setSendingBatchReminders] = useState(false);

  useEffect(() => {
    const st = searchParams.get('status') as FeePaymentStatus | null;
    if (st && ['paid', 'partial', 'pending', 'overdue'].includes(st)) {
      setStatusFilter(st);
    }
    const cid = searchParams.get('classId');
    if (cid) {
      setClassFilter(cid);
      setActiveTab('ledgers');
    }
    if (searchParams.get('student')) {
      setActiveTab('ledgers');
    }
  }, [searchParams]);

  const clearFocusedStudent = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('student');
    setSearchParams(next, { replace: true });
  };

  // Modals
  const [recordPayTarget, setRecordPayTarget] = useState<FeePayment | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    date: todayISO(),
    mode: 'UPI Reference' as FeeTransaction['mode'],
    referenceNo: '',
    instalmentLabel: 'Term Instalment',
    notes: '',
  });

  const [concessionTarget, setConcessionTarget] = useState<FeePayment | null>(null);
  const [concessionForm, setConcessionForm] = useState({
    concessionAmount: 0,
    concessionReason: '',
  });

  const [followUpTarget, setFollowUpTarget] = useState<FeePayment | null>(null);
  const [followUpForm, setFollowUpForm] = useState({
    followUpStatus: 'reminder_sent' as FeeFollowUpStatus,
    followUpNotes: '',
  });

  const [historyTarget, setHistoryTarget] = useState<FeePayment | null>(null);

  const [structureModalOpen, setStructureModalOpen] = useState(false);
  const [structureForm, setStructureForm] = useState({
    classId: '',
    tuitionFee: 40000,
    transportFee: 12000,
    activityFee: 4000,
    labFee: 2500,
    instalmentsCount: 4,
    dueDate: addDaysISO(todayISO(), 15),
  });

  const [newLedgerOpen, setNewLedgerOpen] = useState(false);
  const [newLedgerForm, setNewLedgerForm] = useState({
    studentId: '',
    expectedAmount: 50000,
    concessionAmount: 0,
    concessionReason: '',
    dueDate: addDaysISO(todayISO(), 15),
    instalmentPlan: 'Quarterly (4 Instalments)',
  });

  // Bulk Fee Ledger Generator & Parent Message Templates
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkClassId, setBulkClassId] = useState('all');
  const [messageDraft, setMessageDraft] = useState<ParentMessageDraft | null>(null);

  const classMap = useMemo(() => new Map(data.classes.map((c) => [c.id, c.name])), [data.classes]);
  const classOrderMap = useMemo(
    () => new Map(data.classes.map((c, idx) => [c.id, c.order ?? idx])),
    [data.classes]
  );
  const sectionMap = useMemo(() => new Map(data.sections.map((s) => [s.id, s.name])), [data.sections]);
  const studentMap = useMemo(() => new Map(data.students.map((s) => [s.id, s])), [data.students]);
  const today = todayISO();
  const activeSession = activeSchool?.academicSession || '2026-27';

  const bulkPlan = useMemo(
    () =>
      planBulkFeeLedgers({
        schoolId,
        session: activeSession,
        selectedClassId: bulkClassId,
        students: data.students,
        feeStructures: data.feeStructures,
        existingPayments: data.feePayments,
        today,
      }),
    [schoolId, activeSession, bulkClassId, data.students, data.feeStructures, data.feePayments, today]
  );

  const totals = useMemo(() => {
    const relevant = data.feePayments.filter((f) => classFilter === 'all' || f.classId === classFilter);
    const grossExpected = relevant.reduce((s, f) => s + f.expectedAmount, 0);
    const concessions = relevant.reduce((s, f) => s + f.concessionAmount, 0);
    const netExpected = relevant.reduce((s, f) => s + Math.max(0, f.expectedAmount - f.concessionAmount), 0);
    const collected = relevant.reduce((s, f) => s + f.paidAmount, 0);
    const outstanding = relevant.reduce((s, f) => s + getFeeBalance(f), 0);
    const overdueCount = relevant.filter((f) => getEffectiveFeeStatus(f, today) === 'overdue').length;
    const pct = netExpected > 0 ? Math.round((collected / netExpected) * 100) : 0;
    return { grossExpected, concessions, netExpected, collected, outstanding, overdueCount, pct };
  }, [data.feePayments, classFilter, today]);

  const agingBuckets = useMemo(() => {
    const relevant = data.feePayments.filter((f) => classFilter === 'all' || f.classId === classFilter);
    const buckets = {
      current: { count: 0, amount: 0 },
      '1-15': { count: 0, amount: 0 },
      '16-30': { count: 0, amount: 0 },
      '30+': { count: 0, amount: 0 },
    };
    relevant.forEach((f) => {
      const bal = getFeeBalance(f);
      if (bal <= 0) return;
      const daysOver = daysBetween(f.dueDate, today);
      if (daysOver <= 0) {
        buckets.current.count += 1;
        buckets.current.amount += bal;
      } else if (daysOver <= 15) {
        buckets['1-15'].count += 1;
        buckets['1-15'].amount += bal;
      } else if (daysOver <= 30) {
        buckets['16-30'].count += 1;
        buckets['16-30'].amount += bal;
      } else {
        buckets['30+'].count += 1;
        buckets['30+'].amount += bal;
      }
    });
    return buckets;
  }, [data.feePayments, classFilter, today]);

  const filteredLedgers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.feePayments
      .filter((f) => {
        if (focusedStudentId && f.studentId !== focusedStudentId) return false;
        if (classFilter !== 'all' && f.classId !== classFilter) return false;
        const effectiveStatus = getEffectiveFeeStatus(f, today);
        if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
        if (agingFilter !== 'all') {
          const bal = getFeeBalance(f);
          if (bal <= 0) return false;
          const daysOver = daysBetween(f.dueDate, today);
          if (agingFilter === 'current' && daysOver > 0) return false;
          if (agingFilter === '1-15' && (daysOver <= 0 || daysOver > 15)) return false;
          if (agingFilter === '16-30' && (daysOver <= 15 || daysOver > 30)) return false;
          if (agingFilter === '30+' && daysOver <= 30) return false;
        }
        if (
          q &&
          !f.studentName.toLowerCase().includes(q) &&
          !(f.admissionNo || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order: Record<FeePaymentStatus, number> = { overdue: 0, pending: 1, partial: 2, paid: 3 };
        return order[getEffectiveFeeStatus(a, today)] - order[getEffectiveFeeStatus(b, today)];
      });
  }, [data.feePayments, focusedStudentId, classFilter, statusFilter, agingFilter, search, today]);

  const classSummaryRows = useMemo(() => {
    return data.classes.map((cls) => {
      const items = data.feePayments.filter((f) => f.classId === cls.id);
      const expected = items.reduce((s, f) => s + Math.max(0, f.expectedAmount - f.concessionAmount), 0);
      const concessions = items.reduce((s, f) => s + f.concessionAmount, 0);
      const collected = items.reduce((s, f) => s + f.paidAmount, 0);
      const outstanding = items.reduce((s, f) => s + getFeeBalance(f), 0);
      const overdue = items.filter((f) => getEffectiveFeeStatus(f, today) === 'overdue').length;
      const pct = expected > 0 ? Math.round((collected / expected) * 100) : 0;
      return {
        classId: cls.id,
        className: cls.name,
        studentsCount: items.length,
        expected,
        concessions,
        collected,
        outstanding,
        overdue,
        pct,
      };
    });
  }, [data.classes, data.feePayments, today]);

  const classSummaryGrandTotal = useMemo(() => {
    const studentsCount = classSummaryRows.reduce((s, r) => s + r.studentsCount, 0);
    const expected = classSummaryRows.reduce((s, r) => s + r.expected, 0);
    const concessions = classSummaryRows.reduce((s, r) => s + r.concessions, 0);
    const collected = classSummaryRows.reduce((s, r) => s + r.collected, 0);
    const outstanding = classSummaryRows.reduce((s, r) => s + r.outstanding, 0);
    const overdue = classSummaryRows.reduce((s, r) => s + r.overdue, 0);
    const pct = expected > 0 ? Math.round((collected / expected) * 100) : 0;
    return { studentsCount, expected, concessions, collected, outstanding, overdue, pct };
  }, [classSummaryRows]);

  const deriveFeeStatus = (expected: number, concession: number, paid: number, dueDate: string): FeePaymentStatus =>
    getEffectiveFeeStatus(
      { expectedAmount: expected, concessionAmount: concession, paidAmount: paid, dueDate },
      todayISO()
    );

  // Record Manual Payment (No Payment Gateway Simulation)
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordPayTarget || !schoolId || !appUser) return;
    const amt = Number(payForm.amount);
    const netPayable = Math.max(0, recordPayTarget.expectedAmount - recordPayTarget.concessionAmount);
    const balance = Math.max(0, netPayable - recordPayTarget.paidAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid INR payment amount greater than 0.', 'error');
      return;
    }
    if (amt > balance) {
      showToast(`Amount cannot exceed remaining balance of ${formatINR(balance)}.`, 'error');
      return;
    }
    setSaving(true);
    try {
      const receiptNumber = `RCP-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(
        1000 + Math.random() * 8999
      )}`;
      const tx: FeeTransaction = {
        receiptNumber,
        date: payForm.date,
        amount: amt,
        mode: payForm.mode,
        referenceNo: payForm.referenceNo.trim() || 'COUNTER',
        instalmentLabel: payForm.instalmentLabel.trim() || 'Fee Instalment',
        recordedByName: appUser.displayName,
        notes: payForm.notes.trim(),
      };
      const newPaid = recordPayTarget.paidAmount + amt;
      const nextStatus = deriveFeeStatus(
        recordPayTarget.expectedAmount,
        recordPayTarget.concessionAmount,
        newPaid,
        recordPayTarget.dueDate
      );
      const nextTransactions = [...(recordPayTarget.transactions || []), tx].slice(-30);

      await updateEntityDoc('feePayments', recordPayTarget.id, {
        paidAmount: newPaid,
        status: nextStatus,
        transactions: nextTransactions,
        recordedBy: appUser.uid,
      });

      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Fees & Finance',
        action: 'PAYMENT_RECORDED',
        summary: `Recorded ${formatINRPlain(amt)} (${payForm.mode}, ${receiptNumber}) for ${recordPayTarget.studentName}.`,
        targetId: recordPayTarget.id,
      });

      const updatedLedger: FeePayment = {
        ...recordPayTarget,
        paidAmount: newPaid,
        status: nextStatus,
        transactions: nextTransactions,
      };
      setRecordPayTarget(null);
      setHistoryTarget(updatedLedger);
      showToast(`Payment of ${formatINR(amt)} recorded. Receipt ${receiptNumber} ready to download.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to record fee payment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Apply Concession / Waiver (cannot exceed expected - already paid)
  const handleApplyConcession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concessionTarget || !schoolId || !appUser) return;
    const conc = Number(concessionForm.concessionAmount);
    const maxAllowed = Math.max(0, concessionTarget.expectedAmount - concessionTarget.paidAmount);
    if (!Number.isFinite(conc) || conc < 0 || conc > maxAllowed) {
      showToast(
        `Concession must be between ₹0 and ${formatINR(maxAllowed)} (expected fee minus amount already collected).`,
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      const nextStatus = deriveFeeStatus(
        concessionTarget.expectedAmount,
        conc,
        concessionTarget.paidAmount,
        concessionTarget.dueDate
      );
      await updateEntityDoc('feePayments', concessionTarget.id, {
        concessionAmount: conc,
        concessionReason: concessionForm.concessionReason.trim(),
        status: nextStatus,
        recordedBy: appUser.uid,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Fees & Finance',
        action: 'CONCESSION_UPDATED',
        summary: `Applied ${formatINRPlain(conc)} concession for ${concessionTarget.studentName} (${concessionForm.concessionReason.trim()}).`,
        targetId: concessionTarget.id,
      });
      setConcessionTarget(null);
      showToast('Concession / waiver updated.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update concession.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Update Payment Follow-Up Status
  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpTarget || !schoolId || !appUser) return;
    setSaving(true);
    try {
      await updateEntityDoc('feePayments', followUpTarget.id, {
        followUpStatus: followUpForm.followUpStatus,
        followUpNotes: followUpForm.followUpNotes.trim(),
        recordedBy: appUser.uid,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Fees & Finance',
        action: 'FEE_FOLLOWUP_UPDATED',
        summary: `Updated fee follow-up for ${followUpTarget.studentName} to ${followUpForm.followUpStatus.replace('_', ' ')}.`,
        targetId: followUpTarget.id,
      });
      setFollowUpTarget(null);
      showToast('Accounts payment follow-up status updated.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update follow-up status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Create Fee Structure
  const handleSaveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    const cls = data.classes.find((c) => c.id === structureForm.classId);
    if (!cls) {
      showToast('Select a class for this fee structure.', 'error');
      return;
    }
    setSaving(true);
    try {
      const total =
        Number(structureForm.tuitionFee) +
        Number(structureForm.transportFee) +
        Number(structureForm.activityFee) +
        Number(structureForm.labFee);
      const id = await createEntityDoc('feeStructures', 'fs', {
        schoolId,
        classId: cls.id,
        className: cls.name,
        academicSession: activeSchool?.academicSession || '2026-27',
        tuitionFee: Number(structureForm.tuitionFee),
        transportFee: Number(structureForm.transportFee),
        activityFee: Number(structureForm.activityFee),
        labFee: Number(structureForm.labFee),
        totalAnnualFee: total,
        instalmentsCount: Number(structureForm.instalmentsCount) || 4,
        dueDate: structureForm.dueDate,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Fees & Finance',
        action: 'FEE_STRUCTURE_CREATED',
        summary: `Created fee structure for ${cls.name} (${formatINRPlain(total)}).`,
        targetId: id,
      });
      setStructureModalOpen(false);
      showToast(`Fee structure created for ${cls.name} (${formatINR(total)}).`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save fee structure.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStructure = async (id: string, className: string) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('feeStructures', id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Fees & Finance',
        action: 'FEE_STRUCTURE_DELETED',
        summary: `Deleted fee structure for ${className}.`,
        targetId: id,
      });
      showToast(`Deleted fee structure for ${className}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete fee structure.', 'error');
    }
  };

  // Create Student Ledger
  const handleCreateLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    const stu = data.students.find((s) => s.id === newLedgerForm.studentId);
    if (!stu) {
      showToast('Select a student.', 'error');
      return;
    }
    const session = activeSchool?.academicSession || '2026-27';
    const duplicate = data.feePayments.some(
      (fp) => fp.studentId === stu.id && (fp.academicSession || session) === session
    );
    if (duplicate) {
      showToast(`${stu.name} already has a fee ledger for session ${session}.`, 'error');
      return;
    }
    const expectedAmt = Number(newLedgerForm.expectedAmount);
    const concessionAmt = Number(newLedgerForm.concessionAmount);
    if (!Number.isFinite(expectedAmt) || expectedAmt < 0 || !Number.isFinite(concessionAmt) || concessionAmt < 0) {
      showToast('Enter valid non-negative INR amounts.', 'error');
      return;
    }
    if (concessionAmt > expectedAmt) {
      showToast('Concession cannot exceed expected annual fee.', 'error');
      return;
    }
    setSaving(true);
    try {
      const status = deriveFeeStatus(expectedAmt, concessionAmt, 0, newLedgerForm.dueDate);
      const id = await createEntityDoc('feePayments', 'fp', {
        schoolId,
        studentId: stu.id,
        studentName: stu.name,
        admissionNo: stu.admissionNo,
        classId: stu.classId,
        sectionId: stu.sectionId,
        academicSession: session,
        expectedAmount: expectedAmt,
        concessionAmount: concessionAmt,
        concessionReason: newLedgerForm.concessionReason.trim(),
        paidAmount: 0,
        dueDate: newLedgerForm.dueDate,
        instalmentPlan: newLedgerForm.instalmentPlan,
        status,
        followUpStatus: 'none',
        followUpNotes: '',
        transactions: [],
        recordedBy: appUser.uid,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Fees & Finance',
        action: 'FEE_LEDGER_CREATED',
        summary: `Created fee ledger for ${stu.name} (${formatINRPlain(expectedAmt)}, waiver ${formatINRPlain(concessionAmt)}).`,
        targetId: id,
      });
      setNewLedgerOpen(false);
      showToast(`Fee ledger created for ${stu.name}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create student fee ledger.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Bulk Generate Missing Fee Ledgers from Class Fee Structures
  const handleBulkGenerateLedgers = async () => {
    if (!schoolId || !appUser || bulkPlan.toCreate.length === 0) return;
    setSaving(true);
    try {
      const { createdCount } = await createFeeLedgersBatch(bulkPlan.toCreate);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'Fees & Finance',
        action: 'BULK_FEE_LEDGERS_GENERATED',
        summary: `Bulk-generated ${createdCount} fee ledger(s) for session ${bulkPlan.session} (${formatINRPlain(bulkPlan.totalExpectedAmount)} total expected; skipped ${bulkPlan.skippedExistingCount} existing).`,
      });
      setBulkModalOpen(false);
      showToast(`Generated ${createdCount} student fee ledger${createdCount === 1 ? '' : 's'} with zero duplicates.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to generate bulk fee ledgers.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadDefaulterNotice = (f: FeePayment) => {
    const stu = studentMap.get(f.studentId);
    downloadFeeDefaulterNoticePDF({
      school: activeSchool,
      payment: f,
      className: classMap.get(f.classId) || 'Class',
      sectionName: f.sectionId ? sectionMap.get(f.sectionId) || '' : '',
      guardianName: stu?.guardianName,
      guardianPhone: stu?.guardianPhone,
    });
    showToast(`Fee payment notice PDF downloaded for ${f.studentName}.`);
  };

  const handleOpenFeeReminder = (f: FeePayment) => {
    const stu = studentMap.get(f.studentId);
    setMessageDraft(
      buildFeeReminderTemplates({
        school: activeSchool,
        payment: f,
        className: classMap.get(f.classId) || 'Class',
        sectionName: f.sectionId ? sectionMap.get(f.sectionId) || '' : '',
        guardianName: stu?.guardianName,
        guardianPhone: stu?.guardianPhone,
        guardianEmail: stu?.guardianEmail,
      })
    );
  };

  const handleDownloadClassFeePDF = () => {
    downloadExecutiveReportPDF({
      school: activeSchool,
      reportTitle: 'Class-Wise Fee Collection & Outstanding Report (INR)',
      summaryRows: [
        ['Total Gross Expected Fees', formatINRPlain(totals.grossExpected)],
        ['Total Concessions / Waivers', formatINRPlain(totals.concessions)],
        ['Net Payable Fees', formatINRPlain(totals.netExpected)],
        ['Total Collected Till Date', `${formatINRPlain(totals.collected)} (${totals.pct}%)`],
        ['Total Outstanding Dues', formatINRPlain(totals.outstanding)],
        ['Overdue Accounts', String(totals.overdueCount)],
      ],
      tableHead: ['Class', 'Students', 'Net Expected', 'Collected', 'Outstanding', 'Overdue', 'Collection %'],
      tableRows: [
        ...classSummaryRows.map((r) => [
          r.className,
          r.studentsCount,
          formatINRPlain(r.expected),
          formatINRPlain(r.collected),
          formatINRPlain(r.outstanding),
          r.overdue,
          `${r.pct}%`,
        ]),
        [
          'Grand Total',
          classSummaryGrandTotal.studentsCount,
          formatINRPlain(classSummaryGrandTotal.expected),
          formatINRPlain(classSummaryGrandTotal.collected),
          formatINRPlain(classSummaryGrandTotal.outstanding),
          classSummaryGrandTotal.overdue,
          `${classSummaryGrandTotal.pct}%`,
        ],
      ],
      filename: `Class_Fee_Summary_${todayISO()}.pdf`,
    });
    showToast('Class-wise Fee Summary PDF downloaded.');
  };

  const handleDownloadCompleteLedgerPDF = (mode: 'complete' | 'filtered' = 'complete') => {
    const records = mode === 'filtered' ? filteredLedgers : data.feePayments;
    if (records.length === 0) {
      showToast('No fee ledger records available to export.', 'error');
      return;
    }

    const activeFilterParts: string[] = [];
    if (mode === 'filtered') {
      if (classFilter !== 'all') activeFilterParts.push(classMap.get(classFilter) || 'Selected Class');
      if (statusFilter !== 'all') activeFilterParts.push(statusFilter.toUpperCase());
      if (agingFilter !== 'all') activeFilterParts.push(`Aging ${agingFilter}d`);
      if (search.trim()) activeFilterParts.push(`Search "${search.trim()}"`);
    }

    const scopeLabel =
      mode === 'filtered' && activeFilterParts.length > 0
        ? activeFilterParts.join(' · ')
        : 'Complete School Ledger (All Classes & Statuses)';

    downloadCompleteFeeLedgerPDF({
      school: activeSchool,
      payments: records,
      classMap,
      sectionMap,
      classOrderMap,
      scopeLabel,
      generatedBy: appUser?.displayName || appUser?.email,
    });
    showToast(
      `Complete INR fee ledger PDF downloaded (${records.length} account${records.length === 1 ? '' : 's'}).`
    );
  };

  const overdueQueueAccounts = useMemo(() => {
    return data.feePayments
      .filter((f) => {
        if (classFilter !== 'all' && f.classId !== classFilter) return false;
        const bal = getFeeBalance(f);
        const eff = getEffectiveFeeStatus(f, today);
        return bal > 0 && (eff === 'overdue' || eff === 'pending' || eff === 'partial');
      })
      .sort((a, b) => {
        const order: Record<FeePaymentStatus, number> = { overdue: 0, partial: 1, pending: 2, paid: 3 };
        return order[getEffectiveFeeStatus(a, today)] - order[getEffectiveFeeStatus(b, today)] || getFeeBalance(b) - getFeeBalance(a);
      });
  }, [data.feePayments, classFilter, today]);

  const openReminderQueue = () => {
    const initial = new Set(
      overdueQueueAccounts
        .filter((f) => getEffectiveFeeStatus(f, today) === 'overdue' && f.followUpStatus === 'none')
        .map((f) => f.id)
    );
    setSelectedReminderIds(
      initial.size > 0
        ? initial
        : new Set(overdueQueueAccounts.filter((f) => getEffectiveFeeStatus(f, today) === 'overdue').map((f) => f.id))
    );
    setReminderNote(`Batch fee reminder sent on ${todayISO()}.`);
    setReminderQueueOpen(true);
  };

  const handleCopyReminderSummary = async () => {
    const chosen = overdueQueueAccounts.filter((f) => selectedReminderIds.has(f.id));
    if (chosen.length === 0) return;
    const text = chosen
      .map((f) => {
        const stu = data.students.find((s) => s.id === f.studentId);
        const cls = classMap.get(f.classId) || '';
        const phone = stu?.guardianPhone || 'No phone';
        return `${f.studentName} (${cls}) · Due ${formatINR(getFeeBalance(f))} · Due Date ${f.dueDate} · Guardian: ${phone}`;
      })
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${chosen.length} reminder item${chosen.length === 1 ? '' : 's'} to clipboard.`);
    } catch {
      showToast('Clipboard unavailable. Use Export CSV instead.', 'error');
    }
  };

  const handleSendBatchReminders = async () => {
    const chosen = overdueQueueAccounts.filter((f) => selectedReminderIds.has(f.id));
    if (chosen.length === 0) return;
    setSendingBatchReminders(true);
    try {
      const note = reminderNote.trim() || `Batch fee reminder sent on ${todayISO()}.`;
      const count = await markFeeRemindersBatch(
        chosen.map((f) => ({ id: f.id, followUpNotes: note }))
      );
      if (appUser) {
        await createAuditLog({
          schoolId,
          actorName: appUser.displayName,
          actorRole: appUser.role,
          module: 'Fees & Finance',
          action: 'BATCH_FEE_REMINDERS',
          summary: `Marked ${count} fee accounts as reminded in batch queue.`,
        });
      }
      await refreshData();
      setReminderQueueOpen(false);
      showToast(`Marked ${count} account${count === 1 ? '' : 's'} as Reminder Sent.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update reminders.', 'error');
    } finally {
      setSendingBatchReminders(false);
    }
  };

  if (loading && data.feePayments.length === 0) {
    return <ModuleSkeleton cards={4} rows={6} />;
  }

  return (
    <div className="space-y-5">
      {/* Financial KPI Strip (INR) */}
      <StaggerGrid className="grid grid-cols-1 min-[460px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StaggerItem className="min-w-0">
          <div className="surface-card-interactive rounded-2xl p-4 sm:p-5 h-full flex flex-col justify-between min-w-0 overflow-hidden">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Layers className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Expected Fees</span>
            </div>
            <div className="mt-2.5 text-[18px] min-[480px]:text-[20px] xl:text-[22px] font-bold font-display tabular-nums tracking-tight text-slate-900 leading-tight break-words">
              <AnimatedNumber value={totals.netExpected} formatter={formatINR} />
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums break-words">
              Gross {formatINR(totals.grossExpected)}
            </div>
          </div>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <div className="surface-card-interactive rounded-2xl p-4 sm:p-5 h-full flex flex-col justify-between min-w-0 overflow-hidden">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Wallet className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Collected</span>
            </div>
            <div className="mt-2.5 text-[18px] min-[480px]:text-[20px] xl:text-[22px] font-bold font-display tabular-nums tracking-tight text-emerald-700 leading-tight break-words">
              <AnimatedNumber value={totals.collected} formatter={formatINR} />
            </div>
            <div className="mt-2 space-y-1">
              <ProgressMeter percent={totals.pct} colorClass="bg-emerald-600" />
              <div className="text-[11px] text-slate-500 tabular-nums">{totals.pct}% collection rate</div>
            </div>
          </div>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <div className="surface-card-interactive rounded-2xl p-4 sm:p-5 h-full flex flex-col justify-between min-w-0 overflow-hidden">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <div className="w-7 h-7 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <IndianRupee className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Outstanding</span>
            </div>
            <div className="mt-2.5 text-[18px] min-[480px]:text-[20px] xl:text-[22px] font-bold font-display tabular-nums tracking-tight text-red-700 leading-tight break-words">
              <AnimatedNumber value={totals.outstanding} formatter={formatINR} />
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {totals.overdueCount} overdue account{totals.overdueCount === 1 ? '' : 's'}
            </div>
          </div>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <div className="surface-card-interactive rounded-2xl p-4 sm:p-5 h-full flex flex-col justify-between min-w-0 overflow-hidden">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Percent className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Concessions</span>
            </div>
            <div className="mt-2.5 text-[18px] min-[480px]:text-[20px] xl:text-[22px] font-bold font-display tabular-nums tracking-tight text-slate-900 leading-tight break-words">
              <AnimatedNumber value={totals.concessions} formatter={formatINR} />
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Waivers &amp; grants</div>
          </div>
        </StaggerItem>
      </StaggerGrid>

      {/* Interactive Fee Aging Buckets */}
      <div className="grid grid-cols-1 min-[440px]:grid-cols-2 xl:grid-cols-4 gap-3">
        {(
          [
            { key: 'current', label: 'Current / Due Soon', tone: 'text-sky-700 border-sky-200 bg-sky-50/70' },
            { key: '1-15', label: '1–15d Overdue', tone: 'text-amber-700 border-amber-200 bg-amber-50/70' },
            { key: '16-30', label: '16–30d Overdue', tone: 'text-orange-700 border-orange-200 bg-orange-50/70' },
            { key: '30+', label: '30+d Overdue', tone: 'text-red-700 border-red-200 bg-red-50/70' },
          ] as const
        ).map((b) => {
          const active = agingFilter === b.key;
          const bucket = agingBuckets[b.key];
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => {
                setActiveTab('ledgers');
                setAgingFilter((prev) => (prev === b.key ? 'all' : b.key));
              }}
              className={`text-left rounded-2xl p-3.5 sm:p-4 border transition-all cursor-pointer min-w-0 overflow-hidden ${
                active
                  ? `${b.tone} ring-2 ring-teal-600/30 shadow-sm`
                  : 'surface-card hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className={`text-xs font-semibold truncate ${active ? '' : 'text-slate-600'}`}>
                  {b.label}
                </span>
                <span className="text-[11px] font-display tabular-nums font-semibold px-1.5 py-0.5 rounded bg-white/80 text-slate-700 border border-slate-200 shrink-0">
                  {bucket.count}
                </span>
              </div>
              <div className={`mt-1.5 text-[15px] sm:text-base font-bold font-display tabular-nums tracking-tight break-words ${active ? '' : 'text-slate-900'}`}>
                {formatINR(bucket.amount)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Sub-Tabs */}
      <div className="surface-card rounded-2xl p-1.5 flex flex-wrap items-center justify-between gap-2">
        <AnimatedTabs
          layoutId="fees-module-tabs"
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key)}
          tabs={[
            { key: 'ledgers', label: 'Fee Ledgers', badge: data.feePayments.length },
            { key: 'summary', label: 'Class Summary' },
            { key: 'structures', label: 'Fee Structures', badge: data.feeStructures.length },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2 pr-1">
          <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap mr-1">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
            {canWriteFinance ? 'Accounts entry enabled' : 'Read-only overview'}
          </span>
          <button
            type="button"
            onClick={handleDownloadClassFeePDF}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" /> Summary PDF
          </button>
          <button
            type="button"
            onClick={() => handleDownloadCompleteLedgerPDF('complete')}
            disabled={data.feePayments.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-800 hover:bg-teal-900 disabled:bg-slate-300 disabled:text-slate-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed shadow-xs transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Complete Ledger PDF
          </button>
        </div>
      </div>

      {/* TAB 1: STUDENT FEE LEDGERS */}
      {activeTab === 'ledgers' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-3">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 flex-1">
              <div className="relative col-span-2 sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search student or admission no..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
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
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | FeePaymentStatus)}
                className="w-full sm:w-auto px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="overdue">Overdue</option>
                <option value="pending">Pending</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCSV(
                    `Student_Fee_Ledgers_${todayISO()}.csv`,
                    ['Admission No', 'Student', 'Class', 'Expected INR', 'Concession INR', 'Paid INR', 'Balance INR', 'Due Date', 'Status', 'Follow-Up'],
                    filteredLedgers.map((f) => [
                      f.admissionNo || '',
                      f.studentName,
                      classMap.get(f.classId) || '',
                      f.expectedAmount,
                      f.concessionAmount,
                      f.paidAmount,
                      getFeeBalance(f),
                      f.dueDate,
                      getEffectiveFeeStatus(f, today),
                      f.followUpStatus,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() => handleDownloadCompleteLedgerPDF('filtered')}
                disabled={filteredLedgers.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                title="Export currently filtered fee ledger view to PDF"
              >
                <FileText className="w-3.5 h-3.5" /> Ledger PDF ({filteredLedgers.length})
              </button>
              <button
                type="button"
                onClick={openReminderQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                Reminders ({overdueQueueAccounts.length})
              </button>
              {canWriteFinance && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkClassId(classFilter === 'all' ? 'all' : classFilter);
                      setBulkModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" /> Bulk Generate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const firstStu = data.students.find(
                        (s) => !data.feePayments.some((fp) => fp.studentId === s.id)
                      );
                      const matchedStruct = data.feeStructures.find((fs) => fs.classId === firstStu?.classId);
                      setNewLedgerForm({
                        studentId: firstStu?.id || data.students[0]?.id || '',
                        expectedAmount: matchedStruct?.totalAnnualFee || 50000,
                        concessionAmount: 0,
                        concessionReason: '',
                        dueDate: matchedStruct?.dueDate || addDaysISO(todayISO(), 15),
                        instalmentPlan: 'Quarterly (4 Instalments)',
                      });
                      setNewLedgerOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Student Ledger
                  </button>
                </>
              )}
            </div>
          </div>

          {focusedStudentId && (
            <div className="px-4 py-2.5 bg-teal-50 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-900">
              <span>
                Showing fee account for{' '}
                <strong>{studentMap.get(focusedStudentId)?.name || 'selected student'}</strong>.
              </span>
              <button
                type="button"
                onClick={clearFocusedStudent}
                className="px-3 py-1 bg-white border border-teal-300 hover:bg-teal-100 rounded-md font-medium text-teal-900"
              >
                Show All Fee Ledgers ({data.feePayments.length})
              </button>
            </div>
          )}

          {filteredLedgers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No student fee records match these filters.
            </div>
          ) : (
            <>
            <div className="hidden lg:block overflow-x-auto clean-scroll">
              <table className="w-full min-w-[860px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Student &amp; Class</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Net Payable</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Collected</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Balance</th>
                    <th className="py-3 px-4 whitespace-nowrap">Due Date &amp; Status</th>
                    <th className="py-3 px-4 whitespace-nowrap">Follow-Up</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredLedgers.map((f) => {
                    const net = Math.max(0, f.expectedAmount - f.concessionAmount);
                    const balance = getFeeBalance(f);
                    const effectiveStatus = getEffectiveFeeStatus(f, today);
                    return (
                      <tr key={f.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{f.studentName}</div>
                          <div className="text-slate-500">
                            {classMap.get(f.classId) || 'Class'}
                            {f.sectionId ? `-${sectionMap.get(f.sectionId) || ''}` : ''} ·{' '}
                            <span className="font-display tabular-nums">{f.admissionNo || '—'}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-display tabular-nums">
                          <div className="text-slate-900">{formatINR(net)}</div>
                          {f.concessionAmount > 0 && (
                            <div className="text-[11px] text-teal-700">
                              -{formatINR(f.concessionAmount)} waiver
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-display tabular-nums text-emerald-700 font-medium">
                          {formatINR(f.paidAmount)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-display tabular-nums font-semibold ${
                            balance > 0 ? 'text-red-700' : 'text-slate-500'
                          }`}
                        >
                          {formatINR(balance)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-display tabular-nums text-slate-700">
                            {formatDisplayDate(f.dueDate)}
                          </div>
                          <div
                            className={`font-semibold uppercase text-[11px] ${
                              effectiveStatus === 'paid'
                                ? 'text-emerald-700'
                                : effectiveStatus === 'overdue'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {effectiveStatus}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="capitalize text-slate-700">
                            {f.followUpStatus === 'none' ? '—' : f.followUpStatus.replace('_', ' ')}
                          </div>
                          {f.followUpNotes && (
                            <div className="text-[11px] text-slate-400 truncate max-w-[160px]" title={f.followUpNotes}>
                              {f.followUpNotes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setHistoryTarget(f)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded"
                            title="View receipts & download PDF"
                          >
                            <Receipt className="w-3 h-3" /> Receipts ({f.transactions?.length || 0})
                          </button>
                          {f.transactions && f.transactions.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                downloadFeeReceiptPDF({
                                  school: activeSchool,
                                  payment: f,
                                  transaction: f.transactions[f.transactions.length - 1],
                                  className: classMap.get(f.classId) || 'Class',
                                  sectionName: f.sectionId ? sectionMap.get(f.sectionId) || '' : '',
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded cursor-pointer"
                              title="Download latest Fee Receipt PDF"
                            >
                              <Download className="w-3 h-3" /> PDF
                            </button>
                          )}
                          {balance > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDownloadDefaulterNotice(f)}
                                className="p-1.5 text-slate-500 hover:text-red-700"
                                title="Download Formal Fee Payment Notice PDF"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenFeeReminder(f)}
                                className="p-1.5 text-slate-500 hover:text-teal-700"
                                title="Copy WhatsApp / Email Fee Reminder"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {canWriteFinance && balance > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setRecordPayTarget(f);
                                setPayForm({
                                  amount: balance,
                                  date: todayISO(),
                                  mode: 'UPI Reference',
                                  referenceNo: '',
                                  instalmentLabel: `Instalment ${(f.transactions?.length || 0) + 1}`,
                                  notes: '',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-teal-700 hover:bg-teal-800 rounded"
                            >
                              <IndianRupee className="w-3 h-3" /> Record Pay
                            </button>
                          )}
                          {canWriteFinance && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConcessionTarget(f);
                                  setConcessionForm({
                                    concessionAmount: f.concessionAmount,
                                    concessionReason: f.concessionReason || '',
                                  });
                                }}
                                className="p-1.5 text-slate-500 hover:text-teal-700"
                                title="Apply concession / waiver"
                              >
                                <Percent className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setFollowUpTarget(f);
                                  setFollowUpForm({
                                    followUpStatus: f.followUpStatus === 'none' ? 'reminder_sent' : f.followUpStatus,
                                    followUpNotes: f.followUpNotes || '',
                                  });
                                }}
                                className="p-1.5 text-slate-500 hover:text-amber-700"
                                title="Update payment follow-up status"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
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
            <div className="lg:hidden divide-y divide-slate-200 text-xs">
              {filteredLedgers.map((f) => {
                const net = Math.max(0, f.expectedAmount - f.concessionAmount);
                const balance = getFeeBalance(f);
                const effectiveStatus = getEffectiveFeeStatus(f, today);
                return (
                  <div key={f.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">{f.studentName}</div>
                        <div className="text-[11px] text-slate-500">
                          {classMap.get(f.classId) || 'Class'}
                          {f.sectionId ? `-${sectionMap.get(f.sectionId) || ''}` : ''} ·{' '}
                          <span className="font-display tabular-nums">{f.admissionNo || '—'}</span>
                        </div>
                      </div>
                      <span
                        className={`font-semibold uppercase text-[11px] shrink-0 ${
                          effectiveStatus === 'paid'
                            ? 'text-emerald-700'
                            : effectiveStatus === 'overdue'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {effectiveStatus}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 text-[11px] font-display tabular-nums">
                      <div>
                        <div className="text-slate-500 font-sans">Payable</div>
                        <div className="font-semibold text-slate-900">{formatINR(net)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 font-sans">Paid</div>
                        <div className="font-semibold text-emerald-700">{formatINR(f.paidAmount)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 font-sans">Balance</div>
                        <div className={`font-bold ${balance > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                          {formatINR(balance)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Due <span className="font-display tabular-nums text-slate-700">{formatDisplayDate(f.dueDate)}</span></span>
                      <span className="capitalize">{f.followUpStatus === 'none' ? '' : f.followUpStatus.replace('_', ' ')}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {canWriteFinance && balance > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecordPayTarget(f);
                            setPayForm({
                              amount: balance,
                              date: todayISO(),
                              mode: 'UPI Reference',
                              referenceNo: '',
                              instalmentLabel: `Instalment ${(f.transactions?.length || 0) + 1}`,
                              notes: '',
                            });
                          }}
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                        >
                          <IndianRupee className="w-3.5 h-3.5" /> Record Pay
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setHistoryTarget(f)}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                      >
                        <Receipt className="w-3.5 h-3.5" /> Receipts ({f.transactions?.length || 0})
                      </button>
                      {balance > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenFeeReminder(f)}
                          className="min-h-[38px] inline-flex items-center gap-1 px-2.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg"
                          aria-label="Copy fee reminder"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canWriteFinance && (
                        <button
                          type="button"
                          onClick={() => {
                            setFollowUpTarget(f);
                            setFollowUpForm({
                              followUpStatus: f.followUpStatus === 'none' ? 'reminder_sent' : f.followUpStatus,
                              followUpNotes: f.followUpNotes || '',
                            });
                          }}
                          className="min-h-[38px] inline-flex items-center gap-1 px-2.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg"
                          aria-label="Update follow-up"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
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

      {/* TAB 2: CLASS-WISE FEE SUMMARY */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          <section className="surface-card rounded-2xl p-5">
            <h2 className="font-display text-sm font-bold text-slate-900">Collection vs. Dues</h2>
            <p className="text-xs text-slate-500 mb-4 mt-0.5">Live INR totals by class.</p>
            <div className="h-56 sm:h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classSummaryRows} margin={{ top: 10, right: 12, left: 6, bottom: 0 }}>
                  <defs>
                    <linearGradient id="feesPageCollGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0D9488" />
                      <stop offset="100%" stopColor="#0F766E" />
                    </linearGradient>
                    <linearGradient id="feesPageDueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F87171" />
                      <stop offset="100%" stopColor="#DC2626" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="className" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ModernChartTooltip valueFormatter={(v) => formatINR(v)} />} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey="collected" name="Collected" fill="url(#feesPageCollGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="outstanding" name="Outstanding" fill="url(#feesPageDueGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="hidden lg:block overflow-x-auto clean-scroll">
              <table className="w-full min-w-[760px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4 text-right">Accounts</th>
                    <th className="py-3 px-4 text-right">Net Expected</th>
                    <th className="py-3 px-4 text-right">Concessions</th>
                    <th className="py-3 px-4 text-right">Collected</th>
                    <th className="py-3 px-4 text-right">Outstanding</th>
                    <th className="py-3 px-4 text-right">Collection %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {classSummaryRows.map((row) => (
                    <tr key={row.classId} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{row.className}</td>
                      <td className="py-3 px-4 text-right font-display tabular-nums">{row.studentsCount}</td>
                      <td className="py-3 px-4 text-right font-display tabular-nums">{formatINR(row.expected)}</td>
                      <td className="py-3 px-4 text-right font-display tabular-nums text-slate-600">
                        {formatINR(row.concessions)}
                      </td>
                      <td className="py-3 px-4 text-right font-display tabular-nums text-emerald-700 font-medium">
                        {formatINR(row.collected)}
                      </td>
                      <td className="py-3 px-4 text-right font-display tabular-nums text-red-700 font-medium">
                        {formatINR(row.outstanding)}
                      </td>
                      <td className="py-3 px-4 text-right font-display tabular-nums font-semibold text-slate-900">
                        {row.pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-300 text-xs font-semibold">
                  <tr>
                    <td className="py-3 px-4 text-slate-900">Grand Total (All Classes)</td>
                    <td className="py-3 px-4 text-right font-display tabular-nums text-slate-900">
                      {classSummaryGrandTotal.studentsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-display tabular-nums text-slate-900">
                      {formatINR(classSummaryGrandTotal.expected)}
                    </td>
                    <td className="py-3 px-4 text-right font-display tabular-nums text-slate-700">
                      {formatINR(classSummaryGrandTotal.concessions)}
                    </td>
                    <td className="py-3 px-4 text-right font-display tabular-nums text-emerald-800">
                      {formatINR(classSummaryGrandTotal.collected)}
                    </td>
                    <td className="py-3 px-4 text-right font-display tabular-nums text-red-800">
                      {formatINR(classSummaryGrandTotal.outstanding)}
                    </td>
                    <td className="py-3 px-4 text-right font-display tabular-nums text-slate-900">
                      {classSummaryGrandTotal.pct}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="lg:hidden divide-y divide-slate-200 text-xs">
              {classSummaryRows.map((row) => (
                <div key={row.classId} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">{row.className}</span>
                    <span className="font-display font-bold text-slate-900 tabular-nums">{row.pct}%</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-display tabular-nums">
                    <div>
                      <div className="text-slate-500 font-sans">Expected</div>
                      <div>{formatINR(row.expected)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">Collected</div>
                      <div className="text-emerald-700 font-semibold">{formatINR(row.collected)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">Due</div>
                      <div className="text-red-700 font-semibold">{formatINR(row.outstanding)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: FEE STRUCTURE MANAGEMENT */}
      {activeTab === 'structures' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Class-Wise Annual Fee Structures (INR)</h2>
              <p className="text-xs text-slate-500">Tuition, transport &amp; lab schedules.</p>
            </div>
            {canWriteFinance && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkClassId('all');
                    setBulkModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
                >
                  <Layers className="w-3.5 h-3.5" /> Bulk Generate Ledgers
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStructureForm({
                      classId: data.classes[0]?.id || '',
                      tuitionFee: 40000,
                      transportFee: 12000,
                      activityFee: 4000,
                      labFee: 2500,
                      instalmentsCount: 4,
                      dueDate: addDaysISO(todayISO(), 15),
                    });
                    setStructureModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Fee Structure
                </button>
              </div>
            )}
          </div>

          {data.feeStructures.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No fee structures configured yet.</div>
          ) : (
            <>
            <div className="hidden lg:block overflow-x-auto clean-scroll">
              <table className="w-full min-w-[740px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Class &amp; Session</th>
                    <th className="py-3 px-4 text-right">Tuition</th>
                    <th className="py-3 px-4 text-right">Transport</th>
                    <th className="py-3 px-4 text-right">Activity / Lab</th>
                    <th className="py-3 px-4 text-right">Annual Total</th>
                    <th className="py-3 px-4">Instalments / Due</th>
                    {canWriteFinance && <th className="py-3 px-4 text-right">Delete</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {data.feeStructures.map((fs) => (
                    <tr key={fs.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{fs.className}</div>
                        <div className="text-slate-500">{fs.academicSession}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-display tabular-nums">{formatINR(fs.tuitionFee)}</td>
                      <td className="py-3 px-4 text-right font-display tabular-nums">{formatINR(fs.transportFee || 0)}</td>
                      <td className="py-3 px-4 text-right font-display tabular-nums">
                        {formatINR((fs.activityFee || 0) + (fs.labFee || 0))}
                      </td>
                      <td className="py-3 px-4 text-right font-display tabular-nums font-semibold text-slate-900">
                        {formatINR(fs.totalAnnualFee)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {fs.instalmentsCount} instalments · Due {formatDisplayDate(fs.dueDate)}
                      </td>
                      {canWriteFinance && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteStructure(fs.id, fs.className)}
                            className="p-1.5 text-slate-500 hover:text-red-700"
                            title="Delete fee structure"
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
            <div className="lg:hidden divide-y divide-slate-200 text-xs">
              {data.feeStructures.map((fs) => (
                <div key={fs.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{fs.className}</div>
                      <div className="text-[11px] text-slate-500">{fs.academicSession} · {fs.instalmentsCount} instalments</div>
                    </div>
                    <div className="font-display font-bold text-sm text-slate-900 tabular-nums">
                      {formatINR(fs.totalAnnualFee)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>Tuition {formatINR(fs.tuitionFee)} · Transport {formatINR(fs.transportFee || 0)}</span>
                    <span className="font-display tabular-nums">Due {formatDisplayDate(fs.dueDate)}</span>
                  </div>
                  {canWriteFinance && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleDeleteStructure(fs.id, fs.className)}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg"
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

      {/* Modal: Record Manual Payment */}
      <Modal
        open={Boolean(recordPayTarget)}
        title={`Record Manual Fee Payment — ${recordPayTarget?.studentName || ''}`}
        subtitle="Entered by authorized Accounts Staff. Generates an official downloadable INR receipt."
        onClose={() => setRecordPayTarget(null)}
        size="md"
      >
        {recordPayTarget && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between">
              <span className="text-slate-600">Remaining Balance:</span>
              <span className="font-display tabular-nums font-semibold text-red-700">
                {formatINR(
                  Math.max(0, recordPayTarget.expectedAmount - recordPayTarget.concessionAmount - recordPayTarget.paidAmount)
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Amount Received (INR) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date *</label>
                <input
                  type="date"
                  required
                  value={payForm.date}
                  onChange={(e) => setPayForm({ ...payForm, date: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode *</label>
                <select
                  value={payForm.mode}
                  onChange={(e) => setPayForm({ ...payForm, mode: e.target.value as FeeTransaction['mode'] })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="UPI Reference">UPI Reference</option>
                  <option value="Bank Transfer">Bank Transfer (NEFT/IMPS)</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reference / Cheque No.</label>
                <input
                  placeholder="UTR / Cheque / Slip No."
                  value={payForm.referenceNo}
                  onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Instalment Description *</label>
              <input
                required
                value={payForm.instalmentLabel}
                onChange={(e) => setPayForm({ ...payForm, instalmentLabel: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setRecordPayTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {saving ? 'Recording...' : 'Record Payment & Issue Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Receipts & Payment History + PDF Download */}
      <Modal
        open={Boolean(historyTarget)}
        title={`Payment History & Official Receipts — ${historyTarget?.studentName || ''}`}
        subtitle={
          historyTarget
            ? `${classMap.get(historyTarget.classId) || ''} · Paid ${formatINR(historyTarget.paidAmount)} of ${formatINR(
                Math.max(0, historyTarget.expectedAmount - historyTarget.concessionAmount)
              )}`
            : ''
        }
        onClose={() => setHistoryTarget(null)}
      >
        {historyTarget && (
          <div className="space-y-3 text-xs">
            {!historyTarget.transactions || historyTarget.transactions.length === 0 ? (
              <p className="text-slate-500 py-4 text-center">No payments have been recorded on this account yet.</p>
            ) : (
              historyTarget.transactions.map((tx, idx) => (
                <div
                  key={`${tx.receiptNumber}-${idx}`}
                  className="p-4 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-display tabular-nums font-semibold text-slate-900">
                      {tx.receiptNumber} · {formatINR(tx.amount)}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {tx.instalmentLabel} · {tx.mode} ({tx.referenceNo || '—'}) · {formatDisplayDate(tx.date)}
                    </div>
                    <div className="text-[11px] text-slate-400">Recorded by {tx.recordedByName}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFeeReceiptPDF({
                        school: activeSchool,
                        payment: historyTarget,
                        transaction: tx,
                        className: classMap.get(historyTarget.classId) || 'Class',
                        sectionName: historyTarget.sectionId ? sectionMap.get(historyTarget.sectionId) || '' : '',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF Receipt
                  </button>
                </div>
              ))
            )}
            {getFeeBalance(historyTarget) > 0 && (
              <div className="pt-3 mt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-slate-600">
                  Remaining Balance:{' '}
                  <strong className="font-display tabular-nums text-red-700">{formatINR(getFeeBalance(historyTarget))}</strong>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenFeeReminder(historyTarget)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Parent Reminder
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadDefaulterNotice(historyTarget)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Download Fee Notice PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal: Concession / Waiver */}
      <Modal
        open={Boolean(concessionTarget)}
        title={`Concession / Waiver — ${concessionTarget?.studentName || ''}`}
        onClose={() => setConcessionTarget(null)}
        size="md"
      >
        <form onSubmit={handleApplyConcession} className="space-y-4">
          {concessionTarget && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between">
              <span className="text-slate-600">Max Allowed Waiver (Expected − Paid):</span>
              <span className="font-display tabular-nums font-semibold text-slate-900">
                {formatINR(Math.max(0, concessionTarget.expectedAmount - concessionTarget.paidAmount))}
              </span>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Concession Amount (INR) *</label>
            <input
              type="number"
              min={0}
              max={
                concessionTarget
                  ? Math.max(0, concessionTarget.expectedAmount - concessionTarget.paidAmount)
                  : 1000000
              }
              required
              value={concessionForm.concessionAmount}
              onChange={(e) => setConcessionForm({ ...concessionForm, concessionAmount: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Approval Reason / Policy *</label>
            <input
              required
              placeholder="e.g., Sibling concession, Merit scholarship, Principal waiver"
              value={concessionForm.concessionReason}
              onChange={(e) => setConcessionForm({ ...concessionForm, concessionReason: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setConcessionTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Updating...' : 'Apply Concession'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Payment Follow-Up Status */}
      <Modal
        open={Boolean(followUpTarget)}
        title={`Payment Follow-Up — ${followUpTarget?.studentName || ''}`}
        onClose={() => setFollowUpTarget(null)}
        size="md"
      >
        <form onSubmit={handleSaveFollowUp} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Follow-Up Status *</label>
            <select
              value={followUpForm.followUpStatus}
              onChange={(e) =>
                setFollowUpForm({ ...followUpForm, followUpStatus: e.target.value as FeeFollowUpStatus })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="none">None</option>
              <option value="reminder_sent">Reminder Sent</option>
              <option value="promised_date">Parent Promised Payment Date</option>
              <option value="escalated">Escalated to Principal Office</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Follow-Up Notes</label>
            <textarea
              rows={3}
              placeholder="Record guardian call date, promised payment schedule, or reminder notice..."
              value={followUpForm.followUpNotes}
              onChange={(e) => setFollowUpForm({ ...followUpForm, followUpNotes: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setFollowUpTarget(null)}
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

      {/* Modal: Add Fee Structure */}
      <Modal open={structureModalOpen} title="Add Class Fee Structure (INR)" onClose={() => setStructureModalOpen(false)} size="md">
        <form onSubmit={handleSaveStructure} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
            <select
              required
              value={structureForm.classId}
              onChange={(e) => setStructureForm({ ...structureForm, classId: e.target.value })}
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tuition Fee (₹) *</label>
              <input
                type="number"
                min={0}
                required
                value={structureForm.tuitionFee}
                onChange={(e) => setStructureForm({ ...structureForm, tuitionFee: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Transport Fee (₹)</label>
              <input
                type="number"
                min={0}
                value={structureForm.transportFee}
                onChange={(e) => setStructureForm({ ...structureForm, transportFee: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Activity Fee (₹)</label>
              <input
                type="number"
                min={0}
                value={structureForm.activityFee}
                onChange={(e) => setStructureForm({ ...structureForm, activityFee: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lab Fee (₹)</label>
              <input
                type="number"
                min={0}
                value={structureForm.labFee}
                onChange={(e) => setStructureForm({ ...structureForm, labFee: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Instalments Count</label>
              <input
                type="number"
                min={1}
                max={12}
                value={structureForm.instalmentsCount}
                onChange={(e) => setStructureForm({ ...structureForm, instalmentsCount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Next Due Date *</label>
              <input
                type="date"
                required
                value={structureForm.dueDate}
                onChange={(e) => setStructureForm({ ...structureForm, dueDate: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStructureModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Fee Structure'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Student Fee Ledger */}
      <Modal open={newLedgerOpen} title="Create Student Fee Ledger (INR)" onClose={() => setNewLedgerOpen(false)} size="md">
        <form onSubmit={handleCreateLedger} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Student *</label>
            <select
              required
              value={newLedgerForm.studentId}
              onChange={(e) => {
                const stu = data.students.find((s) => s.id === e.target.value);
                const struct = data.feeStructures.find((fs) => fs.classId === stu?.classId);
                setNewLedgerForm({
                  ...newLedgerForm,
                  studentId: e.target.value,
                  expectedAmount: struct?.totalAnnualFee ?? newLedgerForm.expectedAmount,
                });
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select student...</option>
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({classMap.get(s.classId) || ''})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expected Annual Fee (₹) *</label>
              <input
                type="number"
                min={0}
                required
                value={newLedgerForm.expectedAmount}
                onChange={(e) => setNewLedgerForm({ ...newLedgerForm, expectedAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Concession / Waiver (₹)</label>
              <input
                type="number"
                min={0}
                max={newLedgerForm.expectedAmount}
                value={newLedgerForm.concessionAmount}
                onChange={(e) => setNewLedgerForm({ ...newLedgerForm, concessionAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          {newLedgerForm.concessionAmount > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Concession Reason</label>
              <input
                maxLength={200}
                placeholder="e.g., Merit scholarship, Sibling concession"
                value={newLedgerForm.concessionReason}
                onChange={(e) => setNewLedgerForm({ ...newLedgerForm, concessionReason: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Due Date *</label>
            <input
              type="date"
              required
              value={newLedgerForm.dueDate}
              onChange={(e) => setNewLedgerForm({ ...newLedgerForm, dueDate: e.target.value })}
              className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setNewLedgerOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {saving ? 'Creating...' : 'Create Ledger'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Bulk Generate Fee Ledgers from Class Fee Structures */}
      <Modal
        open={bulkModalOpen}
        title="Bulk Generate Student Fee Ledgers"
        subtitle={`Academic Session ${activeSession} — automatically skips students who already have a ledger.`}
        onClose={() => setBulkModalOpen(false)}
        size="lg"
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Target Class Scope</label>
            <select
              value={bulkClassId}
              onChange={(e) => setBulkClassId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Classes with Configured Fee Structures</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 min-[440px]:grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Active Students</div>
              <div className="mt-1 text-lg font-bold font-display tabular-nums text-slate-900">
                {bulkPlan.matchedActiveStudents}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-emerald-700">New Ledgers</div>
              <div className="mt-1 text-lg font-bold font-display tabular-nums text-emerald-800">
                {bulkPlan.toCreate.length}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Skipped (Exists)</div>
              <div className="mt-1 text-lg font-bold font-display tabular-nums text-slate-700">
                {bulkPlan.skippedExistingCount}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Total New Value</div>
              <div className="mt-1 text-base font-bold font-display tabular-nums text-slate-900">
                {formatINR(bulkPlan.totalExpectedAmount)}
              </div>
            </div>
          </div>

          {bulkPlan.missingStructureCount > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
              {bulkPlan.missingStructureCount} active student{bulkPlan.missingStructureCount === 1 ? '' : 's'} belong to a class without a configured Fee Structure yet. Add a class fee structure under the Fee Structures tab to include them.
            </div>
          )}

          {bulkPlan.perClassBreakdown.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3">Class</th>
                    <th className="py-2 px-3 text-right">Annual Fee</th>
                    <th className="py-2 px-3 text-right">Already Exists</th>
                    <th className="py-2 px-3 text-right">Will Generate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bulkPlan.perClassBreakdown.map((row) => (
                    <tr key={row.classId}>
                      <td className="py-2 px-3 font-medium text-slate-900">{row.className}</td>
                      <td className="py-2 px-3 text-right font-display tabular-nums">
                        {formatINR(row.annualFee)}
                      </td>
                      <td className="py-2 px-3 text-right font-display tabular-nums text-slate-500">
                        {row.skippedCount}
                      </td>
                      <td className="py-2 px-3 text-right font-display tabular-nums font-semibold text-teal-800">
                        {row.toCreateCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setBulkModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || bulkPlan.toCreate.length === 0}
              onClick={() => void handleBulkGenerateLedgers()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
            >
              <Layers className="w-3.5 h-3.5" />
              {saving
                ? 'Generating...'
                : bulkPlan.toCreate.length === 0
                ? 'All Active Students Covered'
                : `Generate ${bulkPlan.toCreate.length} Ledger${bulkPlan.toCreate.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </Modal>

      <ParentMessageModal
        draft={messageDraft}
        onClose={() => setMessageDraft(null)}
        onCopied={(msg) => showToast(msg)}
      />

      {/* Slide-Over Drawer: One-Click Batch Fee Reminder Queue */}
      <SlideOverDrawer
        open={reminderQueueOpen}
        onClose={() => setReminderQueueOpen(false)}
        title="Batch Fee Reminder Queue"
        subtitle={`${overdueQueueAccounts.length} pending or overdue account${overdueQueueAccounts.length === 1 ? '' : 's'}`}
        maxWidthClass="max-w-xl"
        badge={
          <span className="text-[11px] font-display tabular-nums font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
            {selectedReminderIds.size} selected
          </span>
        }
        footer={
          <div className="space-y-2.5">
            {canWriteFinance && (
              <input
                type="text"
                maxLength={280}
                value={reminderNote}
                onChange={(e) => setReminderNote(e.target.value)}
                placeholder="Reminder note saved to selected ledgers..."
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl"
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedReminderIds.size === 0}
                  onClick={() => void handleCopyReminderSummary()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-xl cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy List
                </button>
                <button
                  type="button"
                  disabled={selectedReminderIds.size === 0}
                  onClick={() => {
                    const chosen = overdueQueueAccounts.filter((f) => selectedReminderIds.has(f.id));
                    downloadCSV(
                      `Fee_Reminders_${todayISO()}.csv`,
                      ['Student', 'Class', 'Balance', 'Due Date', 'Status', 'Guardian Phone', 'Follow-Up'],
                      chosen.map((f) => {
                        const stu = data.students.find((s) => s.id === f.studentId);
                        return [
                          f.studentName,
                          classMap.get(f.classId) || '',
                          getFeeBalance(f),
                          f.dueDate,
                          getEffectiveFeeStatus(f, today),
                          stu?.guardianPhone || '',
                          f.followUpStatus,
                        ];
                      })
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-xl cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
              {canWriteFinance && (
                <button
                  type="button"
                  disabled={selectedReminderIds.size === 0 || sendingBatchReminders}
                  onClick={() => void handleSendBatchReminders()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 disabled:opacity-50 rounded-xl cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {sendingBatchReminders
                    ? 'Updating...'
                    : `Mark ${selectedReminderIds.size} Reminded`}
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          {/* Quick selection chips */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedReminderIds(new Set(overdueQueueAccounts.map((f) => f.id)))}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedReminderIds(
                    new Set(overdueQueueAccounts.filter((f) => getEffectiveFeeStatus(f, today) === 'overdue').map((f) => f.id))
                  )
                }
                className="px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                Overdue Only
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedReminderIds(
                    new Set(overdueQueueAccounts.filter((f) => f.followUpStatus === 'none').map((f) => f.id))
                  )
                }
                className="px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer"
              >
                Unsent Only
              </button>
              <button
                type="button"
                onClick={() => setSelectedReminderIds(new Set())}
                className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="font-display font-semibold text-slate-900 tabular-nums">
              {formatINR(
                overdueQueueAccounts
                  .filter((f) => selectedReminderIds.has(f.id))
                  .reduce((sum, f) => sum + getFeeBalance(f), 0)
              )}
            </div>
          </div>

          {overdueQueueAccounts.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              All accounts are settled for the current filter.
            </div>
          ) : (
            <div className="space-y-2">
              {overdueQueueAccounts.map((f) => {
                const eff = getEffectiveFeeStatus(f, today);
                const bal = getFeeBalance(f);
                const stu = data.students.find((s) => s.id === f.studentId);
                const checked = selectedReminderIds.has(f.id);
                return (
                  <label
                    key={f.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                      checked
                        ? 'bg-teal-50/55 border-teal-300/80'
                        : 'bg-white/80 border-slate-200/75 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setSelectedReminderIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(f.id)) next.delete(f.id);
                          else next.add(f.id);
                          return next;
                        });
                      }}
                      className="mt-0.5 rounded border-slate-300 text-teal-700"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">{f.studentName}</span>
                        <span className="font-display font-bold text-slate-900 tabular-nums shrink-0">
                          {formatINR(bal)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                        <span>{classMap.get(f.classId) || 'Class'}</span>
                        <span>·</span>
                        <span
                          className={`font-semibold capitalize ${
                            eff === 'overdue' ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {eff}
                        </span>
                        <span>·</span>
                        <span>Due {formatDisplayDate(f.dueDate)}</span>
                        {stu?.guardianPhone && (
                          <>
                            <span>·</span>
                            <span className="font-display tabular-nums">{stu.guardianPhone}</span>
                          </>
                        )}
                      </div>
                      {f.followUpStatus !== 'none' && (
                        <div className="text-[11px] text-teal-700 font-medium mt-1 capitalize">
                          Status: {f.followUpStatus.replace('_', ' ')}
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </SlideOverDrawer>
    </div>
  );
};
