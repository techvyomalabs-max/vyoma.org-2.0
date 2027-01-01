'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { NAV, CONTACT_LINK } from '@/lib/navConfig';
import { useMobileNav } from '@/lib/useMobileNav';
import { useModal } from './ModalProvider';
import { isRouteActive, getActiveSubmenuHref } from './navActiveLogic.mjs';

const MOBILE_NAV_PANEL_ID = 'mobile-nav-panel';

// Grace period before a hovered dropdown closes after the pointer leaves it.
export const NAV_HOVER_CLOSE_DELAY_MS = 200;

function BlogIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
      <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2V5.5Z" />
    </svg>
  );
}

export function Header() {
  const pathname = usePathname();
  const { openDonate } = useModal();
  // Which desktop dropdown is open -- the single shared source of truth for
  // both click (the trigger button) and hover (onMouseEnter) in NavItem, so
  // only one dropdown can ever be open at a time, however it was opened.
  // Only one open at a time; reset on navigation so a stale open panel
  // doesn't persist across route changes (this layout isn't remounted by
  // App Router).
  const [openItem, setOpenItem] = useState(null);

  useEffect(() => {
    setOpenItem(null);
  }, [pathname]);

  // Hover intent for the desktop dropdowns (Bug 4): hovering an item opens
  // its dropdown; leaving both the item and its dropdown closes it after a
  // short grace period (so crossing the small gap between trigger and panel
  // never flickers); hovering any other item -- including plain links with
  // no dropdown -- switches or closes immediately. One shared timer, so only
  // one dropdown is ever open. Click, keyboard, Escape and outside-click
  // handling are unchanged.
  const hoverCloseTimer = useRef(null);
  const cancelHoverClose = () => {
    if (hoverCloseTimer.current) {
      clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  };
  const hoverOpen = (label) => {
    cancelHoverClose();
    setOpenItem(label);
  };
  const hoverLeave = () => {
    cancelHoverClose();
    hoverCloseTimer.current = setTimeout(() => {
      hoverCloseTimer.current = null;
      setOpenItem(null);
    }, NAV_HOVER_CLOSE_DELAY_MS);
  };
  const hoverPlainLink = () => {
    cancelHoverClose();
    setOpenItem(null);
  };
  useEffect(() => () => cancelHoverClose(), []);

  // Task 7K: the mobile nav panel's open/accordion state and its Escape-key,
  // scroll-lock, route-change, and focus-management behavior all live in
  // this shared, independently-tested hook (lib/useMobileNav.js) — kept
  // separate from the desktop hover/click dropdown state above so the two
  // interaction models (hover+click-toggle vs. tap-to-expand-accordion)
  // never interfere with each other, even though both read from the same
  // NAV data.
  const {
    mobileOpen,
    mobileOpenGroup,
    setMobileOpenGroup,
    mobileToggleRef,
    mobileCloseRef,
    mobilePanelRef,
    toggleMobileMenu,
    closeMobileMenu,
  } = useMobileNav(pathname);

  // Group-level ("is any page in this whole section active," used only to
  // bold a top-level label like "About") -- unchanged in meaning, now
  // segment-aware (navActiveLogic.mjs) so it can never be fooled by a bare
  // string-prefix collision between unrelated routes.
  const isActive = (href) => isRouteActive(pathname, href);
  // Submenu-level: given the hrefs actually rendered inside one dropdown,
  // picks the single most specific (longest) one that's active for the
  // current page -- see navActiveLogic.mjs's own header comment for why
  // this (not isActive() per link) is what fixes the duplicate-highlight
  // bug.
  const activeSubmenuHref = (candidates) => getActiveSubmenuHref(pathname, candidates);

  // QA Bug 6: desktop dropdown overlap/close handling. A single shared
  // `openItem` (above) is already the one source of truth for which
  // dropdown is open -- this effect adds the two close conditions that
  // were previously missing entirely for the desktop dropdown (confirmed
  // by investigation: no outside-click/Escape handling existed here
  // before, only useMobileNav.js's own, unrelated handling for the mobile
  // panel). `mousedown` (not `click`) is used for the outside-click
  // check, the conventional choice for this pattern -- it only ever acts
  // when the target is outside the whole desktop nav row (`navRowRef`),
  // so it never races with an in-row click's own onClick (which handles
  // toggling/closing that specific item itself, via normal event bubbling
  // up through React's delegated handlers before this listener runs).
  // Scoped to `if (!openItem) return` exactly like useMobileNav.js's own
  // Escape effect, so no listener is ever attached while nothing is open,
  // and it only ever touches `openItem` -- never `mobileOpen` or
  // SearchBox's own state -- so it cannot interfere with the mobile menu
  // or search input.
  const navRowRef = useRef(null);

  useEffect(() => {
    if (!openItem) return undefined;

    function handleOutsideClick(e) {
      if (!navRowRef.current?.contains(e.target)) {
        setOpenItem(null);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') setOpenItem(null);
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openItem]);

  return (
    <header className="sticky top-0 z-40">
      <div className="hidden border-b border-white/15 bg-gradient-to-r from-vyoma-blue-darker/95 via-vyoma-blue-darker/88 to-vyoma-blue-deep/92 text-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_2px_rgba(0,18,52,0.18)] backdrop-blur-md backdrop-saturate-150 lg:block">
        <div className="mx-auto flex h-9 w-full max-w-[1240px] items-center justify-between whitespace-nowrap px-4 font-sans text-xs sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="font-semibold tracking-[0.01em] text-white">
              Vyoma Linguistic Labs Foundation
            </span>
            <span aria-hidden="true" className="h-3 w-px bg-white/20" />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-mini font-medium tracking-wide text-sky-mist shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-sky-accent" />
              <span>80G &amp; FCRA Registered Non-Profit</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href="/blog"
              prefetch={false}
              aria-current={isActive('/blog') ? 'page' : undefined}
              className={`group inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-accent ${
                isActive('/blog')
                  ? 'border-sky-accent bg-vyoma-blue text-white shadow-sm'
                  : 'border-sky-accent/40 bg-white/12 text-white hover:border-sky-accent hover:bg-white/20'
              }`}
            >
              <BlogIcon className="h-3.5 w-3.5 shrink-0 text-amber-gold transition-transform duration-[var(--duration-fast)] group-hover:scale-110" />
              <span>Blog</span>
            </Link>
            <span aria-hidden="true" className="h-3 w-px bg-white/20" />
            <Link
              href="/credibility/annual-reports"
              prefetch={false}
              aria-current={isActive('/credibility/annual-reports') ? 'page' : undefined}
              className={`rounded-md px-2 py-0.5 transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-accent ${
                isActive('/credibility/annual-reports')
                  ? 'bg-white/15 font-semibold text-white'
                  : 'font-medium text-white/85 hover:bg-white/12 hover:text-white'
              }`}
            >
              Annual Reports
            </Link>
            <span aria-hidden="true" className="h-3 w-px bg-white/20" />
            <a
              href="https://www.sanskritfromhome.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium text-white/85 transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-white/12 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-accent"
            >
              <span>Sanskrit From Home</span>
              <span
                aria-hidden="true"
                className="text-mini text-sky-accent/90 transition-transform duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
              >
                ↗
              </span>
            </a>
          </div>
        </div>
      </div>

      <nav className="border-b border-[var(--border-subtle)] bg-white">
        <div className="mx-auto flex h-[74px] w-full max-w-[1240px] items-center justify-between gap-2 px-3 sm:px-4 xl:px-8">
          <Link
            href="/"
            prefetch={false}
            className="relative z-10 shrink-0 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
          >
            <Image src="/images/Vyoma_logo.png" alt="Vyoma" width={1552} height={754} priority className="relative -left-1 h-12 w-auto xl:-left-6 xl:h-16" />
          </Link>

          <div ref={navRowRef} className="hidden shrink-0 xl:flex items-center gap-2 lg:gap-3 xl:gap-5">
            {NAV.map((item) => (
              <NavItem
                key={item.label}
                item={item}
                isActive={isActive}
                activeSubmenuHref={activeSubmenuHref}
                openItem={openItem}
                setOpenItem={setOpenItem}
                onHoverOpen={hoverOpen}
                onHoverLeave={hoverLeave}
                onHoverPlainLink={hoverPlainLink}
              />
            ))}
            <NavLink href={CONTACT_LINK.href} active={isActive(CONTACT_LINK.href)} onMouseEnter={hoverPlainLink}>
              {CONTACT_LINK.label}
            </NavLink>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden shrink-0 md:flex items-center gap-3 border-l border-[var(--border-subtle)] pl-2.5">
              <SearchBox tone="light" />
              <button
                type="button"
                onClick={openDonate}
                className="inline-flex shrink-0 items-center justify-center whitespace-nowrap cursor-pointer rounded-full border border-donation-ink/20 bg-donation-gold px-3.5 py-2 font-sans text-sm font-bold text-donation-ink shadow-[0_1px_2px_rgba(23,43,64,0.22)] xl:px-5
                  transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)]
                  hover:-translate-y-0.5 hover:border-donation-ink/20 hover:bg-donation-gold-hover hover:shadow-[0_2px_4px_rgba(23,43,64,0.24)]
                  active:translate-y-0
                  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
              >
                Donate
              </button>
            </div>
            <button
              ref={mobileToggleRef}
              type="button"
              onClick={toggleMobileMenu}
              aria-expanded={mobileOpen}
              aria-controls={MOBILE_NAV_PANEL_ID}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="flex items-center justify-center rounded-lg p-2 text-vyoma-blue-deep hover:bg-sky-mist xl:hidden"
            >
              {mobileOpen ? <CloseIcon className="h-6 w-6" /> : <MenuIcon className="h-6 w-6" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <MobileNavPanel
            panelId={MOBILE_NAV_PANEL_ID}
            isActive={isActive}
            activeSubmenuHref={activeSubmenuHref}
            openGroup={mobileOpenGroup}
            setOpenGroup={setMobileOpenGroup}
            onNavigate={closeMobileMenu}
            onClose={closeMobileMenu}
            closeButtonRef={mobileCloseRef}
            panelRef={mobilePanelRef}
            openDonate={openDonate}
          />
        )}
      </nav>
    </header>
  );
}

