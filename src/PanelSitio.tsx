import React, { useEffect, useState } from 'react';
import { Download, LogOut, MessageCircle, Plus, RefreshCw, X } from 'lucide-react';

type VistaActiva = 'interesados' | 'formularios' | 'usuarios' | 'actividad';

type Rol = 'super_admin' | 'editor' | 'viewer';

type Usuario = {
  id: number;
  email: string;
  rol: Rol;
  activo: number;
  created_at: string;
};

type RegistroActividad = {
  id: number;
  email: string;
  accion: string;
  detalle: string | null;
  created_at: string;
};

const ROL_LABEL: Record<Rol, string> = {
  super_admin: 'Súper admin',
  editor: 'Editor',
  viewer: 'Solo ver',
};

const fmtDateLong = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
};

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

const waLink = (telefono: string) => `https://wa.me/${telefono.replace(/\D/g, '')}`;

function useEscapeKey(onEscape: () => void) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onEscape(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onEscape]);
}

const ModalBase: React.FC<{ onClose: () => void; children: React.ReactNode; titulo: string; ancho?: string }> = ({ onClose, children, titulo, ancho = 'sm:max-w-md' }) => {
  useEscapeKey(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-0 sm:px-4"
      style={{ backgroundColor: 'rgba(15,20,18,0.55)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <div
        className={`bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full ${ancho} p-6 max-h-[90vh] overflow-y-auto`}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-gray-800">{titulo}</h3>
          <button onClick={onClose} className={`text-gray-400 hover:text-gray-700 rounded-full p-1 -m-1 ${FOCUS_RING}`} aria-label="Cerrar">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

const INPUT_CLS = 'w-full text-sm border border-gray-300 rounded-lg px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';
const LABEL_CLS = 'block text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1';

const PanelLogin: React.FC<{ onLogin: (email: string, rol: Rol) => void }> = ({ onLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data: any = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo iniciar sesión.');
      onLogin(data.email, data.rol);
    } catch (e: any) {
      setError(e.message || 'Ocurrió un error.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="admin-panel-scope min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <style>{`
        .admin-panel-scope, .admin-panel-scope * {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;
        }
      `}</style>
      <form onSubmit={submit} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 sm:p-8 w-full max-w-sm">
        <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-widest text-gray-400 mb-1">Pueblo Mágico</p>
        <h1 className="text-lg font-bold text-brand mb-6">Administración del sitio</h1>
        <div className="space-y-3 mb-4">
          <div>
            <label className={LABEL_CLS} htmlFor="login_email">Email</label>
            <input id="login_email" type="email" autoFocus required autoComplete="username" className={INPUT_CLS} value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          <div>
            <label className={LABEL_CLS} htmlFor="login_password">Contraseña</label>
            <input id="login_password" type="password" required autoComplete="current-password" className={INPUT_CLS} value={password} onChange={e => setPassword(e.target.value)} />
          </div>
        </div>
        {error && <p className="text-xs text-red-600 mb-4" role="alert">{error}</p>}
        <button type="submit" disabled={enviando} className={`w-full text-sm font-semibold px-4 py-2.5 rounded-lg text-white bg-brand disabled:opacity-60 ${FOCUS_RING}`}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </div>
  );
};

// Modal genérico para pedir una contraseña (y opcionalmente un email + rol) —
// lo usa tanto "Nuevo usuario" como "Resetear contraseña" en SeccionUsuarios.
const ModalCredencial: React.FC<{
  titulo: string;
  pedirEmail?: boolean;
  onClose: () => void;
  onGuardar: (email: string, password: string, rol: Rol) => Promise<void>;
}> = ({ titulo, pedirEmail, onClose, onGuardar }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rol, setRol] = useState<Rol>('editor');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const guardar = async () => {
    if (pedirEmail && !email.trim()) { setError('Falta el email.'); return; }
    if (password.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return; }
    setGuardando(true);
    setError('');
    try {
      await onGuardar(email.trim(), password, rol);
      onClose();
    } catch (e: any) {
      setError(e.message || 'Ocurrió un error.');
      setGuardando(false);
    }
  };

  return (
    <ModalBase titulo={titulo} onClose={onClose}>
      <div className="space-y-3 mb-4">
        {pedirEmail && (
          <>
            <div>
              <label className={LABEL_CLS} htmlFor="cred_email">Email</label>
              <input id="cred_email" type="email" autoFocus className={INPUT_CLS} value={email} onChange={e => setEmail(e.target.value)} />
            </div>
            <div>
              <label className={LABEL_CLS} htmlFor="cred_rol">Rol</label>
              <select id="cred_rol" className={INPUT_CLS} value={rol} onChange={e => setRol(e.target.value as Rol)}>
                <option value="viewer">Solo ver</option>
                <option value="editor">Editor</option>
                <option value="super_admin">Súper admin</option>
              </select>
            </div>
          </>
        )}
        <div>
          <label className={LABEL_CLS} htmlFor="cred_password">{pedirEmail ? 'Contraseña' : 'Nueva contraseña'}</label>
          <input id="cred_password" type="password" autoFocus={!pedirEmail} className={INPUT_CLS} value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo 8 caracteres" />
        </div>
      </div>
      {error && <p className="text-xs text-red-600 mb-3" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className={`text-sm font-semibold px-4 py-2.5 rounded-lg text-gray-600 hover:bg-gray-100 ${FOCUS_RING}`}>Cerrar</button>
        <button onClick={guardar} disabled={guardando} className={`text-sm font-semibold px-4 py-2.5 rounded-lg text-white bg-brand disabled:opacity-60 ${FOCUS_RING}`}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </ModalBase>
  );
};

const SeccionUsuarios: React.FC<{ emailActual: string }> = ({ emailActual }) => {
  const [usuarios, setUsuarios] = useState<Usuario[] | null>(null);
  const [error, setError] = useState('');
  const [modalNuevo, setModalNuevo] = useState(false);
  const [modalReset, setModalReset] = useState<Usuario | null>(null);

  const cargar = () => {
    fetch('/api/admin/usuarios')
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => setUsuarios(data.usuarios || []))
      .catch(err => setError(err.message || 'Error al cargar usuarios'));
  };

  useEffect(() => { cargar(); }, []);

  const cambiarEstado = async (u: Usuario) => {
    const res = await fetch('/api/admin/usuarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: u.activo ? 'desactivar' : 'reactivar', id: u.id }),
    });
    const data: any = await res.json();
    if (!res.ok) { setError(data.error || 'No se pudo actualizar.'); return; }
    setError('');
    cargar();
  };

  const cambiarRol = async (u: Usuario, rol: Rol) => {
    const res = await fetch('/api/admin/usuarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'cambiar_rol', id: u.id, rol }),
    });
    const data: any = await res.json();
    if (!res.ok) { setError(data.error || 'No se pudo cambiar el rol.'); return; }
    setError('');
    cargar();
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-4 sm:px-5 py-4 border-b border-gray-100">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">Usuarios con acceso al panel</h2>
        <button
          onClick={() => setModalNuevo(true)}
          className={`inline-flex items-center gap-1.5 text-sm font-semibold rounded-lg px-3 py-2 text-white bg-brand hover:opacity-90 transition-opacity ${FOCUS_RING}`}
        >
          <Plus size={15} aria-hidden="true" /> Nuevo usuario
        </button>
      </div>

      {error && <p className="text-xs text-red-600 px-4 sm:px-5 py-3" role="alert">{error}</p>}

      <ul className="divide-y divide-gray-100">
        {(usuarios || []).map(u => (
          <li key={u.id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-800 truncate">
                {u.email}{u.email.toLowerCase() === emailActual.toLowerCase() && <span className="text-gray-400 font-normal"> (vos)</span>}
              </p>
              <p className="text-xs text-gray-400">{u.activo ? 'Activo' : 'Desactivado'} · desde {fmtDateLong(u.created_at.slice(0, 10))}</p>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              {u.email.toLowerCase() === emailActual.toLowerCase() ? (
                <span className="text-xs font-semibold text-gray-500">{ROL_LABEL[u.rol]}</span>
              ) : (
                <select
                  aria-label={`Rol de ${u.email}`}
                  value={u.rol}
                  onChange={e => cambiarRol(u, e.target.value as Rol)}
                  className={`text-xs border border-gray-300 rounded-lg px-2 py-1.5 ${FOCUS_RING}`}
                >
                  <option value="viewer">Solo ver</option>
                  <option value="editor">Editor</option>
                  <option value="super_admin">Súper admin</option>
                </select>
              )}
              <button onClick={() => setModalReset(u)} className={`text-xs font-semibold text-brand hover:underline rounded ${FOCUS_RING}`}>
                Resetear contraseña
              </button>
              {u.email.toLowerCase() !== emailActual.toLowerCase() && (
                <button
                  onClick={() => cambiarEstado(u)}
                  className={`text-xs font-semibold rounded ${FOCUS_RING} ${u.activo ? 'text-red-600 hover:underline' : 'text-green-700 hover:underline'}`}
                >
                  {u.activo ? 'Desactivar' : 'Reactivar'}
                </button>
              )}
            </div>
          </li>
        ))}
        {usuarios !== null && usuarios.length === 0 && (
          <li className="px-4 sm:px-5 py-8 text-center text-sm text-gray-400">Todavía no hay usuarios cargados.</li>
        )}
      </ul>

      {modalNuevo && (
        <ModalCredencial
          titulo="Nuevo usuario"
          pedirEmail
          onClose={() => setModalNuevo(false)}
          onGuardar={async (email, password, rol) => {
            const res = await fetch('/api/admin/usuarios', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ accion: 'crear', email, password, rol }),
            });
            const data: any = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo crear.');
            cargar();
          }}
        />
      )}

      {modalReset && (
        <ModalCredencial
          titulo={`Resetear contraseña — ${modalReset.email}`}
          onClose={() => setModalReset(null)}
          onGuardar={async (_email, password) => {
            const res = await fetch('/api/admin/usuarios', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ accion: 'resetear_password', id: modalReset.id, password }),
            });
            const data: any = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo resetear.');
          }}
        />
      )}
    </div>
  );
};

const ACCION_LABEL: Record<string, string> = {
  crear_reserva: 'Creó reserva',
  editar_reserva: 'Editó reserva',
  cancelar_reserva: 'Canceló reserva',
  asignar_unidad: 'Asignó unidad',
  sync_airbnb: 'Sincronizó Airbnb',
  crear_usuario: 'Creó usuario',
  resetear_password: 'Reseteó contraseña',
  cambiar_rol: 'Cambió rol',
  desactivar_usuario: 'Desactivó usuario',
  reactivar_usuario: 'Reactivó usuario',
};

const fmtFechaHora = (iso: string) => {
  const d = new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') ? '' : 'Z'));
  return d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });
};

const SeccionActividad: React.FC = () => {
  const [registros, setRegistros] = useState<RegistroActividad[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/actividad')
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => setRegistros(data.registros || []))
      .catch(err => setError(err.message || 'Error al cargar la actividad'));
  }, []);

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-gray-100">
        <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">Actividad reciente</h2>
      </div>
      {error && <p className="text-xs text-red-600 px-4 sm:px-5 py-3" role="alert">{error}</p>}
      <ul className="divide-y divide-gray-100">
        {(registros || []).map(r => (
          <li key={r.id} className="px-4 sm:px-5 py-3">
            <p className="text-sm text-gray-800">
              <span className="font-semibold">{r.email}</span> — {ACCION_LABEL[r.accion] || r.accion}
            </p>
            {r.detalle && <p className="text-xs text-gray-500 mt-0.5">{r.detalle}</p>}
            <p className="text-[11px] text-gray-400 mt-0.5 tabular-nums">{fmtFechaHora(r.created_at)}</p>
          </li>
        ))}
        {registros !== null && registros.length === 0 && (
          <li className="px-4 sm:px-5 py-8 text-center text-sm text-gray-400">Todavía no hay actividad registrada.</li>
        )}
      </ul>
    </div>
  );
};

// ─── Formularios del sitio — ver functions/api/admin/formularios.ts ───
type EnvioFormulario = {
  id: number; created_at: string; formulario: string; nombre: string; email: string;
  telefono: string | null; mensaje: string | null; extra: string | null; pagina: string | null;
};

const FORMULARIO_LABEL: Record<string, string> = {
  contacto: 'Contacto', 'guia-coliving': 'Guía Coliving', 'dossier-aula-verde': 'Dossier Aula Verde', 'recetario-familion': 'Recetario Familion',
};

const SeccionFormularios: React.FC = () => {
  const [envios, setEnvios] = useState<EnvioFormulario[] | null>(null);
  const [filtro, setFiltro] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/formularios')
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => setEnvios(data.formularios || []))
      .catch(err => setError(err.message || 'Error al cargar los formularios'));
  }, []);

  const lista = (envios || []).filter(e => !filtro || e.formulario === filtro);
  const extraTexto = (extra: string | null) => {
    if (!extra) return '';
    try { return Object.entries(JSON.parse(extra)).map(([k, v]) => `${k}: ${v}`).join(' · '); } catch { return extra; }
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">Formularios del sitio</h2>
          <p className="text-xs text-gray-400 mt-1">Contacto del inicio y descargas de guías. {lista.length} envíos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={filtro} onChange={e => setFiltro(e.target.value)} aria-label="Filtrar por formulario"
            className={`text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white ${FOCUS_RING}`}>
            <option value="">Todos</option>
            {Object.entries(FORMULARIO_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <a href={`/api/admin/formularios?formato=csv${filtro ? `&formulario=${filtro}` : ''}`}
            className={`inline-flex items-center gap-1.5 text-sm font-semibold px-3.5 py-2 rounded-lg bg-brand-green text-white hover:opacity-90 ${FOCUS_RING}`}>
            <Download size={14} aria-hidden="true" /> Descargar CSV
          </a>
        </div>
      </div>
      {error && <p className="text-xs text-red-600 mb-3" role="alert">{error}</p>}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
        {lista.map(e => (
          <div key={e.id} className="px-4 sm:px-5 py-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-gray-800">
                <span className="font-semibold">{e.nombre}</span>
                <span className="ml-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-100 rounded px-1.5 py-0.5">{FORMULARIO_LABEL[e.formulario] || e.formulario}</span>
              </p>
              <span className="text-[11px] text-gray-400 tabular-nums">{fmtFechaHora(e.created_at)}</span>
            </div>
            <p className="text-xs text-gray-500 mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <a href={`mailto:${e.email}`} className={`text-brand font-semibold hover:underline rounded ${FOCUS_RING}`}>{e.email}</a>
              {e.telefono && (
                <a href={waLink(e.telefono)} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 text-brand font-semibold hover:underline rounded ${FOCUS_RING}`}>
                  <MessageCircle size={11} aria-hidden="true" /> {e.telefono}
                </a>
              )}
            </p>
            {e.mensaje && <p className="text-sm text-gray-700 mt-2 whitespace-pre-line">{e.mensaje}</p>}
            {e.extra && <p className="text-[11px] text-gray-400 mt-1">{extraTexto(e.extra)}</p>}
          </div>
        ))}
        {envios !== null && lista.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-gray-400">Todavía no hay envíos.</p>
        )}
      </div>
    </>
  );
};

