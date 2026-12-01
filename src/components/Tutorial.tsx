import { X } from 'lucide-react'
import { storage } from '../lib/api'
import { Modal } from './Ui'

export const TUTORIAL_KEY = 'minutes-field.tutorial-seen'
export const hasSeenTutorial = () => storage.get(TUTORIAL_KEY) === '1'

const STEPS = [
  ['Home', 'See your next match, who is feeling off, and add new matches.'],
  ['Game Planner', 'Set the formation and drag players onto the pitch for each block of the match.'],
  ['Roster', 'Keep your squad up to date, including how each player is feeling.'],
  ['Players', 'Open a player to see their season minutes and positions.'],
  ['Live', 'Run the match clock, log injuries or red cards, and see minutes rebalance.'],
  ['Season Report', 'Check that playing time is fair across the whole season.'],
]

export function Tutorial({ onClose }: { onClose: () => void }) {
  const close = () => {
    storage.set(TUTORIAL_KEY, '1')
    onClose()
  }
  return (
    <Modal label="How to use Minutes Field" onClose={close}>
      <div className="drawer-top">
        <h2>Welcome to Minutes Field</h2>
        <button type="button" className="icon-button" aria-label="Close tutorial" onClick={close}>
          <X aria-hidden />
        </button>
      </div>
      <p>Plan fair playing time, then manage it live on game day.</p>
      <ol className="tutorial-steps">
        {STEPS.map(([title, text]) => (
          <li key={title}>
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <div className="dialog-actions">
        <button type="button" className="button primary" onClick={close}>
          Got it
        </button>
      </div>
    </Modal>
  )
}
