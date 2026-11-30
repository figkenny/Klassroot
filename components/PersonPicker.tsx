import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Input } from "./Input";
import { UserAvatar } from "./UserAvatar";
import { useDebounce } from "../helpers/useDebounce";
import { getChatPeople } from "../endpoints/chat/people_GET.schema";
import styles from "./GroupsPanel.module.css";

export type PickedPerson = { id: number; displayName: string };

// Search for people on Klassroot and pick several (used to start a group and to add members).
export const PersonPicker = ({
  picked,
  onChange,
  exclude = [],
}: {
  picked: PickedPerson[];
  onChange: (next: PickedPerson[]) => void;
  exclude?: number[];
}) => {
  const [search, setSearch] = useState("");
  const q = useDebounce(search.trim(), 300);
  const { data } = useQuery({ queryKey: ["chat", "people", q], queryFn: () => getChatPeople(q), placeholderData: (prev) => prev, staleTime: 30_000 });
  const chosen = new Set(picked.map((p) => p.id));
  const options = (data?.people ?? []).filter((p) => !chosen.has(p.id) && !exclude.includes(p.id));

  return (
    <>
      {picked.length > 0 && (
        <div className={styles.picked}>
          {picked.map((p) => (
            <span key={p.id} className={styles.chip}>
              {p.displayName}
              <button type="button" aria-label={`Remove ${p.displayName}`} onClick={() => onChange(picked.filter((x) => x.id !== p.id))}>
                <X size={14} />
              </button>
            </span>
          ))}
        </div>
      )}
      <Input placeholder="Search people by name" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search people to add" />
      <ul className={styles.results}>
        {options.slice(0, 20).map((p) => (
          <li key={p.id}>
            <button type="button" className={styles.result} onClick={() => onChange([...picked, { id: p.id, displayName: p.displayName }])}>
              <UserAvatar name={p.displayName} url={p.avatarUrl} />
              <span>{p.displayName}</span>
            </button>
          </li>
        ))}
        {data && options.length === 0 && <li className={styles.muted}>{q ? "No one with that name." : "No one to add."}</li>}
      </ul>
    </>
  );
};
