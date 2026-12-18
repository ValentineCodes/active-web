import { describe, expect, it, vi } from 'vitest';

import {
  PROJECT_CHAT_DELETE_LABEL,
  projectChatHeaderMenuActions,
} from '@/features/projects/project-chat-header-menu';

describe('projectChatHeaderMenuActions', () => {
  it('includes go to project and delete', () => {
    const onGoToProject = vi.fn();
    const onRequestDelete = vi.fn();
    const actions = projectChatHeaderMenuActions({ onGoToProject, onRequestDelete });

    expect(actions.map((a) => a.label)).toEqual(['Go to project', PROJECT_CHAT_DELETE_LABEL]);
    expect(actions[1]?.destructive).toBe(true);
    actions[1]?.onPress();
    expect(onRequestDelete).toHaveBeenCalledOnce();
  });
});