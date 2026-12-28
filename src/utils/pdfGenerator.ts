import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AcademicResult,
  AttendanceRecord,
  FeePayment,
  FeeTransaction,
  School,
  Student,
  StudentFollowUp,
} from '../types/models';
import { getEffectiveFeeStatus, getFeeBalance } from './analytics';
import { formatDisplayDate, formatINRPlain, todayISO } from './formatters';

function getGradeLabel(pct: number, minPassPct: number): string {
  if (pct >= 90) return 'A1 (Outstanding)';
  if (pct >= 80) return 'A2 (Excellent)';
  if (pct >= 70) return 'B1 (Very Good)';
  if (pct >= 60) return 'B2 (Good)';
  if (pct >= 50) return 'C (Satisfactory)';
  if (pct >= minPassPct) return 'D (Pass)';
  return 'Needs Support';
}

export function downloadFeeReceiptPDF(params: {
  school: School | null;
  payment: FeePayment;
  transaction: FeeTransaction;
  className: string;
  sectionName: string;
}): void {
  const { school, payment, transaction, className, sectionName } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(school?.name || "SCOLVYA — Less Chasing More Leading", 40, 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `${school?.address || 'School Accounts Office'} | Session ${school?.academicSession || payment.academicSession || '2026-27'}`,
    40,
    54
  );
  doc.text(`Official Fee Payment Receipt${school?.isDemo ? ' (DEMO WORKSPACE)' : ''}`, 40, 70);

  // Receipt Meta Box
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Receipt No: ${transaction.receiptNumber}`, 40, 118);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Date: ${formatDisplayDate(transaction.date)}`, 430, 118);

  doc.setDrawColor(226, 232, 240);
  doc.line(40, 128, 555, 128);

  const netPayable = Math.max(0, payment.expectedAmount - payment.concessionAmount);
  const balanceAfter = Math.max(0, netPayable - payment.paidAmount);
  const accountStatus = getEffectiveFeeStatus(payment, todayISO()).toUpperCase();

  autoTable(doc, {
    startY: 142,
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 10 },
    styles: { fontSize: 10, cellPadding: 8, textColor: [15, 23, 42] },
    head: [['Student & Account Details', 'Value']],
    body: [
      ['Student Name', payment.studentName],
      ['Admission No.', payment.admissionNo || '—'],
      ['Class & Section', `${className}${sectionName ? ` - ${sectionName}` : ''}`],
      ['Instalment / Description', transaction.instalmentLabel],
      ['Payment Mode', transaction.mode],
      ['Reference / Cheque No.', transaction.referenceNo || '—'],
      ['Amount Received (INR)', formatINRPlain(transaction.amount)],
      ['Recorded By (Accounts)', transaction.recordedByName],
    ],
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 410;

  const summaryBody: [string, string][] = [
    ['Total Expected Annual Fee:', formatINRPlain(payment.expectedAmount)],
    [
      payment.concessionAmount > 0 && payment.concessionReason
        ? `Concession / Waiver (${payment.concessionReason}):`
        : 'Concession / Waiver:',
      formatINRPlain(payment.concessionAmount),
    ],
    ['Net Payable Amount:', formatINRPlain(netPayable)],
    ['Total Paid Till Date:', formatINRPlain(payment.paidAmount)],
    ['Current Outstanding Balance:', formatINRPlain(balanceAfter)],
    ['Account Payment Status:', accountStatus],
  ];

  autoTable(doc, {
    startY: finalY + 18,
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: 5 },
    body: summaryBody,
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 260 },
      1: { halign: 'right' },
    },
  });

  const sigY = Math.min(750, ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 560) + 60);
  doc.setDrawColor(148, 163, 184);
  doc.line(40, sigY, 200, sigY);
  doc.line(390, sigY, 555, sigY);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Authorized Accounts Officer', 40, sigY + 14);
  doc.text('School Stamp / Principal Office', 390, sigY + 14);
  doc.text(`Generated on ${formatDisplayDate(todayISO())} via SCOLVYA — Less Chasing More Leading`, 40, 810);

  doc.save(`Fee_Receipt_${transaction.receiptNumber}_${payment.studentName.replace(/\s+/g, '_')}.pdf`);
}

