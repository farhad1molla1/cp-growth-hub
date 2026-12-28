import { useState } from 'react';
import { StatePanel } from '../../components/ui/StatePanel';

type ArenaTab = 'individual' | 'team';

export function ArenaView() {
  const [activeTab, setActiveTab] = useState<ArenaTab>('individual');

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Practice session modes"
        className="inline-flex rounded-md border border-slate-200 bg-white p-1"
      >
        <button
          type="button"
          role="tab"
          id="tab-individual"
          aria-selected={activeTab === 'individual'}
          aria-controls="panel-practice"
          onClick={() => setActiveTab('individual')}
          className={`rounded px-3.5 py-1.5 text-sm font-medium transition-colors ${
            activeTab === 'individual'
              ? 'bg-teal-700 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Individual Practice
        </button>
        <button
          type="button"
          role="tab"
          id="tab-team"
          aria-selected={activeTab === 'team'}
          aria-controls="panel-practice"
          onClick={() => setActiveTab('team')}
          className={`rounded px-3.5 py-1.5 text-sm font-medium transition-colors ${
            activeTab === 'team'
              ? 'bg-teal-700 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          Team Practice
        </button>
      </div>

      <div
        id="panel-practice"
        role="tabpanel"
        aria-labelledby={activeTab === 'individual' ? 'tab-individual' : 'tab-team'}
      >
        {activeTab === 'individual' ? (
          <StatePanel
            kind="empty"
            title="No individual practice sessions loaded"
            description="Individual Practice sessions are strictly private and owner-only (including excluded from Team Admin access). Session creation and tracking will be enabled after authentication is integrated."
          />
        ) : (
          <StatePanel
            kind="empty"
            title="No team practice sessions loaded"
            description="Team Practice sessions are team-owned and visible only to active team members. The session creator or Admin may edit the shared problem list; participants update only their own shared status."
          />
        )}
      </div>
    </div>
  );
}
