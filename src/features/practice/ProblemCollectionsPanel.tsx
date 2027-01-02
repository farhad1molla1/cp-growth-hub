import {
  BookMarked,
  ExternalLink,
  FolderPlus,
  Import,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { StatePanel } from '../../components/ui/StatePanel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Textarea } from '../../components/ui/Textarea';
import { getFirebaseClient } from '../../lib/firebase/client';
import {
  addCollectionItem,
  createProblemCollection,
  deleteCollectionItem,
  deleteProblemCollectionSafe,
  importCollectionIntoSession,
  listCollectionItems,
  listProblemCollections,
  startCollaborativeWarmupSession,
  updateCollectionItem,
  updateProblemCollection,
} from './collectionService';
import {
  COLLECTION_DESCRIPTION_MAX,
  COLLECTION_ITEMS_MAX,
  COLLECTION_ITEM_NOTE_MAX,
  COLLECTION_TITLE_MAX,
  canAddCollectionItem,
  isValidCollectionDescription,
  isValidCollectionItemNote,
  isValidCollectionTitle,
  type ProblemCollectionItemRecord,
  type ProblemCollectionRecord,
} from './collectionValidation';
import { extractProblemHostname } from './practiceHelpers';
import {
  TEAM_SESSION_CREATE_STATUSES,
  findDuplicateTeamProblem,
  isValidTeamProblemTitle,
  isValidTeamProblemUrl,
  isValidTeamSessionTitle,
  type TeamSessionRecord,
} from './teamValidation';

export interface ProblemCollectionsPanelProps {
  teamId: string;
  uid: string;
  isAdmin: boolean;
  sessions: readonly TeamSessionRecord[];
  onImported: (sessionId: string) => void;
  onWarmupStarted?: (sessionId: string) => Promise<void> | void;
}

function shortUid(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

function formatError(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  if (code === 'permission-denied') {
    return 'Permission denied by Firestore Security Rules.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export function ProblemCollectionsPanel({
  teamId,
  uid,
  isAdmin,
  sessions,
  onImported,
  onWarmupStarted,
}: ProblemCollectionsPanelProps) {
  const [collections, setCollections] = useState<ProblemCollectionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [items, setItems] = useState<ProblemCollectionItemRecord[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [itemsError, setItemsError] = useState<string | null>(null);

  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editingCollection, setEditingCollection] = useState(false);
  const [savingCollection, setSavingCollection] = useState(false);
  const [confirmDeleteCollection, setConfirmDeleteCollection] = useState(false);
  const [deletingCollection, setDeletingCollection] = useState(false);
  const [collectionNotice, setCollectionNotice] = useState<string | null>(null);
  const [collectionError, setCollectionError] = useState<string | null>(null);

  const [itemTitle, setItemTitle] = useState('');
  const [itemUrl, setItemUrl] = useState('');
  const [itemNote, setItemNote] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [itemFormError, setItemFormError] = useState<string | null>(null);

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemTitle, setEditItemTitle] = useState('');
  const [editItemUrl, setEditItemUrl] = useState('');
  const [editItemNote, setEditItemNote] = useState('');
  const [savingItemEdit, setSavingItemEdit] = useState(false);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);

  const [importSessionId, setImportSessionId] = useState('');
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [showWarmup, setShowWarmup] = useState(false);
  const [warmupTitle, setWarmupTitle] = useState('');
  const [warmupStatus, setWarmupStatus] = useState<'scheduled' | 'active'>('active');
  const [startingWarmup, setStartingWarmup] = useState(false);
  const [warmupNotice, setWarmupNotice] = useState<string | null>(null);
  const [warmupError, setWarmupError] = useState<string | null>(null);

  const importableSessions = useMemo(
    () => sessions.filter((s) => s.status !== 'deleting'),
    [sessions],
  );

  const effectiveImportSessionId =
    importSessionId && importableSessions.some((s) => s.id === importSessionId)
      ? importSessionId
      : (importableSessions[0]?.id ?? '');

  const selectedCollection =
    collections.find((c) => c.id === selectedId) ?? null;

  const canManageCollection =
    selectedCollection !== null &&
    (isAdmin || selectedCollection.createdBy === uid);

  const isDeletingSelected = selectedCollection?.status === 'deleting';
  const atCapacity = !canAddCollectionItem(items.length);

  const duplicateItemWarning = useMemo(
    () => findDuplicateTeamProblem(items, itemUrl),
    [items, itemUrl],
  );

  const refreshCollections = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const rows = await listProblemCollections(getFirebaseClient().db, teamId);
      setCollections(rows);
      setSelectedId((prev) => {
        if (prev && rows.some((r) => r.id === prev)) return prev;
        return rows[0]?.id ?? null;
      });
    } catch (error) {
      setListError(formatError(error, 'Unable to load problem collections.'));
    } finally {
      setLoadingList(false);
    }
  }, [teamId]);

  const refreshItems = useCallback(
    async (collectionId: string) => {
      setLoadingItems(true);
      setItemsError(null);
      try {
        const rows = await listCollectionItems(
          getFirebaseClient().db,
          teamId,
          collectionId,
        );
        setItems(rows);
      } catch (error) {
        setItemsError(formatError(error, 'Unable to load collection items.'));
      } finally {
        setLoadingItems(false);
      }
    },
    [teamId],
  );

  useEffect(() => {
    void refreshCollections();
  }, [refreshCollections]);

  useEffect(() => {
    setEditingCollection(false);
    setConfirmDeleteCollection(false);
    setCollectionNotice(null);
    setCollectionError(null);
    setItemFormError(null);
    setEditingItemId(null);
    setConfirmDeleteItemId(null);
    setImportNotice(null);
    setImportError(null);
    setShowWarmup(false);
    setWarmupNotice(null);
    setWarmupError(null);
    if (!selectedCollection) {
      setItems([]);
      setWarmupTitle('');
      return;
    }
    setEditTitle(selectedCollection.title);
    setEditDescription(selectedCollection.description);
    setWarmupTitle(`${selectedCollection.title} — Warm-up`.slice(0, 120));
    void refreshItems(selectedCollection.id);
  }, [selectedCollection?.id, refreshItems]);

  const handleCreateCollection = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;
    setCreateError(null);
    if (!isValidCollectionTitle(newTitle)) {
      setCreateError(`Title is required (max ${COLLECTION_TITLE_MAX} characters).`);
      return;
    }
    if (!isValidCollectionDescription(newDescription)) {
      setCreateError(`Description must be ${COLLECTION_DESCRIPTION_MAX} characters or fewer.`);
      return;
    }
    setCreating(true);
    try {
      const id = await createProblemCollection(getFirebaseClient().db, teamId, uid, {
        title: newTitle,
        description: newDescription,
      });
      setNewTitle('');
      setNewDescription('');
      setShowCreate(false);
      await refreshCollections();
      setSelectedId(id);
    } catch (error) {
      setCreateError(formatError(error, 'Unable to create collection.'));
    } finally {
      setCreating(false);
    }
  };

  const handleSaveCollection = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCollection || savingCollection) return;
    setCollectionError(null);
    setCollectionNotice(null);
    if (!isValidCollectionTitle(editTitle)) {
      setCollectionError(`Title is required (max ${COLLECTION_TITLE_MAX} characters).`);
      return;
    }
    if (!isValidCollectionDescription(editDescription)) {
      setCollectionError(`Description must be ${COLLECTION_DESCRIPTION_MAX} characters or fewer.`);
      return;
    }
    setSavingCollection(true);
    try {
      await updateProblemCollection(
        getFirebaseClient().db,
        teamId,
        selectedCollection.id,
        { title: editTitle, description: editDescription },
      );
      setEditingCollection(false);
      setCollectionNotice('Collection updated.');
      await refreshCollections();
    } catch (error) {
      setCollectionError(formatError(error, 'Unable to update collection.'));
    } finally {
      setSavingCollection(false);
    }
  };

  const handleDeleteCollection = async () => {
    if (!selectedCollection || deletingCollection) return;
    setCollectionError(null);
    setCollectionNotice(null);
    setDeletingCollection(true);
    try {
      await deleteProblemCollectionSafe(
        getFirebaseClient().db,
        teamId,
        uid,
        selectedCollection.id,
      );
      setConfirmDeleteCollection(false);
      setSelectedId(null);
      await refreshCollections();
    } catch (error) {
      setCollectionError(formatError(error, 'Unable to delete collection.'));
    } finally {
      setDeletingCollection(false);
    }
  };

  const handleAddItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCollection || addingItem || isDeletingSelected) return;
    setItemFormError(null);
    if (atCapacity) {
      setItemFormError(`Collections are limited to ${COLLECTION_ITEMS_MAX} items.`);
      return;
    }
    if (!isValidTeamProblemTitle(itemTitle)) {
      setItemFormError('Problem title is required (max 160 characters).');
      return;
    }
    if (!isValidTeamProblemUrl(itemUrl)) {
      setItemFormError('Enter a valid http(s) URL or leave it empty.');
      return;
    }
    if (!isValidCollectionItemNote(itemNote)) {
      setItemFormError(`Note must be ${COLLECTION_ITEM_NOTE_MAX} characters or fewer.`);
      return;
    }
    const nextOrder =
      items.length === 0 ? 0 : Math.max(...items.map((i) => i.order)) + 1;
    setAddingItem(true);
    try {
      await addCollectionItem(
        getFirebaseClient().db,
        teamId,
        selectedCollection.id,
        uid,
        {
          title: itemTitle,
          url: itemUrl,
          note: itemNote,
          order: nextOrder,
          currentItemCount: items.length,
        },
      );
      setItemTitle('');
      setItemUrl('');
      setItemNote('');
      await refreshItems(selectedCollection.id);
    } catch (error) {
      setItemFormError(formatError(error, 'Unable to add item.'));
    } finally {
      setAddingItem(false);
    }
  };

  const startEditItem = (item: ProblemCollectionItemRecord) => {
    setEditingItemId(item.id);
    setEditItemTitle(item.title);
    setEditItemUrl(item.url);
    setEditItemNote(item.note);
    setConfirmDeleteItemId(null);
    setItemsError(null);
  };

  const handleSaveItemEdit = async (item: ProblemCollectionItemRecord) => {
    if (!selectedCollection || savingItemEdit) return;
    setItemsError(null);
    if (!isValidTeamProblemTitle(editItemTitle)) {
      setItemsError('Problem title is required (max 160 characters).');
      return;
    }
    if (!isValidTeamProblemUrl(editItemUrl)) {
      setItemsError('Enter a valid http(s) URL or leave it empty.');
      return;
    }
    if (!isValidCollectionItemNote(editItemNote)) {
      setItemsError(`Note must be ${COLLECTION_ITEM_NOTE_MAX} characters or fewer.`);
      return;
    }
    setSavingItemEdit(true);
    try {
      await updateCollectionItem(
        getFirebaseClient().db,
        teamId,
        selectedCollection.id,
        item.id,
        {
          title: editItemTitle,
          url: editItemUrl,
          note: editItemNote,
          order: item.order,
        },
      );
      setEditingItemId(null);
      await refreshItems(selectedCollection.id);
    } catch (error) {
      setItemsError(formatError(error, 'Unable to update item.'));
    } finally {
      setSavingItemEdit(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!selectedCollection) return;
    setItemsError(null);
    try {
      await deleteCollectionItem(
        getFirebaseClient().db,
        teamId,
        selectedCollection.id,
        itemId,
      );
      setConfirmDeleteItemId(null);
      await refreshItems(selectedCollection.id);
    } catch (error) {
      setItemsError(formatError(error, 'Unable to remove item.'));
    }
  };

  const handleImport = async () => {
    if (!selectedCollection || !effectiveImportSessionId || importing || items.length === 0) {
      return;
    }
    setImporting(true);
    setImportNotice(null);
    setImportError(null);
    try {
      const result = await importCollectionIntoSession(
        getFirebaseClient().db,
        teamId,
        effectiveImportSessionId,
        uid,
        items,
      );
      const parts = [`Imported ${result.imported} problem(s)`];
      if (result.skippedDuplicates > 0) {
        parts.push(`skipped ${result.skippedDuplicates} duplicate(s)`);
      }
      if (result.skippedInvalid > 0) {
        parts.push(`skipped ${result.skippedInvalid} invalid`);
      }
      if (result.failed > 0) {
        parts.push(`${result.failed} failed`);
      }
      setImportNotice(`${parts.join(' · ')}.`);
      onImported(effectiveImportSessionId);
    } catch (error) {
      setImportError(formatError(error, 'Unable to import collection into session.'));
    } finally {
      setImporting(false);
    }
  };

  const handleStartWarmup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCollection || startingWarmup || isDeletingSelected) return;
    setWarmupNotice(null);
    setWarmupError(null);
    if (!isValidTeamSessionTitle(warmupTitle)) {
      setWarmupError('Session title is required (max 120 characters).');
      return;
    }
    setStartingWarmup(true);
    try {
      const { sessionId, importResult, importError: warmupImportError } =
        await startCollaborativeWarmupSession(
          getFirebaseClient().db,
          teamId,
          uid,
          {
            title: warmupTitle,
            status: warmupStatus,
            items,
          },
        );
      setShowWarmup(false);
      if (importResult === null) {
        setWarmupError(
          `Warm-up session was created and opened, but collection import could not complete (${warmupImportError ?? 'unknown error'}). You can add or import items into this session manually.`,
        );
      } else {
        const parts = [
          `Warm-up session created · Imported ${importResult.imported} problem(s)`,
        ];
        if (importResult.skippedDuplicates > 0) {
          parts.push(`skipped ${importResult.skippedDuplicates} duplicate(s)`);
        }
        if (importResult.skippedInvalid > 0) {
          parts.push(`skipped ${importResult.skippedInvalid} invalid`);
        }
        if (importResult.failed > 0) {
          parts.push(`${importResult.failed} failed`);
        }
        setWarmupNotice(`${parts.join(' · ')}.`);
      }
      await onWarmupStarted?.(sessionId);
    } catch (error) {
      setWarmupError(
        formatError(error, 'Unable to start collaborative warm-up session.'),
      );
    } finally {
      setStartingWarmup(false);
    }
  };

  return (
    <section
      aria-label="Shared problem collections"
      className="space-y-4 border-t border-line-subtle pt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookMarked className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-content-primary">
            Shared problem collections
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loadingList}
            onClick={() => void refreshCollections()}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setShowCreate((v) => !v)}
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {showCreate ? 'Cancel' : 'New collection'}
          </Button>
        </div>
      </div>

      {showCreate ? (
        <form
          onSubmit={(e) => void handleCreateCollection(e)}
          className="space-y-3 rounded-panel border border-line-subtle bg-surface-1 p-4 shadow-panel"
          noValidate
        >
          <Input
            id="new-collection-title"
            name="new-collection-title"
            label="Collection title"
            type="text"
            required
            maxLength={COLLECTION_TITLE_MAX}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            disabled={creating}
            placeholder="e.g. Prefix Sums & Two Pointers"
          />
          <Textarea
            id="new-collection-description"
            name="new-collection-description"
            label={`Description (${newDescription.length}/${COLLECTION_DESCRIPTION_MAX})`}
            rows={2}
            maxLength={COLLECTION_DESCRIPTION_MAX}
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            disabled={creating}
            placeholder="Optional short description for the team"
          />
          {createError ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {createError}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="sm" disabled={creating}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {creating ? 'Creating...' : 'Create collection'}
          </Button>
        </form>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="min-w-0 space-y-2 lg:col-span-2">
          {loadingList && collections.length === 0 ? (
            <StatePanel
              kind="loading"
              title="Loading collections"
              description="Fetching shared team problem collections."
            />
          ) : listError ? (
            <StatePanel
              kind="error"
              title="Unable to load collections"
              description={listError}
            />
          ) : collections.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No problem collections yet"
              description="Create a reusable collection above to organize shared problems and import them into sessions."
            />
          ) : (
            <ul className="space-y-2" aria-label="Team problem collections">
              {collections.map((col) => {
                const active = col.id === selectedId;
                return (
                  <li key={col.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedId(col.id)}
                      className={`w-full rounded-card border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-accent/40 bg-accent-subtle/50'
                          : 'border-line-subtle bg-surface-1 hover:bg-surface-2'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-sm font-medium text-content-primary">
                          {col.title}
                        </span>
                        {col.status === 'deleting' ? (
                          <StatusBadge tone="warning" className="shrink-0">
                            Deleting
                          </StatusBadge>
                        ) : null}
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-content-muted">
                        By {col.createdBy === uid ? 'you' : shortUid(col.createdBy)}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-3">
          {!selectedCollection ? (
            <StatePanel
              kind="empty"
              title="Select a collection"
              description="Choose a collection to manage reusable problems or import them into a Team Practice session."
            />
          ) : (
            <div className="space-y-4 rounded-panel border border-line-subtle bg-surface-1 p-4 shadow-panel sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line-subtle pb-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words text-sm font-semibold text-content-primary">
                      {selectedCollection.title}
                    </h3>
                    <StatusBadge tone="neutral">
                      {items.length} / {COLLECTION_ITEMS_MAX} items
                    </StatusBadge>
                    {isDeletingSelected ? (
                      <StatusBadge tone="warning">Deleting</StatusBadge>
                    ) : null}
                  </div>
                  {selectedCollection.description ? (
                    <p className="whitespace-pre-wrap break-words text-xs text-content-secondary">
                      {selectedCollection.description}
                    </p>
                  ) : null}
                </div>

                {canManageCollection ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isDeletingSelected ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingCollection((v) => !v)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        {editingCollection ? 'Cancel' : 'Edit'}
                      </Button>
                    ) : null}
                    {confirmDeleteCollection ? (
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={deletingCollection}
                          onClick={() => void handleDeleteCollection()}
                        >
                          {deletingCollection ? 'Deleting...' : 'Confirm delete'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={deletingCollection}
                          onClick={() => setConfirmDeleteCollection(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteCollection(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                        Delete
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>

              {collectionNotice ? (
                <p role="status" className="text-xs font-medium text-success">
                  {collectionNotice}
                </p>
              ) : null}
              {collectionError ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {collectionError}
                </p>
              ) : null}

              {editingCollection && canManageCollection && !isDeletingSelected ? (
                <form
                  onSubmit={(e) => void handleSaveCollection(e)}
                  className="space-y-2.5 rounded-control border border-line-subtle bg-surface-2/60 p-3"
                  noValidate
                >
                  <Input
                    id="edit-collection-title"
                    label="Title"
                    type="text"
                    required
                    maxLength={COLLECTION_TITLE_MAX}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    disabled={savingCollection}
                  />
                  <Textarea
                    id="edit-collection-description"
                    label={`Description (${editDescription.length}/${COLLECTION_DESCRIPTION_MAX})`}
                    rows={2}
                    maxLength={COLLECTION_DESCRIPTION_MAX}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    disabled={savingCollection}
                  />
                  <Button type="submit" variant="primary" size="sm" disabled={savingCollection}>
                    {savingCollection ? 'Saving...' : 'Save collection'}
                  </Button>
                </form>
              ) : null}

              {/* Import into existing Team Practice session */}
              <div className="space-y-2 rounded-control border border-line-subtle bg-surface-2/50 p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Select
                      id="collection-import-session"
                      label="Import into Team Practice session"
                      value={effectiveImportSessionId}
                      onChange={(e) => setImportSessionId(e.target.value)}
                      disabled={importing || importableSessions.length === 0 || isDeletingSelected}
                    >
                      {importableSessions.length === 0 ? (
                        <option value="">No available sessions</option>
                      ) : (
                        importableSessions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title}
                          </option>
                        ))
                      )}
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={
                      importing ||
                      !effectiveImportSessionId ||
                      items.length === 0 ||
                      isDeletingSelected
                    }
                    onClick={() => void handleImport()}
                    className="sm:min-h-[38px]"
                  >
                    <Import className="h-3.5 w-3.5" aria-hidden="true" />
                    {importing ? 'Importing...' : 'Import items'}
                  </Button>
                </div>
                {importNotice ? (
                  <p role="status" className="text-xs font-medium text-success">
                    {importNotice}
                  </p>
                ) : null}
                {importError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {importError}
                  </p>
                ) : null}
              </div>

              {/* Collaborative Warm-up preset (creates normal Team Practice session) */}
              <div className="space-y-2.5 rounded-control border border-line-subtle bg-surface-2/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-content-primary">
                      Collaborative warm-up
                    </p>
                    <p className="text-[11px] text-content-muted">
                      Create a normal Team Practice session pre-filled from this collection.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant={showWarmup ? 'ghost' : 'primary'}
                    size="sm"
                    disabled={isDeletingSelected || items.length === 0 || startingWarmup}
                    onClick={() => {
                      setWarmupError(null);
                      setShowWarmup((v) => !v);
                    }}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    {showWarmup ? 'Cancel' : 'Start warm-up session'}
                  </Button>
                </div>

                {showWarmup && !isDeletingSelected ? (
                  <form
                    onSubmit={(e) => void handleStartWarmup(e)}
                    className="grid gap-2.5 border-t border-line-subtle pt-2.5 sm:grid-cols-3"
                    noValidate
                  >
                    <div className="sm:col-span-2">
                      <Input
                        id="warmup-session-title"
                        name="warmup-session-title"
                        label="Warm-up session title"
                        type="text"
                        required
                        maxLength={120}
                        value={warmupTitle}
                        onChange={(e) => setWarmupTitle(e.target.value)}
                        disabled={startingWarmup}
                      />
                    </div>
                    <Select
                      id="warmup-session-status"
                      name="warmup-session-status"
                      label="Initial status"
                      value={warmupStatus}
                      onChange={(e) =>
                        setWarmupStatus(e.target.value as 'scheduled' | 'active')
                      }
                      disabled={startingWarmup}
                      className="capitalize"
                    >
                      {TEAM_SESSION_CREATE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={startingWarmup}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        {startingWarmup ? 'Creating warm-up...' : 'Create warm-up session'}
                      </Button>
                    </div>
                  </form>
                ) : null}

                {warmupNotice ? (
                  <p role="status" className="text-xs font-medium text-success">
                    {warmupNotice}
                  </p>
                ) : null}
                {warmupError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {warmupError}
                  </p>
                ) : null}
              </div>

              {/* Items list */}
              {itemsError ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {itemsError}
                </p>
              ) : null}

              {loadingItems && items.length === 0 ? (
                <p className="text-sm text-content-secondary">Loading items...</p>
              ) : items.length === 0 ? (
                <p className="text-sm text-content-secondary">
                  No problems in this collection yet.
                </p>
              ) : (
                <ul className="divide-y divide-line-subtle rounded-control border border-line-subtle">
                  {items.map((item) => {
                    const canEditItem =
                      !isDeletingSelected &&
                      (isAdmin ||
                        item.addedBy === uid ||
                        selectedCollection.createdBy === uid);
                    const hostname = extractProblemHostname(item.url);

                    if (editingItemId === item.id) {
                      return (
                        <li key={item.id} className="space-y-2 p-3">
                          <Input
                            id={`edit-item-title-${item.id}`}
                            label="Problem title"
                            type="text"
                            maxLength={160}
                            value={editItemTitle}
                            onChange={(e) => setEditItemTitle(e.target.value)}
                            disabled={savingItemEdit}
                          />
                          <Input
                            id={`edit-item-url-${item.id}`}
                            label="Problem URL (optional)"
                            type="url"
                            maxLength={500}
                            value={editItemUrl}
                            onChange={(e) => setEditItemUrl(e.target.value)}
                            disabled={savingItemEdit}
                          />
                          <Input
                            id={`edit-item-note-${item.id}`}
                            label="Short note (optional)"
                            type="text"
                            maxLength={COLLECTION_ITEM_NOTE_MAX}
                            value={editItemNote}
                            onChange={(e) => setEditItemNote(e.target.value)}
                            disabled={savingItemEdit}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={savingItemEdit}
                              onClick={() => void handleSaveItemEdit(item)}
                            >
                              {savingItemEdit ? 'Saving...' : 'Save'}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={savingItemEdit}
                              onClick={() => setEditingItemId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li
                        key={item.id}
                        className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="break-words text-sm font-medium text-content-primary">
                            {item.title}
                          </p>
                          {hostname ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1 break-all font-mono text-xs text-accent hover:underline"
                            >
                              <span className="truncate">{hostname}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : null}
                          {item.note ? (
                            <p className="break-words text-xs text-content-secondary">
                              {item.note}
                            </p>
                          ) : null}
                          <p className="text-[11px] text-content-muted">
                            Added by{' '}
                            <span className="font-mono">
                              {item.addedBy === uid ? 'you' : shortUid(item.addedBy)}
                            </span>
                          </p>
                        </div>

                        {canEditItem ? (
                          confirmDeleteItemId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                onClick={() => void handleDeleteItem(item.id)}
                              >
                                Delete
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmDeleteItemId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Edit ${item.title}`}
                                onClick={() => startEditItem(item)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-control text-content-muted hover:bg-surface-2 hover:text-content-primary"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove ${item.title}`}
                                onClick={() => setConfirmDeleteItemId(item.id)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-control text-content-muted hover:bg-danger-subtle hover:text-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Add item form */}
              <form
                onSubmit={(e) => void handleAddItem(e)}
                className="space-y-2.5 border-t border-line-subtle pt-3"
                noValidate
              >
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Input
                    id="new-collection-item-title"
                    label="Add problem title"
                    type="text"
                    required
                    maxLength={160}
                    value={itemTitle}
                    onChange={(e) => setItemTitle(e.target.value)}
                    disabled={addingItem || atCapacity || isDeletingSelected}
                    placeholder="e.g. Subarray Sums I"
                  />
                  <Input
                    id="new-collection-item-url"
                    label="Problem URL (optional)"
                    type="url"
                    maxLength={500}
                    value={itemUrl}
                    onChange={(e) => setItemUrl(e.target.value)}
                    disabled={addingItem || atCapacity || isDeletingSelected}
                    placeholder="https://cses.fi/problemset/task/1660"
                  />
                </div>
                <Input
                  id="new-collection-item-note"
                  label={`Short note (${itemNote.length}/${COLLECTION_ITEM_NOTE_MAX})`}
                  type="text"
                  maxLength={COLLECTION_ITEM_NOTE_MAX}
                  value={itemNote}
                  onChange={(e) => setItemNote(e.target.value)}
                  disabled={addingItem || atCapacity || isDeletingSelected}
                  placeholder="Optional focus note (e.g. positive elements only)"
                />
                {duplicateItemWarning ? (
                  <p role="status" className="text-xs text-warning">
                    Duplicate link detected: already matches “{duplicateItemWarning.title}”.
                  </p>
                ) : null}
                {atCapacity ? (
                  <p role="status" className="text-xs text-warning">
                    Collection limit reached ({COLLECTION_ITEMS_MAX} items maximum).
                  </p>
                ) : null}
                {itemFormError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {itemFormError}
                  </p>
                ) : null}
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={addingItem || atCapacity || isDeletingSelected}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {addingItem ? 'Adding...' : 'Add to collection'}
                </Button>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
