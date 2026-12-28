import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  GraduationCap,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSchoolData } from '../context/SchoolDataContext';
import { useToast } from '../components/Toast';
import {
  createAuditLog,
  createEntityDoc,
  createUserInvite,
  deleteEntityDoc,
  deleteUserInvite,
  updateSchoolRecord,
  updateSchoolUserRole,
} from '../services/firestoreService';
import { AutomationStatusSection } from '../components/AutomationStatusSection';
import { AnimatedTabs } from '../components/ui/VisualKit';
import { DEMO_SCHOOL_NAME } from '../services/demoSeedService';
import type { UserRole, UserStatus } from '../types/models';
import { downloadCSV, formatTimestamp, roleLabel, todayISO } from '../utils/formatters';

type SettingsTab = 'profile' | 'academics' | 'users' | 'automation' | 'demo' | 'audit';

export const SettingsPage: React.FC = () => {
  const {
    appUser,
    activeSchool,
    operationalSchool,
    isDemoMode,
    refreshProfile,
    initializeOrResetDemo,
    switchWorkspace,
  } = useAuth();
  const { data, refreshData } = useSchoolData();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');
  const [saving, setSaving] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoProgress, setDemoProgress] = useState<{ label: string; percent: number } | null>(null);

  const isSchoolAdmin = appUser?.role === 'school_admin';
  const canManageDemo = appUser?.role === 'school_admin' || appUser?.role === 'principal';
  const schoolId = activeSchool?.id || '';

  // Profile Form
  const [profileForm, setProfileForm] = useState({
    name: '',
    code: '',
    board: '',
    academicSession: '2026-27',
    address: '',
    phone: '',
    email: '',
    principalName: '',
    minAttendancePct: 75,
    minPassMarksPct: 40,
    consecutiveAbsenceDays: 3,
  });

  useEffect(() => {
    if (!activeSchool) return;
    setProfileForm({
      name: activeSchool.name || '',
      code: activeSchool.code || '',
      board: activeSchool.board || '',
      academicSession: activeSchool.academicSession || '2026-27',
      address: activeSchool.address || '',
      phone: activeSchool.phone || '',
      email: activeSchool.email || '',
      principalName: activeSchool.principalName || '',
      minAttendancePct: activeSchool.minAttendancePct ?? 75,
      minPassMarksPct: activeSchool.minPassMarksPct ?? 40,
      consecutiveAbsenceDays: activeSchool.consecutiveAbsenceDays ?? 3,
    });
  }, [activeSchool]);

  // Academic structure forms
  const [newClassName, setNewClassName] = useState('');
  const [newClassOrder, setNewClassOrder] = useState(1);
  const [newSecClassId, setNewSecClassId] = useState('');
  const [newSecName, setNewSecName] = useState('A');
  const [newSecRoom, setNewSecRoom] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubDept, setNewSubDept] = useState('Science');

  // User Invite Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('teacher');

  // Audit filter
  const [auditModuleFilter, setAuditModuleFilter] = useState('all');

  const handleSaveSchoolProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser) return;
    setSaving(true);
    try {
      await updateSchoolRecord(schoolId, {
        name: profileForm.name.trim(),
        code: profileForm.code.trim(),
        board: profileForm.board.trim(),
        academicSession: profileForm.academicSession.trim(),
        address: profileForm.address.trim(),
        phone: profileForm.phone.trim(),
        email: profileForm.email.trim(),
        principalName: profileForm.principalName.trim(),
        minAttendancePct: Number(profileForm.minAttendancePct),
        minPassMarksPct: Number(profileForm.minPassMarksPct),
        consecutiveAbsenceDays: Number(profileForm.consecutiveAbsenceDays),
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'School Settings',
        action: 'PROFILE_UPDATED',
        summary: `Updated school profile & thresholds (Min Attendance ${profileForm.minAttendancePct}%, Pass ${profileForm.minPassMarksPct}%, Consec Absent ${profileForm.consecutiveAbsenceDays}d).`,
      });
      await refreshProfile();
      await refreshData();
      showToast('School profile and alert thresholds saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save school profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser || !newClassName.trim()) return;
    setSaving(true);
    try {
      const name = newClassName.trim();
      const id = await createEntityDoc('classes', 'cls', {
        schoolId,
        name,
        order: Number(newClassOrder) || data.classes.length + 1,
        academicSession: activeSchool?.academicSession || '2026-27',
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'School Settings',
        action: 'CLASS_CREATED',
        summary: `Added class ${name}.`,
        targetId: id,
      });
      setNewClassName('');
      showToast('Class added.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add class.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClass = async (id: string, name: string) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('classes', id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'School Settings',
        action: 'CLASS_DELETED',
        summary: `Deleted class ${name}.`,
        targetId: id,
      });
      showToast(`Deleted ${name}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete class.', 'error');
    }
  };

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser || !newSecClassId || !newSecName.trim()) return;
    setSaving(true);
    try {
      const secName = newSecName.trim().toUpperCase();
      const id = await createEntityDoc('sections', 'sec', {
        schoolId,
        classId: newSecClassId,
        name: secName,
        roomNumber: newSecRoom.trim(),
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'School Settings',
        action: 'SECTION_CREATED',
        summary: `Added section ${secName}.`,
        targetId: id,
      });
      setNewSecRoom('');
      showToast('Section added.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add section.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async (id: string, label: string) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('sections', id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'School Settings',
        action: 'SECTION_DELETED',
        summary: `Deleted section ${label}.`,
        targetId: id,
      });
      showToast(`Deleted section ${label}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete section.', 'error');
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolId || !appUser || !newSubName.trim() || !newSubCode.trim()) return;
    setSaving(true);
    try {
      const name = newSubName.trim();
      const code = newSubCode.trim().toUpperCase();
      const id = await createEntityDoc('subjects', 'sub', {
        schoolId,
        name,
        code,
        department: newSubDept.trim(),
        maxMarks: 100,
      });
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'School Settings',
        action: 'SUBJECT_CREATED',
        summary: `Added subject ${name} (${code}).`,
        targetId: id,
      });
      setNewSubName('');
      setNewSubCode('');
      showToast('Subject added.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add subject.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSubject = async (id: string, name: string) => {
    if (!schoolId || !appUser) return;
    try {
      await deleteEntityDoc('subjects', id);
      await createAuditLog({
        schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'School Settings',
        action: 'SUBJECT_DELETED',
        summary: `Deleted subject ${name}.`,
        targetId: id,
      });
      showToast(`Deleted subject ${name}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete subject.', 'error');
    }
  };

  const handleRevokeInvite = async (emailId: string) => {
    if (!appUser || !isSchoolAdmin) return;
    try {
      await deleteUserInvite(emailId);
      await createAuditLog({
        schoolId: appUser.schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'User Access',
        action: 'INVITE_REVOKED',
        summary: `Revoked Google access invitation for ${emailId}.`,
        targetId: emailId,
      });
      showToast(`Revoked invitation for ${emailId}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to revoke invitation.', 'error');
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser || !isSchoolAdmin) return;
    if (isDemoMode) {
      showToast('Switch to your Operational School workspace to invite real Google user accounts.', 'info');
      return;
    }
    setSaving(true);
    try {
      await createUserInvite({
        email: inviteEmail.trim().toLowerCase(),
        schoolId: appUser.schoolId,
        role: inviteRole,
        assignedClassIds: [],
      });
      await createAuditLog({
        schoolId: appUser.schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'User Access',
        action: 'USER_INVITED',
        summary: `Granted ${roleLabel(inviteRole)} invitation to ${inviteEmail.trim().toLowerCase()}.`,
      });
      setInviteEmail('');
      showToast('User access invitation saved. They can now sign in with Google.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to invite user.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (uid: string, role: UserRole) => {
    if (!appUser || !isSchoolAdmin) return;
    try {
      await updateSchoolUserRole(uid, { role });
      await createAuditLog({
        schoolId: appUser.schoolId,
        actorName: appUser.displayName,
        actorRole: appUser.role,
        module: 'User Access',
        action: 'USER_ROLE_CHANGED',
        summary: `Changed role for user ${uid} to ${roleLabel(role)}.`,
        targetId: uid,
      });
      showToast('User role updated.');
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update user role.', 'error');
    }
  };

  const handleToggleUserStatus = async (uid: string, current: UserStatus) => {
    if (!appUser || !isSchoolAdmin) return;
    const next: UserStatus = current === 'active' ? 'disabled' : 'active';
    try {
      await updateSchoolUserRole(uid, { status: next });
      showToast(`User account ${next === 'active' ? 'reactivated' : 'disabled'}.`);
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to change account status.', 'error');
    }
  };

  const auditModules = Array.from(new Set(data.auditLogs.map((l) => l.module))).sort();
  const filteredAuditLogs = data.auditLogs
    .filter((l) => auditModuleFilter === 'all' || l.module === auditModuleFilter)
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

  const handleLaunchOrResetDemo = async (resetFresh: boolean) => {
    if (!canManageDemo) return;
    setDemoBusy(true);
    setDemoProgress({ label: `Preparing ${DEMO_SCHOOL_NAME}...`, percent: 5 });
    try {
      if (resetFresh) {
        const summary = await initializeOrResetDemo((label, percent) => {
          setDemoProgress({ label, percent });
        });
        if (summary) {
          showToast(
            `${summary.schoolName} ready: ${summary.classesCount} classes, ${summary.studentsCount} students & ${summary.staffCount} staff.`
          );
        }
      } else {
        await switchWorkspace('demo', (label, percent) => {
          setDemoProgress({ label, percent });
        });
        showToast(`Opened ${DEMO_SCHOOL_NAME} Demo Campus.`);
      }
      await refreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to launch Demo School.', 'error');
    } finally {
      setDemoBusy(false);
      setTimeout(() => setDemoProgress(null), 1200);
    }
  };

  const handleReturnToRealSchool = async () => {
    setDemoBusy(true);
    try {
      await switchWorkspace('operational');
      showToast(`Returned to ${operationalSchool?.name || 'your school'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to switch back.', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: 'profile', label: 'School Profile & Thresholds' },
    { key: 'academics', label: 'Classes, Sections & Subjects' },
    { key: 'users', label: 'Users & Role Permissions' },
    ...(isSchoolAdmin ? [{ key: 'automation' as SettingsTab, label: 'Automation Status' }] : []),
    ...(canManageDemo ? [{ key: 'demo' as SettingsTab, label: 'Demo School' }] : []),
    { key: 'audit', label: `Audit Logs (${data.auditLogs.length})` },
  ];

  return (
    <div className="space-y-5">
      <div className="surface-card rounded-2xl p-1.5">
        <AnimatedTabs
          layoutId="settings-module-tabs"
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key)}
          tabs={tabs}
        />
      </div>

      {/* TAB 1: SCHOOL PROFILE & THRESHOLDS */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveSchoolProfile} className="surface-card rounded-2xl p-4 sm:p-6 space-y-5 sm:space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900">School Profile</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Used on PDF receipts, reports, and headers.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">School Name *</label>
              <input
                required
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">School Code *</label>
              <input
                required
                value={profileForm.code}
                onChange={(e) => setProfileForm({ ...profileForm, code: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Board / Affiliation</label>
              <input
                value={profileForm.board}
                onChange={(e) => setProfileForm({ ...profileForm, board: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Active Academic Session *</label>
              <input
                required
                value={profileForm.academicSession}
                onChange={(e) => setProfileForm({ ...profileForm, academicSession: e.target.value })}
                className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Principal Name</label>
              <input
                value={profileForm.principalName}
                onChange={(e) => setProfileForm({ ...profileForm, principalName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Office Phone</label>
              <input
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Campus Address</label>
              <input
                value={profileForm.address}
                onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Student Alert Thresholds</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Flags students for review when crossed.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Min Attendance Threshold (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={profileForm.minAttendancePct}
                  onChange={(e) => setProfileForm({ ...profileForm, minAttendancePct: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Min Pass Marks Threshold (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={profileForm.minPassMarksPct}
                  onChange={(e) => setProfileForm({ ...profileForm, minPassMarksPct: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Consecutive Absence Limit (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  required
                  value={profileForm.consecutiveAbsenceDays}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, consecutiveAbsenceDays: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save School Settings'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: CLASSES, SECTIONS & SUBJECTS */}
      {activeTab === 'academics' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Classes */}
          <section className="surface-card rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Classes ({data.classes.length})</h2>
            <form onSubmit={handleAddClass} className="flex gap-2">
              <input
                required
                minLength={2}
                maxLength={60}
                placeholder="Class 11"
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="number"
                min={1}
                max={100}
                value={newClassOrder}
                onChange={(e) => setNewClassOrder(Number(e.target.value))}
                className="w-16 px-2 py-1.5 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                title="Display order"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>
            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {data.classes.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{c.name}</span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteClass(c.id, c.name)}
                    className="text-slate-400 hover:text-red-700"
                    title="Delete class"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Sections */}
          <section className="surface-card rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Sections ({data.sections.length})</h2>
            <form onSubmit={handleAddSection} className="space-y-2">
              <select
                required
                value={newSecClassId}
                onChange={(e) => setNewSecClassId(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select class...</option>
                {data.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  required
                  placeholder="Sec (A/B)"
                  value={newSecName}
                  onChange={(e) => setNewSecName(e.target.value)}
                  className="w-24 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  placeholder="Room No."
                  value={newSecRoom}
                  onChange={(e) => setNewSecRoom(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
            <div className="divide-y divide-slate-200 border-t border-slate-200 max-h-72 overflow-y-auto">
              {data.sections.map((s) => {
                const classLabel = `${data.classes.find((c) => c.id === s.classId)?.name || 'Class'} - ${s.name}`;
                return (
                  <div key={s.id} className="py-2 flex items-center justify-between text-xs">
                    <span>
                      <strong className="text-slate-800">{classLabel}</strong>
                      {s.roomNumber && <span className="text-slate-400 ml-1">Room {s.roomNumber}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSection(s.id, classLabel)}
                      className="text-slate-400 hover:text-red-700"
                      title="Delete section"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Subjects */}
          <section className="surface-card rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Subjects ({data.subjects.length})</h2>
            <form onSubmit={handleAddSubject} className="space-y-2">
              <div className="flex gap-2">
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="Subject Name"
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  required
                  minLength={2}
                  maxLength={24}
                  placeholder="Code"
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value)}
                  className="w-24 px-3 py-1.5 text-xs font-display tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex gap-2">
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  placeholder="Department"
                  value={newSubDept}
                  onChange={(e) => setNewSubDept(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
            <div className="divide-y divide-slate-200 border-t border-slate-200 max-h-72 overflow-y-auto">
              {data.subjects.map((sub) => (
                <div key={sub.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-slate-800">{sub.name}</div>
                    <div className="text-slate-400 font-display tabular-nums">
                      {sub.code} · {sub.department}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSubject(sub.id, sub.name)}
                    className="text-slate-400 hover:text-red-700"
                    title="Delete subject"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: USER ROLES & ACCESS CONTROL */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          {isSchoolAdmin && (
            <section className="surface-card rounded-2xl p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Grant Access to a Google Account</h2>
              <p className="text-xs text-slate-500 mb-4">
                Pre-authorize a staff member&apos;s Google email with an exact role. Unauthorized users see an Access Pending screen until invited here.
              </p>
              <form onSubmit={handleSendInvite} className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3">
                <div className="w-full sm:flex-1 sm:min-w-[220px]">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Google Email Address *</label>
                  <input
                    type="email"
                    required
                    placeholder="principal@school.edu.in"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="w-full sm:w-52">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Role *</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="principal">Principal</option>
                    <option value="teacher">Teacher</option>
                    <option value="accounts_staff">Accounts Staff</option>
                    <option value="school_admin">School Administrator</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Authorize Email
                </button>
              </form>

              {data.userInvites.length > 0 && (
                <div className="mt-5 pt-4 border-t border-slate-200">
                  <h3 className="text-xs font-semibold text-slate-700 mb-2">Pending &amp; Claimed Invitations</h3>
                  <div className="divide-y divide-slate-200 text-xs">
                    {data.userInvites.map((inv) => (
                      <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-display tabular-nums text-slate-900">{inv.email}</span> ·{' '}
                          <span className="font-medium text-teal-800">{roleLabel(inv.role)}</span> ·{' '}
                          <span className="text-slate-500 capitalize">{inv.status}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRevokeInvite(inv.id)}
                          className="text-red-700 hover:underline"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Active School Users Table */}
          {!isDemoMode && (
            <section className="surface-card rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Authorized School Accounts ({data.users.length})
                </h2>
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Status</th>
                      {isSchoolAdmin && <th className="py-3 px-4 text-right">Manage</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {data.users.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{u.displayName}</div>
                          <div className="text-slate-500">{u.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          {isSchoolAdmin && u.uid !== appUser?.uid ? (
                            <select
                              value={u.role}
                              onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                              className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                            >
                              <option value="school_admin">School Administrator</option>
                              <option value="principal">Principal</option>
                              <option value="teacher">Teacher</option>
                              <option value="accounts_staff">Accounts Staff</option>
                            </select>
                          ) : (
                            <span className="font-medium text-slate-800">{roleLabel(u.role)}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold capitalize ${
                              u.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        {isSchoolAdmin && (
                          <td className="py-3 px-4 text-right">
                            {u.uid !== appUser?.uid ? (
                              <button
                                type="button"
                                onClick={() => void handleToggleUserStatus(u.uid, u.status)}
                                className="text-xs font-medium text-teal-700 hover:underline"
                              >
                                {u.status === 'active' ? 'Disable' : 'Activate'}
                              </button>
                            ) : (
                              <span className="text-slate-400">Current account</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden divide-y divide-slate-200 text-xs">
                {data.users.map((u) => (
                  <div key={u.uid} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{u.displayName}</div>
                        <div className="text-slate-500 truncate">{u.email}</div>
                      </div>
                      <span
                        className={`font-semibold capitalize shrink-0 ${
                          u.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {u.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      {isSchoolAdmin && u.uid !== appUser?.uid ? (
                        <select
                          value={u.role}
                          onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                          className="flex-1 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="school_admin">School Administrator</option>
                          <option value="principal">Principal</option>
                          <option value="teacher">Teacher</option>
                          <option value="accounts_staff">Accounts Staff</option>
                        </select>
                      ) : (
                        <span className="font-medium text-slate-700">{roleLabel(u.role)}</span>
                      )}
                      {isSchoolAdmin && (
                        u.uid !== appUser?.uid ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleUserStatus(u.uid, u.status)}
                            className="min-h-[36px] px-3 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg shrink-0"
                          >
                            {u.status === 'active' ? 'Disable' : 'Activate'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 shrink-0">You</span>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Security Governance Note */}
          <section className="surface-card rounded-2xl p-5 text-xs text-slate-600 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              Role-Based Security Enforcement
            </div>
            <p>
              All permissions are verified directly in <strong>Cloud Firestore Security Rules</strong>, not just by hiding frontend buttons. Every document carries an immutable <code className="font-mono text-slate-900">schoolId</code>, preventing cross-school access and blocking self-assigned admin privileges.
            </p>
          </section>
        </div>
      )}

      {/* TAB 3B: AUTOMATION STATUS (SCHOOL ADMIN ONLY) */}
      {activeTab === 'automation' && isSchoolAdmin && (
        <AutomationStatusSection
          schoolId={appUser?.schoolId || schoolId}
          isDemoMode={isDemoMode}
          onNotify={showToast}
          onInviteEmail={(email) => {
            setInviteEmail(email);
            setActiveTab('users');
          }}
        />
      )}

      {/* TAB 3C: DEMO SCHOOL (ST. JOSEPH SENIOR SECONDARY SCHOOL) */}
      {activeTab === 'demo' && canManageDemo && (
        <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-full">
                <GraduationCap className="w-3.5 h-3.5" />
                Isolated Demonstration Campus
              </div>
              <h2 className="text-lg font-bold text-slate-900">{DEMO_SCHOOL_NAME}</h2>
              <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                Launch a complete, realistic school workspace solely for live demonstrations — completely separate from{' '}
                <strong>{operationalSchool?.name || 'your real school'}</strong>. Nothing you do inside the demo affects your real school records.
              </p>
            </div>
            {isDemoMode && (
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => void handleReturnToRealSchool()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Return to My School
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 min-[440px]:grid-cols-2 xl:grid-cols-4 gap-3">
            {[
              { label: 'Classes', value: '15 (Nursery–12)', note: '20 sections (A & B)' },
              { label: 'Students', value: '263', note: '16–20 per class w/ guardians' },
              { label: 'Staff & Faculty', value: '32', note: '24 teachers + 8 admin/support' },
              { label: 'Live Workflows', value: 'Full ERP', note: 'Attendance, exams, fees & alerts' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="text-[11px] font-medium text-slate-500">{item.label}</div>
                <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">{item.value}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{item.note}</div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white p-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-slate-900">Included Demonstration Data</div>
            <p>
              Pre-Primary (Nursery, LKG, UKG), Primary (1–5), Middle (6–8), Secondary (9–10), and Senior Secondary (11–12) with CBSE subjects, authentic Indian student &amp; guardian names, 10-digit mobile numbers, 5-day attendance logs, Unit Test 1 &amp; Mid-Term marks, 4 pending leave requests, substitute assignments, 10 parent queries (all statuses incl. 2 escalated), complete INR fee ledgers &amp; receipts, attention follow-ups, notifications, and audit history.
            </p>
          </div>

          {demoProgress && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-teal-900">
                <span>{demoProgress.label}</span>
                <span className="font-display tabular-nums">{demoProgress.percent}%</span>
              </div>
              <div className="h-2 rounded-full bg-teal-100 overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-300"
                  style={{ width: `${demoProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            {!isDemoMode && (
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => void handleLaunchOrResetDemo(false)}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-xl shadow-sm cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Open St. Joseph Demo School
              </button>
            )}
            <button
              type="button"
              disabled={demoBusy}
              onClick={() => void handleLaunchOrResetDemo(true)}
              className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60 ${
                isDemoMode
                  ? 'text-white bg-teal-700 hover:bg-teal-800 shadow-sm'
                  : 'text-slate-800 bg-white border border-slate-300 hover:bg-slate-50'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${demoBusy ? 'animate-spin' : ''}`} />
              {demoBusy
                ? 'Setting up Demo School...'
                : isDemoMode
                ? 'Rebuild / Reset Full Demo Data'
                : 'Seed Fresh Demo Data'}
            </button>
          </div>
        </section>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600">Module:</label>
              <select
                value={auditModuleFilter}
                onChange={(e) => setAuditModuleFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Modules</option>
                {auditModules.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCSV(
                  `Audit_Logs_${todayISO()}.csv`,
                  ['Timestamp', 'Actor', 'Role', 'Module', 'Action', 'Summary'],
                  filteredAuditLogs.map((l) => [
                    formatTimestamp(l.createdAt),
                    l.actorName,
                    roleLabel(l.actorRole),
                    l.module,
                    l.action,
                    l.summary,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" /> Export Audit CSV
            </button>
          </div>

          {filteredAuditLogs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No audit trail entries recorded yet.</div>
          ) : (
            <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor &amp; Role</th>
                    <th className="py-3 px-4">Module / Action</th>
                    <th className="py-3 px-4">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-display tabular-nums text-slate-500 whitespace-nowrap">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{log.actorName}</div>
                        <div className="text-slate-500">{roleLabel(log.actorRole)}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800">{log.module}</div>
                        <div className="font-display tabular-nums text-[11px] text-teal-700">{log.action}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {filteredAuditLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{log.module}</span>
                    <span className="font-display text-[11px] text-slate-500 tabular-nums shrink-0">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                  <div className="font-display tabular-nums text-[11px] text-teal-700">{log.action}</div>
                  <div className="text-slate-700 leading-snug">{log.summary}</div>
                  <div className="text-[11px] text-slate-500">
                    {log.actorName} · {roleLabel(log.actorRole)}
                  </div>
                </div>
              ))}
            </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};
