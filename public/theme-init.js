// Runs before the extension UI mounts so reopening does not flash the other theme.
try {
  document.documentElement.dataset.theme =
    localStorage.getItem('refyn-studio:theme') === 'dark' ? 'dark' : 'light';
} catch {
  document.documentElement.dataset.theme = 'light';
}
