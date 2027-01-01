'use client';

import { useState } from 'react';
import { SmartImage } from '@/components/common/SmartImage';
import { ZoomableImageModal } from '@/components/common/ZoomableImageModal';
import { VOLUNTEER_TEXT_DEFAULTS } from '@/lib/joinUsPageText.mjs';

const STORIES_PAGE_SIZE = 3;
const VOLUNTEERS_PAGE_SIZE = 8;

export function formatVolunteerName(rawName) {
  if (typeof rawName !== 'string') return '';
  return rawName
    .replace(/\.-+/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortStreamLabel(groupTitle) {
  if (typeof groupTitle !== 'string') return '';
  return groupTitle.replace(/^Our\s+/i, '').trim();
}

export function sliceVisibleGroups(groups, limit) {
  let remaining = Math.max(0, limit);
  const sliced = [];
  for (const group of groups) {
    if (remaining <= 0) break;
    const take = group.members.slice(0, remaining);
    if (take.length > 0) {
      sliced.push({ ...group, members: take, totalInGroup: group.members.length });
      remaining -= take.length;
    }
  }
  return sliced;
}

// `text`: the resolved VOLUNTEER_TEXT (headings are CMS-managed; empty hides).

export function VolunteerPhotoShowcase({ stories = [], directory = [], text = VOLUNTEER_TEXT_DEFAULTS }) {
  const [activeGroup, setActiveGroup] = useState('All');
  const [storiesLimit, setStoriesLimit] = useState(STORIES_PAGE_SIZE);
  const [membersLimit, setMembersLimit] = useState(VOLUNTEERS_PAGE_SIZE);
  const [storyZoom, setStoryZoom] = useState(null);
  const [memberZoom, setMemberZoom] = useState(null);

  const visibleStories = stories.filter((s) => s?.active !== false && s?.image?.url);
  const shownStories = visibleStories.slice(0, storiesLimit);
  const remainingStories = Math.max(0, visibleStories.length - shownStories.length);

  const visibleGroups = directory
    .filter((g) => g?.active !== false && Array.isArray(g.members) && g.members.some((m) => m?.active !== false && m?.image?.url))
    .map((g) => ({
      ...g,
      members: g.members.filter((m) => m?.active !== false && m?.image?.url),
    }));

  const filteredGroups =
    activeGroup === 'All' ? visibleGroups : visibleGroups.filter((g) => g.title === activeGroup);

  const totalMembersCount = visibleGroups.reduce((sum, g) => sum + g.members.length, 0);
  const filteredTotalCount = filteredGroups.reduce((sum, g) => sum + g.members.length, 0);
  const shownGroups = sliceVisibleGroups(filteredGroups, membersLimit);
  const shownMembersCount = shownGroups.reduce((sum, g) => sum + g.members.length, 0);
  const remainingMembers = Math.max(0, filteredTotalCount - shownMembersCount);

  const storyModalImages = visibleStories.map((s, idx) => ({
    url: s.image.url,
    caption: s.title || `Volunteer Transformation Story ${idx + 1}`,
    subtitle: text.reflectionsHeading,
  }));

  const allFilteredMembers = filteredGroups.flatMap((g) =>
    g.members.map((m) => ({
      url: m.image.url,
      caption: formatVolunteerName(m.name),
      subtitle: g.title,
    }))
  );

  const handleGroupChange = (tab) => {
    setActiveGroup(tab);
    setMembersLimit(VOLUNTEERS_PAGE_SIZE);
  };

  return (
    <>
      {visibleStories.length > 0 && (
        <section id="volunteer-stories" className="bg-white px-4 py-10 sm:px-8 sm:py-12">
          <div className="mx-auto max-w-[1100px]">
            {text.reflectionsEyebrow && (
              <div className="mb-2 flex justify-center">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-sky-tint px-3 py-0.5 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-gold" />
                  <span>{text.reflectionsEyebrow}</span>
                </span>
              </div>
            )}
            {text.reflectionsHeading && (
              <h2 className="mb-2 text-center font-sans text-h2 font-bold text-vyoma-blue">
                {text.reflectionsHeading}
              </h2>
            )}
            {text.reflectionsSubtitle ? (
              <p className="mx-auto mb-7 max-w-[600px] text-center font-sans text-sm text-charcoal/75">
                {text.reflectionsSubtitle}
              </p>
            ) : (
              (text.reflectionsEyebrow || text.reflectionsHeading) && <div aria-hidden="true" className="mb-5" />
            )}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {shownStories.map((s, idx) => (
                <button
                  key={`${s.image.url}-${idx}`}
                  type="button"
                  onClick={() => setStoryZoom(idx)}
                  className="group cursor-pointer overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white text-left shadow-[0_6px_22px_-8px_rgba(15,47,87,0.14)] transition-all duration-300 hover:-translate-y-1 hover:border-vyoma-blue/35 hover:shadow-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue"
                >
                  <div
                    aria-hidden="true"
                    className="h-1 w-full bg-gradient-to-r from-vyoma-blue via-teal to-amber-gold opacity-80 transition-opacity group-hover:opacity-100"
                  />
                  <div className="aspect-[16/10] w-full overflow-hidden bg-white p-2">
                    <div className="h-full w-full overflow-hidden rounded-xl bg-white transition-transform duration-300 group-hover:scale-[1.02]">
                      <SmartImage
                        src={s.image.url}
                        alt={s.title || `Volunteer transformation story ${idx + 1}`}
                        fit="flat"
                        backdropColor="#FFFFFF"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-vyoma-blue/10 bg-gradient-to-r from-sky-tint/50 to-sky-mist/40 px-4 py-2.5">
                    <span className="font-sans text-xs font-semibold text-vyoma-blue-deep">
                      {s.title || `Reflection ${idx + 1}`}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 font-sans text-mini font-semibold text-teal shadow-2xs ring-1 ring-vyoma-blue/10 group-hover:bg-vyoma-blue group-hover:!text-white">
                      Read story ↗
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {visibleStories.length > STORIES_PAGE_SIZE && (
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {remainingStories > 0 && (
                  <button
                    type="button"
                    onClick={() => setStoriesLimit((n) => n + STORIES_PAGE_SIZE)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-vyoma-blue bg-white px-5 py-2 font-sans text-xs font-bold text-vyoma-blue shadow-xs transition-all hover:bg-vyoma-blue hover:!text-white"
                  >
                    <span>Load more stories</span>
                    <span className="rounded-full bg-sky-tint px-2 py-0.5 text-mini font-bold text-teal">
                      +{Math.min(STORIES_PAGE_SIZE, remainingStories)} ({remainingStories} left)
                    </span>
                  </button>
                )}
                {storiesLimit > STORIES_PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() => setStoriesLimit(STORIES_PAGE_SIZE)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-vyoma-blue/20 bg-sky-tint/70 px-4 py-2 font-sans text-xs font-semibold text-vyoma-blue-deep transition-colors hover:bg-sky-mist"
                  >
                    Show fewer ↑
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {visibleGroups.length > 0 && (
        <section id="volunteer-directory" className="bg-gradient-to-b from-sky-tint/55 via-sky-tint/35 to-white px-4 py-10 sm:px-8 sm:py-12">
          <div className="mx-auto max-w-[1100px]">
            {text.directoryEyebrow && (
              <div className={`${text.directoryHeading ? 'mb-2' : 'mb-6'} flex justify-center`}>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-vyoma-blue/15 bg-white px-3.5 py-1 font-sans text-mini font-bold uppercase tracking-eyebrow text-teal shadow-2xs">
                  <span>{text.directoryEyebrow}</span>
                </span>
              </div>
            )}
            {text.directoryHeading && (
              <h2 className="mb-2 text-center font-sans text-h2 font-bold text-vyoma-blue">
                {text.directoryHeading}
              </h2>
            )}
            <p className="mx-auto mb-7 max-w-[580px] text-center font-sans text-sm text-charcoal/70">
              Dedicated community members contributing across linguistics, technology, administration, and outreach. Click any portrait to view closer.
            </p>

            <div className="mb-9 flex flex-wrap justify-center gap-2">
              {['All', ...visibleGroups.map((g) => g.title)].map((tab) => {
                const count =
                  tab === 'All'
                    ? totalMembersCount
                    : visibleGroups.find((g) => g.title === tab)?.members.length || 0;
                const active = activeGroup === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleGroupChange(tab)}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-pill px-4 py-1.5 font-sans text-xs font-semibold transition-all ${
                      active
                        ? 'bg-vyoma-blue !text-white shadow-sm'
                        : 'border border-vyoma-blue/15 bg-white text-vyoma-blue-deep hover:border-vyoma-blue/40 hover:bg-sky-mist'
                    }`}
                  >
                    <span>{tab === 'All' ? text.directoryAllTab : tab}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-tiny font-bold tabular-nums ${
                        active ? 'bg-white/25 !text-white' : 'bg-sky-tint text-teal'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-10">
              {shownGroups.map((group) => {
                const streamLabel = shortStreamLabel(group.title);
                return (
                  <div key={group.title}>
                    <div className="mb-5 flex items-center gap-3">
                      <span aria-hidden="true" className="h-5 w-1 rounded-full bg-gradient-to-b from-vyoma-blue to-amber-gold" />
                      <h3 className="font-display text-xl font-semibold text-vyoma-blue-deep">
                        {group.title}
                      </h3>
                      <div aria-hidden="true" className="h-px flex-1 bg-vyoma-blue/15" />
                      <span className="rounded-full border border-vyoma-blue/15 bg-white px-3 py-0.5 font-sans text-xs font-bold text-teal shadow-2xs">
                        {group.totalInGroup} {group.totalInGroup === 1 ? 'Volunteer' : 'Volunteers'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 md:grid-cols-4">
                      {group.members.map((member) => {
                        const displayName = formatVolunteerName(member.name);
                        const modalIdx = allFilteredMembers.findIndex(
                          (item) => item.url === member.image.url && item.caption === displayName
                        );
                        return (
                          <button
                            key={`${group.title}-${member.name}-${member.image.url}`}
                            type="button"
                            onClick={() => setMemberZoom(modalIdx >= 0 ? modalIdx : 0)}
                            className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-vyoma-blue/12 bg-white text-center shadow-[0_8px_24px_-10px_rgba(15,47,87,0.14)] transition-all duration-300 hover:-translate-y-1 hover:border-vyoma-blue/35 hover:shadow-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vyoma-blue"
                          >
                            <div
                              aria-hidden="true"
                              className="h-14 w-full bg-gradient-to-br from-sky-mist via-sky-tint to-amber-gold/20 transition-colors group-hover:from-vyoma-blue/15 group-hover:via-sky-mist group-hover:to-amber-gold/30"
                            />
                            <div className="-mt-10 mx-auto h-28 w-28 overflow-hidden rounded-2xl bg-white p-1.5 shadow-sm ring-2 ring-white transition-transform duration-300 group-hover:scale-[1.04] sm:h-32 sm:w-32">
                              <div className="h-full w-full overflow-hidden rounded-xl bg-white">
                                <SmartImage
                                  src={member.image.url}
                                  alt={displayName}
                                  fit="flat"
                                  backdropColor="#FFFFFF"
                                />
                              </div>
                            </div>
                            <div className="flex flex-1 flex-col items-center justify-center px-3 pb-4 pt-3">
                              <p className="line-clamp-2 font-display text-[15px] font-semibold leading-snug text-vyoma-blue-deep group-hover:text-vyoma-blue">
                                {displayName}
                              </p>
                              {streamLabel && (
                                <span className="mt-1.5 inline-block rounded-full border border-vyoma-blue/10 bg-sky-tint/75 px-2.5 py-0.5 font-sans text-tiny font-semibold uppercase tracking-wider text-teal">
                                  {streamLabel}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredTotalCount > VOLUNTEERS_PAGE_SIZE && (
              <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
                {remainingMembers > 0 && (
                  <button
                    type="button"
                    onClick={() => setMembersLimit((n) => n + VOLUNTEERS_PAGE_SIZE)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-vyoma-blue bg-white px-5 py-2.5 font-sans text-xs font-bold text-vyoma-blue shadow-xs transition-all hover:bg-vyoma-blue hover:!text-white"
                  >
                    <span>Load more volunteers</span>
                    <span className="rounded-full bg-sky-tint px-2 py-0.5 text-mini font-bold text-teal">
                      +{Math.min(VOLUNTEERS_PAGE_SIZE, remainingMembers)} ({remainingMembers} left)
                    </span>
                  </button>
                )}
                {remainingMembers > VOLUNTEERS_PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() => setMembersLimit(filteredTotalCount)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-vyoma-blue/25 bg-sky-tint/80 px-4 py-2.5 font-sans text-xs font-semibold text-vyoma-blue-deep transition-colors hover:bg-sky-mist"
                  >
                    Show all ({filteredTotalCount})
                  </button>
                )}
                {membersLimit > VOLUNTEERS_PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() => setMembersLimit(VOLUNTEERS_PAGE_SIZE)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-vyoma-blue/20 bg-white px-4 py-2.5 font-sans text-xs font-semibold text-charcoal/75 transition-colors hover:bg-sky-mist"
                  >
                    Show fewer ↑
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {storyZoom !== null && storyModalImages[storyZoom]?.url && (
        <ZoomableImageModal
          open
          src={storyModalImages[storyZoom].url}
          alt={storyModalImages[storyZoom].caption}
          caption={storyModalImages[storyZoom].caption}
          counterLabel={`${storyZoom + 1} / ${storyModalImages.length}`}
          onPrev={
            storyModalImages.length > 1
              ? () => setStoryZoom((idx) => (idx - 1 + storyModalImages.length) % storyModalImages.length)
              : null
          }
          onNext={
            storyModalImages.length > 1
              ? () => setStoryZoom((idx) => (idx + 1) % storyModalImages.length)
              : null
          }
          onClose={() => setStoryZoom(null)}
        />
      )}

      {memberZoom !== null && allFilteredMembers[memberZoom]?.url && (
        <ZoomableImageModal
          open
          src={allFilteredMembers[memberZoom].url}
          alt={allFilteredMembers[memberZoom].caption}
          caption={
            allFilteredMembers[memberZoom].subtitle
              ? `${allFilteredMembers[memberZoom].caption} — ${allFilteredMembers[memberZoom].subtitle}`
              : allFilteredMembers[memberZoom].caption
          }
          counterLabel={`${memberZoom + 1} / ${allFilteredMembers.length}`}
          onPrev={
            allFilteredMembers.length > 1
              ? () => setMemberZoom((idx) => (idx - 1 + allFilteredMembers.length) % allFilteredMembers.length)
              : null
          }
          onNext={
            allFilteredMembers.length > 1
              ? () => setMemberZoom((idx) => (idx + 1) % allFilteredMembers.length)
              : null
          }
          onClose={() => setMemberZoom(null)}
        />
      )}
    </>
  );
}
