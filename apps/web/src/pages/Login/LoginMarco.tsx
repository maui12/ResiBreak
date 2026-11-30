import { useState, type ReactNode } from 'react';
import logoFAMED from '../../../../shared/assets/logoFAMED.png';
import logoUCN from '../../../../shared/assets/logoUCN.png';
import '../../styles/admin-theme.css';
import './Login.css';

/**
 * Marco común del login, la recuperación y el cambio de contraseña (mismo diseño de la app móvil):
 * franja con logos, título ResiBreak y una tarjeta con el contenido.
 */
export function LoginMarco({ titulo, subtitulo, children }: { titulo: string; subtitulo: ReactNode; children: ReactNode }) {
  return (
    <div className="login-page">
      <div className="login-franja">
        <img src={logoFAMED} alt="Logo FAMED" className="login-logo-famed" />
        <span className="login-separador" aria-hidden="true" />
        <img src={logoUCN} alt="Logo institucional UCN" className="login-logo-ucn" />
      </div>

      <main className="login-contenido">
        <header className="login-header">
          <h1>ResiBreak</h1>
          <span className="login-acento" aria-hidden="true" />
          <p>Sistema de gestión y administración de alimentación</p>
        </header>

        <section className="login-card" aria-labelledby="login-card-titulo">
          <h2 id="login-card-titulo">{titulo}</h2>
          <p className="login-card-subtitulo">{subtitulo}</p>
          {children}
        </section>

        <p className="login-footer">Universidad Católica del Norte · Facultad de Medicina</p>
      </main>
    </div>
  );
}

interface CampoClaveProps {
  id: string;
  etiqueta: string;
  valor: string;
  onCambio: (valor: string) => void;
  placeholder?: string;
  autoComplete: 'current-password' | 'new-password';
  autoFocus?: boolean;
}

/** Campo de contraseña con el botón Mostrar/Ocultar. */
export function CampoClave({ id, etiqueta, valor, onCambio, placeholder, autoComplete, autoFocus }: CampoClaveProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="login-field">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="login-password">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
        />
        <button
          className="login-password-toggle"
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? `Ocultar ${etiqueta.toLowerCase()}` : `Mostrar ${etiqueta.toLowerCase()}`}
        >
          {visible ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
    </div>
  );
}
