import { Home } from "./home/Home";
import { Editor } from "./editor/Editor";
import { ConfirmHost } from "./ui/Confirm";
import { Toast } from "./ui/Toast";
import { Tooltips } from "./ui/Tooltips";
import { Settings } from "./home/Settings";
import { Templates } from "./home/Templates";
import { ThemeBuilder } from "./home/ThemeBuilder";

/**
 * Single bundle on purpose: WordPress appends ?ver= to script-module URLs, so a lazily
 * imported chunk that imports the entry back would load a second copy of React.
 */
export function navigate(path: string) {
  window.location.hash = path;
}

export function App({ route }: { route: string }) {
  const project = /^\/project\/(\d+)/.exec(route);
  return (
    <>
      {project ? <Editor key={project[1]} projectId={Number(project[1])} /> : route.startsWith("/settings") ? <Settings route={route} /> : route.startsWith("/templates") ? <Templates /> : route.startsWith("/theme") ? <ThemeBuilder /> : <Home route={route} />}
      <ConfirmHost />
      <Toast />
      <Tooltips />
    </>
  );
}
