import { useState } from 'react';
import { User } from 'lucide-react';

interface AvatarProps {
  src: string;
  alt: string;
  sizeClass?: string;
}

export function Avatar({ src, alt, sizeClass = 'h-10 w-10' }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full border border-slate-200 bg-teal-50 text-teal-800`}
        aria-label={alt}
      >
        <User className="h-1/2 w-1/2" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} shrink-0 rounded-full border border-slate-200 object-cover`}
    />
  );
}
