// Pure helpers that put Sanskrit From Home's live counts onto the public
// pages, falling back to the CMS / built-in values whenever a count is
// missing. Numbers use the same 1,234,567 grouping as the Impact page values.

export function formatLiveCount(value) {
  return Math.round(value).toLocaleString('en-US');
}

const isCount = (n) => Number.isFinite(n) && n > 0;

// Impact page: the metric labelled exactly "Courses" (the total; "Free
// Courses" and "Paid Courses" stay as entered in the CMS) shows the live SFH
// course count. Every other item, and the list order, is unchanged.
export function withLiveCourseCount(items, courses) {
  if (!Array.isArray(items) || !isCount(courses)) return items;
  return items.map((item) =>
    String(item?.label || '').trim().toLowerCase() === 'courses'
      ? { ...item, value: formatLiveCount(courses) }
      : item
  );
}

// About page: "serving over 166,842 learners" style phrase, or the original
// wording when the live count is not available.
export function learnersPhrase(learners) {
  return isCount(learners) ? `over ${formatLiveCount(learners)} learners` : 'over a lakh learners';
}
