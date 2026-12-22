/** Shell lines that reopen a session in its folder (single quotes: safe in PowerShell and sh). */
export function resumeCommand(sessionId: string, cwd: string): string {
  const resume = `claude --resume ${sessionId}`;
  if (!cwd) return resume;
  const windows = /^[a-z]:[\\/]|^\\\\/i.test(cwd);
  const quoted = `'${cwd.replace(/'/g, () => (windows ? "''" : "'\\''"))}'`;
  return `cd ${quoted}; ${resume}`;
}
