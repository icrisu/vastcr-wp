import { __ } from "@wordpress/i18n";
import { Volume2, VolumeX } from "lucide-react";
import { useEditor } from "../store";

/** Turns the sound of Studio playback on and off. Only shown when the project has audio tracks. */
export function SoundButton() {
  const sound = useEditor((s) => s.sound);
  const setSound = useEditor((s) => s.setSound);
  const hasAudio = useEditor((s) => !!s.doc?.audio.tracks.length);
  if (!hasAudio) return null;
  const label = sound ? __("Turn Studio sound off", "vastcr") : __("Turn Studio sound on", "vastcr");
  return (
    <button className="st-btn st-btn--ghost st-icon-btn" aria-label={label} title={`${label}. ${__("The published project does not change.", "vastcr")}`} onClick={() => setSound(!sound)}>
      {sound ? <Volume2 /> : <VolumeX />}
    </button>
  );
}
