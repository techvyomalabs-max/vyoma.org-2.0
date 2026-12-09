// Admin input for a donation scheme's DanaMojo product IDs.
//
// Accepts an array of numbers/numeric strings, or one comma/space-separated
// string (what the admin types, e.g. "7883, 7884, 7885"). Returns
// { value } with positive integer IDs, in the order given, duplicates
// dropped -- an empty list (or null/"") means "use the built-in list" -- or
// { error } with a message for the form.
export const MAX_DANAMOJO_PRODUCT_IDS = 200;

export function parseDanamojoProductIds(input) {
  if (input === null || input === undefined) return { value: [] };
  let parts;
  if (Array.isArray(input)) parts = input.map((v) => String(v).trim());
  else if (typeof input === 'string') parts = input.split(/[\s,]+/);
  else return { error: 'Must be a list of DanaMojo product IDs (numbers), separated by commas.' };

  const ids = [];
  for (const raw of parts) {
    if (raw === '') continue;
    if (!/^[0-9]{1,10}$/.test(raw) || Number(raw) <= 0) {
      return { error: `"${raw.slice(0, 20)}" is not a DanaMojo product ID. Use numbers only, separated by commas.` };
    }
    const id = Number(raw);
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > MAX_DANAMOJO_PRODUCT_IDS) {
    return { error: `At most ${MAX_DANAMOJO_PRODUCT_IDS} product IDs per scheme.` };
  }
  return { value: ids };
}
