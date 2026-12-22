'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAdminAuth } from '@/lib/AdminAuthContext';
import { PasswordInput } from '@/components/admin/PasswordInput';
import { Button } from '@/components/common/Button';
import { AuthLayout, AUTH_INPUT_CLASS, EmailField, AuthHeading, AuthDescription } from '@/components/admin/AuthLayout';
import { ShieldCheckIcon } from '@/components/admin/authIcons';

export default function AdminLoginPage() {
  const { status, login, verifyMfa, enrollMfaSetup, enrollMfaVerify, sessionNotice } = useAdminAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [mfaToken, setMfaToken] = useState(null);
  const [enrollmentToken, setEnrollmentToken] = useState(null);
  const [enrollment, setEnrollment] = useState(null); // { otpauthUri, secret }
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  // Bug fix (Task 7D.11, confirmed via real browser testing): enrollMfaVerify()
  // (AdminAuthContext) sets the shared `status` to 'authenticated', which
  // used to make AdminShell (the /admin layout's shared chrome) switch from
  // rendering this page bare to wrapping it in a brand new header/sidebar
  // tree -- a root-element-type change that made React tear down and
  // remount this whole page, wiping its `recoveryCodes` state before it
  // ever rendered. That remount is what's fixed, in AdminShell itself (see
  // its comment). This ref is kept as defense-in-depth: `status` and this
  // page's own `recoveryCodes` state are still two separate state updates
  // that are not guaranteed to land in the same React commit, so without
  // it a render could still observe "authenticated, no recovery codes yet"
  // and redirect to the dashboard before the recovery-codes screen has a
  // chance to show. Set the instant enrollment verification starts, and
  // only cleared once a render has actually observed recoveryCodes set
  // (i.e. once the recovery-codes screen itself is already showing, so
  // clearing it then is always safe).
  const suppressAutoRedirectRef = useRef(false);

  // Recovery codes are shown exactly once, right after enrollment -- the
  // user must see and save them before this redirects to the dashboard, so
  // the auto-redirect is held off while they're on screen.
  useEffect(() => {
    if (status === 'authenticated' && !recoveryCodes && !suppressAutoRedirectRef.current) router.replace('/admin/dashboard');
  }, [status, router, recoveryCodes]);

  useEffect(() => {
    if (recoveryCodes) suppressAutoRedirectRef.current = false;
  }, [recoveryCodes]);

  if (status === 'loading' || (status === 'authenticated' && !recoveryCodes && !suppressAutoRedirectRef.current)) return null;

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await login(email, password);
      if (result.mfaRequired) {
        setMfaToken(result.mfaToken);
      } else if (result.mfaEnrollmentRequired) {
        setEnrollmentToken(result.enrollmentToken);
        const setup = await enrollMfaSetup(result.enrollmentToken);
        setEnrollment(setup);
      } else {
        router.replace('/admin/dashboard');
      }
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setPending(false);
    }
  };

  const handleMfa = async (e) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await verifyMfa(mfaToken, code);
      router.replace('/admin/dashboard');
    } catch (err) {
      setError(err.message || 'Invalid code.');
    } finally {
      setPending(false);
    }
  };

  const handleEnrollVerify = async (e) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    // Set synchronously, before the async call below -- a ref mutation
    // takes effect immediately, with no render/commit delay, so it is
    // already true by the time ANY resulting re-render happens, regardless
    // of whether `status` and `recoveryCodes` end up updating in the same
    // commit or not.
    suppressAutoRedirectRef.current = true;
    try {
      const result = await enrollMfaVerify(enrollmentToken, code);
      setRecoveryCodes(result.recoveryCodes);
    } catch (err) {
      suppressAutoRedirectRef.current = false;
      setError(err.message || 'Invalid code.');
    } finally {
      setPending(false);
    }
  };

  if (recoveryCodes) {
    return (
      <AuthLayout>
        <AuthHeading>Save your recovery codes</AuthHeading>
        <AuthDescription>
          Two-factor authentication is now enabled. Store these codes somewhere safe — each can be used once if you lose
          access to your authenticator app. They will not be shown again.
        </AuthDescription>
        <ul className="mb-6 grid grid-cols-2 gap-2 rounded-md border border-[var(--border-subtle)] bg-sky-mist/60 p-3.5 font-mono text-sm text-charcoal">
          {recoveryCodes.map((rc) => (
            <li key={rc}>{rc}</li>
          ))}
        </ul>
        <Button type="button" variant="solid" size="lg" className="w-full" onClick={() => router.replace('/admin/dashboard')}>
          I&apos;ve saved these — Continue
        </Button>
      </AuthLayout>
    );
  }

  if (enrollment) {
    return (
      <AuthLayout>
        <div className="mb-1.5 flex items-center gap-2">
          <ShieldCheckIcon className="text-vyoma-blue" />
          <h1 className="font-sans text-h2 font-bold text-vyoma-blue">Set up two-factor authentication</h1>
        </div>
        <AuthDescription>
          This account requires two-factor authentication. Add it to an authenticator app (Google Authenticator, Authy,
          1Password, etc.) using this key, then enter the 6-digit code it generates.
        </AuthDescription>
        <p className="mb-5 break-all rounded-md border border-[var(--border-subtle)] bg-sky-mist/60 p-3 font-mono text-sm text-charcoal">
          {enrollment.secret}
        </p>
        <form onSubmit={handleEnrollVerify} className="flex flex-col gap-4">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={AUTH_INPUT_CLASS}
            required
          />
          {error && <p className="font-sans text-sm text-red-600">{error}</p>}
          <Button type="submit" variant="solid" size="lg" className="w-full" disabled={pending}>
            {pending ? 'Verifying…' : 'Enable two-factor authentication'}
          </Button>
        </form>
      </AuthLayout>
    );
  }

  if (mfaToken) {
    return (
      <AuthLayout>
        <div className="mb-1.5 flex items-center gap-2">
          <ShieldCheckIcon className="text-vyoma-blue" />
          <h1 className="font-sans text-h2 font-bold text-vyoma-blue">Two-factor verification</h1>
        </div>
        <AuthDescription>Enter the 6-digit code from your authenticator app.</AuthDescription>
        <form onSubmit={handleMfa} className="flex flex-col gap-4">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={AUTH_INPUT_CLASS}
            required
          />
          {error && <p className="font-sans text-sm text-red-600">{error}</p>}
          <Button type="submit" variant="solid" size="lg" className="w-full" disabled={pending}>
            {pending ? 'Verifying…' : 'Verify'}
          </Button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthHeading>Admin sign in</AuthHeading>
      <AuthDescription>Sign in to manage Vyoma.org content and settings.</AuthDescription>
      <form onSubmit={handleLogin} className="flex flex-col gap-4">
        <EmailField
          autoComplete="username"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <PasswordInput
          autoComplete="current-password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={AUTH_INPUT_CLASS}
          required
        />
        {/* SEC-001: shown when a department session ended because department access is switched off. */}
        {sessionNotice && !error && (
          <p role="status" className="font-sans text-sm text-charcoal/80">
            {sessionNotice}
          </p>
        )}
        {error && <p className="font-sans text-sm text-red-600">{error}</p>}
        <Button type="submit" variant="solid" size="lg" className="w-full" disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in'}
        </Button>
        <Link href="/admin/forgot-password" className="text-center font-sans text-sm font-semibold text-vyoma-blue hover:text-vyoma-blue-deep">
          Forgot password?
        </Link>
      </form>
    </AuthLayout>
  );
}
