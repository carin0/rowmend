// Gives the person a finished file.

// The page can also run inside claude.ai, which has its own way to save files.
// Anywhere else, `window.claude` does not exist and the normal browser download is used.
const claudeDownloads = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null;

/** Returns false when this view does not allow downloads. */
export async function saveFile(name, type, content) {
  const data = new Blob([content], { type });

  if (claudeDownloads) {
    const downloads = await claudeDownloads;
    if (!downloads) return false;
    await downloads.save({ filename: name, data });
    return true;
  }

  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
  return true;
}
