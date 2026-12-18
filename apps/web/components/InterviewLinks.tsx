import Link from "next/link";
import { Icon } from "./ui/Icon";

export function InterviewLinks() {
  return (
    <div className="button-row">
      <Link className="primary-button" href="/start?mode=voice">
        <Icon name="mic" /> Live voice interview
      </Link>
      <Link className="secondary-button" href="/start?mode=chat">
        <Icon name="captions" /> Chat interview
      </Link>
      <Link className="secondary-button" href="/start?mode=behavioral">
        <Icon name="notes" /> Behavioral interview
      </Link>
    </div>
  );
}
