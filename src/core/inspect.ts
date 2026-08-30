export function previewBody(
  bodyText: string,
  contentType: string | null,
): string {
  const looksJson =
    (contentType !== null && contentType.toLowerCase().includes("json")) ||
    /^[\s]*[\[{]/.test(bodyText);

  if (!looksJson) return bodyText;
  try {
    return JSON.stringify(JSON.parse(bodyText), null, 2);
  } catch {
    return bodyText;
  }
}
