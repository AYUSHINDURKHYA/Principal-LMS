import type { Complaint, FeePayment, School, Student, StudentAttentionFlag } from '../types/models';
import { getEffectiveFeeStatus, getFeeBalance } from './analytics';
import { formatDisplayDate, formatINRPlain, todayISO } from './formatters';

export interface ParentMessageDraft {
  title: string;
  recipientLabel: string;
  whatsappText: string;
  emailSubject: string;
  emailBody: string;
}

export function buildStudentSupportTemplates(params: {
  school: School | null;
  student: Student;
  className: string;
  sectionName: string;
  flag?: StudentAttentionFlag;
  attendancePct: number | null;
  latestAvgPct: number | null;
}): ParentMessageDraft {
  const { school, student, className, sectionName, flag, attendancePct, latestAvgPct } = params;
  const schoolName = school?.name || "Principal's School Management System";
  const classLabel = `${className}${sectionName ? ` - Section ${sectionName}` : ''}`;
  const reasonsList = flag?.reasons?.length
    ? flag.reasons.map((r) => `- ${r}`).join('\n')
    : [
        attendancePct !== null ? `- Current Attendance: ${attendancePct}%` : null,
        latestAvgPct !== null ? `- Latest Assessment Average: ${latestAvgPct}%` : null,
      ]
        .filter(Boolean)
        .join('\n') || '- Periodic academic and attendance check-in';

  const whatsappText = [
    `Dear ${student.guardianName},`,
    `Greetings from ${schoolName}.`,
    '',
    `We are reaching out regarding ${student.name} (${classLabel}, Roll No. ${student.rollNo}). Our teachers have noted the following areas where early support will help:`,
    reasonsList,
    '',
    `We would appreciate a brief meeting or call with the Class Teacher / Principal's Office this week so we can support ${student.name} together.`,
    '',
    `Warm regards,`,
    `${school?.principalName || 'Principal Office'}`,
    `${schoolName}${school?.phone ? ` | ${school.phone}` : ''}`,
  ].join('\n');

  const emailSubject = `Academic & Attendance Check-In: ${student.name} (${classLabel}) — ${schoolName}`;
  const emailBody = [
    `Dear ${student.guardianName},`,
    '',
    `We hope this message finds you well. As part of our early student-support initiative at ${schoolName}, we regularly review attendance and assessment progress so we can partner with families promptly.`,
    '',
    `Student Details:`,
    `- Name: ${student.name}`,
    `- Admission No.: ${student.admissionNo}`,
    `- Class & Section: ${classLabel}`,
    '',
    `Key Observations for Review:`,
    reasonsList,
    '',
    `Please note that these observations are shared to guide constructive academic support. Kindly reply to this email or contact the school office to schedule a convenient parent-teacher discussion.`,
    '',
    `Warm regards,`,
    `${school?.principalName || 'Principal'}`,
    schoolName,
    school?.phone ? `Phone: ${school.phone}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return {
    title: `Parent Check-In — ${student.name}`,
    recipientLabel: `${student.guardianName} · ${student.guardianPhone}${student.guardianEmail ? ` · ${student.guardianEmail}` : ''}`,
    whatsappText,
    emailSubject,
    emailBody,
  };
}

export function buildFeeReminderTemplates(params: {
  school: School | null;
  payment: FeePayment;
  className: string;
  sectionName: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
}): ParentMessageDraft {
  const { school, payment, className, sectionName, guardianName, guardianPhone, guardianEmail } = params;
  const schoolName = school?.name || "Principal's School Management System";
  const classLabel = `${className}${sectionName ? `-${sectionName}` : ''}`;
  const netPayable = Math.max(0, payment.expectedAmount - payment.concessionAmount);
  const balance = getFeeBalance(payment);
  const status = getEffectiveFeeStatus(payment, todayISO());
  const isOverdue = status === 'overdue';
  const parentGreeting = guardianName ? `Dear ${guardianName},` : `Dear Parent/Guardian of ${payment.studentName},`;

  const whatsappText = [
    parentGreeting,
    `Greetings from the Accounts Office, ${schoolName}.`,
    '',
    isOverdue
      ? `This is a polite reminder that the school fee instalment for ${payment.studentName} (${classLabel}, Adm. ${payment.admissionNo || '—'}) is past the due date (${formatDisplayDate(payment.dueDate)}).`
      : `This is a friendly reminder regarding the upcoming school fee balance for ${payment.studentName} (${classLabel}, Adm. ${payment.admissionNo || '—'}).`,
    '',
    `Fee Summary (${payment.academicSession || school?.academicSession || '2026-27'}):`,
    `- Net Annual Fee: ${formatINRPlain(netPayable)}`,
    `- Paid Till Date: ${formatINRPlain(payment.paidAmount)}`,
    `- Balance Due: ${formatINRPlain(balance)}`,
    `- Due Date: ${formatDisplayDate(payment.dueDate)}`,
    '',
    `Kindly clear the balance at the School Accounts Counter or share your UPI/Bank Transfer reference with the Accounts Office. Please ignore if already paid.`,
    '',
    `Thank you,`,
    `Accounts Department, ${schoolName}`,
  ].join('\n');

  const emailSubject = `${isOverdue ? 'Overdue ' : ''}Fee Payment Reminder: ${payment.studentName} (${classLabel}) — ${formatINRPlain(balance)} Due`;
  const emailBody = [
    parentGreeting,
    '',
    `Please find below the current fee account statement for your ward at ${schoolName} for academic session ${payment.academicSession || school?.academicSession || '2026-27'}.`,
    '',
    `Student: ${payment.studentName} (${classLabel})`,
    `Admission No.: ${payment.admissionNo || '—'}`,
    `Expected Annual Fee: ${formatINRPlain(payment.expectedAmount)}`,
    payment.concessionAmount > 0
      ? `Concession / Waiver: ${formatINRPlain(payment.concessionAmount)}${payment.concessionReason ? ` (${payment.concessionReason})` : ''}`
      : null,
    `Net Payable: ${formatINRPlain(netPayable)}`,
    `Amount Paid Till Date: ${formatINRPlain(payment.paidAmount)}`,
    `Outstanding Balance: ${formatINRPlain(balance)}`,
    `Due Date: ${formatDisplayDate(payment.dueDate)}`,
    '',
    `Kindly arrange payment at the School Accounts Counter or via approved school bank/UPI transfer and quote Admission No. ${payment.admissionNo || payment.studentName} for receipt issuance.`,
    '',
    `If you have already made this payment or wish to discuss an instalment schedule, please contact the Accounts Office${school?.phone ? ` at ${school.phone}` : ''}.`,
    '',
    `Warm regards,`,
    `Accounts Office`,
    schoolName,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');

  return {
    title: `Fee Reminder — ${payment.studentName}`,
    recipientLabel: [guardianName, guardianPhone, guardianEmail].filter(Boolean).join(' · ') || payment.studentName,
    whatsappText,
    emailSubject,
    emailBody,
  };
}

export function buildComplaintUpdateTemplates(params: {
  school: School | null;
  complaint: Complaint;
}): ParentMessageDraft {
  const { school, complaint } = params;
  const schoolName = school?.name || "Principal's School Management System";
  const latestNote =
    complaint.history && complaint.history.length > 0
      ? complaint.history[complaint.history.length - 1].note
      : 'Your concern is being actively reviewed by our team.';

  const whatsappText = [
    `Dear ${complaint.parentName},`,
    `Update from ${schoolName} regarding Ticket ${complaint.ticketNumber} (${complaint.subject}) for ${complaint.studentName}:`,
    '',
    `- Current Status: ${complaint.status}`,
    `- Assigned To: ${complaint.assignedStaffName || complaint.assignedDepartment}`,
    `- Target Resolution Date: ${formatDisplayDate(complaint.responseDeadline)}`,
    `- Latest Update: ${latestNote}`,
    '',
    complaint.status === 'Resolved'
      ? `We trust this resolves your concern. Please reply if any further assistance is needed.`
      : `We will keep you updated until this matter is completely resolved.`,
    '',
    `Regards,`,
    `${school?.principalName || 'School Administration'}, ${schoolName}`,
  ].join('\n');

  const emailSubject = `[${complaint.ticketNumber}] Status Update (${complaint.status}): ${complaint.subject}`;
  const emailBody = [
    `Dear ${complaint.parentName},`,
    '',
    `Thank you for bringing your concern to our attention at ${schoolName}. Below is the latest update on your recorded query:`,
    '',
    `- Ticket Number: ${complaint.ticketNumber}`,
    `- Student: ${complaint.studentName}`,
    `- Category: ${complaint.category}`,
    `- Subject: ${complaint.subject}`,
    `- Current Status: ${complaint.status}`,
    `- Responsible Department / Owner: ${complaint.assignedStaffName || complaint.assignedDepartment}`,
    `- Response Deadline: ${formatDisplayDate(complaint.responseDeadline)}`,
    '',
    `Latest School Remarks:`,
    latestNote,
    '',
    complaint.status === 'Resolved'
      ? `This ticket has been marked Resolved. If you need any additional follow-up, please reach out to the school office quoting ${complaint.ticketNumber}.`
      : `Our team is tracking this ticket closely and will update you promptly.`,
    '',
    `Warm regards,`,
    `${school?.principalName || 'Principal Office'}`,
    schoolName,
  ].join('\n');

  return {
    title: `Parent Update — ${complaint.ticketNumber}`,
    recipientLabel: `${complaint.parentName}${complaint.parentPhone ? ` · ${complaint.parentPhone}` : ''}`,
    whatsappText,
    emailSubject,
    emailBody,
  };
}
