/** What each status looks like, and the sessions that wait. */
/** Status icon, label and the name of its style in the theme. */
export const STATUS = {
  working: { icon: '●', label: 'working', style: 'working' },
  waiting: { icon: '▲', label: 'waiting for you', style: 'waiting' },
  idle: { icon: '○', label: 'idle', style: 'dim' },
  done: { icon: '✓', label: 'done', style: 'done' },
  unknown: { icon: '·', label: 'starting', style: 'dim' },
  ended: { icon: '×', label: 'ended', style: 'error' },
  shell: { icon: '$', label: '', style: 'dim' },
};

const WAITING_ORDER = ['waiting', 'done', 'idle'];

/** Sessions that aren't doing anything, in every workspace: those that need the user first, then the longest wait. */
export function waitingSessions(workspaces) {
  return workspaces.flatMap((workspace) => [...workspace.panes.values()].map((pane) => ({ workspace, pane })))
    .filter(({ pane }) => pane.agent && WAITING_ORDER.includes(pane.status))
    .sort((a, b) => WAITING_ORDER.indexOf(a.pane.status) - WAITING_ORDER.indexOf(b.pane.status)
      || a.pane.statusSince - b.pane.statusSince);
}

/** How long ago, in at most three characters or so. */
export function ago(since, now = Date.now()) {
  const minutes = Math.floor((now - since) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  return minutes < 48 * 60 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}
