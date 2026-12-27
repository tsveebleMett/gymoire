import { useState } from "react";
import { FileUp, Target } from "lucide-react";
import { version } from "../package.json";
import { Button, Card, Checkbox } from "./components/ui";
import { pageSoundEnabled, setPageSound } from "./preferences";
import { playPageTurn } from "./sound/pageTurn";

export function Settings({
  onImport,
  onGoals,
}: {
  onImport: () => void;
  onGoals: () => void;
}) {
  const [sound, setSound] = useState(pageSoundEnabled);
  return (
    <>
      <Card title="Ernährung" subtitle="Kalorien und Makronährstoffe pro Tag">
        <Button className="wide secondary" onClick={onGoals}>
          <Target size={17} /> Tagesziele festlegen
        </Button>
      </Card>
      <Card title="Ton">
        <Checkbox
          checked={sound}
          onChange={() => {
            setPageSound(!sound);
            setSound(!sound);
            if (!sound) void playPageTurn();
          }}
        >
          Seitenrascheln beim Blättern
        </Checkbox>
      </Card>
      <Card
        title="Daten"
        subtitle="Ersetzt Training und Körpergewicht nach einer Vorschau"
      >
        <Button className="wide secondary" onClick={onImport}>
          <FileUp size={17} /> Aus FitNotes importieren
        </Button>
      </Card>
      <p className="muted small center">
        Gymoire {version} · Deine Daten bleiben auf diesem Gerät, nur unbekannte
        Barcodes werden online nachgeschlagen.
        <br />
        Produktdaten: Open Food Facts (ODbL)
      </p>
    </>
  );
}