// Task 7K: full-screen mobile/tablet navigation panel — reuses the exact
// same NAV/CONTACT_LINK data from lib/navConfig.js the desktop nav above
// already uses (no second navigation data source), rendered as a
// tap-to-expand accordion instead of desktop's hover+click dropdown, since
// hover has no equivalent on touch. Only ever mounted while `mobileOpen` is
// true (see the conditional render above) — Escape handling, the Tab/
// Shift+Tab focus trap (Task 7K.1), the background-scroll lock, and initial
// focus are all managed by useMobileNav.js via `panelRef`, so this component
// only needs to attach that ref to its own root and call `onClose`/
// `onNavigate` at the right moments.
function MobileNavPanel({ panelId, isActive, activeSubmenuHref, openGroup, setOpenGroup, onNavigate, onClose, closeButtonRef, panelRef, openDonate }) {
  return (
    <div ref={panelRef} id={panelId} role="dialog" aria-modal="true" aria-label="Site navigation" className="fixed inset-0 z-40 xl:hidden">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div className="absolute inset-x-0 top-0 max-h-screen overflow-y-auto overscroll-contain bg-gradient-to-b from-vyoma-blue-darker to-vyoma-blue-deep px-6 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 shadow-hover scroll-pb-[calc(6rem+env(safe-area-inset-bottom))] supports-[height:100dvh]:max-h-dvh md:scroll-pb-0 md:pb-8">
        <div className="mb-4 flex items-center justify-between">
          <Link href="/" onClick={onNavigate}>
            <Image src="/images/logo-white.png" alt="Vyoma" width={208} height={101} className="h-[64px] w-auto" />
          </Link>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex items-center justify-center rounded-md p-2.5 text-white hover:bg-white/10"
          >
            <CloseIcon className="h-6 w-6" />
          </button>
        </div>

        <ul className="flex flex-col gap-1">
          {NAV.map((item) => (
            <MobileNavItem
              key={item.label}
              item={item}
              isActive={isActive}
              activeSubmenuHref={activeSubmenuHref}
              openGroup={openGroup}
              setOpenGroup={setOpenGroup}
              onNavigate={onNavigate}
            />
          ))}
          <li className="mt-1">
            <Link
              href="/blog"
              onClick={onNavigate}
              prefetch={false}
              aria-current={isActive('/blog') ? 'page' : undefined}
              className={`flex items-center gap-2 rounded-md px-3 py-3 font-sans text-[17px] transition-colors duration-[var(--duration-fast)] hover:bg-white/10 ${
                isActive('/blog') ? 'font-bold text-white' : 'font-normal text-white/90'
              }`}
            >
              <BlogIcon className="h-4 w-4 shrink-0 text-amber-gold" />
              <span>Blog</span>
              <span className="inline-flex items-center rounded-full bg-amber-gold/20 px-2 py-0.5 text-mini font-bold uppercase tracking-wider text-amber-gold">
                Featured
              </span>
            </Link>
          </li>
          <li>
            <Link
              href="/credibility/annual-reports"
              onClick={onNavigate}
              prefetch={false}
              aria-current={isActive('/credibility/annual-reports') ? 'page' : undefined}
              className={`block rounded-md px-3 py-3 font-sans text-[17px] transition-colors duration-[var(--duration-fast)] hover:bg-white/10 ${
                isActive('/credibility/annual-reports') ? 'font-bold text-white' : 'font-normal text-white/90'
              }`}
            >
              Annual Reports
            </Link>
          </li>
          <li className="mt-2 border-t border-white/20 pt-2">
            <Link
              href={CONTACT_LINK.href}
              onClick={onNavigate}
              prefetch={false}
              className={`block rounded-md px-3 py-3 font-sans text-[17px] transition-colors duration-[var(--duration-fast)] hover:bg-white/10 ${
                isActive(CONTACT_LINK.href) ? 'font-bold text-white' : 'font-normal text-white/90'
              }`}
            >
              {CONTACT_LINK.label}
            </Link>
          </li>
          <li className="mt-2">
            <button
              type="button"
              onClick={() => {
                onNavigate();
                openDonate();
              }}
              className="inline-flex w-full items-center justify-center rounded-full border border-donation-ink/20 bg-donation-gold px-5 py-3 text-center font-sans text-base font-bold text-donation-ink shadow-[0_1px_2px_rgba(23,43,64,0.22)] transition-all duration-[var(--duration-fast)] ease-[var(--ease-standard)] active:bg-donation-gold-hover active:border-donation-gold-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue"
            >
              Donate
            </button>
          </li>
        </ul>

        <div className="mt-6">
          <SearchBox tone="dark" onNavigate={onNavigate} />
        </div>
      </div>
    </div>
  );
}

