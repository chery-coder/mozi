import * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';

export interface LightboxProps {
  src: string;
  alt?: string;
  onClose: () => void;
}

export function Lightbox(props: LightboxProps): React.ReactElement {
  const { t } = useApp();
  const { onClose } = props;

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="lightbox-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={props.alt ?? t('chat.image.view')}
      onClick={props.onClose}
    >
      <button
        type="button"
        className="lightbox-close"
        aria-label={t('chat.image.close')}
        onClick={props.onClose}
      >
        <AppIcon name="x" />
      </button>
      <img
        className="lightbox-img"
        src={props.src}
        alt={props.alt ?? ''}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
