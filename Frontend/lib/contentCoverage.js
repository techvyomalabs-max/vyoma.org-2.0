// Department "Website content" screen: turns the server's coverage response
// (GET /admin/content/types/coverage) into what the screen shows. Configured
// ownership (the figure the department dashboard counts) is kept apart from
// the pages whose content actually exists and can be edited, so a page whose
// document is missing is listed as "configured but not yet available"
// instead of the department appearing to own nothing. Display only.

export const MISSING_PAGES_HEADING = 'Configured but not yet available (page content not found)';
export const NONE_CONFIGURED_MESSAGE = 'Your department owns no page sections yet.';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function sectionCount(page) {
  const editable = Array.isArray(page?.editableSections) ? page.editableSections.length : 0;
  const approval = Array.isArray(page?.approvalSections) ? page.approvalSections.length : 0;
  return editable + approval;
}

// Returns { availableTypes, missingPages, configuredSections,
// availableSections, state, emptyMessage }.
// state: 'none-configured' | 'none-available' | 'partial' | 'complete'.
export function summariseContentCoverage(coverage) {
  const pages = Array.isArray(coverage?.pages) ? coverage.pages.filter((p) => p && typeof p.type === 'string') : [];
  const availableTypes = pages.filter((p) => p.available === true).map((p) => p.type);
  const missingPages = pages.filter((p) => p.available !== true).map((p) => ({ type: p.type, sections: sectionCount(p) }));
  const configuredSections = pages.reduce((n, p) => n + sectionCount(p), 0);
  const availableSections = configuredSections - missingPages.reduce((n, p) => n + p.sections, 0);

  let state = 'complete';
  if (!pages.length || !configuredSections) state = 'none-configured';
  else if (!availableTypes.length) state = 'none-available';
  else if (missingPages.length) state = 'partial';

  let emptyMessage = null;
  if (state === 'none-configured') emptyMessage = NONE_CONFIGURED_MESSAGE;
  if (state === 'none-available') {
    emptyMessage =
      `Your department is configured to own ${plural(configuredSections, 'page section', 'page sections')} on ` +
      `${plural(pages.length, 'page', 'pages')}, but none of those pages has content in this environment yet, so there is nothing to edit here. ` +
      'They are listed below and become editable once the page content exists.';
  }
  return { availableTypes, missingPages, configuredSections, availableSections, state, emptyMessage };
}

export function missingPageLabel(page) {
  return `${page.type} (${plural(page.sections, 'section', 'sections')})`;
}
