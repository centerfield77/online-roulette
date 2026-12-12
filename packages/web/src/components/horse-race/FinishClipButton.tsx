import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { buildFilename, downloadImage } from "../../utils/imageUtils";
import type { RaceScene } from "./scene/RaceScene";

export function FinishClipButton({ scene }: { scene: RaceScene }) {
  const { t } = useTranslation();
  const job = useRef<AbortController | null>(null);
  const [available, setAvailable] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void scene.supportsFinishClip().then(ok => {
      if (active) setAvailable(ok);
    });
    return () => {
      active = false;
      job.current?.abort();
      job.current = null;
    };
  }, [scene]);

  if (!available) return null;

  async function save() {
    if (job.current) {
      job.current.abort();
      return;
    }
    const controller = new AbortController();
    job.current = controller;
    setFailed(false);
    setPercent(0);
    try {
      const blob = await scene.exportFinishClip(controller.signal, setPercent);
      if (!controller.signal.aborted) downloadImage(blob, buildFilename("horse-race-8k", "mp4"));
    } catch (error) {
      if (!controller.signal.aborted) {
        console.warn("Finish clip unavailable", error);
        setFailed(true);
      }
    } finally {
      if (job.current === controller) {
        job.current = null;
        setPercent(null);
      }
    }
  }

  return (
    <>
      <button type="button" className="race-video-button race-clip-button" onClick={save}>
        {percent == null ? t("race.video.save8k") : t("race.video.cancel8k", { percent })}
      </button>
      {failed && <div role="alert">{t("race.video.failed8k")}</div>}
    </>
  );
}
