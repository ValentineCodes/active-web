export type FileAttachmentType = {
  /** Short text printed on the badge. */
  badge: string;
  /** Readable kind shown under the file name. */
  label: string;
  color: string;
};

const RED = '#e0474c';
const BLUE = '#2f6fdb';
const GREEN = '#1e9e62';
const GREY = '#6b7280';

const KNOWN: Record<string, { label: string; color: string }> = {
  pdf: { label: 'PDF document', color: RED },
  doc: { label: 'Word document', color: BLUE },
  docx: { label: 'Word document', color: BLUE },
  odt: { label: 'Text document', color: BLUE },
  rtf: { label: 'Rich text', color: BLUE },
  xls: { label: 'Excel sheet', color: GREEN },
  xlsx: { label: 'Excel sheet', color: GREEN },
  ods: { label: 'Spreadsheet', color: GREEN },
  csv: { label: 'CSV sheet', color: GREEN },
  txt: { label: 'Text file', color: GREY },
};

/** Splits off the extension so a long name can truncate without losing it. */
export function splitFileName(fileName: string): { stem: string; ending: string } {
  const dot = fileName.lastIndexOf('.');
  const length = fileName.length - dot - 1;
  if (dot <= 0 || length < 1 || length > 5) return { stem: fileName, ending: '' };
  return { stem: fileName.slice(0, dot), ending: fileName.slice(dot) };
}

export function fileAttachmentType(fileName: string): FileAttachmentType {
  const extension = splitFileName(fileName).ending.slice(1).toLowerCase();
  const badge = extension && extension.length <= 4 ? extension.toUpperCase() : 'FILE';
  const known = KNOWN[extension];
  return { badge, label: known?.label ?? 'File', color: known?.color ?? GREY };
}
