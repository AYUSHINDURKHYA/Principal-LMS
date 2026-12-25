import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { SPRING_SNAPPY } from './ui/VisualKit';

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const SlideOverDrawer: React.FC<SlideOverDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  badge,
  maxWidthClass = 'max-w-lg',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SPRING_SNAPPY}
            className={`relative z-10 w-full ${maxWidthClass} h-[100dvh] bg-white/95 backdrop-blur-2xl shadow-2xl border-l border-white/80 flex flex-col`}
          >
            <div className="h-0.5 w-full mesh-hairline shrink-0" aria-hidden="true" />
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/70 bg-white/60 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">{title}</h2>
                  {badge}
                </div>
                {subtitle && (
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{subtitle}</p>
                )}
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={onClose}
                className="min-w-[40px] min-h-[40px] -mr-1.5 -mt-1 flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors shrink-0 cursor-pointer"
                aria-label="Close detail drawer"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>
            <div className={`flex-1 overflow-y-auto px-4 sm:px-5 py-4 clean-scroll ${footer ? '' : 'safe-pb'}`}>
              {children}
            </div>
            {footer && (
              <div className="px-4 sm:px-5 py-3 border-t border-slate-200/70 bg-slate-50/85 backdrop-blur-md shrink-0 safe-pb">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
