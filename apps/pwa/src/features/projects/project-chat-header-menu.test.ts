import { describe, expect, it, vi } from 'vitest';

import { projectChatHeaderMenuActions } from '@/features/projects/project-chat-header-menu';

describe('projectChatHeaderMenuActions', () => {
  it('offers go to project', () => {
    const onGoToProject = vi.fn();
    const actions = projectChatHeaderMenuActions({ onGoToProject });

    expect(actions).toHaveLength(1);
    expect(actions[0]?.label).toBe('Go to project');
    actions[0]?.onPress();
    expect(onGoToProject).toHaveBeenCalledOnce();
  });
});