export function downloadStudentReportCardPDF(params: {
  school: School | null;
  student: Student;
  className: string;
  sectionName: string;
  attendance: AttendanceRecord[];
  results: AcademicResult[];
  followUps: StudentFollowUp[];
}): void {
  const { school, student, className, sectionName, attendance, results, followUps } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const minAttPct = school?.minAttendancePct ?? 75;
  const minPassPct = school?.minPassMarksPct ?? 40;

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 88, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(school?.name || "SCOLVYA — Less Chasing More Leading", 40, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `${school?.board ? `${school.board} Affiliated | ` : ''}${school?.address || 'Academic Office'}`,
    40,
    52
  );
  doc.text(
    `STUDENT PROGRESS REPORT CARD  |  Session ${school?.academicSession || '2026-27'}${school?.isDemo ? '  (DEMO)' : ''}`,
    40,
    70
  );

  // Student Profile Table
  autoTable(doc, {
    startY: 106,
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 6, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 115 },
      2: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 115 },
    },
    body: [
      ['Student Name', student.name, 'Admission No.', student.admissionNo],
      ['Class & Section', `${className}${sectionName ? ` - ${sectionName}` : ''}`, 'Roll No.', student.rollNo],
      ['Guardian Name', student.guardianName, 'Guardian Phone', student.guardianPhone],
      ['Enrollment Status', student.status.toUpperCase(), 'Report Date', formatDisplayDate(todayISO())],
    ],
  });

  // Attendance Summary
  const totalDays = attendance.length;
  const presentDays = attendance.filter((a) => a.status === 'present').length;
  const lateHalfDays = attendance.filter((a) => a.status === 'late' || a.status === 'half_day').length;
  const absentDays = attendance.filter((a) => a.status === 'absent').length;
  const attended = presentDays + lateHalfDays;
  const attPct = totalDays > 0 ? Math.round((attended / totalDays) * 100) : null;
  const attStanding =
    attPct === null
      ? 'No Attendance Recorded'
      : attPct >= minAttPct
      ? `Meets Threshold (>= ${minAttPct}%)`
      : `Below School Threshold (${minAttPct}%)`;

  const y1 = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220) + 16;
  autoTable(doc, {
    startY: y1,
    theme: 'grid',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 9.5 },
    styles: { fontSize: 9, cellPadding: 6, textColor: [15, 23, 42] },
    head: [['Days Recorded', 'Present', 'Late / Half-Day', 'Absent', 'Attendance %', 'Standing']],
    body: [[String(totalDays), String(presentDays), String(lateHalfDays), String(absentDays), attPct !== null ? `${attPct}%` : '—', attStanding]],
  });

  // Academic Assessment Results
  const y2 = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300) + 18;
  const sortedResults = [...results].sort((a, b) =>
    `${a.examName}_${a.subjectName}`.localeCompare(`${b.examName}_${b.subjectName}`)
  );

  const validResults = sortedResults.filter((r) => r.maxMarks > 0);
  const overallAvg =
    validResults.length > 0
      ? Math.round(validResults.reduce((s, r) => s + (r.marksObtained / r.maxMarks) * 100, 0) / validResults.length)
      : null;

  autoTable(doc, {
    startY: y2,
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 9.5 },
    styles: { fontSize: 9, cellPadding: 6, textColor: [15, 23, 42] },
    head: [['Examination', 'Subject', 'Marks', 'Max Marks', 'Percentage', 'Grade / Standing']],
    body:
      validResults.length > 0
        ? [
            ...validResults.map((r) => {
              const pct = Math.round((r.marksObtained / r.maxMarks) * 100);
              return [
                r.examName,
                r.subjectName,
                String(r.marksObtained),
                String(r.maxMarks),
                `${pct}%`,
                getGradeLabel(pct, minPassPct),
              ];
            }),
            [
              'OVERALL',
              `${validResults.length} Subject Record(s)`,
              String(validResults.reduce((s, r) => s + r.marksObtained, 0)),
              String(validResults.reduce((s, r) => s + r.maxMarks, 0)),
              overallAvg !== null ? `${overallAvg}%` : '—',
              overallAvg !== null ? getGradeLabel(overallAvg, minPassPct) : '—',
            ],
          ]
        : [['—', 'No examination marks recorded yet', '—', '—', '—', '—']],
  });

  // Teacher & Support Notes (if any)
  let nextY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 520) + 18;
  if (followUps.length > 0 && nextY < 680) {
    autoTable(doc, {
      startY: nextY,
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 9 },
      styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
      head: [['Faculty / Counsellor', 'Support Status', 'Review & Intervention Remarks']],
      body: followUps.slice(0, 4).map((fu) => [
        fu.assignedStaffName,
        fu.status.replace('_', ' ').toUpperCase(),
        fu.notes,
      ]),
    });
    nextY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? nextY + 60) + 24;
  }

  // Signature Footer
  const sigY = Math.min(765, Math.max(nextY + 30, 710));
  doc.setDrawColor(148, 163, 184);
  doc.line(40, sigY, 185, sigY);
  doc.line(225, sigY, 370, sigY);
  doc.line(410, sigY, 555, sigY);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Class Teacher', 80, sigY + 14);
  doc.text(school?.principalName || 'Principal', 270, sigY + 14);
  doc.text('Parent / Guardian', 445, sigY + 14);
  doc.setFontSize(8);
  doc.text(
    `Generated on ${formatDisplayDate(todayISO())} via SCOLVYA — Less Chasing More Leading`,
    40,
    812
  );

  doc.save(`Report_Card_${student.admissionNo}_${student.name.replace(/\s+/g, '_')}.pdf`);
}

