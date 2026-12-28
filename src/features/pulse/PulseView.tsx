import { StatePanel } from '../../components/ui/StatePanel';

export function PulseView() {
  return (
    <div className="space-y-6">
      <StatePanel
        kind="empty"
        title="Team overview pending authentication"
        description="Pulse will display only team-owned metadata and permitted shared status once Firebase Authentication and Firestore integration are connected in the next milestone. No personal data is exposed here."
      />
    </div>
  );
}
