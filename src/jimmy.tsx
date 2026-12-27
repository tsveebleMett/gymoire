import proud from "./assets/jimmy/proud.svg";
import ready from "./assets/jimmy/ready.svg";
import record from "./assets/jimmy/record.svg";
import sleep from "./assets/jimmy/sleep.svg";
import type { JimmyMood, JimmyState } from "./jimmyMood";

const faces: Record<JimmyMood, string> = { ready, proud, record, sleep };

export function Jimmy({ mood, message }: JimmyState) {
  return (
    <div className="jimmy" data-mood={mood}>
      <img src={faces[mood]} alt="Jimmy" width={90} height={96} />
      <p>{message}</p>
    </div>
  );
}