// ─── Interesados (landings de eventos) — ver functions/api/admin/interesados.ts ───
type Interesado = {
  id: number; created_at: string; nombre: string; telefono: string; email: string;
  edad: number; genero: string; fuente: string; modalidad: 'solo' | 'grupo'; cantidad: number | null;
  codigo: string; email_confirmado_at: string | null;
};

const GENERO_LABEL: Record<string, string> = { mujer: 'Mujer', hombre: 'Hombre', no_binario: 'No binario', prefiero_no_decir: 'Prefiere no decir' };

const SeccionInteresados: React.FC = () => {
  const [interesados, setInteresados] = useState<Interesado[] | null>(null);
  const [clics, setClics] = useState<{ valor: string; total: number }[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/interesados?evento=sunset-y-rio')
      .then(res => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json(); })
      .then(data => { setInteresados(data.interesados || []); setClics(data.clics || []); })
      .catch(err => setError(err.message || 'Error al cargar los interesados'));
  }, []);

  const lista = interesados || [];
  const personas = lista.reduce((n, i) => n + (i.cantidad || 1), 0);
  const totalClics = clics.reduce((n, c) => n + c.total, 0);
  const confirmados = lista.filter(i => i.email_confirmado_at).length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500">Interesados · Sunset y Río</h2>
          <p className="text-xs text-gray-400 mt-1">
            {lista.length} formularios · {personas} personas · {confirmados} confirmaron el mail · {totalClics} clics en los botones
          </p>
        </div>
        <a href="/api/admin/interesados?evento=sunset-y-rio&formato=csv"
          className={`inline-flex items-center gap-1.5 text-sm font-semibold px-3.5 py-2 rounded-lg bg-brand-green text-white hover:opacity-90 ${FOCUS_RING}`}>
          <Download size={14} aria-hidden="true" /> Descargar CSV
        </a>
      </div>
      {error && <p className="text-xs text-red-600 mb-3" role="alert">{error}</p>}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="text-sm border-collapse w-full">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase tracking-wider text-gray-500 bg-gray-50">
              {['Nombre', 'Contacto', 'Edad', 'Género', 'Cómo se enteró', 'Viene', 'Registro'].map(h => (
                <th key={h} scope="col" className="border-b border-gray-200 px-3 py-2.5 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.map(i => (
              <tr key={i.id} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <p className="font-semibold text-gray-800">{i.nombre}</p>
                  <p className="text-[11px] text-gray-400 tabular-nums">{i.codigo}</p>
                </td>
                <td className="px-3 py-2.5 text-xs text-gray-500">
                  <a href={waLink(i.telefono)} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 text-brand font-semibold hover:underline rounded ${FOCUS_RING}`}>
                    <MessageCircle size={11} aria-hidden="true" /> {i.telefono}
                  </a>
                  <p>
                    {i.email}{' '}
                    {i.email_confirmado_at
                      ? <span className="text-green-700 font-semibold" title={`Confirmó el ${fmtFechaHora(i.email_confirmado_at)}`}>✓ confirmado</span>
                      : <span className="text-gray-400">· sin confirmar</span>}
                  </p>
                </td>
                <td className="px-3 py-2.5 text-gray-600 tabular-nums">{i.edad}</td>
                <td className="px-3 py-2.5 text-gray-600">{GENERO_LABEL[i.genero] || i.genero}</td>
                <td className="px-3 py-2.5 text-gray-600">{i.fuente}</td>
                <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{i.modalidad === 'grupo' ? `Grupo (${i.cantidad})` : 'Solo/a'}</td>
                <td className="px-3 py-2.5 text-gray-500 tabular-nums whitespace-nowrap">{fmtFechaHora(i.created_at)}</td>
              </tr>
            ))}
            {interesados !== null && lista.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-gray-400">Todavía no hay interesados.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
};

const PanelSitio: React.FC = () => {
  const [auth, setAuth] = useState<{ email: string; rol: Rol } | null | 'cargando'>('cargando');
  const [vistaActiva, setVistaActiva] = useState<VistaActiva>('formularios');

  useEffect(() => {
    fetch('/api/admin/me')
      .then(res => { if (!res.ok) throw new Error('401'); return res.json(); })
      .then(data => setAuth({ email: data.email, rol: data.rol }))
      .catch(() => setAuth(null));
  }, []);

  useEffect(() => {
    if (auth && auth !== 'cargando') document.title = 'Administración del sitio — Pueblo Mágico';
  }, [auth]);

  const cerrarSesion = async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuth(null);
  };

  if (auth === 'cargando') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <RefreshCw className="animate-spin text-gray-300" size={28} aria-hidden="true" />
      </div>
    );
  }

  if (!auth) {
    return <PanelLogin onLogin={(email, rol) => setAuth({ email, rol })} />;
  }

  const esSuperAdmin = auth.rol === 'super_admin';
  const TABS: { key: VistaActiva; label: string }[] = [
    { key: 'interesados', label: 'Interesados' },
    { key: 'formularios', label: 'Formularios' },
  ];
  if (esSuperAdmin) {
    TABS.push({ key: 'usuarios', label: 'Usuarios' }, { key: 'actividad', label: 'Actividad' });
  }

  return (
    <div className="admin-panel-scope min-h-screen bg-gray-50">
      <style>{`
        .admin-panel-scope, .admin-panel-scope * {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;
        }
        .admin-panel-scope h1, .admin-panel-scope h2, .admin-panel-scope h3, .admin-panel-scope h4 {
          font-family: inherit;
        }
      `}</style>

      <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-4 sm:py-5 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-0">
            <div>
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-widest text-gray-400">Pueblo Mágico</p>
              <h1 className="text-lg sm:text-xl font-bold text-brand">Administración del sitio</h1>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={cerrarSesion}
                aria-label="Cerrar sesión"
                title={auth.email}
                className={`inline-flex items-center gap-1.5 text-sm font-semibold border border-gray-300 rounded-lg px-3 py-2.5 hover:bg-gray-100 transition-colors ${FOCUS_RING}`}
              >
                <LogOut size={15} aria-hidden="true" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          </div>

          <div className="flex bg-gray-100 rounded-lg p-1 sm:inline-flex sm:mt-3" role="tablist" aria-label="Vista">
            {TABS.map(t => (
              <button
                key={t.key}
                role="tab"
                aria-selected={vistaActiva === t.key}
                onClick={() => setVistaActiva(t.key)}
                className={`flex-1 sm:flex-none text-sm font-semibold px-3 sm:px-4 py-2 rounded-md transition-colors ${FOCUS_RING} ${
                  vistaActiva === t.key ? 'bg-brand text-white' : 'text-gray-600 hover:bg-gray-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {vistaActiva === 'usuarios' && esSuperAdmin && <SeccionUsuarios emailActual={auth.email} />}
        {vistaActiva === 'interesados' && <SeccionInteresados />}
        {vistaActiva === 'formularios' && <SeccionFormularios />}
        {vistaActiva === 'actividad' && esSuperAdmin && <SeccionActividad />}
      </main>
    </div>
  );
};

export default PanelSitio;
