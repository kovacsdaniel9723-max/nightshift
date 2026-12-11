import React, { type FormEvent } from "react";
import { MAX_PLACE_LENGTH, MAX_TASK_LENGTH } from "../lib/game";
import { BUDAPEST_PLACES } from "../lib/places";

type Props = {
  task: string;
  place: string;
  pending: boolean;
  onTaskChange: (value: string) => void;
  onPlaceChange: (value: string) => void;
  onSubmit: () => void;
};

export function MissionForm({ task, place, pending, onTaskChange, onPlaceChange, onSubmit }: Props) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending && task.trim()) onSubmit();
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <label className="field">
        Feladat
        <textarea name="task" value={task} maxLength={MAX_TASK_LENGTH} required disabled={pending}
          onChange={(event) => onTaskChange(event.target.value)} />
      </label>
      <label className="field">
        Helyszín (opcionális)
        <input name="place" list="budapest-places" value={place} maxLength={MAX_PLACE_LENGTH} disabled={pending}
          onChange={(event) => onPlaceChange(event.target.value)} />
      </label>
      <datalist id="budapest-places">
        {Object.values(BUDAPEST_PLACES).map(({ placeName }) => <option key={placeName} value={placeName} />)}
      </datalist>
      <button className="primary" type="submit" disabled={pending || !task.trim()}>
        {pending ? "Küldés…" : "Küldés a páromnak"}
      </button>
    </form>
  );
}
