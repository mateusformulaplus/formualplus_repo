import { useState } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

const LOGO_URL = '/assets/aistudio/logo.png'
export function BrandLogo({ size = 'md', showText = true }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const dimClass =
    size === 'lg' ? 'h-12 w-12' : size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';

  return (
    <div className="flex items-center gap-3 shrink-0">
      <div className={`${dimClass} relative flex items-center justify-center rounded-lg bg-white border border-slate-200 overflow-hidden shrink-0`}>
        {!imgError ? (
          <img
            src={LOGO_URL}
            alt="Logo Fórmula Plus"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-contain p-0.5"
          />
        ) : (
          <svg viewBox="0 0 36 36" className="h-7 w-7" aria-hidden="true">
            <circle cx="18" cy="18" r="15" fill="#2D6A96" />
            <path d="M18 6c-5 4-8 10-5 15 3 2 7 1 10-3 2-3 1-8-5-12z" fill="#16A34A" />
          </svg>
        )}
      </div>
      {showText && (
        <span
          className={`font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 ${
            size === 'lg' ? 'text-xl' : 'text-base'
          }`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Fórmula Plus
        </span>
      )}
    </div>
  );
}
