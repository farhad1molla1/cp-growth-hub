import { Flag, Lock, Users } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { TeamChallengesView } from '../challenges/TeamChallengesView';
import { IndividualPracticeView } from '../practice/IndividualPracticeView';
import { TeamPracticeView } from '../practice/TeamPracticeView';

export type ArenaTab = 'individual' | 'team' | 'challenges';

export interface ArenaViewProps {
  initialTab?: ArenaTab;
  initialChallengeId?: string;
  onTargetConsumed?: () => void;
  onWorkspaceOpenChange?: (open: boolean) => void;
}

const TAB_ORDER: readonly ArenaTab[] = ['individual', 'team', 'challenges'] as const;

export function ArenaView({
  initialTab,
  initialChallengeId,
  onTargetConsumed,
  onWorkspaceOpenChange,
}: ArenaViewProps = {}) {
  const [activeTab, setActiveTab] = useState<ArenaTab>(
    initialTab ?? 'individual',
  );
  const [targetChallengeId, setTargetChallengeId] = useState<string | null>(
    initialChallengeId ?? null,
  );
  const individualTabRef = useRef<HTMLButtonElement | null>(null);
  const teamTabRef = useRef<HTMLButtonElement | null>(null);
  const challengesTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!initialTab && !initialChallengeId) return;
    if (initialTab) {
      setActiveTab(initialTab);
    }
    if (initialChallengeId) {
      setTargetChallengeId(initialChallengeId);
      setActiveTab('challenges');
    }
    onTargetConsumed?.();
  }, [initialTab, initialChallengeId, onTargetConsumed]);

  useEffect(() => {
    if (activeTab !== 'challenges') {
      onWorkspaceOpenChange?.(false);
    }
  }, [activeTab, onWorkspaceOpenChange]);

  const selectAndFocusTab = (tab: ArenaTab) => {
    setActiveTab(tab);
    const ref =
      tab === 'individual'
        ? individualTabRef
        : tab === 'team'
          ? teamTabRef
          : challengesTabRef;
    ref.current?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = TAB_ORDER.indexOf(activeTab);

    switch (event.key) {
      case 'ArrowRight': {
        event.preventDefault();
        const nextIndex = (currentIndex + 1) % TAB_ORDER.length;
        selectAndFocusTab(TAB_ORDER[nextIndex]!);
        break;
      }
      case 'ArrowLeft': {
        event.preventDefault();
        const prevIndex =
          (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
        selectAndFocusTab(TAB_ORDER[prevIndex]!);
        break;
      }
      case 'Home': {
        event.preventDefault();
        selectAndFocusTab(TAB_ORDER[0]!);
        break;
      }
      case 'End': {
        event.preventDefault();
        selectAndFocusTab(TAB_ORDER[TAB_ORDER.length - 1]!);
        break;
      }
    }
  };

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Practice session modes"
        onKeyDown={handleTabKeyDown}
        className="flex w-full gap-1 rounded-control border border-line-subtle bg-surface-1 p-1 sm:inline-flex sm:w-auto"
      >
        <button
          ref={individualTabRef}
          type="button"
          role="tab"
          id="tab-individual"
          tabIndex={activeTab === 'individual' ? 0 : -1}
          aria-selected={activeTab === 'individual'}
          aria-controls="panel-practice"
          onClick={() => setActiveTab('individual')}
          className={`inline-flex min-h-[38px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-control px-2.5 py-1.5 text-center text-xs font-medium leading-tight transition-colors sm:min-h-[34px] sm:flex-none sm:px-3.5 sm:text-sm ${
            activeTab === 'individual'
              ? 'bg-accent-subtle text-content-primary ring-1 ring-inset ring-accent/30'
              : 'text-content-secondary hover:bg-surface-2 hover:text-content-primary'
          }`}
        >
          <Lock
            className={`hidden h-3.5 w-3.5 shrink-0 sm:inline-block ${
              activeTab === 'individual' ? 'text-accent' : 'text-content-muted'
            }`}
            aria-hidden="true"
          />
          <span className="sm:hidden">Individual</span>
          <span className="hidden sm:inline">Individual Practice</span>
        </button>
        <button
          ref={teamTabRef}
          type="button"
          role="tab"
          id="tab-team"
          tabIndex={activeTab === 'team' ? 0 : -1}
          aria-selected={activeTab === 'team'}
          aria-controls="panel-practice"
          onClick={() => setActiveTab('team')}
          className={`inline-flex min-h-[38px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-control px-2.5 py-1.5 text-center text-xs font-medium leading-tight transition-colors sm:min-h-[34px] sm:flex-none sm:px-3.5 sm:text-sm ${
            activeTab === 'team'
              ? 'bg-accent-subtle text-content-primary ring-1 ring-inset ring-accent/30'
              : 'text-content-secondary hover:bg-surface-2 hover:text-content-primary'
          }`}
        >
          <Users
            className={`hidden h-3.5 w-3.5 shrink-0 sm:inline-block ${
              activeTab === 'team' ? 'text-accent' : 'text-content-muted'
            }`}
            aria-hidden="true"
          />
          <span className="sm:hidden">Team</span>
          <span className="hidden sm:inline">Team Practice</span>
        </button>
        <button
          ref={challengesTabRef}
          type="button"
          role="tab"
          id="tab-challenges"
          tabIndex={activeTab === 'challenges' ? 0 : -1}
          aria-selected={activeTab === 'challenges'}
          aria-controls="panel-practice"
          onClick={() => setActiveTab('challenges')}
          className={`inline-flex min-h-[38px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-control px-2.5 py-1.5 text-center text-xs font-medium leading-tight transition-colors sm:min-h-[34px] sm:flex-none sm:px-3.5 sm:text-sm ${
            activeTab === 'challenges'
              ? 'bg-accent-subtle text-content-primary ring-1 ring-inset ring-accent/30'
              : 'text-content-secondary hover:bg-surface-2 hover:text-content-primary'
          }`}
        >
          <Flag
            className={`hidden h-3.5 w-3.5 shrink-0 sm:inline-block ${
              activeTab === 'challenges' ? 'text-accent' : 'text-content-muted'
            }`}
            aria-hidden="true"
          />
          <span>Challenges</span>
        </button>
      </div>

      <div
        id="panel-practice"
        role="tabpanel"
        aria-labelledby={
          activeTab === 'individual'
            ? 'tab-individual'
            : activeTab === 'team'
              ? 'tab-team'
              : 'tab-challenges'
        }
      >
        {activeTab === 'individual' ? (
          <IndividualPracticeView />
        ) : activeTab === 'team' ? (
          <TeamPracticeView />
        ) : (
          <TeamChallengesView
            initialSelectedId={targetChallengeId}
            onInitialSelectedConsumed={() => setTargetChallengeId(null)}
            onWorkspaceOpenChange={onWorkspaceOpenChange}
          />
        )}
      </div>
    </div>
  );
}
