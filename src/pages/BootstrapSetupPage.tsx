import React, { useEffect, useState } from 'react';
import { Building2, Layers, LogOut, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { readPendingSignupDraft } from '../services/automationService';

function suggestSchoolCode(name: string): string {
  const words = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return `${words[0].slice(0, 5)}-01`;
  return `${words
    .slice(0, 4)
    .map((w) => w[0])
    .join('')}-01`;
}

export const BootstrapSetupPage: React.FC = () => {
  const { firebaseUser, completeBootstrapSchool, switchToJoinExistingSchool, logout } = useAuth();

  const [schoolName, setSchoolName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [board, setBoard] = useState('CBSE');
  const [academicSession, setAcademicSession] = useState('2026-27');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [seedStarterStructure, setSeedStarterStructure] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const draft = readPendingSignupDraft();
    if (!draft) return;
    if (draft.schoolName) {
      setSchoolName((prev) => prev || draft.schoolName || '');
      if (!codeManuallyEdited) {
        setSchoolCode((prev) => prev || suggestSchoolCode(draft.schoolName || ''));
      }
    }
    if (draft.phone) setPhone((prev) => prev || draft.phone || '');
    if (draft.city || draft.address) {
      setAddress((prev) => prev || draft.address || draft.city || '');
    }
  }, [codeManuallyEdited]);

  const handleSchoolNameChange = (value: string) => {
    setSchoolName(value);
    if (!codeManuallyEdited) {
      setSchoolCode(suggestSchoolCode(value));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (schoolName.trim().length < 2) {
      setError('Please enter your school name (at least 2 characters).');
      return;
    }
    if (schoolCode.trim().length < 2) {
      setError('Please enter a short school code (for example, XYZ-01).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await completeBootstrapSchool({
        schoolName,
        schoolCode,
        board,
        academicSession,
        address,
        phone,
        seedStarterStructure,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create your school workspace.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6FA] flex items-center justify-center p-3.5 sm:p-6 safe-pb">
      <div className="max-w-xl w-full bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-8 shadow-sm">
        <div className="flex items-start sm:items-center justify-between gap-3 pb-5 border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0B1220] text-teal-400 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight">
                Create Your School Workspace
              </h1>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Signed in as {firebaseUser?.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 shrink-0 py-1.5 px-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        <p className="mt-4 text-xs text-slate-600 leading-relaxed flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
          <span>
            Your school gets its own completely private database, dashboard, live 3D campus, and AI suggestions. Other schools using this platform are never visible to your account.
          </span>
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                School Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={schoolName}
                onChange={(e) => handleSchoolNameChange(e.target.value)}
                placeholder="e.g. XYZ International School"
                className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">School Code *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                value={schoolCode}
                onChange={(e) => {
                  setCodeManuallyEdited(true);
                  setSchoolCode(e.target.value.toUpperCase());
                }}
                placeholder="e.g. XYZ-01"
                className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Academic Session *
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={academicSession}
                onChange={(e) => setAcademicSession(e.target.value)}
                placeholder="2026-27"
                className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Board / Affiliation</label>
              <input
                type="text"
                maxLength={64}
                value={board}
                onChange={(e) => setBoard(e.target.value)}
                placeholder="CBSE, ICSE, IB, State Board..."
                className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">School Phone</label>
              <input
                type="tel"
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Campus Address / City</label>
              <input
                type="text"
                maxLength={240}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street address, City, State"
                className="w-full px-3 py-2.5 sm:py-2 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-teal-50/70 border border-teal-200/80 cursor-pointer">
            <input
              type="checkbox"
              checked={seedStarterStructure}
              onChange={(e) => setSeedStarterStructure(e.target.checked)}
              className="mt-1 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <div className="text-xs text-slate-700">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-teal-700" />
                Set up starter classes &amp; core subjects automatically
              </div>
              <p className="mt-0.5 text-slate-600 leading-relaxed">
                Adds Classes 6–10 &amp; 12 (Section A) and 5 core subjects so your timetable and live 3D campus pavilions are ready immediately. No fake students or fee records are added.
              </p>
            </div>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <Building2 className="w-4 h-4" />
            {submitting
              ? seedStarterStructure
                ? 'Creating School & 3D Campus Setup...'
                : 'Creating Private School Workspace...'
              : 'Launch My School Workspace'}
          </button>

          <div className="pt-2 border-t border-slate-100 text-center">
            <button
              type="button"
              disabled={submitting}
              onClick={switchToJoinExistingSchool}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-800 transition-colors cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Joining an existing school as a teacher or staff member? Submit access request
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
