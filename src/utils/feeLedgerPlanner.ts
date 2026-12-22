import type { FeePayment, FeeStructure, Student } from '../types/models';
import { getEffectiveFeeStatus } from './analytics';
import { addDaysISO, todayISO } from './formatters';

export interface PlannedFeeLedger {
  schoolId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  classId: string;
  sectionId: string;
  academicSession: string;
  expectedAmount: number;
  concessionAmount: number;
  concessionReason: string;
  dueDate: string;
  instalmentPlan: string;
  status: FeePayment['status'];
}

export interface BulkLedgerPlan {
  session: string;
  matchedActiveStudents: number;
  skippedExistingCount: number;
  missingStructureCount: number;
  toCreate: PlannedFeeLedger[];
  totalExpectedAmount: number;
  perClassBreakdown: {
    classId: string;
    className: string;
    toCreateCount: number;
    skippedCount: number;
    annualFee: number;
  }[];
}

/**
 * Computes which active students need a fee ledger generated from configured
 * class fee structures for a given academic session, strictly skipping any
 * student who already has a ledger for that session.
 */
export function planBulkFeeLedgers(params: {
  schoolId: string;
  session: string;
  selectedClassId: string; // 'all' or specific classId
  students: Student[];
  feeStructures: FeeStructure[];
  existingPayments: FeePayment[];
  today?: string;
}): BulkLedgerPlan {
  const {
    schoolId,
    session,
    selectedClassId,
    students,
    feeStructures,
    existingPayments,
    today = todayISO(),
  } = params;

  const structureByClass = new Map<string, FeeStructure>();
  for (const fs of feeStructures) {
    // Prefer matching academicSession if multiple exist for same class
    const prev = structureByClass.get(fs.classId);
    if (!prev || fs.academicSession === session) {
      structureByClass.set(fs.classId, fs);
    }
  }

  const existingStudentIds = new Set<string>();
  for (const fp of existingPayments) {
    if ((fp.academicSession || session) === session) {
      existingStudentIds.add(fp.studentId);
    }
  }

  const candidateStudents = students.filter((s) => {
    if (s.status !== 'active') return false;
    if (selectedClassId !== 'all' && s.classId !== selectedClassId) return false;
    return true;
  });

  const toCreate: PlannedFeeLedger[] = [];
  let skippedExistingCount = 0;
  let missingStructureCount = 0;

  const classCounters = new Map<
    string,
    { classId: string; className: string; toCreateCount: number; skippedCount: number; annualFee: number }
  >();

  for (const stu of candidateStudents) {
    const struct = structureByClass.get(stu.classId);
    if (!struct) {
      missingStructureCount += 1;
      continue;
    }

    const bucket = classCounters.get(stu.classId) || {
      classId: stu.classId,
      className: struct.className,
      toCreateCount: 0,
      skippedCount: 0,
      annualFee: struct.totalAnnualFee,
    };

    if (existingStudentIds.has(stu.id)) {
      skippedExistingCount += 1;
      bucket.skippedCount += 1;
      classCounters.set(stu.classId, bucket);
      continue;
    }

    const dueDate =
      struct.dueDate && struct.dueDate.length >= 10 ? struct.dueDate : addDaysISO(today, 15);
    const instalments = struct.instalmentsCount || 4;
    const instalmentPlan =
      instalments === 1
        ? 'Annual (1 Instalment)'
        : instalments === 2
        ? 'Semi-Annual (2 Instalments)'
        : instalments === 4
        ? 'Quarterly (4 Instalments)'
        : `${instalments} Instalments`;

    const status = getEffectiveFeeStatus(
      {
        expectedAmount: struct.totalAnnualFee,
        concessionAmount: 0,
        paidAmount: 0,
        dueDate,
      },
      today
    );

    toCreate.push({
      schoolId,
      studentId: stu.id,
      studentName: stu.name,
      admissionNo: stu.admissionNo,
      classId: stu.classId,
      sectionId: stu.sectionId,
      academicSession: session,
      expectedAmount: struct.totalAnnualFee,
      concessionAmount: 0,
      concessionReason: '',
      dueDate,
      instalmentPlan,
      status,
    });

    bucket.toCreateCount += 1;
    classCounters.set(stu.classId, bucket);
  }

  return {
    session,
    matchedActiveStudents: candidateStudents.length,
    skippedExistingCount,
    missingStructureCount,
    toCreate,
    totalExpectedAmount: toCreate.reduce((sum, item) => sum + item.expectedAmount, 0),
    perClassBreakdown: Array.from(classCounters.values()).sort((a, b) =>
      a.className.localeCompare(b.className)
    ),
  };
}
