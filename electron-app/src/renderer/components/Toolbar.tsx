import React from 'react';
import { useArchive, toErrorMessage } from '../hooks/useArchive';

interface ToolbarButtonProps {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

const ToolbarButton: React.FC<ToolbarButtonProps> = ({ icon, label, onClick, disabled }) => (
  <button className="toolbar-btn" onClick={onClick} disabled={disabled} title={label}>
    <span className="icon">{icon}</span>
    <span className="label">{label}</span>
  </button>
);

const Divider: React.FC = () => <div className="toolbar-divider" />;

export const Toolbar: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const selectedItems = useArchive((s) => s.selectedItems);
  const closeArchive = useArchive((s) => s.closeArchive);
  const setDialog = useArchive((s) => s.setDialog);
  const deleteSelected = useArchive((s) => s.deleteSelected);
  const requestSearchFocus = useArchive((s) => s.requestSearchFocus);
  const isFlatView = useArchive((s) => s.isFlatView);
  const toggleFlatView = useArchive((s) => s.toggleFlatView);
  const openRecompressionDialog = useArchive((s) => s.openRecompressionDialog);

  const hasArchive = !!archiveURL;
  const hasSelection = selectedItems.size > 0;

  const handleOpen = async () => {
    const selectedPath = await window.api.selectArchive();
    if (selectedPath) {
      await useArchive.getState().openArchive(selectedPath);
    }
  };

  const handleView = async () => {
    if (!archiveURL || selectedItems.size !== 1) return;
    const itemPath = Array.from(selectedItems)[0];
    await window.api.viewFile(archiveURL, itemPath);
  };

  return (
    <div className="toolbar">
      <ToolbarButton icon="+" label="Add" onClick={() => setDialog('createDialog', true)} />
      <ToolbarButton
        icon={'\u2B07'}
        label="Extract"
        onClick={() => setDialog('extractDialog', true)}
        disabled={!hasArchive}
      />
      <ToolbarButton
        icon={'\u2713'}
        label="Test"
        onClick={() => setDialog('testDialog', true)}
        disabled={!hasArchive}
      />
      <ToolbarButton
        icon={'\uD83D\uDC41'}
        label="View"
        onClick={() => {
          void handleView().catch((err) => {
            useArchive.getState().setError(toErrorMessage(err, 'Could not open the file.'));
          });
        }}
        disabled={!hasArchive || selectedItems.size !== 1}
      />
      <ToolbarButton
        icon={'\u2716'}
        label="Delete"
        onClick={() => {
          void deleteSelected();
        }}
        disabled={!hasArchive || !hasSelection}
      />

      <Divider />

      <ToolbarButton
        icon={'\uD83D\uDD0D'}
        label="Find"
        onClick={requestSearchFocus}
        disabled={!hasArchive}
      />
      <ToolbarButton
        icon={isFlatView ? '\u2630' : '\u21B3'}
        label={isFlatView ? 'Tree' : 'Flat'}
        onClick={toggleFlatView}
        disabled={!hasArchive}
      />
      <ToolbarButton
        icon={'\u2139'}
        label="Info"
        onClick={() => setDialog('archiveInfoDialog', true)}
        disabled={!hasArchive}
      />

      <Divider />

      <ToolbarButton icon={'\u23F1'} label="Bench" onClick={() => setDialog('benchmark', true)} />
      <ToolbarButton icon="#" label="Hash" onClick={() => setDialog('hashDialog', true)} />
      <ToolbarButton icon={'\u2194'} label="Diff" onClick={() => setDialog('diffDialog', true)} />
      <ToolbarButton icon={'\u25A6'} label="Batch" onClick={() => setDialog('batchDialog', true)} />
      <ToolbarButton
        icon={'\u21BB'}
        label="Rezip"
        onClick={() => openRecompressionDialog(archiveURL ?? undefined)}
        disabled={!hasArchive}
      />
      <ToolbarButton
        icon={'\u21BA'}
        label="History"
        onClick={() => setDialog('historyDialog', true)}
      />

      <Divider />

      <ToolbarButton
        icon={'\u2302'}
        label="Home"
        onClick={closeArchive}
        disabled={!hasArchive}
      />
      <ToolbarButton
        icon={'\uD83D\uDCC1'}
        label="Open"
        onClick={() => {
          void handleOpen();
        }}
      />
      <ToolbarButton icon={'\u2699'} label="Prefs" onClick={() => setDialog('preferences', true)} />
      <ToolbarButton icon={'\u24D8'} label="About" onClick={() => setDialog('about', true)} />
    </div>
  );
};
