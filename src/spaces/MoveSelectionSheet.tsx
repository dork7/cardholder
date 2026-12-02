import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { LibrarySelection, LibraryStores, moveLibrarySelection } from '../app/librarySelection';
import { Undo } from '../app/undo';
import { strings } from '../strings';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { SpaceField } from './SpaceField';
import { SpaceId } from './spaces';

export function MoveSelectionSheet({ items, services, undo, refresh, close, clear, initialSpace }: {
  items: LibrarySelection;
  services: LibraryStores;
  undo: Undo;
  refresh(): Promise<void>;
  close(): void;
  clear(): void;
  initialSpace?: SpaceId;
}) {
  const [destination, setDestination] = useState<SpaceId>(initialSpace ?? 'personal');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const move = async () => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      const result = await moveLibrarySelection(services, undo, items, destination, refresh);
      clear();
      close();
      if (result.failed) Alert.alert(strings.selection.failed(result.failed));
      else if (!result.moved) Alert.alert(strings.selection.alreadyThere);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  return <BottomSheet visible title={strings.selection.moveToSpace} testID="move-selection-space"
    onClose={() => { if (!writing.current) close(); }}>
    <SpaceField value={destination} onChange={setDestination} />
    <Button variant="secondary" label={strings.common.cancel} onPress={close} disabled={busy} />
    <Button label={strings.selection.moveToSpace} onPress={move} disabled={busy} testID="apply-selection-space" />
  </BottomSheet>;
}
