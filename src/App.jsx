import { useEffect, useState } from "react";
import Home from "./Home";
import Login from "./Login";
import Setup from "./Setup";
import Tag from "./Tag";
import { parseTagPath } from "./lib/nfc";
import { SessionProvider, useSession } from "./session";

function Root() {
  const { user, fid } = useSession();
  const [path, setPath] = useState(window.location.pathname);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (user === undefined) return <main className="center"><p className="muted">Cargando…</p></main>;
  if (user === null) return <Login />;
  if (fid === undefined) return <main className="center"><p className="muted">Cargando tu familia…</p></main>;
  if (fid === null) return <Setup />;

  const tag = parseTagPath(path);
  if (tag) {
    return (
      <Tag
        key={path}
        tag={tag}
        onDone={() => {
          window.history.replaceState(null, "", "/");
          setPath("/");
        }}
      />
    );
  }
  return <Home fid={fid} />;
}

export default function App() {
  return (
    <SessionProvider>
      <Root />
    </SessionProvider>
  );
}
