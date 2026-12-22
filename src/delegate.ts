/** What to type into any other session so that it hands `task` to the session called `name`. */
export function delegatePrompt(name: string, task: string): string {
  return (
    `"${name}" adlı açık oturuma SendMessage ile şu işi ver, bitince haber vermesini iste ` +
    `(notify_when_idle) ve sonucunu bana özetle:\n\n${task.trim()}`
  );
}
