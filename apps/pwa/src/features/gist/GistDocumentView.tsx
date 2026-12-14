'use client';

import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect } from 'react';

import { createGistEditorExtensions } from '@/features/gist/gist-extensions';
import {
  gistEditorLinkHrefFromTarget,
  openGistEditorLinkHref,
} from '@/features/gist/gist-editor-link';
import { cn } from '@/lib/cn';

/** Read-only gist body — same TipTap schema/extensions as the composer. */
export function GistDocumentView({
  title,
  body,
  className,
  titleClassName,
  showTitle = true,
}: {
  title: string;
  body: JSONContent;
  className?: string;
  titleClassName?: string;
  showTitle?: boolean;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: createGistEditorExtensions(),
    content: body,
    editable: false,
    editorProps: {
      attributes: {
        class: 'gist-prosemirror gist-prosemirror-readonly outline-none',
      },
      handleClick(view, _pos, event) {
        const href = gistEditorLinkHrefFromTarget(view.dom, event.target);
        if (href) {
          event.preventDefault();
          openGistEditorLinkHref(href);
          return true;
        }
        return false;
      },
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.commands.setContent(body, { emitUpdate: false });
  }, [body, editor]);

  if (!editor) return null;

  return (
    <article className={cn('flex flex-col', className)}>
      {showTitle && title.trim() ? (
        <h1
          className={cn(
            'gist-title-field block w-full shrink-0 text-2xl font-bold leading-tight text-ink',
            titleClassName,
          )}
        >
          {title}
        </h1>
      ) : null}
      <div className="gist-editor-shell flex min-h-0 flex-col">
        <div className="gist-editor-content">
          <EditorContent editor={editor} />
        </div>
      </div>
    </article>
  );
}