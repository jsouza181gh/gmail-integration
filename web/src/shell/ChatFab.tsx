import { Link } from 'react-router'

/** Phones only (CSS): the chat is the feature used most, one tap from any screen.
 *  Icon "balão + faísca" (Figma: Chat FAB) — a chat bubble with the AI spark inside. */
export function ChatFab() {
  return (
    <Link to="/chat" className="chat-fab" aria-label="Abrir o chat">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#ffffff"
          d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"
        />
        <path fill="var(--ember-600)" d="M12 6.2l1.05 2.75 2.75 1.05-2.75 1.05L12 13.8l-1.05-2.75L8.2 10l2.75-1.05z" />
      </svg>
    </Link>
  )
}
