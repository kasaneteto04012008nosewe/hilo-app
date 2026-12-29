import { useState } from 'react';
import { ImageOff } from 'lucide-react';

export function CustomEmojiImg({
  src,
  shortcode,
  title,
  className = 'h-5 w-5 object-contain',
}: {
  src: string;
  shortcode: string;
  title?: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return (
      <span
        title={title || `${shortcode} (archivo viejo perdido — vuelve a subirlo)`}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-black/10 dark:bg-white/10 text-[#949BA4] align-middle"
      >
        <ImageOff className="h-3 w-3" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={shortcode}
      title={title || shortcode}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
}

export function ServerIconImg({
  src,
  name,
  className = 'h-full w-full object-cover',
}: {
  src?: string | null;
  name: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) {
    return <span aria-label={name}>{name.slice(0, 2).toUpperCase()}</span>;
  }
  return (
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
}
