import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, MessageCircle } from 'lucide-react';
import { Modal } from './Modal';
import type { ParentMessageDraft } from '../utils/messageTemplates';

interface ParentMessageModalProps {
  draft: ParentMessageDraft | null;
  onClose: () => void;
  onCopied?: (channel: string) => void;
}

export const ParentMessageModal: React.FC<ParentMessageModalProps> = ({
  draft,
  onClose,
  onCopied,
}) => {
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [whatsappText, setWhatsappText] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setChannel('whatsapp');
    setWhatsappText(draft.whatsappText);
    setEmailSubject(draft.emailSubject);
    setEmailBody(draft.emailBody);
    setCopiedKey(null);
  }, [draft]);

  const copyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onCopied?.(label);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onCopied?.('Unable to access clipboard automatically — select and copy text manually.');
    }
  };

  return (
    <Modal open={Boolean(draft)} onClose={onClose} title={draft?.title || 'Parent Communication Template'} size="lg">
      {draft && (
        <div className="space-y-4">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-slate-500">Recipient:</span>{' '}
              <strong className="text-slate-900">{draft.recipientLabel}</strong>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setChannel('whatsapp')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${
                  channel === 'whatsapp'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setChannel('email')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${
                  channel === 'email'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </button>
            </div>
          </div>

          {channel === 'whatsapp' ? (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                WhatsApp Message (editable before copying)
              </label>
              <textarea
                rows={11}
                value={whatsappText}
                onChange={(e) => setWhatsappText(e.target.value)}
                className="w-full px-3 py-2.5 text-xs font-sans leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Close
                </button>
                {(() => {
                  const rawPhone = draft.recipientLabel.match(/\+?\d[\d\s-]{8,}\d/)?.[0] || '';
                  const digits = rawPhone.replace(/\D/g, '');
                  const waHref = digits
                    ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(whatsappText)}`
                    : `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
                  return (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open WhatsApp
                    </a>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => void copyText(whatsappText, 'whatsapp', 'WhatsApp message copied to clipboard.')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  {copiedKey === 'whatsapp' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'whatsapp' ? 'Copied!' : 'Copy WhatsApp Message'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700">Email Subject</label>
                  <button
                    type="button"
                    onClick={() => void copyText(emailSubject, 'subject', 'Email subject copied.')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                  >
                    {copiedKey === 'subject' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'subject' ? 'Copied' : 'Copy Subject'}
                  </button>
                </div>
                <input
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Body</label>
                <textarea
                  rows={11}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs font-sans leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Close
                </button>
                {(() => {
                  const emailAddr = draft.recipientLabel.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0] || '';
                  const mailHref = `mailto:${encodeURIComponent(emailAddr)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;
                  return (
                    <a
                      href={mailHref}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 hover:bg-slate-200 rounded-lg"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Open Mail App
                    </a>
                  );
                })()}
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      `Subject: ${emailSubject}\n\n${emailBody}`,
                      'email',
                      'Email subject and body copied to clipboard.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  {copiedKey === 'email' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'email' ? 'Copied!' : 'Copy Full Email'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
