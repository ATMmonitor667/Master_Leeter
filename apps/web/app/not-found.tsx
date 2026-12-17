import Link from "next/link";
import { Navigation, Footer } from "../components/Shell";
import s from "./Screens.module.css";
export default function NotFound() {
  return (
    <section className={`${s.page} ${s.narrow}`}>
      <Navigation />
      <div className={s.state} data-enter>
        <span className="mono">404</span>
        <h1>This page isn’t here.</h1>
        <p>
          The address may be mistyped, or the interview may have been deleted.
          Your practice record is in History.
        </p>
        <div className="button-row">
          <Link className="primary-button" href="/history">
            Open history
          </Link>
          <Link className="text-link" href="/start">
            Start an interview
          </Link>
        </div>
      </div>
      <Footer />
    </section>
  );
}
