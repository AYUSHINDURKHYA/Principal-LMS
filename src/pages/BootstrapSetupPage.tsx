import React, { useState } from 'react';
import { Building2, FlaskConical, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const BootstrapSetupPage: React.FC = () => {
  const { firebaseUser, completeBootstrapSchool, logout } = useAuth();

  const [schoolName, setSchoolName] = useState('St. Xavier Senior Secondary School');
  const [schoolCode, setSchoolCode] = useState('SXSSS-01');
  const [board, setBoard] = useState('CBSE');
  const [academicSession, setAcademicSession] = useState('2026-27');
  const [address, setAddress] = useState('Civil Lines, New Delhi');
  const [phone, setPhone] = useState('+91 11 2394 5500');
  const [alsoSeedDemo, setAlsoSeedDemo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (schoolName.trim().length < 2 || schoolCode.trim().length < 2) {
      setError('Please enter a valid school name and school code.');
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
        alsoSeedDemo,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize school workspace.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Initialize First School Administrator</h1>
              <p className="text-xs text-slate-500">
                Verified bootstrap account: {firebaseUser?.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Operational School Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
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
                onChange={(e) => setSchoolCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Academic Session *
              </label>
              <input
                type="text"
                required
                value={academicSession}
                onChange={(e) => setAcademicSession(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Board / Affiliation</label>
              <input
                type="text"
                value={board}
                onChange={(e) => setBoard(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">School Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Campus Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-lg bg-teal-50/60 border border-teal-200 cursor-pointer">
            <input
              type="checkbox"
              checked={alsoSeedDemo}
              onChange={(e) => setAlsoSeedDemo(e.target.checked)}
              className="mt-1 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <div className="text-xs text-slate-700">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5 text-teal-700" />
                Also create an isolated Demo School workspace for assessment &amp; evaluation
              </div>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Populates a separate Demo Campus in Firestore with realistic students, staff, attendance, exam marks, complaints, and INR fee records. Your real operational school remains completely clean and switchable from the sidebar.
              </p>
            </div>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
          >
            <Building2 className="w-4 h-4" />
            {submitting
              ? alsoSeedDemo
                ? 'Creating Operational School & Seeding Demo Campus...'
                : 'Creating Operational School...'
              : 'Initialize School Workspace'}
          </button>
        </form>
      </div>
    </div>
  );
};
