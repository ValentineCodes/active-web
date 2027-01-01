import { describe, expect, it } from 'vitest';

import { fileAttachmentType, splitFileName } from './file-attachment-type';

describe('fileAttachmentType', () => {
  it('labels known types regardless of case', () => {
    expect(fileAttachmentType('Report.PDF')).toMatchObject({ badge: 'PDF', label: 'PDF document' });
    expect(fileAttachmentType('budget.xlsx').label).toBe('Excel sheet');
  });

  it('falls back for unknown or missing extensions', () => {
    expect(fileAttachmentType('archive.zip')).toMatchObject({ badge: 'ZIP', label: 'File' });
    expect(fileAttachmentType('README')).toMatchObject({ badge: 'FILE', label: 'File' });
  });

  it('keeps the extension apart from the name', () => {
    expect(splitFileName('my.notes.txt')).toEqual({ stem: 'my.notes', ending: '.txt' });
    expect(splitFileName('.env')).toEqual({ stem: '.env', ending: '' });
  });
});
