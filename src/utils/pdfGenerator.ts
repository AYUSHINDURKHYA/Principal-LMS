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
  doc.text(school?.name || "Principal's School Management System", 40, 36);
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
  doc.text(`Generated on ${formatDisplayDate(todayISO())} via Principal's School Management System`, 40, 810);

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
  doc.text(school?.name || "Principal's School Management System", 40, 34);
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
    `Generated on ${formatDisplayDate(todayISO())} via Principal's School Management System`,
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
  doc.text(school?.name || "Principal's School Management System", 40, 34);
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
    `Generated on ${formatDisplayDate(todayISO())} via Principal's School Management System`,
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
  doc.text(school?.name || "Principal's School Management System", 40, 32);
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
