import React, { useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface InstallGuideModalProps {
  isOpen: boolean;
  isIOS: boolean;
  onClose: () => void;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  isOpen,
  isIOS,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(isOpen, dialogRef, onClose);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0B111C] p-6 space-y-4">
        <h3 id="install-guide-title" className="font-display text-lg font-bold text-slate-100">
          {isIOS ? 'Instalar AlertaPy en iPhone / iPad' : 'Instalar AlertaPy en tu dispositivo'}
        </h3>
        {isIOS ? (
          <ol className="space-y-2 text-sm text-slate-300 leading-relaxed">
            <li>1. Abrí el enlace público de la app en Safari.</li>
            <li>2. Tocá el botón <strong>Compartir</strong> en la barra inferior.</li>
            <li>3. Seleccioná <strong>Agregar a inicio</strong>.</li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
            <li>1. Abrí el enlace público de AlertaPy en <strong>Google Chrome</strong> o tu navegador compatible.</li>
            <li>2. Tocá el menú <strong>⋮</strong> arriba a la derecha en el navegador.</li>
            <li>3. Elegí <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.</li>
          </ol>
        )}
        <p className="text-xs text-slate-400">
          Una vez instalada, AlertaPy se abre como app independiente sin barra del navegador, con ícono propio, soporte offline y avisos en pantalla con la app abierta.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-cyan-600 py-2.5 text-sm font-semibold text-white hover:bg-cyan-500 transition-colors cursor-pointer"
        >
          Entendido
        </button>
      </div>
    </div>
  );
};