export function downloadFeeDefaulterNoticePDF(params: {
  school: School | null;
  payment: FeePayment;
  className: string;
  sectionName: string;
  guardianName?: string;
  guardianPhone?: string;
}): void {
  const { school, payment, className, sectionName, guardianName, guardianPhone } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const netPayable = Math.max(0, payment.expectedAmount - payment.concessionAmount);
  const balance = getFeeBalance(payment);
  const status = getEffectiveFeeStatus(payment, todayISO());

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 86, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(school?.name || "SCOLVYA — Less Chasing More Leading", 40, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `${school?.address || 'School Accounts Office'}${school?.phone ? ` | Tel: ${school.phone}` : ''}`,
    40,
    52
  );
  doc.text(
    `${status === 'overdue' ? 'OVERDUE FEE NOTICE & PAYMENT REMINDER' : 'FEE PAYMENT REMINDER NOTICE'}  |  Session ${payment.academicSession || school?.academicSession || '2026-27'}`,
    40,
    70
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Date: ${formatDisplayDate(todayISO())}`, 435, 114);
  doc.text(`To,`, 40, 114);
  doc.setFont('helvetica', 'normal');
  doc.text(`${guardianName || `Parent / Guardian of ${payment.studentName}`}`, 40, 130);
  if (guardianPhone) {
    doc.text(`Contact: ${guardianPhone}`, 40, 145);
  }

  doc.setFont('helvetica', 'bold');
  doc.text(
    `Subject: ${status === 'overdue' ? 'Overdue' : 'Pending'} School Fee Balance Reminder — ${payment.studentName} (${className}${sectionName ? `-${sectionName}` : ''})`,
    40,
    176
  );

  doc.setFont('helvetica', 'normal');
  const intro = `Dear Parent/Guardian, this is a formal reminder from the Accounts Office of ${school?.name || 'our school'} regarding the outstanding school fee balance for your ward. Kindly review the fee ledger summary below and arrange payment at your earliest convenience.`;
  const wrappedIntro = doc.splitTextToSize(intro, 515);
  doc.text(wrappedIntro, 40, 198);

  autoTable(doc, {
    startY: 244,
    theme: 'grid',
    headStyles: { fillColor: [185, 28, 28], textColor: 255, fontSize: 10 },
    styles: { fontSize: 10, cellPadding: 7, textColor: [15, 23, 42] },
    head: [['Fee Account Particulars', 'Details (INR)']],
    body: [
      ['Student Name', payment.studentName],
      ['Admission No. & Class', `${payment.admissionNo || '—'}  |  ${className}${sectionName ? ` - ${sectionName}` : ''}`],
      ['Instalment Plan', payment.instalmentPlan || 'Standard Academic Schedule'],
      ['Annual Expected Fee', formatINRPlain(payment.expectedAmount)],
      [
        payment.concessionAmount > 0 && payment.concessionReason
          ? `Concession / Waiver (${payment.concessionReason})`
          : 'Concession / Waiver',
        formatINRPlain(payment.concessionAmount),
      ],
      ['Net Payable Amount', formatINRPlain(netPayable)],
      ['Amount Paid Till Date', formatINRPlain(payment.paidAmount)],
      ['Outstanding Balance Due', formatINRPlain(balance)],
      ['Payment Due Date', formatDisplayDate(payment.dueDate)],
      ['Account Status', status.toUpperCase()],
    ],
  });

  const yAfter = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 540) + 24;
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const noteText =
    'Payment Instructions: Please submit the balance at the School Accounts Counter (Cash / Cheque / UPI / Bank Transfer) quoting the student Admission Number to receive an official printed receipt. If payment has already been made, kindly share the transaction reference with the Accounts Office and disregard this notice.';
  doc.text(doc.splitTextToSize(noteText, 515), 40, yAfter);

  const sigY = Math.min(755, yAfter + 90);
  doc.setDrawColor(148, 163, 184);
  doc.line(40, sigY, 210, sigY);
  doc.line(385, sigY, 555, sigY);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Accounts Officer', 40, sigY + 14);
  doc.text(school?.principalName || 'Principal', 385, sigY + 14);
  doc.setFontSize(8);
  doc.text(
    `Generated on ${formatDisplayDate(todayISO())} via SCOLVYA — Less Chasing More Leading`,
    40,
    812
  );

  doc.save(`Fee_Notice_${payment.admissionNo || payment.studentId}_${payment.studentName.replace(/\s+/g, '_')}.pdf`);
}

export function downloadExecutiveReportPDF(params: {
  school: School | null;
  reportTitle: string;
  summaryRows: [string, string][];
  tableHead: string[];
  tableRows: (string | number)[][];
  filename: string;
}): void {
  const { school, reportTitle, summaryRows, tableHead, tableRows, filename } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 76, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(school?.name || "SCOLVYA — Less Chasing More Leading", 40, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${reportTitle}  |  Session ${school?.academicSession || '2026-27'}  |  Date: ${formatDisplayDate(todayISO())}`, 40, 54);

  autoTable(doc, {
    startY: 96,
    theme: 'striped',
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 10 },
    styles: { fontSize: 9.5, cellPadding: 6 },
    head: [['Key Operational Indicator', 'Current Figure']],
    body: summaryRows,
  });

  if (tableRows.length > 0) {
    const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260) + 20;
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 9 },
      styles: { fontSize: 8.5, cellPadding: 5 },
      head: [tableHead],
      body: tableRows.map((r) => r.map((v) => String(v))),
    });
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

