import { ControlPanel, withConfigValueAt } from '@weasel-js/labkit';
import {
  HARDWARE_RENDERERS,
  type Hardware,
  hardwareSchema,
  shownHardware,
  storedHardware,
} from '../hardware.js';
import { Panel } from '../Panel.js';
import { SPACING } from '../schema.js';
import './HardwarePanel.css';

/** The sign's hardware: how its lights fade, how much they ghost, and which are broken. */
export function HardwarePanel({
  hardware,
  setHardware,
}: {
  hardware: Hardware;
  setHardware: (next: (h: Hardware) => Hardware) => void;
}) {
  const set = (path: string, value: unknown) =>
    setHardware((h) => withConfigValueAt(h, path, storedHardware(path, value)) as Hardware);
  return (
    <Panel title="sign" className="compose-hardware">
      <ControlPanel
        schema={hardwareSchema()}
        renderers={HARDWARE_RENDERERS}
        config={shownHardware(hardware)}
        setConfig={set}
        draftConfig={set}
        spacing={SPACING}
      />
    </Panel>
  );
}