function MobileNavItem({ item, isActive, activeSubmenuHref, openGroup, setOpenGroup, onNavigate }) {
  const active = isActive(item.href) || item.children?.some((c) => isActive(c.href));
  const ownedByOtherGroup =
    !item.children?.some((c) => isActive(c.href)) &&
    NAV.some((other) => other.label !== item.label && other.children?.some((c) => isActive(c.href)));
  const suppressedByUtilityLink =
    (item.href === '/media' && isActive('/blog')) ||
    (item.href === '/credibility' && isActive('/credibility/annual-reports'));
  const effectiveActive = active && !ownedByOtherGroup && !suppressedByUtilityLink;
  const hasChildren = !!item.children;
  const isOpen = hasChildren && openGroup === item.label;
  const panelId = `mobile-subnav-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  // Mobile never renders a separate "Overview" link (unlike desktop's
  // NavItem below) -- its rendered candidates are exactly item.children's
  // own hrefs. Our Work's "Seven Schools" child (href === item.href) is the
  // one case this still matters for on mobile; see navActiveLogic.mjs.
  const activeChildHref = hasChildren ? activeSubmenuHref(item.children.map((c) => c.href)) : null;

  return (
    <li>
      <div className="flex items-center justify-between">
        <Link
          href={item.href}
          onClick={onNavigate}
          prefetch={false}
          className={`block flex-1 rounded-md px-3 py-3 font-sans text-[17px] transition-colors duration-[var(--duration-fast)] hover:bg-white/10 ${
            effectiveActive ? 'font-bold text-white' : 'font-normal text-white/90'
          }`}
        >
          {item.label}
        </Link>
        {hasChildren && (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={panelId}
            aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${item.label} submenu`}
            onClick={() => setOpenGroup(isOpen ? null : item.label)}
            className="flex items-center justify-center rounded-md p-3 text-white/85 transition-colors duration-[var(--duration-fast)] hover:bg-white/10 hover:text-white"
          >
            <ChevronIcon className={`h-4 w-4 transition-transform duration-[var(--duration-fast)] ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {hasChildren && isOpen && (
        <ul id={panelId} className="ml-3 flex flex-col gap-0.5 border-l border-white/20 pl-3">
          {item.children.map((c) => (
            <li key={c.href}>
              <Link
                href={c.href}
                onClick={onNavigate}
                prefetch={false}
                className={`block rounded-md px-3 py-2.5 font-sans text-base transition-colors duration-[var(--duration-fast)] hover:bg-white/10 ${
                  activeChildHref === c.href ? 'font-bold text-white' : 'font-normal text-white/70'
                }`}
              >
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function MenuIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon(props) {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// QA Bug 6: desktop dropdown usability/overlap fix.
//
// Items without children are completely unchanged -- a plain NavLink.
//
// For items with children, text and arrow are now one single, accessible
// <button> (never two separate controls, and never a nested button) that
// toggles the shared `openItem` state -- clicking it, pressing Enter/Space
// while focused on it, or clicking it again while open all behave exactly
// the same way text and arrow clicks always did for the arrow alone.
// Hovering the whole trigger+panel area (`onMouseEnter` on this component's
// own wrapper) sets the SAME shared `openItem` to this item -- since it's
// a single shared value, opening any one item via hover or click always
// implicitly closes whichever other item was open, by construction, with
// no independent per-item CSS `group-hover` state left to ever disagree
// with it (removed entirely -- visibility is driven only by `isOpen` now).
//
// Bug 4: leaving the trigger+panel area now closes the dropdown after a
// short shared grace period (see hoverLeave in Header), and hovering any
// other item -- with or without a dropdown -- switches/closes immediately.
function NavItem({ item, isActive, activeSubmenuHref, openItem, setOpenItem, onHoverOpen, onHoverLeave, onHoverPlainLink }) {
  const active = isActive(item.href) || item.children?.some((c) => isActive(c.href));
  const ownedByOtherGroup =
    !item.children?.some((c) => isActive(c.href)) &&
    NAV.some((other) => other.label !== item.label && other.children?.some((c) => isActive(c.href)));
  const suppressedByUtilityLink =
    (item.href === '/media' && isActive('/blog')) ||
    (item.href === '/credibility' && isActive('/credibility/annual-reports'));
  const effectiveActive = active && !ownedByOtherGroup && !suppressedByUtilityLink;
  const hasChildren = !!item.children;

  if (!hasChildren) {
    return (
      <NavLink href={item.href} active={active} onMouseEnter={onHoverPlainLink}>
        {item.label}
      </NavLink>
    );
  }

  const isOpen = openItem === item.label;
  const dropdownId = `nav-dropdown-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  // Parent-page preservation: only "Our Work" already has its own href
  // among its children (Seven Schools -> /our-work) -- confirmed by
  // reading lib/navConfig.js, not assumed. Every other dropdown parent's
  // own page would otherwise become unreachable once its label stops
  // navigating directly, so an extra "<Label> Overview" entry is added
  // for exactly those, reusing the parent's own already-defined href --
  // never an invented route, and never added where it would duplicate an
  // existing equivalent destination.
  const parentAlreadyLinked = item.children.some((c) => c.href === item.href);
  // The actual set of hrefs this dropdown renders: the synthetic Overview
  // link (only when the parent isn't already one of the real children), plus
  // every real child -- the exact candidate list navActiveLogic.mjs's
  // getActiveSubmenuHref() needs to pick the single most specific match
  // from, instead of each link independently re-checking isActive() (the
  // root cause of the duplicate-highlight bug: the Overview/parent href is
  // always a path-prefix of every sibling child route).
  const submenuCandidates = [...(parentAlreadyLinked ? [] : [item.href]), ...item.children.map((c) => c.href)];
  const activeHref = activeSubmenuHref(submenuCandidates);

  return (
    <div className="relative" onMouseEnter={() => onHoverOpen(item.label)} onMouseLeave={onHoverLeave}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={dropdownId}
        onClick={() => setOpenItem(isOpen ? null : item.label)}
        className={`inline-flex shrink-0 whitespace-nowrap cursor-pointer items-center gap-0.5 border-b-2 bg-transparent px-0.5 py-1.5 font-sans text-nav xl:px-1 transition-colors duration-[var(--duration-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
          effectiveActive || isOpen
            ? 'border-vyoma-blue font-semibold text-vyoma-blue-deep'
            : 'border-transparent font-medium text-charcoal hover:border-vyoma-blue/30 hover:text-vyoma-blue-deep'
        }`}
      >
        <span>{item.label}</span>
        <ChevronIcon
          aria-hidden="true"
          className={`h-3.5 w-3.5 transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none ${
            isOpen ? 'rotate-180 text-vyoma-blue' : 'text-charcoal/55'
          }`}
        />
      </button>
      {/* NAV-01: originally no height cap at all, then capped at max-h-[70vh]
          (viewport-relative, so the exact number of visible rows varied by
          screen height). Operator follow-up: cap it to exactly 6 complete
          rows, computed from this component's own real, unchanged row
          markup -- not an arbitrary guess. Each row
          (`px-4.5 py-2.5 font-sans text-base`, no gap/margin between rows)
          is py-2.5 (10px top + 10px bottom = 20px) plus text-base's
          unoverridden Tailwind line-height (1.5rem = 24px) = 44px. The
          panel's own outer py-2 (8px top + 8px bottom = 16px) is inside
          this same max-height box (Tailwind's global border-box
          preflight), so 6 full rows + that padding = 6*44 + 16 = 280px.
          Applied uniformly to every dropdown using this one shared
          component: a short dropdown's real content never reaches 280px,
          so max-h-[280px] is simply never triggered there -- it keeps its
          natural height with no scrollbar, exactly as Media's own 10 rows
          (1 Overview + 9 children) now show only the first 6, with the
          rest reachable via the same overflow-y-auto scrolling (mouse
          wheel, drag, touch, and keyboard, since this is the browser's own
          native scroll on a focusable-children list, not a custom
          scroll implementation). Scrolling inside it never triggers the
          existing outside-click-close handler above, since this whole
          panel sits inside the same desktop nav row that handler already
          scopes its "outside" check to -- unchanged. */}
      <div
        id={dropdownId}
        className={
          isOpen
            ? 'dropdown-scroll absolute left-0 top-[calc(100%+10px)] z-30 max-h-[min(460px,72vh)] min-w-[236px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-white/95 py-2 shadow-hover ring-1 ring-vyoma-blue/5 backdrop-blur-md transition-all duration-[var(--duration-fast)]'
            : 'dropdown-scroll invisible pointer-events-none absolute left-0 top-[calc(100%+10px)] z-30 max-h-[min(460px,72vh)] min-w-[236px] translate-y-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-white/95 py-2 opacity-0 shadow-hover ring-1 ring-vyoma-blue/5 backdrop-blur-md transition-all duration-[var(--duration-fast)]'
        }
      >
        {!parentAlreadyLinked && (
          <Link
            href={item.href}
            prefetch={false}
            onClick={() => setOpenItem(null)}
            className={`mb-1 flex items-center justify-between gap-3 whitespace-nowrap border-b border-[var(--border-subtle)] border-l-[3px] px-4 py-2 font-sans text-nav leading-6 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-dropdown-hover hover:text-dropdown-hover-text hover:border-l-vyoma-blue focus-visible:bg-dropdown-hover focus-visible:text-dropdown-hover-text focus-visible:border-l-vyoma-blue hover:[&>span:last-child]:translate-x-0.5 hover:[&>span:last-child]:opacity-100 focus-visible:[&>span:last-child]:opacity-100 ${
              activeHref === item.href
                ? 'border-l-vyoma-blue bg-sky-tint/70 font-bold text-vyoma-blue'
                : 'border-l-transparent font-semibold text-vyoma-blue'
            }`}
          >
            <span>{item.label} Overview</span>
            <span
              aria-hidden="true"
              className="text-xs text-vyoma-blue/60 opacity-0 transition-all duration-[var(--duration-fast)]"
            >
              →
            </span>
          </Link>
        )}
        {item.children.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            prefetch={false}
            onClick={() => setOpenItem(null)}
            className={`flex items-center justify-between gap-3 whitespace-nowrap border-l-[3px] px-4 py-2 font-sans text-nav leading-6 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-dropdown-hover hover:text-dropdown-hover-text hover:border-l-vyoma-blue focus-visible:bg-dropdown-hover focus-visible:text-dropdown-hover-text focus-visible:border-l-vyoma-blue hover:[&>span:last-child]:translate-x-0.5 hover:[&>span:last-child]:opacity-100 focus-visible:[&>span:last-child]:opacity-100 ${
              activeHref === c.href
                ? 'border-l-vyoma-blue bg-sky-tint/70 font-bold text-vyoma-blue'
                : 'border-l-transparent font-medium text-vyoma-blue-deep/90'
            }`}
          >
            <span>{c.label}</span>
            <span
              aria-hidden="true"
              className="text-xs text-vyoma-blue/60 opacity-0 transition-all duration-[var(--duration-fast)]"
            >
              →
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function NavLink({ href, active, children, onMouseEnter }) {
  return (
    <Link
      href={href}
      prefetch={false}
      onMouseEnter={onMouseEnter}
      aria-current={active ? 'page' : undefined}
      className={`shrink-0 whitespace-nowrap border-b-2 px-0.5 py-1.5 font-sans text-nav xl:px-1 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
        active
          ? 'border-vyoma-blue font-semibold text-vyoma-blue-deep'
          : 'border-transparent font-medium text-charcoal hover:border-vyoma-blue/30 hover:text-vyoma-blue-deep'
      }`}
    >
      {children}
    </Link>
  );
}

// QA Bug 5, Stage 5: wires this previously-inert toggle up to the real
// /search?q=<query> results page (Stage 4) -- Enter and clicking the icon
// while already open (with a non-empty keyword) both submit the same way,
// via one shared submit() function, so desktop and mobile (both of which
// render this exact function, never a second copy) behave identically
// with no duplicated logic.
// `onNavigate` is optional -- the desktop call site passes none (there is
// no menu to close there), so it only ever does anything at the mobile
// call site inside MobileNavPanel, which already has `closeMobileMenu`
// available as its own `onNavigate` prop. Mirrors the exact pattern every
// other interactive element inside MobileNavPanel already uses (every
// link, the Donate button) to close the menu explicitly and synchronously
// on its own action, rather than relying solely on useMobileNav.js's
// indirect, pathname-change-triggered close effect.
const QUICK_SEARCH_GUIDE = ['Donate', '80G & FCRA', 'Annual Reports', 'Leadership', 'Volunteer', 'FAQ'];

function SearchBox({ onNavigate, tone = 'light' } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [suggest, setSuggest] = useState(null);
  const [loadingSuggest, setLoadingSuggest] = useState(false);
  const lastSubmitRef = useRef({ value: '', time: 0 });
  const containerRef = useRef(null);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const now = Date.now();
    const last = lastSubmitRef.current;
    if (trimmed === last.value && now - last.time < 1000) return;
    lastSubmitRef.current = { value: trimmed, time: now };
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    setValue('');
    setOpen(false);
    onNavigate?.();
  };

  useEffect(() => {
    if (!open) return undefined;
    const trimmed = value.trim();
    if (!trimmed) {
      setSuggest({ results: [], suggestions: QUICK_SEARCH_GUIDE, correctedFrom: null, correctedTo: null });
      setLoadingSuggest(false);
      return undefined;
    }

    const controller = new AbortController();
    setLoadingSuggest(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search-suggest?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted) {
          setSuggest({ ...data, forQuery: trimmed });
        }
      } catch {
        // Ignore aborts or transient errors; Enter still goes to /search
      } finally {
        if (!controller.signal.aborted) setLoadingSuggest(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, value]);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(e) {
      if (!containerRef.current?.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [open]);

  const isDark = tone === 'dark';
  const trimmed = value.trim();
  // Only use suggestions fetched for the keyword currently typed -- a payload
  // from an earlier keyword must never drive the results list, the typo
  // notice or the "View all results" target while the new one is loading.
  const activeSuggest = !trimmed || suggest?.forQuery === trimmed ? suggest : null;
  const hasResults = (activeSuggest?.results?.length || 0) > 0;
  const quickChips = activeSuggest?.suggestions?.length ? activeSuggest.suggestions : QUICK_SEARCH_GUIDE;

  const navigateDirect = (href) => {
    setValue('');
    setOpen(false);
    onNavigate?.();
    router.push(href);
  };

  const runSuggestedQuery = (qStr) => {
    setValue('');
    setOpen(false);
    onNavigate?.();
    router.push(`/search?q=${encodeURIComponent(qStr)}`);
  };

  return (
    <div
      ref={containerRef}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
      className={isDark ? 'relative w-full' : 'relative flex items-center'}
    >
      <button
        type="button"
        onMouseDown={(e) => {
          if (open && !value) e.preventDefault();
        }}
        onClick={() => {
          if (open && value.trim()) submit();
          else setOpen((o) => !o);
        }}
        aria-label="Search"
        aria-expanded={open}
        className={
          isDark
            ? 'flex cursor-pointer items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 font-sans text-sm font-medium text-white transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-white/15 hover:text-sky-mist focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
            : `flex shrink-0 cursor-pointer items-center rounded-full p-2 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vyoma-blue ${
                open ? 'bg-sky-mist text-vyoma-blue' : 'text-vyoma-blue-deep hover:bg-sky-mist hover:text-vyoma-blue'
              }`
        }
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        {isDark && <span>Search Vyoma…</span>}
      </button>

      {open && (
        <div
          onMouseDown={(e) => {
            if (e.target.tagName !== 'INPUT') e.preventDefault();
          }}
          className={
            isDark
              ? 'mt-2 w-full rounded-xl border border-white/25 bg-white/95 p-3 shadow-hover ring-1 ring-vyoma-blue/10 backdrop-blur-md'
              : 'absolute right-0 top-[calc(100%+10px)] z-50 w-[340px] rounded-xl border border-[var(--border-subtle)] bg-white/95 p-3 shadow-hover ring-1 ring-vyoma-blue/10 backdrop-blur-md sm:w-[410px]'
          }
        >
          <div className="relative mb-2.5 flex items-center">
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="pointer-events-none absolute left-3 text-vyoma-blue/70"
            >
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
              }}
              onBlur={() => !value && setOpen(false)}
              aria-label="Search the site"
              placeholder="Ask or search anything…"
              className="w-full rounded-lg border border-vyoma-blue/25 bg-sky-tint py-2 pl-9 pr-14 font-sans text-sm text-charcoal outline-none placeholder:text-charcoal/60 transition-colors duration-[var(--duration-fast)] focus:border-vyoma-blue focus:bg-white focus:ring-2 focus:ring-vyoma-blue/15"
            />
            {value && (
              <div className="absolute right-1.5 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setValue('')}
                  aria-label="Clear search"
                  className="rounded-full p-1 text-xs text-charcoal/55 hover:bg-sky-mist hover:text-charcoal"
                >
                  ✕
                </button>
                <button
                  type="button"
                  onClick={submit}
                  aria-label="Submit search"
                  className="rounded-md bg-vyoma-blue px-2 py-0.5 font-sans text-xs font-semibold text-white hover:bg-vyoma-blue-deep"
                >
                  Go
                </button>
              </div>
            )}
          </div>

          <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-vyoma-blue" />
              <span>Smart Site Search</span>
            </span>
            {loadingSuggest && <span className="font-sans text-mini text-charcoal/55">Searching…</span>}
          </div>

          {activeSuggest?.correctedFrom && activeSuggest?.correctedTo && (
            <div className="mb-2.5 rounded-lg border border-vyoma-blue/20 bg-sky-tint px-2.5 py-1.5 font-sans text-xs text-vyoma-blue-deep">
              Auto-fixed typo: showing matches for{' '}
              <strong className="font-semibold">&ldquo;{activeSuggest.correctedTo}&rdquo;</strong>
            </div>
          )}

          {!trimmed && (
            <div>
              <div className="mb-2 font-sans text-xs text-charcoal/70">
                Type any topic, question, or page — typos are fixed automatically.
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => runSuggestedQuery(chip)}
                    className="cursor-pointer rounded-full border border-vyoma-blue/15 bg-sky-tint px-2.5 py-1 font-sans text-xs font-medium text-vyoma-blue-deep transition-colors hover:border-vyoma-blue/40 hover:bg-sky-mist"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {trimmed && hasResults && (
            <div>
              <ul className="flex max-h-[260px] flex-col gap-1 overflow-y-auto">
                {activeSuggest.results.map((r) => (
                  <li key={r.href}>
                    <button
                      type="button"
                      onClick={() => navigateDirect(r.href)}
                      className="flex w-full cursor-pointer flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-dropdown-hover"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-sm font-semibold text-vyoma-blue-deep">{r.title}</span>
                        <span className="shrink-0 font-sans text-mini text-charcoal/45">{r.href}</span>
                      </div>
                      {r.text && <span className="mt-0.5 line-clamp-1 font-sans text-xs text-charcoal/70">{r.text}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => runSuggestedQuery(activeSuggest?.correctedTo || trimmed)}
                className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-vyoma-blue/20 bg-sky-tint px-3 py-1.5 font-sans text-xs font-semibold text-vyoma-blue hover:bg-sky-mist"
              >
                <span>
                  View all {activeSuggest?.total || ''} results for &ldquo;{activeSuggest?.correctedTo || trimmed}&rdquo;
                </span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          )}

          {trimmed && !loadingSuggest && !hasResults && (
            <div>
              <p className="mb-2 font-sans text-xs text-charcoal/75">
                No exact match for &ldquo;{trimmed}&rdquo;. Try one of these guides:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => runSuggestedQuery(chip)}
                    className="cursor-pointer rounded-full border border-vyoma-blue/15 bg-sky-tint px-2.5 py-1 font-sans text-xs font-medium text-vyoma-blue-deep transition-colors hover:border-vyoma-blue/40 hover:bg-sky-mist"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
