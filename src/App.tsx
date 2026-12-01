import { Info } from "lucide-react";
import { useState } from "react";
import { go, useRoute } from "./lib/router";
import { StoreProvider, useStore } from "./lib/store";
import { Tutorial, hasSeenTutorial } from "./components/Tutorial";
import { ToastView } from "./components/Ui";
import { Home } from "./screens/Home";
import { Live } from "./screens/Live";
import { Planner } from "./screens/Planner";
import { Players } from "./screens/Players";
import { Roster } from "./screens/Roster";
import { Season } from "./screens/Season";
import { StyleGuide } from "./screens/StyleGuide";

const NAV = [
  ["home", "Home"],
  ["planner", "Game Planner"],
  ["roster", "Roster"],
  ["players", "Players"],
  ["season", "Season Report"],
];

function Screen() {
  const [page = "home", id, extra] = useRoute();
  const { data, teams, roster, selectTeam } = useStore();
  const { team } = data;
  const [tutorial, setTutorial] = useState(() => !hasSeenTutorial());

  if (page === "live") return <Live key={id} matchId={id} />;

  return (
    <>
      {tutorial && <Tutorial onClose={() => setTutorial(false)} />}
      <header className="topbar no-print">
        <button type="button" className="brand" onClick={() => go("home")}>
          <span className="logo">MF</span>
          <span>Minutes Field</span>
        </button>
        <nav aria-label="Main">
          {NAV.map(([path, label]) => (
            <a
              key={path}
              href={`#/${path}`}
              aria-current={page === path ? "page" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
        <button
          type="button"
          className="icon-button"
          aria-label="How to use Minutes Field"
          onClick={() => setTutorial(true)}
        >
          <Info aria-hidden />
        </button>
      </header>
      {page !== "style" && (
        <div className="team-bar">
          <select
            aria-label="Team"
            value={team.id}
            onChange={(e) => {
              // Match and player links belong to one team.
              if (id) go(page);
              selectTeam(e.target.value);
            }}
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <span>
            {team.ageGroup} · {team.format}-a-side
          </span>
          <span className="push">{team.season}</span>
          <span>{roster.length} players</span>
        </div>
      )}
      <main key={team.id}>
        {page === "planner" ? (
          <Planner matchId={id} blockParam={extra} />
        ) : page === "roster" ? (
          <Roster />
        ) : page === "players" ? (
          <Players playerId={id} />
        ) : page === "season" ? (
          <Season />
        ) : page === "style" ? (
          <StyleGuide />
        ) : (
          <Home />
        )}
      </main>
      <footer className="footer no-print">
        <span>{team.name}</span>
        <a href="#/style">Style guide</a>
        <span>Minutes Field / Coaching workspace</span>
      </footer>
    </>
  );
}

export function App() {
  return (
    <StoreProvider>
      <Screen />
      <ToastView />
    </StoreProvider>
  );
}
