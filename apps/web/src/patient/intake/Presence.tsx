import { useStrings } from "../../i18n/index.ts";
import { AssistantFace } from "./AssistantFace.tsx";
import { strings } from "./strings.ts";

/**
 * What the agent is doing, from real state:
 * - `resting`: voice is off and no reply is on its way;
 * - `waiting`: the microphone is open, nothing is heard yet;
 * - `listening`: the patient's voice is passing the microphone gate;
 * - `thinking`: the reply is being fetched;
 * - `speaking`: the reply is playing;
 * - `held`: the microphone is paused while the body picture is open;
 * - `done`: the conversation is over (booked or completed).
 */
export type Presence =
  | "resting"
  | "waiting"
  | "listening"
  | "thinking"
  | "speaking"
  | "held"
  | "done";

/** Typed turns play no speech, so the face at the top never talks. */
const silent = () => 0;

/** The presence in words, the same in the top bar and the voice dock. */
export function usePresenceLine(): Record<Presence, string> {
  const t = useStrings(strings);

  return {
    resting: t.presenceResting,
    waiting: t.listening,
    listening: t.listening,
    thinking: t.presenceThinking,
    speaking: t.speaking,
    held: t.micPaused,
    done: t.presenceDone,
  };
}

/**
 * The agent's presence heading the conversation while the patient types: the
 * assistant's face, the same one as in the voice dock, with its name and a
 * line that says the same thing in words (the face is hidden from screen
 * readers; the line is a polite live region). In voice mode the voice dock
 * shows the presence instead.
 */
export function PresenceBar({ presence }: { presence: Presence }) {
  const t = useStrings(strings);
  const line = usePresenceLine();

  return (
    <div className="flex items-center gap-3" data-testid="presence" data-presence={presence}>
      <AssistantFace presence={presence} speech={silent} />
      <div className="min-w-0">
        <p className="text-sm font-semibold tracking-tight">{t.assistant}</p>
        <p className="text-sm text-pretty text-muted-foreground" role="status">
          {line[presence]}
        </p>
      </div>
    </div>
  );
}
