import { CARD } from '../../shared/cards.ts';
import { setCardTextOverlay, useCardTextOverlay } from '../lib/cardText.ts';
import { CardFace } from '../ui/Card.tsx';
import { Sheet, ThemePicker } from '../ui/bits.tsx';

/** Appearance preferences, with a live example of the card display choice. */
export function Settings({ onClose }: { onClose: () => void }) {
  const overlay = useCardTextOverlay();
  return (
    <Sheet title="Settings" onClose={onClose} wide>
      <div class="settings-layout">
        <div class="settings-controls">
          <ThemePicker />
          <fieldset class="settings-section">
            <legend>Card text overlay</legend>
            <p class="soft">Use the complete printed card, including its effect, or show cropped artwork with a name-and-rules panel over the bottom half.</p>
            <div class="seg card-display-options" role="group" aria-label="Card text overlay">
              <button aria-pressed={!overlay} onClick={() => setCardTextOverlay(false)}>Full card</button>
              <button aria-pressed={overlay} onClick={() => setCardTextOverlay(true)}>Text overlay</button>
            </div>
          </fieldset>
        </div>
        <section class="settings-preview" aria-live="polite">
          <h3>Example card</h3>
          <CardFace def={CARD['bracken-ram']} size="big" />
          <p class="soft">{overlay
            ? 'The text panel covers the bottom half of the artwork.'
            : 'The complete printed card is shown, including its original effect text.'}</p>
        </section>
      </div>
    </Sheet>
  );
}