function formatINRDigits(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(safe));
}

function daysBetweenISO(laterISO: string, earlierISO: string): number {
  const a = new Date(`${laterISO}T00:00:00`).getTime();
  const b = new Date(`${earlierISO}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.floor((a - b) / 86_400_000);
}

export function downloadCompleteFeeLedgerPDF(params: {
  school: School | null;
  payments: FeePayment[];
  classMap: Map<string, string>;
  sectionMap: Map<string, string>;
  classOrderMap?: Map<string, number>;
  scopeLabel?: string;
  generatedBy?: string;
}): void {
  const {
    school,
    payments,
    classMap,
    sectionMap,
    classOrderMap,
    scopeLabel = 'Complete School Ledger (All Classes & Statuses)',
    generatedBy,
  } = params;

  const today = todayISO();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 32;
  const contentW = pageW - marginX * 2;

  // Sort Nursery -> Class 12 (when classOrderMap provided) then Section then Student Name
  const sortedPayments = [...payments].sort((a, b) => {
    const orderA = classOrderMap?.get(a.classId) ?? 9999;
    const orderB = classOrderMap?.get(b.classId) ?? 9999;
    if (orderA !== orderB) return orderA - orderB;
    const clsCmp = (classMap.get(a.classId) || '').localeCompare(classMap.get(b.classId) || '');
    if (clsCmp !== 0) return clsCmp;
    const secCmp = (a.sectionId ? sectionMap.get(a.sectionId) || '' : '').localeCompare(
      b.sectionId ? sectionMap.get(b.sectionId) || '' : ''
    );
    if (secCmp !== 0) return secCmp;
    return a.studentName.localeCompare(b.studentName);
  });

  // Compute aggregated totals, aging buckets, and payment mode breakdown
  let grossExpected = 0;
  let totalConcession = 0;
  let totalCollected = 0;
  let totalBalance = 0;
  let overdueCount = 0;
  let paidCount = 0;

  const aging = {
    current: { count: 0, amount: 0 },
    d1_15: { count: 0, amount: 0 },
    d16_30: { count: 0, amount: 0 },
    d30p: { count: 0, amount: 0 },
  };

  const modeTotals = new Map<string, { count: number; amount: number }>();
  const allTransactions: Array<{
    date: string;
    receiptNumber: string;
    studentName: string;
    admissionNo: string;
    classSection: string;
    instalmentLabel: string;
    mode: string;
    referenceNo: string;
    amount: number;
    recordedByName: string;
  }> = [];

  for (const fp of sortedPayments) {
    const expected = Math.max(0, fp.expectedAmount || 0);
    const concession = Math.max(0, fp.concessionAmount || 0);
    const paid = Math.max(0, fp.paidAmount || 0);
    const bal = getFeeBalance(fp);
    const effStatus = getEffectiveFeeStatus(fp, today);

    grossExpected += expected;
    totalConcession += concession;
    totalCollected += paid;
    totalBalance += bal;

    if (effStatus === 'paid' || bal === 0) paidCount += 1;
    if (effStatus === 'overdue' && bal > 0) overdueCount += 1;

    if (bal > 0) {
      const overdueDays = fp.dueDate ? daysBetweenISO(today, fp.dueDate) : 0;
      if (overdueDays <= 0) {
        aging.current.count += 1;
        aging.current.amount += bal;
      } else if (overdueDays <= 15) {
        aging.d1_15.count += 1;
        aging.d1_15.amount += bal;
      } else if (overdueDays <= 30) {
        aging.d16_30.count += 1;
        aging.d16_30.amount += bal;
      } else {
        aging.d30p.count += 1;
        aging.d30p.amount += bal;
      }
    }

    const clsName = classMap.get(fp.classId) || 'Class';
    const secName = fp.sectionId ? sectionMap.get(fp.sectionId) || '' : '';
    const classSection = secName ? `${clsName}-${secName}` : clsName;

    for (const tx of fp.transactions || []) {
      const prevMode = modeTotals.get(tx.mode) || { count: 0, amount: 0 };
      modeTotals.set(tx.mode, {
        count: prevMode.count + 1,
        amount: prevMode.amount + (tx.amount || 0),
      });
      allTransactions.push({
        date: tx.date,
        receiptNumber: tx.receiptNumber,
        studentName: fp.studentName,
        admissionNo: fp.admissionNo || '—',
        classSection,
        instalmentLabel: tx.instalmentLabel,
        mode: tx.mode,
        referenceNo: tx.referenceNo || '—',
        amount: tx.amount || 0,
        recordedByName: tx.recordedByName || 'Accounts',
      });
    }
  }

  const netPayableTotal = Math.max(0, grossExpected - totalConcession);
  const collectionPct = netPayableTotal > 0 ? Math.round((totalCollected / netPayableTotal) * 100) : 0;

  // Executive Header Band
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, pageW, 74, 'F');
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 74, pageW, 3.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(school?.name || "SCOLVYA — Less Chasing More Leading", marginX, 29);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  const subtitleParts = [
    school?.board ? `${school.board}` : null,
    school?.address || 'School Accounts Office',
    `Session ${school?.academicSession || '2026-27'}`,
    school?.isDemo ? 'DEMO WORKSPACE' : null,
  ].filter(Boolean);
  doc.text(subtitleParts.join('  |  '), marginX, 46);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(94, 234, 212);
  doc.text('COMPLETE INR FEE COLLECTION LEDGER', marginX, 62);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`Generated: ${formatDisplayDate(today)}`, pageW - marginX, 30, { align: 'right' });
  doc.text(`Scope: ${scopeLabel}`, pageW - marginX, 46, { align: 'right' });
  doc.text(
    `${sortedPayments.length} Account(s)  |  ${allTransactions.length} Receipt(s)`,
    pageW - marginX,
    62,
    { align: 'right' }
  );

  // KPI Summary Strip
  autoTable(doc, {
    startY: 90,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: 255,
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'right',
      cellPadding: 5,
    },
    styles: {
      fontSize: 9,
      cellPadding: 6,
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'right',
    },
    head: [
      [
        { content: 'Total Accounts', styles: { halign: 'left' } },
        'Gross Expected (INR)',
        'Concessions (INR)',
        'Net Payable (INR)',
        'Collected (INR)',
        'Outstanding (INR)',
        'Overdue',
      ],
    ],
    body: [
      [
        {
          content: `${sortedPayments.length} (${paidCount} Paid)`,
          styles: { halign: 'left', fontStyle: 'bold' },
        },
        formatINRDigits(grossExpected),
        formatINRDigits(totalConcession),
        formatINRDigits(netPayableTotal),
        {
          content: `${formatINRDigits(totalCollected)} (${collectionPct}%)`,
          styles: { textColor: [4, 120, 87] },
        },
        {
          content: formatINRDigits(totalBalance),
          styles: { textColor: totalBalance > 0 ? [185, 28, 28] : [15, 23, 42] },
        },
        {
          content: `${overdueCount}`,
          styles: { textColor: overdueCount > 0 ? [185, 28, 28] : [15, 23, 42] },
        },
      ],
    ],
  });

  const yAfterKpi =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140) + 10;

  // Compact Aging Buckets + Payment Mode Summary Side-by-Side
  const halfW = (contentW - 14) / 2;
  autoTable(doc, {
    startY: yAfterKpi,
    margin: { left: marginX, right: marginX + halfW + 14 },
    tableWidth: halfW,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5, cellPadding: 4 },
    styles: { fontSize: 7.5, cellPadding: 4, textColor: [30, 41, 59] },
    head: [['Receivables Aging Bucket', 'Accounts', 'Due Amount (INR)']],
    body: [
      ['Current / Due Soon', String(aging.current.count), formatINRDigits(aging.current.amount)],
      ['1–15 Days Overdue', String(aging.d1_15.count), formatINRDigits(aging.d1_15.amount)],
      ['16–30 Days Overdue', String(aging.d16_30.count), formatINRDigits(aging.d16_30.amount)],
      ['30+ Days Overdue', String(aging.d30p.count), formatINRDigits(aging.d30p.amount)],
    ],
    columnStyles: {
      1: { halign: 'right', cellWidth: 55 },
      2: { halign: 'right', cellWidth: 95 },
    },
  });
  const yAfterAging =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? yAfterKpi + 60;

  const modeRows = Array.from(modeTotals.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([mode, stats]) => [mode, String(stats.count), formatINRDigits(stats.amount)]);

  autoTable(doc, {
    startY: yAfterKpi,
    margin: { left: marginX + halfW + 14, right: marginX },
    tableWidth: halfW,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5, cellPadding: 4 },
    styles: { fontSize: 7.5, cellPadding: 4, textColor: [30, 41, 59] },
    head: [['Collection by Payment Mode', 'Receipts', 'Received (INR)']],
    body:
      modeRows.length > 0
        ? modeRows
        : [['No recorded receipts yet', '0', '0']],
    columnStyles: {
      1: { halign: 'right', cellWidth: 55 },
      2: { halign: 'right', cellWidth: 95 },
    },
  });
  const yAfterModes =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? yAfterKpi + 60;

  const ledgerStartY = Math.max(yAfterAging, yAfterModes) + 16;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Student-Wise Fee Collection Ledger (All Amounts in INR)', marginX, ledgerStartY - 4);

  const ledgerBody =
    sortedPayments.length > 0
      ? sortedPayments.map((fp, idx) => {
          const expected = Math.max(0, fp.expectedAmount || 0);
          const concession = Math.max(0, fp.concessionAmount || 0);
          const net = Math.max(0, expected - concession);
          const paid = Math.max(0, fp.paidAmount || 0);
          const bal = getFeeBalance(fp);
          const status = getEffectiveFeeStatus(fp, today).toUpperCase();
          const clsName = classMap.get(fp.classId) || 'Class';
          const secName = fp.sectionId ? sectionMap.get(fp.sectionId) || '' : '';
          const lastTx =
            fp.transactions && fp.transactions.length > 0
              ? [...fp.transactions].sort((a, b) => b.date.localeCompare(a.date))[0]
              : null;

          return [
            String(idx + 1),
            fp.admissionNo || '—',
            fp.studentName,
            secName ? `${clsName}-${secName}` : clsName,
            fp.dueDate ? formatDisplayDate(fp.dueDate) : '—',
            formatINRDigits(expected),
            formatINRDigits(concession),
            formatINRDigits(net),
            formatINRDigits(paid),
            formatINRDigits(bal),
            status,
            lastTx ? `${lastTx.receiptNumber} (${lastTx.mode})` : '—',
          ];
        })
      : [['—', '—', 'No fee ledger records found for this scope', '—', '—', '0', '0', '0', '0', '0', '—', '—']];

  autoTable(doc, {
    startY: ledgerStartY + 2,
    margin: { left: marginX, right: marginX, top: 44, bottom: 38 },
    theme: 'striped',
    showHead: 'everyPage',
    showFoot: 'lastPage',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7.2,
      fontStyle: 'bold',
      cellPadding: 4.5,
      valign: 'middle',
    },
    footStyles: {
      fillColor: [240, 253, 250],
      textColor: [15, 23, 42],
      fontSize: 7.5,
      fontStyle: 'bold',
      lineWidth: 0.5,
      lineColor: [13, 148, 136],
      cellPadding: 5,
    },
    styles: {
      fontSize: 7.2,
      cellPadding: 4,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 56 },
      2: { cellWidth: 112 },
      3: { cellWidth: 56 },
      4: { cellWidth: 58 },
      5: { cellWidth: 56, halign: 'right' },
      6: { cellWidth: 52, halign: 'right' },
      7: { cellWidth: 58, halign: 'right' },
      8: { cellWidth: 58, halign: 'right' },
      9: { cellWidth: 58, halign: 'right' },
      10: { cellWidth: 52, halign: 'center', fontStyle: 'bold' },
      11: { cellWidth: 137 },
    },
    head: [
      [
        '#',
        'Adm. No.',
        'Student Name',
        'Class',
        'Due Date',
        { content: 'Expected', styles: { halign: 'right' } },
        { content: 'Concession', styles: { halign: 'right' } },
        { content: 'Net Payable', styles: { halign: 'right' } },
        { content: 'Collected', styles: { halign: 'right' } },
        { content: 'Balance', styles: { halign: 'right' } },
        'Status',
        'Last Receipt / Mode',
      ],
    ],
    body: ledgerBody,
    foot: [
      [
        '',
        '',
        `GRAND TOTAL (${sortedPayments.length} accounts)`,
        '',
        '',
        { content: formatINRDigits(grossExpected), styles: { halign: 'right' } },
        { content: formatINRDigits(totalConcession), styles: { halign: 'right' } },
        { content: formatINRDigits(netPayableTotal), styles: { halign: 'right' } },
        { content: formatINRDigits(totalCollected), styles: { halign: 'right', textColor: [4, 120, 87] } },
        {
          content: formatINRDigits(totalBalance),
          styles: { halign: 'right', textColor: totalBalance > 0 ? [185, 28, 28] : [15, 23, 42] },
        },
        `${collectionPct}%`,
        '',
      ],
    ],
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 10) {
        const val = String(hookData.cell.raw || '');
        if (val === 'OVERDUE') hookData.cell.styles.textColor = [185, 28, 28];
        else if (val === 'PAID') hookData.cell.styles.textColor = [4, 120, 87];
        else if (val === 'PARTIAL') hookData.cell.styles.textColor = [180, 83, 9];
        else if (val === 'PENDING') hookData.cell.styles.textColor = [3, 105, 161];
      }
      if (hookData.section === 'body' && hookData.column.index === 9) {
        const rawStr = String(hookData.cell.raw || '0').replace(/,/g, '');
        if (Number(rawStr) > 0) hookData.cell.styles.textColor = [185, 28, 28];
      }
    },
  });

  // Chronological Receipt / Transaction Register
  if (allTransactions.length > 0) {
    const sortedTx = [...allTransactions].sort((a, b) =>
      b.date.localeCompare(a.date) || b.receiptNumber.localeCompare(a.receiptNumber)
    );
    const totalTxAmount = sortedTx.reduce((s, t) => s + t.amount, 0);

    doc.addPage('a4', 'landscape');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      `Chronological INR Receipt Register (${sortedTx.length} Recorded Transactions)`,
      marginX,
      46
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Total Verified Collections: ${formatINRPlain(totalTxAmount)}`,
      marginX,
      60
    );

    autoTable(doc, {
      startY: 70,
      margin: { left: marginX, right: marginX, top: 44, bottom: 38 },
      theme: 'striped',
      showHead: 'everyPage',
      showFoot: 'lastPage',
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: 255,
        fontSize: 7.5,
        fontStyle: 'bold',
        cellPadding: 4.5,
      },
      footStyles: {
        fillColor: [240, 253, 250],
        textColor: [15, 23, 42],
        fontSize: 8,
        fontStyle: 'bold',
        lineWidth: 0.5,
        lineColor: [13, 148, 136],
        cellPadding: 5,
      },
      styles: {
        fontSize: 7.2,
        cellPadding: 4,
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 62 },
        1: { cellWidth: 82 },
        2: { cellWidth: 118 },
        3: { cellWidth: 58 },
        4: { cellWidth: 110 },
        5: { cellWidth: 74 },
        6: { cellWidth: 92 },
        7: { cellWidth: 74, halign: 'right', fontStyle: 'bold' },
        8: { cellWidth: 107 },
      },
      head: [
        [
          'Date',
          'Receipt No.',
          'Student Name',
          'Class',
          'Instalment / Label',
          'Payment Mode',
          'Ref / Cheque No.',
          { content: 'Amount (INR)', styles: { halign: 'right' } },
          'Recorded By',
        ],
      ],
      body: sortedTx.map((t) => [
        formatDisplayDate(t.date),
        t.receiptNumber,
        t.studentName,
        t.classSection,
        t.instalmentLabel,
        t.mode,
        t.referenceNo,
        formatINRDigits(t.amount),
        t.recordedByName,
      ]),
      foot: [
        [
          '',
          '',
          `TOTAL (${sortedTx.length} receipts)`,
          '',
          '',
          '',
          '',
          { content: formatINRDigits(totalTxAmount), styles: { halign: 'right', textColor: [4, 120, 87] } },
          '',
        ],
      ],
    });
  }

  // Running Header (pages 2+) & Footer (all pages)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    if (p > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${school?.name || 'School Accounts Office'}  —  Complete INR Fee Collection Ledger (${school?.academicSession || '2026-27'})`,
        marginX,
        24
      );
      doc.setDrawColor(203, 213, 225);
      doc.line(marginX, 30, pageW - marginX, 30);
    }

    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageH - 28, pageW - marginX, pageH - 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Confidential Financial Record${generatedBy ? `  |  Exported by ${generatedBy}` : ''}  |  ${formatDisplayDate(today)}`,
      marginX,
      pageH - 16
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 16, { align: 'right' });
  }

  const safeSchool = (school?.name || 'School').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  doc.save(`${safeSchool}_Complete_INR_Fee_Ledger_${today}.pdf`);
}

