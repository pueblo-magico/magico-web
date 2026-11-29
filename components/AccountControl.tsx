import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, CircleUserRound, LayoutDashboard, LogOut, UserRound, UsersRound } from 'lucide-react';
import { closeWebsiteSession, type WebsiteAccountState } from '../src/account';
import { COMPANION_PORTAL_URL, STAFF_PORTAL_URL, WEBSITE_LOGIN_URL } from '../src/data/config';

interface AccountControlProps {
  readonly compact?: boolean;
  readonly language: 'en' | 'es';
  readonly mobile?: boolean;
  readonly onNavigate?: () => void;
  readonly state: WebsiteAccountState;
  readonly tone?: 'overlay' | 'solid';
}

export const AccountControl: React.FC<AccountControlProps> = ({
  compact = false,
  language,
  mobile = false,
  onNavigate,
  state,
  tone = 'solid',
}) => {
  const isSpanish = language === 'es';
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const account = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !account.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);
  const signedOutClasses = mobile
    ? 'mx-auto flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-full border border-brand px-6 py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold'
    : `inline-flex h-10 min-h-10 items-center gap-2 rounded-full border text-[11px] font-semibold transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold ${compact ? 'w-10 min-w-10 justify-center p-0' : 'px-4 py-0'} ${tone === 'solid' ? 'border-black/15 text-dark hover:border-brand hover:bg-brand hover:text-white' : 'border-white/40 text-white hover:border-white hover:bg-white hover:text-brand'}`;

  if (state.status === 'loading') {
    return <span aria-label={isSpanish ? 'Consultando tu cuenta' : 'Checking your account'} className={`${signedOutClasses} ${compact && !mobile ? '' : 'min-w-24'} animate-pulse opacity-60`} />;
  }
  if (state.status === 'signed_out' || state.status === 'unavailable') {
    const signInLabel = isSpanish ? 'Ingresar' : 'Sign in';
    return (
      <button
        type="button"
        data-website-auth-popup={WEBSITE_LOGIN_URL}
        aria-label={signInLabel}
        className={signedOutClasses}
        onClick={onNavigate}
        title={compact ? signInLabel : undefined}
      >
        <CircleUserRound size={compact ? 20 : 18} strokeWidth={1.9} aria-hidden="true" />
        {compact ? <span className="sr-only">{signInLabel}</span> : signInLabel}
      </button>
    );
  }

  const accountInitial = (state.user.displayName.trim()[0] || state.user.email?.trim()[0] || 'M').toLocaleUpperCase();
  const accountLinkLabel = isSpanish ? 'Abrir menú de mi cuenta' : 'Open my account menu';
  const authenticatedClasses = mobile
    ? 'mx-auto flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-full border border-brand bg-brand px-6 py-2.5 text-sm font-semibold text-white shadow-md transition-colors hover:border-gold hover:bg-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold'
    : `relative inline-flex h-10 min-h-10 items-center gap-2 rounded-full border text-[11px] font-semibold transition-all duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold ${compact ? 'w-10 min-w-10 justify-center p-0' : 'px-4 py-0'} ${tone === 'solid' ? 'border-brand bg-brand text-white shadow-sm hover:border-gold hover:bg-gold' : 'border-white bg-white text-brand shadow-md hover:border-gold hover:bg-gold hover:text-white'}`;

  const menuItem = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-brand transition-colors hover:bg-brand/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand';

  async function signOut() {
    setSignOutFailed(false);
    setSigningOut(true);
    try {
      await closeWebsiteSession();
      setOpen(false);
      onNavigate?.();
    } catch {
      setSignOutFailed(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div
      ref={account}
      className={mobile ? 'relative mx-auto w-full max-w-xs' : 'relative'}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={accountLinkLabel}
        aria-expanded={open}
        aria-controls={menuId}
        className={authenticatedClasses}
        onClick={() => setOpen(value => !value)}
        title={compact ? accountLinkLabel : undefined}
      >
        <span className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-bold" aria-hidden="true">
          {state.user.pictureUrl ? (
            <img
              src={state.user.pictureUrl}
              alt=""
              className="h-full w-full rounded-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : accountInitial}
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
        </span>
        {!compact && <><span>{isSpanish ? 'Mi cuenta' : 'My account'}</span><ChevronDown size={15} aria-hidden="true" /></>}
      </button>

      <div
        id={menuId}
        hidden={!open}
        className={(mobile ? 'mt-2 ' : 'absolute right-0 top-full z-10 mt-2 w-64 ') + 'rounded-2xl border border-brand/10 bg-white p-2 text-dark shadow-xl'}
      >
        <p className="overflow-hidden text-ellipsis px-3 py-2 text-sm font-bold">{state.user.displayName}</p>
        <ul>
          <li><button type="button" className={menuItem} data-website-auth-popup="/api/v1/auth/switch" onClick={() => setOpen(false)}>
            <UsersRound size={17} aria-hidden="true" />{isSpanish ? 'Cambiar de cuenta' : 'Switch account'}
          </button></li>
          <li><a href={COMPANION_PORTAL_URL} className={menuItem} onClick={onNavigate}>
            <UserRound size={17} aria-hidden="true" />{isSpanish ? 'Mi cuenta' : 'My account'}
          </a></li>
          {state.canAccessStaffPortal && <li><a href={STAFF_PORTAL_URL} className={menuItem} onClick={onNavigate}>
            <LayoutDashboard size={17} aria-hidden="true" />{isSpanish ? 'Portal del equipo' : 'Staff Panel'}
          </a></li>}
          <li className="mt-1 border-t border-brand/10 pt-1">
            <button type="button" disabled={signingOut} className={menuItem} onClick={() => void signOut()}>
              <LogOut size={17} aria-hidden="true" />{isSpanish ? 'Cerrar sesión' : 'Sign out'}
            </button>
          </li>
        </ul>
        {signOutFailed && <p role="alert" className="px-3 py-2 text-sm text-red-800">
          {isSpanish ? 'No pudimos cerrar la sesión. Volvé a intentar.' : 'We couldn’t sign you out. Try again.'}
        </p>}
      </div>
    </div>
  );
};
