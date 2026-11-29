import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { useStrings } from "../../i18n/index.ts";
import { AssistantFace } from "./AssistantFace.tsx";
import { type Presence, usePresenceLine } from "./Presence.tsx";
import { strings } from "./strings.ts";
import { VoiceBars } from "./VoiceBars.tsx";

/**
 * Voice mode's controls at the bottom of the screen, in place of the composer:
 * the assistant's face on the left, the agent's presence (a row of bars over
 * the width between the face and the button, with its status line under it)
 * and one control, "End voice", which brings the composer back. The face, the bars and the
 * button share one centre line; the status line and the button's label sit under it. The bars show the patient's voice strong (the
 * gated microphone level, never the room) and the agent's speech faint.
 */
export function VoiceDock({
  presence,
  level,
  speech,
  onEnd,
}: {
  presence: Presence;
  level: () => number;
  speech: () => number;
  onEnd: () => void;
}) {
  const t = useStrings(strings);
  const line = usePresenceLine();

  return (
    <section
      className="enter flex items-start gap-3"
      aria-label={t.voiceDock}
      data-testid="voice-dock"
    >
      <AssistantFace presence={presence} speech={speech} />
      <div className="grid min-w-0 flex-1 gap-1" data-testid="presence" data-presence={presence}>
        <VoiceBars presence={presence} level={level} speech={speech} />
        <p className="min-h-5 text-center text-sm font-medium text-pretty" role="status">
          {line[presence]}
        </p>
      </div>
      <div className="grid justify-items-center gap-1 pt-1">
        <Button
          type="button"
          size="icon-lg"
          variant="secondary"
          aria-label={t.endVoice}
          title={t.endVoice}
          data-testid="end-voice"
          onClick={onEnd}
        >
          <Icon icon={Cancel01Icon} />
        </Button>
        <span className="text-xs text-muted-foreground" aria-hidden="true">
          {t.endShort}
        </span>
      </div>
    </section>
  );
}
